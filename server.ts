import "dotenv/config";
import crypto from "crypto";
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
  clearNotifications,
  createNotification,
  createWorkspaceUser,
  deleteConversationById,
  deleteStoredDocument,
  findWorkspaceUserByEmail,
  getWorkspaceInsights,
  insertDocumentWithChunks,
  insertSummary,
  isDatabaseConfigured,
  isUsingInMemoryFallback,
  listConversationsWithMessages,
  listNotifications,
  listStoredDocuments,
  listSummaries,
  markAllNotificationsRead,
  markNotificationRead,
  searchSimilarChunks,
  updateWorkspaceUserName,
  upsertConversationMessages,
} from "./server/services/database.ts";
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAuth,
  signSessionToken,
  verifyPassword,
} from "./server/services/auth.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

const MAX_PROMPT_CHARS = 32_000;
const MAX_TEXT_CHARS = 250_000;
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_MESSAGES_COUNT = 60;

const ALLOWED_TEXT_EXTS = new Set([
  "txt",
  "md",
  "csv",
  "json",
  "log",
  "yaml",
  "yml",
  "xml",
  "html",
  "ts",
  "tsx",
  "js",
]);

function sanitizeErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error ? err.message : "An unexpected server error occurred.";
  return raw
    .replace(/postgres(ql)?:\/\/[^\s]+/gi, "[redacted-db-url]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/(gsk_|cf_|vercel_blob_)[A-Za-z0-9_-]+/gi, "[redacted-credential]")
    .slice(0, 300);
}

function handleRouteError(res: Response, err: unknown, routeTag: string) {
  if (err instanceof ServiceConfigurationError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: "SERVICE_NOT_CONFIGURED",
      service: err.serviceName,
      missing: err.missingVars,
      configurationRequired: true,
    });
    return;
  }

  const safeMsg = sanitizeErrorMessage(err);
  console.error(`[api:${routeTag}] Request failed: ${safeMsg}`);
  res.status(500).json({
    error: safeMsg,
    code: "INTERNAL_ERROR",
  });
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
      engine: isUsingInMemoryFallback()
        ? "In-Memory Fallback (External PostgreSQL unavailable)"
        : "Neon PostgreSQL + pgvector",
      inMemoryFallback: isUsingInMemoryFallback(),
    },
    blobStorage: {
      configured: isBlobStorageConfigured(),
      provider: "Private Vercel Blob",
    },
  };
}

function deriveNameFromEmail(email: string): string {
  const localPart = email.split("@")[0] || "member";
  const words = localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return words.length > 0 ? words.join(" ") : "Workspace Member";
}

function isAllowedUploadType(fileName: string, mimeType?: string): boolean {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  const mime = (mimeType || "").toLowerCase();
  const mimeAllowed =
    !mime ||
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime === "application/octet-stream";
  return ALLOWED_TEXT_EXTS.has(ext) || (mime.startsWith("text/") && mimeAllowed);
}

async function startServer() {
  logStartupEnvValidation();

  const app = express();
  app.use(express.json({ limit: "4mb" }));

  // Public Integration & Health Status (never exposes secret values)
  app.get("/api/health", (_req: Request, res: Response) => {
    const status = getIntegrationStatus();
    res.status(200).json({
      ok: true,
      configured: status.valid,
      missing: status.missing,
      integrations: status,
    });
  });

  app.get("/api/status", (_req: Request, res: Response) => {
    res.json(getIntegrationStatus());
  });

  // =========================================================================
  // Authentication & Session Endpoints (scrypt passwords + signed Bearer JWT)
  // =========================================================================

  app.post("/api/auth/guest", (_req: Request, res: Response) => {
    const guestId = `guest-${crypto.randomUUID()}`;
    const guestEmail = `${guestId}@workspace.local`;
    const guestName = "Workspace Guest";
    const { token, expiresAt } = signSessionToken({
      userId: guestId,
      email: guestEmail,
      name: guestName,
      isGuest: true,
    });

    res.json({
      token,
      expiresAt,
      user: {
        id: guestId,
        email: guestEmail,
        name: guestName,
        isGuest: true,
      },
    });
  });

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    const { email, password, name } = req.body as {
      email?: string;
      password?: string;
      name?: string;
    };

    const normalizedEmail = (email || "").trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({
        error: "Please enter a valid work email address.",
        code: "INVALID_EMAIL",
      });
      return;
    }

    if (!password || password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: "Password must be between 8 and 128 characters.",
        code: "INVALID_PASSWORD",
      });
      return;
    }

    try {
      const existing = await findWorkspaceUserByEmail(normalizedEmail);
      if (existing) {
        res.status(409).json({
          error: "An account with this email already exists. Please sign in instead.",
          code: "EMAIL_EXISTS",
        });
        return;
      }

      const displayName = (name || "").trim() || deriveNameFromEmail(normalizedEmail);
      const { hash, salt } = hashPassword(password);
      const userId = `usr-${crypto.randomUUID()}`;

      await createWorkspaceUser({
        id: userId,
        email: normalizedEmail,
        name: displayName,
        passwordHash: hash,
        salt,
      });

      const { token, expiresAt } = signSessionToken({
        userId,
        email: normalizedEmail,
        name: displayName,
        isGuest: false,
      });

      res.status(201).json({
        token,
        expiresAt,
        user: {
          id: userId,
          email: normalizedEmail,
          name: displayName,
          isGuest: false,
        },
      });
    } catch (err) {
      handleRouteError(res, err, "auth/register");
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    const { email, password } = req.body as {
      email?: string;
      password?: string;
    };

    const normalizedEmail = (email || "").trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({
        error: "Please enter a valid work email address.",
        code: "INVALID_EMAIL",
      });
      return;
    }
    if (!password) {
      res.status(400).json({
        error: "Password is required.",
        code: "MISSING_PASSWORD",
      });
      return;
    }

    try {
      const user = await findWorkspaceUserByEmail(normalizedEmail);
      if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
        res.status(401).json({
          error: "Invalid email or password.",
          code: "INVALID_CREDENTIALS",
        });
        return;
      }

      const { token, expiresAt } = signSessionToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        isGuest: false,
      });

      res.json({
        token,
        expiresAt,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isGuest: false,
        },
      });
    } catch (err) {
      handleRouteError(res, err, "auth/login");
    }
  });

  app.get("/api/auth/me", requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.auth });
  });

  app.patch(
    "/api/auth/profile",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const auth = req.auth!;
      const { name } = req.body as { name?: string };
      const trimmed = (name || "").trim().slice(0, 80);
      if (!trimmed) {
        res.status(400).json({ error: "Display name cannot be empty." });
        return;
      }

      try {
        if (!auth.isGuest) {
          await updateWorkspaceUserName(auth.userId, trimmed);
        }
        const { token, expiresAt } = signSessionToken({
          userId: auth.userId,
          email: auth.email,
          name: trimmed,
          isGuest: auth.isGuest,
        });
        res.json({
          token,
          expiresAt,
          user: {
            id: auth.userId,
            email: auth.email,
            name: trimmed,
            isGuest: auth.isGuest,
          },
        });
      } catch (err) {
        handleRouteError(res, err, "auth/profile");
      }
    }
  );

  // =========================================================================
  // Protected Workspace Data & Insights Routes (Strictly scoped by ownerId)
  // =========================================================================

  app.get(
    "/api/insights",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const insights = await getWorkspaceInsights(req.auth!.userId);
        res.json({ insights });
      } catch (err) {
        handleRouteError(res, err, "insights");
      }
    }
  );

  app.get(
    "/api/notifications",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const notifications = await listNotifications(req.auth!.userId);
        res.json({ notifications });
      } catch (err) {
        handleRouteError(res, err, "notifications:list");
      }
    }
  );

  app.post(
    "/api/notifications",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const { id, title, subtitle, type, targetSection, targetId } = req.body as {
        id?: string;
        title?: string;
        subtitle?: string;
        type?: "success" | "indigo" | "error";
        targetSection?: string;
        targetId?: string;
      };
      if (!title?.trim()) {
        res.status(400).json({ error: "Notification title is required." });
        return;
      }
      try {
        const created = await createNotification({
          id: id || `notif-${Date.now()}`,
          ownerId: req.auth!.userId,
          title: title.trim().slice(0, 140),
          subtitle: (subtitle || "").trim().slice(0, 240),
          type: type === "success" || type === "error" ? type : "indigo",
          read: false,
          targetSection: targetSection || null,
          targetId: targetId || null,
        });
        res.status(201).json({ notification: created });
      } catch (err) {
        handleRouteError(res, err, "notifications:create");
      }
    }
  );

  app.patch(
    "/api/notifications/:id/read",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || "");
      if (!id) {
        res.status(400).json({ error: "Notification ID is required." });
        return;
      }
      try {
        const updated = await markNotificationRead(id, req.auth!.userId);
        if (!updated) {
          res.status(404).json({
            error: "Notification not found for this account.",
            code: "NOT_FOUND",
          });
          return;
        }
        res.json({ updated: true, id });
      } catch (err) {
        handleRouteError(res, err, "notifications:read");
      }
    }
  );

  app.post(
    "/api/notifications/read-all",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await markAllNotificationsRead(req.auth!.userId);
        res.json({ updated: true });
      } catch (err) {
        handleRouteError(res, err, "notifications:read-all");
      }
    }
  );

  app.delete(
    "/api/notifications",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await clearNotifications(req.auth!.userId);
        res.json({ cleared: true });
      } catch (err) {
        handleRouteError(res, err, "notifications:clear");
      }
    }
  );

  app.get(
    "/api/summaries",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const summaries = await listSummaries(req.auth!.userId);
        res.json({ summaries });
      } catch (err) {
        handleRouteError(res, err, "summaries:list");
      }
    }
  );

  // 1. Intelligence AI — Conversation Persistence & Streaming Chat via Groq API
  app.get(
    "/api/conversations",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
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
        const conversations = await listConversationsWithMessages(
          req.auth!.userId
        );
        res.json({ conversations });
      } catch (err) {
        handleRouteError(res, err, "conversations:list");
      }
    }
  );

  app.delete(
    "/api/conversations/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || "");
      if (!id) {
        res.status(400).json({ error: "Conversation ID is required." });
        return;
      }
      try {
        const deleted = await deleteConversationById(id, req.auth!.userId);
        if (!deleted) {
          res.status(404).json({
            error: "Conversation not found for this account.",
            code: "NOT_FOUND",
          });
          return;
        }
        res.json({ deleted: true, id });
      } catch (err) {
        handleRouteError(res, err, "conversations:delete");
      }
    }
  );

  app.post(
    "/api/chat/stream",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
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
      if (messages.length > MAX_MESSAGES_COUNT) {
        res.status(400).json({
          error: `Conversation window exceeds ${MAX_MESSAGES_COUNT} messages. Start a new conversation to continue.`,
        });
        return;
      }
      for (const m of messages) {
        if (typeof m.text !== "string" || m.text.length > MAX_PROMPT_CHARS) {
          res.status(400).json({
            error: `Each message must be a string under ${MAX_PROMPT_CHARS.toLocaleString()} characters.`,
          });
          return;
        }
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
            systemInstruction?.trim().slice(0, 4000) ||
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
              id:
                assistantMessageId || `${conversationId}-msg-${Date.now()}-a`,
              role: "model",
              content: assistantText,
              position: messages.length,
            },
          ];

          await upsertConversationMessages({
            conversationId,
            ownerId: req.auth!.userId,
            title: (title || "Conversation").slice(0, 120),
            systemInstruction: systemInstruction?.slice(0, 4000),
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
            const safeMsg = sanitizeErrorMessage(err);
            res.write(`data: ${JSON.stringify({ error: safeMsg })}\n\n`);
          }
          res.end();
        }
      }
    }
  );

  // 2. Intelligence AI — List & Ingest Documents
  app.get(
    "/api/documents",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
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
        const docs = await listStoredDocuments(req.auth!.userId);
        res.json({ documents: docs });
      } catch (err) {
        handleRouteError(res, err, "documents:list");
      }
    }
  );

  app.post(
    "/api/documents/ingest",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const { name, mimeType, contentText, base64Data, sizeLabel } =
        req.body as {
          name?: string;
          mimeType?: string;
          contentText?: string;
          base64Data?: string;
          sizeLabel?: string;
        };

      const trimmedName = name?.trim() || "";
      if (!trimmedName || trimmedName.length > 180) {
        res.status(400).json({
          error: "Document name is required and must be under 180 characters.",
        });
        return;
      }

      if (!isAllowedUploadType(trimmedName, mimeType)) {
        res.status(400).json({
          error:
            "Unsupported file format. Only UTF-8 text documents (.txt, .md, .csv, .json, .log, .yaml, .xml, .html) are supported.",
          code: "UNSUPPORTED_FILE_TYPE",
        });
        return;
      }

      const textToIndex = contentText?.trim() || "";
      if (!textToIndex && !base64Data) {
        res.status(400).json({ error: "Document content cannot be empty." });
        return;
      }

      const byteLength = Buffer.byteLength(textToIndex, "utf8");
      if (byteLength > MAX_FILE_BYTES || textToIndex.length > MAX_TEXT_CHARS) {
        res.status(413).json({
          error: `Document exceeds the 2 MB / ${MAX_TEXT_CHARS.toLocaleString()} character limit.`,
          code: "FILE_TOO_LARGE",
        });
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
            fileName: trimmedName,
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
          ownerId: req.auth!.userId,
          name: trimmedName,
          sizeLabel:
            sizeLabel || `${Math.max(1, Math.round(byteLength / 1024))} KB`,
          mimeType: mimeType || "text/plain",
          blobUrl,
          blobPathname,
          previewExcerpt:
            textToIndex.slice(0, 140).replace(/\s+/g, " ") + "...",
          chunks: chunks.map((content, idx) => ({
            content,
            embedding: embeddings[idx],
          })),
        });

        await createNotification({
          id: `notif-${Date.now()}`,
          ownerId: req.auth!.userId,
          title: `${trimmedName} indexed`,
          subtitle: `${chunks.length} chunks embedded via ${getEmbeddingModel()}`,
          type: "success",
          read: false,
          targetSection: "document-intelligence",
          targetId: docId,
        }).catch(() => {});

        res.json({
          id: docId,
          name: trimmedName,
          chunkCount: chunks.length,
          blobPathname,
          embeddingModel: getEmbeddingModel(),
          dimensions: EMBEDDING_DIMENSIONS,
        });
      } catch (err) {
        await createNotification({
          id: `notif-err-${Date.now()}`,
          ownerId: req.auth!.userId,
          title: `Failed to index ${trimmedName}`,
          subtitle: sanitizeErrorMessage(err),
          type: "error",
          read: false,
          targetSection: "document-intelligence",
          targetId: null,
        }).catch(() => {});
        handleRouteError(res, err, "documents:ingest");
      }
    }
  );

  app.delete(
    "/api/documents/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || "");
      if (!id) {
        res.status(400).json({ error: "Document ID is required." });
        return;
      }
      try {
        const { deleted, blobUrl } = await deleteStoredDocument(
          id,
          req.auth!.userId
        );
        if (!deleted) {
          res.status(404).json({
            error: "Document not found for this account.",
            code: "NOT_FOUND",
          });
          return;
        }
        if (blobUrl && isBlobStorageConfigured()) {
          await deleteDocumentBlob(blobUrl).catch(() => {});
        }
        res.json({ deleted: true, id });
      } catch (err) {
        handleRouteError(res, err, "documents:delete");
      }
    }
  );

  // 3. Intelligence AI — Source-Grounded RAG Q&A
  app.post(
    "/api/document/ask",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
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
      if (question.length > MAX_PROMPT_CHARS) {
        res.status(400).json({
          error: `Question must be under ${MAX_PROMPT_CHARS.toLocaleString()} characters.`,
        });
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
            ownerId: req.auth!.userId,
            queryEmbedding: queryVector,
            documentIds: pgDocIds,
            limit: 6,
          });
          if (matches.length > 0) {
            retrievalMethod = `Cloudflare ${getEmbeddingModel()} (${EMBEDDING_DIMENSIONS}d) + pgvector`;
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
            .map(
              (d) =>
                `[Source: ${d.name}]\n${d.contentText!.slice(0, 60_000)}`
            )
            .join("\n\n---\n\n");
          retrievedContext = retrievedContext
            ? `${retrievedContext}\n\n---\n\n${localBlock}`
            : localBlock;
        }

        if (!retrievedContext.trim()) {
          res.status(400).json({
            error:
              "No matching excerpts found for your selected documents in this workspace.",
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
        handleRouteError(res, err, "document:ask");
      }
    }
  );

  // 4. Intelligence AI — Summarizer via Groq API (with persistence & notification)
  app.post(
    "/api/summarize",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const { text, length, format, title } = req.body as {
        text?: string;
        length?: "concise" | "balanced" | "comprehensive";
        format?: "executive" | "bullets" | "action-items" | "outline";
        title?: string;
      };

      const trimmed = text?.trim() || "";
      if (!trimmed) {
        res.status(400).json({ error: "Please provide content to summarize." });
        return;
      }
      if (trimmed.length > MAX_TEXT_CHARS) {
        res.status(413).json({
          error: `Content exceeds maximum length of ${MAX_TEXT_CHARS.toLocaleString()} characters.`,
        });
        return;
      }

      const originalWordCount = trimmed.split(/\s+/).length;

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
              }\n\nCONTENT:\n${trimmed}`,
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

        const summaryId = `sum-${Date.now()}`;
        const summaryTitle = parsed.title || "Generated Summary";
        const lengthMode = length || "balanced";

        if (isDatabaseConfigured()) {
          await insertSummary({
            id: summaryId,
            ownerId: req.auth!.userId,
            title: summaryTitle,
            sourcePreview: trimmed.slice(0, 120),
            executiveSummary: parsed.executiveSummary || "",
            keyTakeaways: parsed.keyTakeaways || [],
            actionItems: parsed.actionItems || [],
            originalWordCount,
            summaryWordCount: summaryWords,
            lengthMode,
          }).catch(() => {});

          await createNotification({
            id: `notif-${Date.now()}`,
            ownerId: req.auth!.userId,
            title: "Summary generated",
            subtitle: `${summaryTitle} · ${summaryWords} words`,
            type: "indigo",
            read: false,
            targetSection: "ai-summarizer",
            targetId: summaryId,
          }).catch(() => {});
        }

        res.json({
          id: summaryId,
          ...parsed,
          originalWordCount,
          summaryWordCount: summaryWords,
        });
      } catch (err) {
        handleRouteError(res, err, "summarize");
      }
    }
  );

  // 5. Intelligence AI — Content Analysis via Groq API
  app.post(
    "/api/analyze",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const { text, focus } = req.body as {
        text?: string;
        focus?: string;
      };

      const trimmed = text?.trim() || "";
      if (!trimmed) {
        res.status(400).json({ error: "Please provide text to analyze." });
        return;
      }
      if (trimmed.length > MAX_TEXT_CHARS) {
        res.status(413).json({
          error: `Text exceeds maximum length of ${MAX_TEXT_CHARS.toLocaleString()} characters.`,
        });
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
              }\n\nCONTENT:\n${trimmed}`,
            },
          ],
        });

        const parsed = JSON.parse(rawJson || "{}") as Record<string, unknown>;
        res.json(parsed);
      } catch (err) {
        handleRouteError(res, err, "analyze");
      }
    }
  );

  // 6. Prompt Engineering Studio via Groq API
  app.post(
    "/api/prompt/run",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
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

      const trimmedPrompt = userPrompt?.trim() || "";
      if (!trimmedPrompt) {
        res.status(400).json({ error: "User prompt cannot be empty." });
        return;
      }
      if (trimmedPrompt.length > MAX_PROMPT_CHARS) {
        res.status(413).json({
          error: `Prompt exceeds maximum length of ${MAX_PROMPT_CHARS.toLocaleString()} characters.`,
        });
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
            content: systemInstruction.trim().slice(0, 6000),
          });
        }

        if (fewShotExamples && fewShotExamples.length > 0) {
          for (const ex of fewShotExamples.slice(0, 12)) {
            if (ex.input.trim() && ex.output.trim()) {
              messages.push({
                role: "user",
                content: ex.input.trim().slice(0, 4000),
              });
              messages.push({
                role: "assistant",
                content: ex.output.trim().slice(0, 4000),
              });
            }
          }
        }

        messages.push({
          role: "user",
          content: trimmedPrompt,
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
        handleRouteError(res, err, "prompt:run");
      }
    }
  );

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
