import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import {
  getMissingForGroup,
  logStartupEnvValidation,
  validateRequiredEnv,
} from "./server/config/env.ts";
import {
  generateGroqText,
  getGroqModel,
  isGroqConfigured,
  ServiceConfigurationError,
  streamGroqChat,
} from "./server/services/groq.ts";
import {
  chunkText,
  EMBEDDING_DIMENSIONS,
  embedTexts,
  getEmbeddingModel,
  isEmbeddingsConfigured,
} from "./server/services/embeddings.ts";
import {
  deleteDocumentBlob,
  isBlobStorageConfigured,
  uploadPrivateDocumentBlob,
} from "./server/services/blobStorage.ts";
import {
  deleteConversationById,
  deleteStoredDocument,
  insertDocumentWithChunks,
  isDatabaseConfigured,
  listConversationsWithMessages,
  listStoredDocuments,
  searchSimilarChunks,
  upsertConversationMessages,
} from "./server/services/database.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

function handleRouteError(res: Response, err: unknown) {
  if (err instanceof ServiceConfigurationError) {
    res.status(err.statusCode).json({
      error: err.message,
      service: err.serviceName,
      missing: err.missingVars,
      configurationRequired: true,
    });
    return;
  }
  const message =
    err instanceof Error ? err.message : "Unexpected backend error";
  res.status(500).json({ error: message });
}

function getIntegrationStatus() {
  const validation = validateRequiredEnv();
  return {
    valid: validation.valid,
    missing: validation.missing,
    configured: validation.configured,
    groq: {
      configured: isGroqConfigured(),
      model: getGroqModel(),
    },
    cloudflareEmbeddings: {
      configured: isEmbeddingsConfigured(),
      model: getEmbeddingModel(),
      dimensions: EMBEDDING_DIMENSIONS,
    },
    database: {
      configured: isDatabaseConfigured(),
      engine: "Neon PostgreSQL + pgvector",
    },
    blobStorage: {
      configured: isBlobStorageConfigured(),
      provider: "Private Vercel Blob",
    },
  };
}

async function startServer() {
  // Validate all required environment variables at backend startup
  logStartupEnvValidation();

  const app = express();
  app.use(express.json({ limit: "15mb" }));

  // Integration & Health Status (never exposes secret values)
  app.get("/api/health", (_req: Request, res: Response) => {
    const status = getIntegrationStatus();
    res.status(status.valid ? 200 : 200).json({
      ok: true,
      configured: status.valid,
      missing: status.missing,
      integrations: status,
    });
  });

  app.get("/api/status", (_req: Request, res: Response) => {
    res.json(getIntegrationStatus());
  });

  // 1. Intelligence AI — Conversation Persistence & Streaming Chat via Groq API
  app.get("/api/conversations", async (_req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({
        error:
          "Database configuration error: missing server environment variable DATABASE_URL.",
        service: "neon_postgres",
        missing: ["DATABASE_URL"],
        configurationRequired: true,
      });
      return;
    }
    try {
      const conversations = await listConversationsWithMessages();
      res.json({ conversations });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete("/api/conversations/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    if (!id) {
      res.status(400).json({ error: "Conversation ID is required." });
      return;
    }
    if (!isDatabaseConfigured()) {
      res.json({ deleted: true, id });
      return;
    }
    try {
      await deleteConversationById(id);
      res.json({ deleted: true, id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post("/api/chat/stream", async (req: Request, res: Response) => {
    const {
      conversationId,
      title,
      messages,
      systemInstruction,
      thinkingLevel,
      assistantMessageId,
    } = req.body as {
      conversationId?: string;
      title?: string;
      messages?: Array<{ id?: string; role: "user" | "model"; text: string }>;
      systemInstruction?: string;
      thinkingLevel?: string;
      assistantMessageId?: string;
    };

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: "Messages array is required." });
      return;
    }

    const missingGroq = getMissingForGroup(["GROQ_API_KEY", "GROQ_MODEL"]);
    if (missingGroq.length > 0) {
      res.status(503).json({
        error: `Groq LLM configuration error: missing server environment variable(s) ${missingGroq.join(
          ", "
        )}.`,
        service: "groq",
        missing: missingGroq,
        configurationRequired: true,
      });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    const depthHint =
      thinkingLevel === "LOW"
        ? "Keep the response concise and direct."
        : thinkingLevel === "HIGH"
        ? "Provide thorough reasoning, edge cases, and structured steps."
        : "Balance clarity and depth.";

    const groqMessages = [
      {
        role: "system" as const,
        content: `${
          systemInstruction?.trim() ||
          "You are Intelligence AI, a crisp, insightful AI workspace assistant."
        } ${depthHint}`,
      },
      ...messages.map((m) => ({
        role: (m.role === "model" ? "assistant" : "user") as
          | "assistant"
          | "user",
        content: m.text,
      })),
    ];

    try {
      const assistantText = await streamGroqChat({
        messages: groqMessages,
        signal: controller.signal,
        onToken: (token) => {
          if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify({ text: token })}\n\n`);
          }
        },
      });

      if (isDatabaseConfigured() && conversationId && assistantText) {
        const persistedMessages = [
          ...messages.map((m, idx) => ({
            id: m.id || `${conversationId}-msg-${idx}`,
            role: m.role,
            content: m.text,
            position: idx,
          })),
          {
            id: assistantMessageId || `${conversationId}-msg-${Date.now()}-a`,
            role: "model",
            content: assistantText,
            position: messages.length,
          },
        ];

        await upsertConversationMessages({
          conversationId,
          title: title || "Conversation",
          systemInstruction,
          messages: persistedMessages,
        }).catch(() => {});
      }

      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err) {
      if (!res.writableEnded) {
        if (!controller.signal.aborted) {
          const message =
            err instanceof Error
              ? err.message
              : "Failed to stream Groq response.";
          res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        }
        res.end();
      }
    }
  });

  // 2. Intelligence AI — List & Ingest Documents (Cloudflare Embeddings + Neon pgvector + optional Private Blob)
  app.get("/api/documents", async (_req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({
        error:
          "Database configuration error: missing server environment variable DATABASE_URL.",
        service: "neon_postgres",
        missing: ["DATABASE_URL"],
        configurationRequired: true,
      });
      return;
    }
    try {
      const docs = await listStoredDocuments();
      res.json({ documents: docs });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post("/api/documents/ingest", async (req: Request, res: Response) => {
    const { name, mimeType, contentText, base64Data, sizeLabel } = req.body as {
      name?: string;
      mimeType?: string;
      contentText?: string;
      base64Data?: string;
      sizeLabel?: string;
    };

    if (!name?.trim()) {
      res.status(400).json({ error: "Document name is required." });
      return;
    }
    if (!contentText?.trim() && !base64Data) {
      res.status(400).json({ error: "Document content is required." });
      return;
    }

    const missingIngest = getMissingForGroup([
      "CLOUDFLARE_ACCOUNT_ID",
      "CLOUDFLARE_API_TOKEN",
      "CLOUDFLARE_EMBEDDING_MODEL",
      "DATABASE_URL",
    ]);
    if (missingIngest.length > 0) {
      res.status(503).json({
        error: `Document indexing configuration error: missing server environment variable(s) ${missingIngest.join(
          ", "
        )}.`,
        service: "document_ingest",
        missing: missingIngest,
        configurationRequired: true,
      });
      return;
    }

    try {
      const textToIndex = contentText?.trim() || "";
      const chunks = chunkText(textToIndex);

      if (chunks.length === 0) {
        res.status(400).json({
          error:
            "No extractable text found in document to generate embeddings.",
        });
        return;
      }

      let blobUrl: string | null = null;
      let blobPathname: string | null = null;

      if (isBlobStorageConfigured()) {
        const blobContent = base64Data
          ? Buffer.from(base64Data, "base64")
          : textToIndex;

        const blob = await uploadPrivateDocumentBlob({
          fileName: name.trim(),
          content: blobContent,
          contentType: mimeType || "text/plain",
        });
        blobUrl = blob.url;
        blobPathname = blob.pathname;
      }

      const embeddings = await embedTexts(chunks);
      const docId = `doc-${Date.now()}`;

      await insertDocumentWithChunks({
        id: docId,
        name: name.trim(),
        sizeLabel: sizeLabel || "1 KB",
        mimeType: mimeType || "text/plain",
        blobUrl,
        blobPathname,
        previewExcerpt: textToIndex.slice(0, 140).replace(/\s+/g, " ") + "...",
        chunks: chunks.map((content, idx) => ({
          content,
          embedding: embeddings[idx],
        })),
      });

      res.json({
        id: docId,
        name: name.trim(),
        chunkCount: chunks.length,
        blobPathname,
        embeddingModel: getEmbeddingModel(),
        dimensions: EMBEDDING_DIMENSIONS,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete("/api/documents/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    if (!id) {
      res.status(400).json({ error: "Document ID is required." });
      return;
    }
    try {
      const { blobUrl } = await deleteStoredDocument(id);
      if (blobUrl && isBlobStorageConfigured()) {
        await deleteDocumentBlob(blobUrl).catch(() => {});
      }
      res.json({ deleted: true, id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 3. Intelligence AI — Source-Grounded RAG Q&A (Cloudflare Embeddings + Neon pgvector + Groq LLM)
  app.post("/api/document/ask", async (req: Request, res: Response) => {
    const { question, documents } = req.body as {
      question?: string;
      documents?: Array<{
        id: string;
        name: string;
        contentText?: string;
        storedInPgVector?: boolean;
      }>;
    };

    if (!question?.trim()) {
      res.status(400).json({ error: "Please enter a question." });
      return;
    }
    if (!documents || documents.length === 0) {
      res
        .status(400)
        .json({ error: "Select at least one document to query." });
      return;
    }

    try {
      let retrievedContext = "";
      let retrievalMethod = "Full-document context";

      const pgDocIds = documents
        .filter((d) => d.storedInPgVector)
        .map((d) => d.id);

      if (pgDocIds.length > 0) {
        const [queryVector] = await embedTexts([question.trim()]);
        const matches = await searchSimilarChunks({
          queryEmbedding: queryVector,
          documentIds: pgDocIds,
          limit: 6,
        });
        if (matches.length > 0) {
          retrievalMethod = `Cloudflare ${getEmbeddingModel()} (${EMBEDDING_DIMENSIONS}d) + Neon pgvector`;
          retrievedContext = matches
            .map(
              (m) =>
                `[Source: ${m.documentName} | Chunk #${m.chunkIndex + 1} | Similarity: ${m.similarity.toFixed(
                  3
                )}]\n${m.content}`
            )
            .join("\n\n---\n\n");
        }
      }

      const localTextDocs = documents.filter(
        (d) => !d.storedInPgVector && d.contentText?.trim()
      );
      if (localTextDocs.length > 0) {
        const localBlock = localTextDocs
          .map((d) => `[Source: ${d.name}]\n${d.contentText}`)
          .join("\n\n---\n\n");
        retrievedContext = retrievedContext
          ? `${retrievedContext}\n\n---\n\n${localBlock}`
          : localBlock;
      }

      if (!retrievedContext.trim()) {
        res.status(400).json({
          error:
            "Selected documents have no extractable text context available to query.",
        });
        return;
      }

      const rawJson = await generateGroqText({
        jsonMode: true,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: `You are Intelligence AI, a source-grounded Document Intelligence analyst. Answer strictly using the provided document excerpts. Never fabricate information. Return strictly valid JSON matching this schema:
{
  "answer": "string",
  "confidence": "High | Medium | Partial | Not Found",
  "citations": [
    {
      "documentName": "string",
      "excerpt": "verbatim quote from source",
      "relevanceNote": "short note explaining support"
    }
  ],
  "followUpQuestions": ["string", "string"]
}`,
          },
          {
            role: "user",
            content: `SOURCES:\n${retrievedContext}\n\nQUESTION: ${question.trim()}`,
          },
        ],
      });

      const parsed = JSON.parse(rawJson || "{}") as Record<string, unknown>;
      res.json({
        ...parsed,
        retrievalMethod,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 4. Intelligence AI — Summarizer via Groq API
  app.post("/api/summarize", async (req: Request, res: Response) => {
    const { text, length, format, title } = req.body as {
      text?: string;
      length?: "concise" | "balanced" | "comprehensive";
      format?: "executive" | "bullets" | "action-items" | "outline";
      title?: string;
    };

    if (!text?.trim()) {
      res.status(400).json({ error: "Please provide content to summarize." });
      return;
    }

    const originalWordCount = text.trim().split(/\s+/).length;

    try {
      const rawJson = await generateGroqText({
        jsonMode: true,
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content: `You are Intelligence AI, an executive summarization engine. Produce faithful, crisp summaries. Return strictly valid JSON matching this schema:
{
  "title": "string",
  "executiveSummary": "string",
  "keyTakeaways": ["string"],
  "actionItems": ["string"]
}`,
          },
          {
            role: "user",
            content: `Target Length: ${length || "balanced"}\nOutput Focus: ${
              format || "executive"
            }\nOptional Title: ${
              title || "Generate concise title"
            }\n\nCONTENT:\n${text.trim()}`,
          },
        ],
      });

      const parsed = JSON.parse(rawJson || "{}") as {
        title?: string;
        executiveSummary?: string;
        keyTakeaways?: string[];
        actionItems?: string[];
      };

      const summaryWords = `${parsed.executiveSummary || ""} ${(
        parsed.keyTakeaways || []
      ).join(" ")}`
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;

      res.json({
        ...parsed,
        originalWordCount,
        summaryWordCount: summaryWords,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 5. Intelligence AI — Content Analysis via Groq API
  app.post("/api/analyze", async (req: Request, res: Response) => {
    const { text, focus } = req.body as {
      text?: string;
      focus?: string;
    };

    if (!text?.trim()) {
      res.status(400).json({ error: "Please provide text to analyze." });
      return;
    }

    try {
      const rawJson = await generateGroqText({
        jsonMode: true,
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content: `You are a senior intelligence and communications analyst. Extract themes, entities, sentiment, and actionable recommendations. Return strictly valid JSON matching this schema:
{
  "overview": "string",
  "sentimentLabel": "Constructive | Positive | Neutral | Mixed | Critical",
  "sentimentRationale": "string",
  "readingAudience": "string",
  "themes": [{ "name": "string", "evidence": "string" }],
  "entities": [{ "name": "string", "category": "string" }],
  "recommendations": ["string"]
}`,
          },
          {
            role: "user",
            content: `Analysis Focus: ${
              focus || "Comprehensive Insights"
            }\n\nCONTENT:\n${text.trim()}`,
          },
        ],
      });

      const parsed = JSON.parse(rawJson || "{}") as Record<string, unknown>;
      res.json(parsed);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // 6. Prompt Engineering Studio via Groq API (Zero-shot, Few-shot, Structured Prompting)
  app.post("/api/prompt/run", async (req: Request, res: Response) => {
    const {
      systemInstruction,
      userPrompt,
      fewShotExamples,
      outputFormat,
      thinkingLevel,
    } = req.body as {
      systemInstruction?: string;
      userPrompt?: string;
      fewShotExamples?: Array<{ input: string; output: string }>;
      outputFormat?: "markdown" | "json" | "plain";
      thinkingLevel?: string;
    };

    if (!userPrompt?.trim()) {
      res.status(400).json({ error: "User prompt cannot be empty." });
      return;
    }

    const startTime = Date.now();
    try {
      const messages: Array<{
        role: "system" | "user" | "assistant";
        content: string;
      }> = [];

      if (systemInstruction?.trim()) {
        messages.push({
          role: "system",
          content: systemInstruction.trim(),
        });
      }

      if (fewShotExamples && fewShotExamples.length > 0) {
        for (const ex of fewShotExamples) {
          if (ex.input.trim() && ex.output.trim()) {
            messages.push({ role: "user", content: ex.input.trim() });
            messages.push({ role: "assistant", content: ex.output.trim() });
          }
        }
      }

      messages.push({
        role: "user",
        content: userPrompt.trim(),
      });

      const temperature =
        thinkingLevel === "LOW" ? 0.2 : thinkingLevel === "HIGH" ? 0.6 : 0.4;

      const output = await generateGroqText({
        messages,
        temperature,
        jsonMode: outputFormat === "json",
      });

      res.json({
        output,
        latencyMs: Date.now() - startTime,
        model: getGroqModel(),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Intelligence AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
