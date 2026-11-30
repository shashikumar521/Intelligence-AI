import { getMissingForGroup } from "../config/env.ts";

export interface GroqMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_REQUEST_TIMEOUT_MS = 45_000;

export function isGroqConfigured(): boolean {
  return getMissingForGroup(["GROQ_API_KEY", "GROQ_MODEL"]).length === 0;
}

export function getGroqModel(): string {
  return process.env.GROQ_MODEL?.trim() || "Not configured";
}

export class ServiceConfigurationError extends Error {
  public readonly statusCode: number;
  public readonly serviceName: string;
  public readonly missingVars: string[];

  constructor(
    serviceName: string,
    message: string,
    missingVars: string[] = []
  ) {
    super(message);
    this.name = "ServiceConfigurationError";
    this.statusCode = 503;
    this.serviceName = serviceName;
    this.missingVars = missingVars;
  }
}

function assertGroqEnv(): { apiKey: string; model: string } {
  const missing = getMissingForGroup(["GROQ_API_KEY", "GROQ_MODEL"]);
  if (missing.length > 0) {
    throw new ServiceConfigurationError(
      "groq",
      `Groq LLM configuration error: missing server environment variable(s) ${missing.join(
        ", "
      )}.`,
      missing
    );
  }
  return {
    apiKey: process.env.GROQ_API_KEY!.trim(),
    model: process.env.GROQ_MODEL!.trim(),
  };
}

function ensureJsonPromptRequirement(messages: GroqMessage[]): GroqMessage[] {
  const hasJsonWord = messages.some((m) => /\bjson\b/i.test(m.content));
  if (hasJsonWord) return messages;

  const cloned = [...messages];
  if (cloned.length > 0 && cloned[0].role === "system") {
    cloned[0] = {
      ...cloned[0],
      content: `${cloned[0].content}\nRespond strictly with a valid JSON object.`,
    };
  } else {
    cloned.unshift({
      role: "system",
      content: "Respond strictly with a valid JSON object.",
    });
  }
  return cloned;
}

export async function generateGroqText(params: {
  messages: GroqMessage[];
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { apiKey, model } = assertGroqEnv();

  const preparedMessages = params.jsonMode
    ? ensureJsonPromptRequirement(params.messages)
    : params.messages;

  const body: Record<string, unknown> = {
    model,
    messages: preparedMessages,
    temperature: params.temperature ?? 0.4,
  };

  if (params.maxTokens) {
    body.max_tokens = params.maxTokens;
  }
  if (params.jsonMode) {
    body.response_format = { type: "json_object" };
  }

  let lastError: Error | null = null;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const timeoutSignal = AbortSignal.timeout(GROQ_REQUEST_TIMEOUT_MS);
    const combinedSignal = params.signal
      ? AbortSignal.any([params.signal, timeoutSignal])
      : timeoutSignal;

    try {
      const res = await fetch(GROQ_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        signal: combinedSignal,
        body: JSON.stringify(body),
      });

      const data = (await res.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };

      if (!res.ok) {
        const errMessage =
          data.error?.message ||
          `Groq API request failed with status ${res.status}`;
        if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
          lastError = new Error(errMessage);
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }
        throw new Error(errMessage);
      }

      return data.choices?.[0]?.message?.content ?? "";
    } catch (err) {
      if (params.signal?.aborted) {
        throw err;
      }
      if (attempt < maxAttempts && err instanceof Error && err.name !== "TimeoutError") {
        lastError = err;
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new Error(
          "The AI request timed out waiting for Groq. Please retry or shorten the input."
        );
      }
      throw err;
    }
  }

  throw lastError || new Error("Groq API request failed.");
}

export async function streamGroqChat(params: {
  messages: GroqMessage[];
  temperature?: number;
  signal?: AbortSignal;
  onToken: (token: string) => void;
}): Promise<string> {
  const { apiKey, model } = assertGroqEnv();

  const res = await fetch(GROQ_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    signal: params.signal,
    body: JSON.stringify({
      model,
      messages: params.messages,
      temperature: params.temperature ?? 0.5,
      stream: true,
    }),
  });

  if (!res.ok || !res.body) {
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(
      errBody.error?.message ||
        `Groq streaming request failed with status ${res.status}`
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") {
        return fullText;
      }
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          params.onToken(delta);
        }
      } catch {
        // Skip incomplete JSON frames
      }
    }
  }

  return fullText;
}
