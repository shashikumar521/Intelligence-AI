import { getMissingForGroup } from "../config/env.ts";
import { ServiceConfigurationError } from "./groq.ts";

export const EMBEDDING_DIMENSIONS = 1024;
const CLOUDFLARE_EMBED_BATCH_SIZE = 20;
const EMBED_TIMEOUT_MS = 30_000;

export function getEmbeddingModel(): string {
  return process.env.CLOUDFLARE_EMBEDDING_MODEL?.trim() || "Not configured";
}

export function isEmbeddingsConfigured(): boolean {
  return (
    getMissingForGroup([
      "CLOUDFLARE_ACCOUNT_ID",
      "CLOUDFLARE_API_TOKEN",
      "CLOUDFLARE_EMBEDDING_MODEL",
    ]).length === 0
  );
}

async function embedBatch(
  endpoint: string,
  apiToken: string,
  embeddingModel: string,
  batch: string[]
): Promise<number[][]> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
    body: JSON.stringify({ text: batch }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    errors?: Array<{ message?: string }>;
    result?: { data?: number[][] };
  };

  if (!res.ok || !payload.success || !payload.result?.data) {
    const errMsg =
      payload.errors?.[0]?.message ||
      `Cloudflare embedding request failed (${res.status})`;
    throw new Error(errMsg);
  }

  if (payload.result.data.length !== batch.length) {
    throw new Error(
      `Cloudflare embedding count mismatch: expected ${batch.length}, received ${payload.result.data.length}.`
    );
  }

  for (const vec of payload.result.data) {
    if (!Array.isArray(vec) || vec.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Unexpected embedding dimension ${
          Array.isArray(vec) ? vec.length : "invalid"
        }; expected ${EMBEDDING_DIMENSIONS} for ${embeddingModel}.`
      );
    }
  }

  return payload.result.data;
}

/**
 * Generates 1024-dimension embeddings using Cloudflare Workers AI (@cf/baai/bge-m3).
 * Uses CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, and CLOUDFLARE_EMBEDDING_MODEL exclusively.
 * Automatically batches large multi-page PDF chunk arrays to stay within API limits.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const missing = getMissingForGroup([
    "CLOUDFLARE_ACCOUNT_ID",
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_EMBEDDING_MODEL",
  ]);

  if (missing.length > 0) {
    throw new ServiceConfigurationError(
      "cloudflare_embeddings",
      `Cloudflare embedding configuration error: missing server environment variable(s) ${missing.join(
        ", "
      )}.`,
      missing
    );
  }

  if (texts.length === 0) return [];

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID!.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN!.trim();
  const embeddingModel = process.env.CLOUDFLARE_EMBEDDING_MODEL!.trim();

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId
  )}/ai/run/${embeddingModel}`;

  const allEmbeddings: number[][] = [];
  for (let i = 0; i < texts.length; i += CLOUDFLARE_EMBED_BATCH_SIZE) {
    const batch = texts.slice(i, i + CLOUDFLARE_EMBED_BATCH_SIZE);
    const vectors = await embedBatch(endpoint, apiToken, embeddingModel, batch);
    allEmbeddings.push(...vectors);
  }

  return allEmbeddings;
}

export function chunkText(
  text: string,
  maxChars = 900,
  overlapChars = 150
): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const chunks: string[] = [];
  let start = 0;

  while (start < normalized.length) {
    let end = Math.min(start + maxChars, normalized.length);
    if (end < normalized.length) {
      const lastParagraph = normalized.lastIndexOf("\n\n", end);
      const lastSentence = normalized.lastIndexOf(". ", end);
      if (lastParagraph > start + maxChars * 0.4) {
        end = lastParagraph;
      } else if (lastSentence > start + maxChars * 0.4) {
        end = lastSentence + 1;
      }
    }

    const slice = normalized.slice(start, end).trim();
    if (slice) chunks.push(slice);
    if (end >= normalized.length) break;
    start = Math.max(end - overlapChars, start + 1);
  }

  return chunks;
}
