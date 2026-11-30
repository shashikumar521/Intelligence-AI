import "dotenv/config";
import crypto from "crypto";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import {
  getMissingForGroup,
  validateRequiredEnv,
} from "./config/env.ts";
import {
  generateGroqText,
  getGroqModel,
  isGroqConfigured,
  ServiceConfigurationError,
  streamGroqChat,
} from "./services/groq.ts";
import {
  EMBEDDING_DIMENSIONS,
  embedTexts,
  getEmbeddingModel,
  isEmbeddingsConfigured,
} from "./services/embeddings.ts";
import {
  deleteDocumentBlob,
  isBlobStorageConfigured,
  uploadPrivateDocumentBlob,
} from "./services/blobStorage.ts";
import {
  chunkExtractedPages,
  DocumentParseError,
  MAX_UPLOAD_BYTES,
  parseUploadedDocument,
  splitStoredTextIntoPages,
} from "./services/documentParser.ts";
import {
  checkDatabaseConnection,
  clearNotifications,
  createNotification,
  createWorkspaceUser,
  deleteAnalysisById,
  deleteConversationById,
  deletePromptTemplateById,
  deleteStoredDocument,
  deleteSummaryById,
  findWorkspaceUserByEmail,
  findWorkspaceUserById,
  getDocumentChunkStatus,
  getStoredDocumentForOwner,
  getWorkspaceInsights,
  insertAnalysis,
  insertDocumentWithChunks,
  insertSummary,
  isDatabaseConfigured,
  isUsingInMemoryFallback,
  listAnalyses,
  listConversationsWithMessages,
  listNotifications,
  listPromptTemplates,
  listStoredDocuments,
  listSummaries,
  markAllNotificationsRead,
  markNotificationRead,
  replaceDocumentChunks,
  searchSimilarChunks,
  searchWorkspace,
  updateWorkspaceUserProfile,
  upsertConversationMessages,
  upsertPromptTemplate,
} from "./services/database.ts";
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  extractCookieToken,
  hashPassword,
  requireAuth,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from "./services/auth.ts";

const MAX_PROMPT_CHARS = 32_000;
const MAX_TEXT_CHARS = 250_000;
const MAX_MESSAGES_COUNT = 60;
const MIN_RAG_SIMILARITY = 0.22;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

function formatBytesLabel(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
}

function sanitizeErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error ? err.message : "An unexpected server error occurred.";
  return raw
    .replace(/postgres(ql)?:\/\/[^\s]+/gi, "[redacted-db-url]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/(gsk_|cf_|vercel_blob_)[A-Za-z0-9_-]+/gi, "[redacted-credential]")
    .slice(0, 350);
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

  if (err instanceof DocumentParseError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
    return;
  }

  // Handle PostgreSQL unique violation cleanly
  if (err && typeof err === "object" && (err as { code?: string }).code === "23505") {
    res.status(409).json({
      error: "A record with this identifier already exists.",
      code: "DUPLICATE_RECORD",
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

export function getIntegrationStatus() {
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
        ? "In-Memory Fallback (Non-production)"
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

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Strip markdown JSON fences if the model wrapped its output
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

const RAG_STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "have", "has", "had", "what", "when", "where", "which", "who", "whom", "whose",
  "why", "how", "about", "into", "through", "during", "before", "after", "above",
  "below", "between", "does", "did", "can", "could", "should", "would", "will",
  "there", "their", "they", "them", "these", "those", "your", "you", "our",
  "document", "documents", "file", "files", "page", "pages", "pdf", "text",
  "explain", "describe", "tell", "give", "list", "show", "find", "state",
]);

function extractQueryKeywords(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !RAG_STOP_WORDS.has(t));
  return Array.from(new Set(tokens));
}

function countKeywordHits(text: string, keywords: string[]): number {
  if (keywords.length === 0) return 0;
  const lower = text.toLowerCase();
  let hits = 0;
  for (const kw of keywords) {
    if (lower.includes(kw)) hits += 1;
  }
  return hits;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeCitationDocName(name: string): string {
  return name
    .trim()
    .replace(/\s*\(page\s+\d+\)\s*$/i, "")
    .trim()
    .toLowerCase();
}

function selectSessionDocumentChunks(params: {
  documents: Array<{
    name: string;
    fileType?: string;
    contentText: string;
  }>;
  question: string;
  maxChunks?: number;
}): Array<{
  documentName: string;
  pageNumber: number | null;
  chunkIndex: number;
  content: string;
  score: number;
}> {
  const maxChunks = params.maxChunks ?? 10;
  const keywords = extractQueryKeywords(params.question);
  const allChunks: Array<{
    documentName: string;
    pageNumber: number | null;
    chunkIndex: number;
    content: string;
    score: number;
  }> = [];

  for (const doc of params.documents) {
    const inferredType =
      doc.fileType ||
      (doc.name.toLowerCase().endsWith(".pdf") || /^\[Page \d+\]/m.test(doc.contentText)
        ? "pdf"
        : "text");
    const pages = splitStoredTextIntoPages(doc.contentText, inferredType);
    const chunks = chunkExtractedPages(pages);
    chunks.forEach((chunk, idx) => {
      const hits = countKeywordHits(chunk.content, keywords);
      allChunks.push({
        documentName: doc.name,
        pageNumber: chunk.pageNumber,
        chunkIndex: idx,
        content: chunk.content,
        score: hits,
      });
    });
  }

  if (allChunks.length <= maxChunks) {
    return allChunks;
  }

  // Prefer chunks with keyword hits, preserving document/page diversity
  const scored = [...allChunks].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.chunkIndex - b.chunkIndex;
  });

  if (scored[0] && scored[0].score > 0) {
    return scored.slice(0, maxChunks);
  }

  // Broad queries (e.g. "summarize key findings"): sample evenly across all chunks/pages
  const picked: typeof allChunks = [];
  const step = allChunks.length / maxChunks;
  for (let i = 0; i < maxChunks; i++) {
    const idx = Math.min(allChunks.length - 1, Math.floor(i * step));
    picked.push(allChunks[idx]);
  }
  return picked;
}

function runSingleFileUpload(req: Request, res: Response): Promise<Express.Multer.File | undefined> {
  return new Promise((resolve, reject) => {
    const contentType = (req.headers["content-type"] || "").toLowerCase();
    if (!contentType.includes("multipart/form-data")) {
      resolve(undefined);
      return;
    }
    upload.single("file")(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === "LIMIT_FILE_SIZE") {
            reject(
              new DocumentParseError(
                `File exceeds the ${Math.round(
                  MAX_UPLOAD_BYTES / (1024 * 1024)
                )} MB upload limit.`,
                "FILE_TOO_LARGE",
                413
              )
            );
            return;
          }
          reject(new DocumentParseError(err.message, "UPLOAD_ERROR", 400));
          return;
        }
        reject(err);
        return;
      }
      resolve(req.file);
    });
  });
}

export function createApiApp(): express.Express {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "6mb" }));

  // =========================================================================
  // Public Integration & Health Status (never exposes secret values)
  // =========================================================================

  app.get("/api/health", async (req: Request, res: Response) => {
    const status = getIntegrationStatus();
    const checkDb = req.query.deep === "true";
    const dbCheck = checkDb ? await checkDatabaseConnection() : undefined;
    res.status(200).json({
      ok: true,
      configured: status.valid,
      missing: status.missing,
      integrations: status,
      ...(dbCheck ? { databaseConnectivity: dbCheck } : {}),
    });
  });

  app.get("/api/status", (_req: Request, res: Response) => {
    res.json(getIntegrationStatus());
  });

  // =========================================================================
  // Authentication & Session Endpoints (scrypt + Bearer + HttpOnly cookie)
  // =========================================================================

  app.get("/api/auth/session", async (req: Request, res: Response) => {
    const cookieToken = extractCookieToken(req);
    if (!cookieToken) {
      res.json({ authenticated: false });
      return;
    }

    const session = verifySessionToken(cookieToken);
    if (!session) {
      clearSessionCookie(req, res);
      res.json({ authenticated: false });
      return;
    }

    let defaultModule = "overview";
    let defaultThinking = "MEDIUM";
    let name = session.name;

    if (!session.isGuest && isDatabaseConfigured()) {
      try {
        const dbUser = await findWorkspaceUserById(session.userId);
        if (dbUser) {
          name = dbUser.name;
          defaultModule = dbUser.defaultModule;
          defaultThinking = dbUser.defaultThinking;
        }
      } catch {
        // Keep session token values if DB lookup is temporarily unavailable
      }
    }

    const { token, expiresAt } = signSessionToken({
      userId: session.userId,
      email: session.email,
      name,
      isGuest: session.isGuest,
    });
    setSessionCookie(req, res, token);

    res.json({
      authenticated: true,
      token,
      expiresAt,
      user: {
        id: session.userId,
        email: session.email,
        name,
        isGuest: session.isGuest,
        defaultModule,
        defaultThinking,
      },
    });
  });

  app.post("/api/auth/guest", (req: Request, res: Response) => {
    // Reuse existing valid guest cookie if present so guest work survives page refresh
    const existingCookie = extractCookieToken(req);
    if (existingCookie) {
      const existing = verifySessionToken(existingCookie);
      if (existing && existing.isGuest) {
        const { token, expiresAt } = signSessionToken({
          userId: existing.userId,
          email: existing.email,
          name: existing.name,
          isGuest: true,
        });
        setSessionCookie(req, res, token);
        res.json({
          token,
          expiresAt,
          user: {
            id: existing.userId,
            email: existing.email,
            name: existing.name,
            isGuest: true,
          },
        });
        return;
      }
    }

    const guestId = `guest-${crypto.randomUUID()}`;
    const guestEmail = `${guestId}@workspace.local`;
    const guestName = "Workspace Guest";
    const { token, expiresAt } = signSessionToken({
      userId: guestId,
      email: guestEmail,
      name: guestName,
      isGuest: true,
    });

    setSessionCookie(req, res, token);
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
          error:
            "An account with this email already exists. Please sign in instead.",
          code: "EMAIL_EXISTS",
        });
        return;
      }

      const displayName =
        (name || "").trim().slice(0, 80) || deriveNameFromEmail(normalizedEmail);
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

      setSessionCookie(req, res, token);
      res.status(201).json({
        token,
        expiresAt,
        user: {
          id: userId,
          email: normalizedEmail,
          name: displayName,
          isGuest: false,
          defaultModule: "overview",
          defaultThinking: "MEDIUM",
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

      setSessionCookie(req, res, token);
      res.json({
        token,
        expiresAt,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isGuest: false,
          defaultModule: user.defaultModule,
          defaultThinking: user.defaultThinking,
        },
      });
    } catch (err) {
      handleRouteError(res, err, "auth/login");
    }
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ signedOut: true });
  });

  app.get("/api/auth/me", requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.auth });
  });

  app.patch(
    "/api/auth/profile",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const auth = req.auth!;
      const { name, defaultModule, defaultThinking } = req.body as {
        name?: string;
        defaultModule?: string;
        defaultThinking?: string;
      };
      const trimmed = (name || "").trim().slice(0, 80);
      if (!trimmed) {
        res.status(400).json({ error: "Display name cannot be empty." });
        return;
      }

      try {
        if (!auth.isGuest && isDatabaseConfigured()) {
          await updateWorkspaceUserProfile({
            userId: auth.userId,
            name: trimmed,
            defaultModule,
            defaultThinking,
          });
        }
        const { token, expiresAt } = signSessionToken({
          userId: auth.userId,
          email: auth.email,
          name: trimmed,
          isGuest: auth.isGuest,
        });
        setSessionCookie(req, res, token);
        res.json({
          token,
          expiresAt,
          user: {
            id: auth.userId,
            email: auth.email,
            name: trimmed,
            isGuest: auth.isGuest,
            defaultModule: defaultModule || "overview",
            defaultThinking: defaultThinking || "MEDIUM",
          },
        });
      } catch (err) {
        handleRouteError(res, err, "auth/profile");
      }
    }
  );

  // =========================================================================
  // Protected Workspace Insights, Search & Notifications (Owner-Scoped)
  // =========================================================================

  app.get(
    "/api/insights",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.json({
          insights: {
            totalConversations: 0,
            totalMessages: 0,
            totalDocuments: 0,
            totalChunks: 0,
            totalSummaries: 0,
            analysesCount: 0,
            recentDocuments: [],
            recentConversations: [],
          },
        });
        return;
      }
      try {
        const insights = await getWorkspaceInsights(req.auth!.userId);
        res.json({ insights });
      } catch (err) {
        handleRouteError(res, err, "insights");
      }
    }
  );

  app.get(
    "/api/search",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const q = String(req.query.q || "").trim();
      if (!q || !isDatabaseConfigured()) {
        res.json({ results: [] });
        return;
      }
      try {
        const results = await searchWorkspace(req.auth!.userId, q);
        res.json({ results });
      } catch (err) {
        handleRouteError(res, err, "search");
      }
    }
  );

  app.get(
    "/api/notifications",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.json({ notifications: [] });
        return;
      }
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
      if (!isDatabaseConfigured()) {
        res.status(201).json({
          notification: {
            id: id || `notif-${Date.now()}`,
            ownerId: req.auth!.userId,
            title: title.trim().slice(0, 140),
            subtitle: (subtitle || "").trim().slice(0, 240),
            type: type === "success" || type === "error" ? type : "indigo",
            read: false,
            targetSection: targetSection || null,
            targetId: targetId || null,
            createdAt: new Date().toISOString(),
          },
        });
        return;
      }
      try {
        const created = await createNotification({
          id: id || `notif-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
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
      if (!isDatabaseConfigured()) {
        res.json({ updated: true, id });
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
      if (!isDatabaseConfigured()) {
        res.json({ updated: true });
        return;
      }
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
      if (!isDatabaseConfigured()) {
        res.json({ cleared: true });
        return;
      }
      try {
        await clearNotifications(req.auth!.userId);
        res.json({ cleared: true });
      } catch (err) {
        handleRouteError(res, err, "notifications:clear");
      }
    }
  );

  // =========================================================================
  // 1. AI Chat — Conversation Persistence & Real-Time SSE Streaming via Groq
  // =========================================================================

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
      if (!isDatabaseConfigured()) {
        res.json({ deleted: true, id });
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
        messages?: Array<{
          id?: string;
          role: "user" | "model";
          text: string;
          displayText?: string;
        }>;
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

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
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
          ? "Keep the response concise, direct, and focused."
          : thinkingLevel === "HIGH"
          ? "Provide thorough reasoning, edge cases, trade-offs, and structured steps."
          : "Balance clarity, accuracy, and helpful depth.";

      const temperature =
        thinkingLevel === "LOW" ? 0.3 : thinkingLevel === "HIGH" ? 0.6 : 0.45;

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
          temperature,
          signal: controller.signal,
          onToken: (token) => {
            if (!res.writableEnded) {
              res.write(`data: ${JSON.stringify({ text: token })}\n\n`);
            }
          },
        });

        let persisted = false;
        if (isDatabaseConfigured() && conversationId && assistantText) {
          const persistedMessages = [
            ...messages.map((m, idx) => ({
              id: m.id || `${conversationId}-msg-${idx}`,
              role: m.role,
              content: m.displayText || m.text,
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

          persisted = await upsertConversationMessages({
            conversationId,
            ownerId: req.auth!.userId,
            title: (title || "Conversation").slice(0, 120),
            systemInstruction: systemInstruction?.slice(0, 4000),
            messages: persistedMessages,
          }).catch((dbErr) => {
            console.error(
              `[api:chat/stream] Failed to persist conversation: ${sanitizeErrorMessage(
                dbErr
              )}`
            );
            return false;
          });
        }

        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ done: true, persisted })}\n\n`);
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

  // =========================================================================
  // 2. Document Intelligence — PDF & Text Extraction, Ingestion, Reprocess, RAG
  // =========================================================================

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

  /**
   * Extracts text from an uploaded PDF or UTF-8 file (used by AI Chat PDF attachments
   * or session-mode preview when pgvector env vars are not yet configured).
   */
  app.post(
    "/api/documents/extract",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const file = await runSingleFileUpload(req, res);
        const body = (req.body || {}) as {
          name?: string;
          mimeType?: string;
          contentText?: string;
          base64Data?: string;
        };

        const fileName = file?.originalname || body.name || "";
        const mimeType = file?.mimetype || body.mimeType;
        const buffer = file?.buffer
          ? file.buffer
          : body.base64Data
          ? Buffer.from(body.base64Data, "base64")
          : undefined;

        const parsed = await parseUploadedDocument({
          fileName,
          mimeType,
          buffer,
          contentText: body.contentText,
        });

        const byteLen = buffer
          ? buffer.length
          : Buffer.byteLength(parsed.fullText, "utf8");
        const wordCount = parsed.fullText.split(/\s+/).filter(Boolean).length;
        const chunkEstimate = chunkExtractedPages(parsed.pages).length;

        res.json({
          name: fileName.trim(),
          sizeLabel: formatBytesLabel(byteLen),
          mimeType: parsed.mimeType,
          fileType: parsed.fileType,
          pageCount: parsed.pageCount,
          wordCount,
          text: parsed.fullText,
          contentText: parsed.fullText,
          previewExcerpt: parsed.previewExcerpt,
          chunkEstimate,
        });
      } catch (err) {
        handleRouteError(res, err, "documents:extract");
      }
    }
  );

  /**
   * Full Document Ingestion Pipeline:
   * 1. Accepts multipart/form-data (.pdf, .txt, .md, .csv, .json) OR JSON (pasted text / base64)
   * 2. Validates extension, MIME type, size limit, and magic-byte signatures
   * 3. Extracts multi-page PDF text via unpdf preserving page numbers
   * 4. Splits into page-aware semantic chunks
   * 5. Generates 1024-dim Cloudflare BGE-M3 embeddings
   * 6. Optionally stores original file in Private Vercel Blob
   * 7. Persists document metadata, chunks, page numbers, and pgvector embeddings in Neon PostgreSQL
   */
  app.post(
    "/api/documents/ingest",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      let docNameForNotif = "Document";
      try {
        const file = await runSingleFileUpload(req, res);
        const body = (req.body || {}) as {
          name?: string;
          mimeType?: string;
          contentText?: string;
          base64Data?: string;
          sizeLabel?: string;
        };

        const trimmedName = (file?.originalname || body.name || "").trim();
        docNameForNotif = trimmedName || "Document";
        const mimeType = file?.mimetype || body.mimeType;
        const rawBuffer = file?.buffer
          ? file.buffer
          : body.base64Data
          ? Buffer.from(body.base64Data, "base64")
          : undefined;

        // Parse & validate file first so invalid/corrupted/scanned PDFs return immediate 400/422
        const parsed = await parseUploadedDocument({
          fileName: trimmedName,
          mimeType,
          buffer: rawBuffer,
          contentText: body.contentText,
        });

        const chunks = chunkExtractedPages(parsed.pages);
        if (chunks.length === 0) {
          res.status(400).json({
            error:
              "No extractable text found in document to generate embeddings.",
            code: "EMPTY_CHUNKS",
          });
          return;
        }

        const missingIngest: string[] = getMissingForGroup([
          "CLOUDFLARE_ACCOUNT_ID",
          "CLOUDFLARE_API_TOKEN",
          "CLOUDFLARE_EMBEDDING_MODEL",
        ]);
        if (!isDatabaseConfigured()) {
          missingIngest.push("DATABASE_URL");
        }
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

        const byteLength = rawBuffer
          ? rawBuffer.length
          : Buffer.byteLength(parsed.fullText, "utf8");
        const sizeLabel = body.sizeLabel || formatBytesLabel(byteLength);

        let blobUrl: string | null = null;
        let blobPathname: string | null = null;

        if (isBlobStorageConfigured()) {
          const blobPayload = rawBuffer || parsed.fullText;
          const blob = await uploadPrivateDocumentBlob({
            fileName: trimmedName,
            content: blobPayload,
            contentType: parsed.mimeType,
          });
          blobUrl = blob.url;
          blobPathname = blob.pathname;
        }

        const embeddings = await embedTexts(chunks.map((c) => c.content));
        const docId = `doc-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

        await insertDocumentWithChunks({
          id: docId,
          ownerId: req.auth!.userId,
          name: trimmedName,
          sizeLabel,
          mimeType: parsed.mimeType,
          fileType: parsed.fileType,
          pageCount: parsed.pageCount,
          blobUrl,
          blobPathname,
          previewExcerpt: parsed.previewExcerpt,
          sourceText: parsed.fullText,
          chunks: chunks.map((chunk, idx) => ({
            content: chunk.content,
            pageNumber: chunk.pageNumber,
            embedding: embeddings[idx],
          })),
        });

        await createNotification({
          id: `notif-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
          ownerId: req.auth!.userId,
          title: `${trimmedName} indexed`,
          subtitle: `${chunks.length} chunks${
            parsed.pageCount ? ` · ${parsed.pageCount} pages` : ""
          } embedded via ${getEmbeddingModel()}`,
          type: "success",
          read: false,
          targetSection: "document-intelligence",
          targetId: docId,
        }).catch(() => {});

        res.status(201).json({
          id: docId,
          name: trimmedName,
          sizeLabel,
          mimeType: parsed.mimeType,
          fileType: parsed.fileType,
          pageCount: parsed.pageCount,
          chunkCount: chunks.length,
          previewExcerpt: parsed.previewExcerpt,
          blobPathname,
          storedInPgVector: true,
          embeddingModel: getEmbeddingModel(),
          dimensions: EMBEDDING_DIMENSIONS,
        });
      } catch (err) {
        if (isDatabaseConfigured()) {
          await createNotification({
            id: `notif-err-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
            ownerId: req.auth!.userId,
            title: `Failed to index ${docNameForNotif}`,
            subtitle: sanitizeErrorMessage(err),
            type: "error",
            read: false,
            targetSection: "document-intelligence",
            targetId: null,
          }).catch(() => {});
        }
        handleRouteError(res, err, "documents:ingest");
      }
    }
  );

  app.post(
    "/api/documents/:id/reprocess",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || "");
      if (!id) {
        res.status(400).json({ error: "Document ID is required." });
        return;
      }

      const missingIngest: string[] = getMissingForGroup([
        "CLOUDFLARE_ACCOUNT_ID",
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_EMBEDDING_MODEL",
      ]);
      if (!isDatabaseConfigured()) {
        missingIngest.push("DATABASE_URL");
      }
      if (missingIngest.length > 0) {
        res.status(503).json({
          error: `Document reprocessing configuration error: missing server environment variable(s) ${missingIngest.join(
            ", "
          )}.`,
          service: "document_reprocess",
          missing: missingIngest,
          configurationRequired: true,
        });
        return;
      }

      try {
        const doc = await getStoredDocumentForOwner(id, req.auth!.userId);
        if (!doc) {
          res.status(404).json({
            error: "Document not found for this account.",
            code: "NOT_FOUND",
          });
          return;
        }
        if (!doc.sourceText?.trim()) {
          res.status(422).json({
            error:
              "Original extracted text is not available for this legacy document. Re-upload the file to rebuild its vector index.",
            code: "SOURCE_TEXT_UNAVAILABLE",
          });
          return;
        }

        const pages = splitStoredTextIntoPages(doc.sourceText, doc.fileType);
        const chunks = chunkExtractedPages(pages);
        if (chunks.length === 0) {
          res.status(400).json({
            error: "No extractable text available to reprocess.",
            code: "EMPTY_CHUNKS",
          });
          return;
        }

        const embeddings = await embedTexts(chunks.map((c) => c.content));
        const updated = await replaceDocumentChunks({
          documentId: doc.id,
          ownerId: req.auth!.userId,
          chunks: chunks.map((chunk, idx) => ({
            content: chunk.content,
            pageNumber: chunk.pageNumber,
            embedding: embeddings[idx],
          })),
        });

        if (!updated) {
          res.status(404).json({
            error: "Document not found for this account.",
            code: "NOT_FOUND",
          });
          return;
        }

        res.json({
          id: doc.id,
          name: doc.name,
          chunkCount: chunks.length,
          pageCount: doc.pageCount,
          embeddingModel: getEmbeddingModel(),
          dimensions: EMBEDDING_DIMENSIONS,
          reprocessed: true,
        });
      } catch (err) {
        handleRouteError(res, err, "documents:reprocess");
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
      if (!isDatabaseConfigured()) {
        res.json({ deleted: true, id });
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

  // 3. Intelligence AI — Source-Grounded RAG Q&A (with page citations & anti-hallucination verification)
  app.post(
    "/api/document/ask",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
        const { question, documents } = req.body as {
          question?: string;
          documents?: Array<{
            id: string;
            name: string;
            fileType?: string;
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
        let retrievalMethod = "Session document context";
        const retrievedSources: Array<{
          documentName: string;
          pageNumber: number | null;
          chunkIndex: number;
          content: string;
          similarity?: number;
        }> = [];

        const pgDocIds = documents
          .filter((d) => d.storedInPgVector)
          .map((d) => d.id);

        const missingLocalContentDocs = documents.filter(
          (d) => !d.storedInPgVector && !d.contentText?.trim()
        );

        let hadVectorChunksSearched = false;

        if (pgDocIds.length > 0) {
          const [queryVector] = await embedTexts([question.trim()]);
          const vectorLimit = Math.min(16, Math.max(8, pgDocIds.length * 4));
          const matches = await searchSimilarChunks({
            ownerId: req.auth!.userId,
            queryEmbedding: queryVector,
            documentIds: pgDocIds,
            limit: vectorLimit,
          });
          retrievalMethod = `Cloudflare ${getEmbeddingModel()} (${EMBEDDING_DIMENSIONS}d) + pgvector`;

          if (matches.length === 0) {
            const chunkStatus = await getDocumentChunkStatus(
              req.auth!.userId,
              pgDocIds
            );
            if (chunkStatus.ownedCount === 0) {
              res.status(422).json({
                error:
                  "The selected document(s) were not found in your current workspace session or account. Re-upload the file or sign in to the account that uploaded it.",
                code: "DOCUMENT_SESSION_MISMATCH",
              });
              return;
            }
            if (chunkStatus.chunkCount === 0) {
              res.status(422).json({
                error:
                  "The selected document(s) have 0 indexed vector chunks in the database. Click Reprocess or re-upload the document.",
                code: "DOCUMENT_NOT_INDEXED",
              });
              return;
            }
          } else {
            hadVectorChunksSearched = true;
          }

          const queryKeywords = extractQueryKeywords(question);
          const minRequiredHits = queryKeywords.length >= 2 ? 2 : 1;

          // Primary semantic threshold, with bounded hybrid lexical rescue for slightly lower dense scores
          let relevantMatches = matches.filter(
            (m) => m.similarity >= MIN_RAG_SIMILARITY
          );
          if (relevantMatches.length === 0 && queryKeywords.length > 0) {
            relevantMatches = matches.filter(
              (m) =>
                m.similarity >= 0.12 &&
                countKeywordHits(m.content, queryKeywords) >= minRequiredHits
            );
          }

          for (const m of relevantMatches) {
            retrievedSources.push({
              documentName: m.documentName,
              pageNumber: m.pageNumber,
              chunkIndex: m.chunkIndex,
              content: m.content,
              similarity: m.similarity,
            });
          }

          if (relevantMatches.length > 0) {
            retrievedContext = relevantMatches
              .map((m) => {
                const pageTag =
                  m.pageNumber !== null ? ` | Page ${m.pageNumber}` : "";
                return `[Source: ${m.documentName}${pageTag} | Chunk #${
                  m.chunkIndex + 1
                } | Similarity: ${m.similarity.toFixed(3)}]\n${m.content}`;
              })
              .join("\n\n---\n\n");
          }
        }

        const localTextDocs = documents.filter(
          (d): d is { id: string; name: string; fileType?: string; contentText: string; storedInPgVector?: boolean } =>
            !d.storedInPgVector && Boolean(d.contentText?.trim())
        );

        if (localTextDocs.length > 0) {
          const selectedChunks = selectSessionDocumentChunks({
            documents: localTextDocs.map((d) => ({
              name: d.name,
              fileType: d.fileType,
              contentText: d.contentText,
            })),
            question: question.trim(),
            maxChunks: 10,
          });

          for (const ch of selectedChunks) {
            retrievedSources.push({
              documentName: ch.documentName,
              pageNumber: ch.pageNumber,
              chunkIndex: ch.chunkIndex,
              content: ch.content,
            });
          }

          const localBlock = selectedChunks
            .map((ch) => {
              const pageTag =
                ch.pageNumber !== null ? ` | Page ${ch.pageNumber}` : "";
              return `[Source: ${ch.documentName}${pageTag} | Chunk #${
                ch.chunkIndex + 1
              }]\n${ch.content}`;
            })
            .join("\n\n---\n\n");

          retrievedContext = retrievedContext
            ? `${retrievedContext}\n\n---\n\n${localBlock}`
            : localBlock;
        }

        if (
          !hadVectorChunksSearched &&
          localTextDocs.length === 0 &&
          missingLocalContentDocs.length > 0
        ) {
          res.status(422).json({
            error:
              "Extracted text is missing from the selected session document(s). Please remove and re-upload the file.",
            code: "DOCUMENT_CONTENT_MISSING",
          });
          return;
        }

        if (!retrievedContext.trim() || retrievedSources.length === 0) {
          res.json({
            answer:
              "No relevant excerpts were found in your selected document(s) to support an answer to this question. Try selecting additional documents or rephrasing your question around topics present in your files.",
            confidence: "Not Found",
            citations: [],
            followUpQuestions: [],
            retrievalMethod,
          });
          return;
        }

        const rawJson = await generateGroqText({
          jsonMode: true,
          temperature: 0.15,
          messages: [
            {
              role: "system",
              content: `You are Intelligence AI, a strict source-grounded Document Intelligence analyst.
Rules:
1. Answer ONLY using facts explicitly present in SOURCES. Never invent facts, numbers, or citations.
2. If SOURCES do not contain the answer, set "confidence" to "Not Found", return an empty "citations" array [], and clearly state that the selected documents do not contain that information.
3. Every citation "excerpt" MUST be a verbatim substring copied from one of the provided SOURCES, with the exact matching "documentName" and integer "pageNumber" (or null if no page number was provided).
Return strictly valid JSON matching this schema:
{
  "answer": "string",
  "confidence": "High | Medium | Partial | Not Found",
  "citations": [
    {
      "documentName": "string",
      "pageNumber": 1,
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

        const parsed = parseJsonSafe<{
          answer?: string;
          confidence?: string;
          citations?: Array<{
            documentName?: string;
            pageNumber?: number | null;
            excerpt?: string;
            relevanceNote?: string;
          }>;
          followUpQuestions?: string[];
        }>(rawJson, {});

        // Post-verify citations against actual retrieved sources to prevent hallucinated references
        const allowedDocNames = new Set(
          retrievedSources.map((s) => s.documentName.toLowerCase())
        );

        const verifiedCitations = (
          Array.isArray(parsed.citations) ? parsed.citations : []
        )
          .filter((cit) => {
            if (!cit?.documentName || !cit?.excerpt?.trim()) return false;
            const normalizedName = normalizeCitationDocName(cit.documentName);
            return allowedDocNames.has(normalizedName);
          })
          .map((cit) => {
            const normalizedName = normalizeCitationDocName(cit.documentName!);
            const normalizedExcerptSample = normalizeWhitespace(
              cit.excerpt!.trim().slice(0, 60)
            );
            const matchedSource =
              retrievedSources.find(
                (s) =>
                  s.documentName.toLowerCase() === normalizedName &&
                  normalizeWhitespace(s.content).includes(normalizedExcerptSample)
              ) ||
              retrievedSources.find(
                (s) => s.documentName.toLowerCase() === normalizedName
              );

            const pageNumber =
              typeof cit.pageNumber === "number" && Number.isFinite(cit.pageNumber)
                ? cit.pageNumber
                : matchedSource?.pageNumber ?? null;

            return {
              documentName: matchedSource?.documentName || cit.documentName!.trim(),
              pageNumber,
              excerpt: cit.excerpt!.trim(),
              relevanceNote: (cit.relevanceNote || "").trim(),
            };
          });

        const finalConfidence =
          parsed.confidence === "Not Found" || verifiedCitations.length === 0
            ? parsed.confidence === "Not Found"
              ? "Not Found"
              : "Partial"
            : parsed.confidence || "Medium";

        res.json({
          answer:
            parsed.answer ||
            "Unable to synthesize a grounded answer from the selected documents.",
          confidence: finalConfidence,
          citations:
            finalConfidence === "Not Found" ? [] : verifiedCitations,
          followUpQuestions: Array.isArray(parsed.followUpQuestions)
            ? parsed.followUpQuestions.slice(0, 4)
            : [],
          retrievalMethod,
        });
      } catch (err) {
        handleRouteError(res, err, "document:ask");
      }
    }
  );

  // =========================================================================
  // 4. AI Summarizer via Groq API (with account persistence)
  // =========================================================================

  app.get(
    "/api/summaries",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.json({ summaries: [] });
        return;
      }
      try {
        const summaries = await listSummaries(req.auth!.userId);
        res.json({ summaries });
      } catch (err) {
        handleRouteError(res, err, "summaries:list");
      }
    }
  );

  app.delete(
    "/api/summaries/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || "");
      if (!id) {
        res.status(400).json({ error: "Summary ID is required." });
        return;
      }
      if (!isDatabaseConfigured()) {
        res.json({ deleted: true, id });
        return;
      }
      try {
        const deleted = await deleteSummaryById(id, req.auth!.userId);
        if (!deleted) {
          res.status(404).json({
            error: "Summary not found for this account.",
            code: "NOT_FOUND",
          });
          return;
        }
        res.json({ deleted: true, id });
      } catch (err) {
        handleRouteError(res, err, "summaries:delete");
      }
    }
  );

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

      const originalWordCount = trimmed.split(/\s+/).filter(Boolean).length;
      const lengthMode =
        length === "concise" || length === "comprehensive" ? length : "balanced";
      const formatMode =
        format === "bullets" ||
        format === "action-items" ||
        format === "outline"
          ? format
          : "executive";

      const lengthGuidance =
        lengthMode === "concise"
          ? "Keep the executiveSummary to 2-3 crisp sentences, 3 keyTakeaways, and up to 3 actionItems."
          : lengthMode === "comprehensive"
          ? "Provide a thorough 2-3 paragraph executiveSummary covering nuances and evidence, 6-8 detailed keyTakeaways, and 5-7 concrete actionItems."
          : "Provide a clear 4-6 sentence executiveSummary, 4-5 keyTakeaways, and 3-5 actionItems.";

      const formatGuidance =
        formatMode === "action-items"
          ? "Prioritize concrete next steps, owners, milestones, and operational risks in actionItems."
          : formatMode === "bullets"
          ? "Make keyTakeaways punchy, standalone bullet points covering every major fact."
          : formatMode === "outline"
          ? "Structure keyTakeaways as a logical section-by-section outline of the source."
          : "Write an executive-ready brief focused on decisions, impact, and key metrics.";

      // For very long documents (> 28k chars), extract representative sections so Groq context never overflows
      let contentForModel = trimmed;
      if (trimmed.length > 28_000) {
        const partLen = 9_000;
        const startPart = trimmed.slice(0, partLen);
        const midStart = Math.floor((trimmed.length - partLen) / 2);
        const midPart = trimmed.slice(midStart, midStart + partLen);
        const endPart = trimmed.slice(-partLen);
        contentForModel = `[Opening Section]\n${startPart}\n\n[Middle Section]\n${midPart}\n\n[Closing Section]\n${endPart}`;
      }

      try {
        const rawJson = await generateGroqText({
          jsonMode: true,
          temperature: 0.3,
          messages: [
            {
              role: "system",
              content: `You are Intelligence AI, an executive summarization engine. Produce faithful, accurate summaries grounded strictly in the provided text. ${lengthGuidance} ${formatGuidance}
Return strictly valid JSON matching this schema:
{
  "title": "string",
  "executiveSummary": "string",
  "keyTakeaways": ["string"],
  "actionItems": ["string"]
}`,
            },
            {
              role: "user",
              content: `Target Length: ${lengthMode}\nOutput Focus: ${formatMode}\nOptional Title: ${
                title || "Generate concise title"
              }\n\nCONTENT:\n${contentForModel}`,
            },
          ],
        });

        const parsed = parseJsonSafe<{
          title?: string;
          executiveSummary?: string;
          keyTakeaways?: string[];
          actionItems?: string[];
        }>(rawJson, {});

        const keyTakeaways = Array.isArray(parsed.keyTakeaways)
          ? parsed.keyTakeaways.map(String)
          : [];
        const actionItems = Array.isArray(parsed.actionItems)
          ? parsed.actionItems.map(String)
          : [];
        const executiveSummary = String(parsed.executiveSummary || "").trim();

        const summaryWords = `${executiveSummary} ${keyTakeaways.join(" ")}`
          .trim()
          .split(/\s+/)
          .filter(Boolean).length;

        const summaryId = `sum-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
        const summaryTitle = String(parsed.title || title || "Generated Summary").slice(
          0,
          140
        );

        if (isDatabaseConfigured()) {
          await insertSummary({
            id: summaryId,
            ownerId: req.auth!.userId,
            title: summaryTitle,
            sourcePreview: trimmed.slice(0, 120),
            executiveSummary,
            keyTakeaways,
            actionItems,
            originalWordCount,
            summaryWordCount: summaryWords,
            lengthMode,
          }).catch((dbErr) => {
            console.error(
              `[api:summarize] Failed to persist summary: ${sanitizeErrorMessage(
                dbErr
              )}`
            );
          });

          await createNotification({
            id: `notif-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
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
          title: summaryTitle,
          executiveSummary,
          keyTakeaways,
          actionItems,
          originalWordCount,
          summaryWordCount: summaryWords,
          lengthMode,
        });
      } catch (err) {
        handleRouteError(res, err, "summarize");
      }
    }
  );

  // =========================================================================
  // 5. Content Analysis via Groq API (with account persistence)
  // =========================================================================

  app.get(
    "/api/analyses",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.json({ analyses: [] });
        return;
      }
      try {
        const analyses = await listAnalyses(req.auth!.userId);
        res.json({ analyses });
      } catch (err) {
        handleRouteError(res, err, "analyses:list");
      }
    }
  );

  app.delete(
    "/api/analyses/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || "");
      if (!id) {
        res.status(400).json({ error: "Analysis ID is required." });
        return;
      }
      if (!isDatabaseConfigured()) {
        res.json({ deleted: true, id });
        return;
      }
      try {
        const deleted = await deleteAnalysisById(id, req.auth!.userId);
        if (!deleted) {
          res.status(404).json({
            error: "Analysis report not found for this account.",
            code: "NOT_FOUND",
          });
          return;
        }
        res.json({ deleted: true, id });
      } catch (err) {
        handleRouteError(res, err, "analyses:delete");
      }
    }
  );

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

      const selectedFocus = (focus || "Comprehensive Insights").slice(0, 100);

      try {
        const rawJson = await generateGroqText({
          jsonMode: true,
          temperature: 0.3,
          messages: [
            {
              role: "system",
              content: `You are a senior intelligence and communications analyst. Extract themes, entities, sentiment, and actionable recommendations grounded strictly in the provided text. Return strictly valid JSON matching this schema:
{
  "title": "short descriptive report title",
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
              content: `Analysis Focus: ${selectedFocus}\n\nCONTENT:\n${trimmed.slice(
                0,
                32_000
              )}`,
            },
          ],
        });

        const parsed = parseJsonSafe<{
          title?: string;
          overview?: string;
          sentimentLabel?: string;
          sentimentRationale?: string;
          readingAudience?: string;
          themes?: Array<{ name: string; evidence: string }>;
          entities?: Array<{ name: string; category: string }>;
          recommendations?: string[];
        }>(rawJson, {});

        const analysisId = `ana-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
        const reportTitle = (
          parsed.title ||
          trimmed.slice(0, 52) + (trimmed.length > 52 ? "..." : "")
        ).slice(0, 140);

        const normalized = {
          id: analysisId,
          title: reportTitle,
          focus: selectedFocus,
          overview: parsed.overview || "",
          sentimentLabel: parsed.sentimentLabel || "Neutral",
          sentimentRationale: parsed.sentimentRationale || "",
          readingAudience: parsed.readingAudience || "General",
          themes: Array.isArray(parsed.themes) ? parsed.themes : [],
          entities: Array.isArray(parsed.entities) ? parsed.entities : [],
          recommendations: Array.isArray(parsed.recommendations)
            ? parsed.recommendations
            : [],
        };

        if (isDatabaseConfigured()) {
          await insertAnalysis({
            ...normalized,
            ownerId: req.auth!.userId,
          }).catch((dbErr) => {
            console.error(
              `[api:analyze] Failed to persist analysis: ${sanitizeErrorMessage(
                dbErr
              )}`
            );
          });

          await createNotification({
            id: `notif-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
            ownerId: req.auth!.userId,
            title: "Content analysis complete",
            subtitle: `${normalized.sentimentLabel} · ${normalized.themes.length} themes`,
            type: "indigo",
            read: false,
            targetSection: "content-analysis",
            targetId: analysisId,
          }).catch(() => {});
        }

        res.json(normalized);
      } catch (err) {
        handleRouteError(res, err, "analyze");
      }
    }
  );

  // =========================================================================
  // 6. Prompt Engineering Studio (Templates CRUD + Groq Execution)
  // =========================================================================

  app.get(
    "/api/prompts",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.json({ templates: [] });
        return;
      }
      try {
        const templates = await listPromptTemplates(req.auth!.userId);
        res.json({ templates });
      } catch (err) {
        handleRouteError(res, err, "prompts:list");
      }
    }
  );

  app.post(
    "/api/prompts",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        id,
        name,
        description,
        promptingMode,
        systemInstruction,
        userPrompt,
        fewShotExamples,
        outputFormat,
        thinkingLevel,
      } = req.body as {
        id?: string;
        name?: string;
        description?: string;
        promptingMode?: "zero-shot" | "few-shot" | "structured";
        systemInstruction?: string;
        userPrompt?: string;
        fewShotExamples?: Array<{ id: string; input: string; output: string }>;
        outputFormat?: "markdown" | "json" | "plain";
        thinkingLevel?: "LOW" | "MEDIUM" | "HIGH";
      };

      const trimmedName = (name || "").trim().slice(0, 120);
      const trimmedPrompt = (userPrompt || "").trim();
      if (!trimmedName || !trimmedPrompt) {
        res.status(400).json({
          error: "Template name and user prompt are required.",
        });
        return;
      }

      const tplId =
        id && id.startsWith("tpl-")
          ? id.slice(0, 80)
          : `tpl-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;

      const record = {
        id: tplId,
        ownerId: req.auth!.userId,
        name: trimmedName,
        description: (description || `${promptingMode || "structured"} workspace prompt`).slice(
          0,
          240
        ),
        promptingMode: (
          promptingMode === "zero-shot" || promptingMode === "few-shot"
            ? promptingMode
            : "structured"
        ) as "zero-shot" | "few-shot" | "structured",
        systemInstruction: (systemInstruction || "").slice(0, 6000),
        userPrompt: trimmedPrompt.slice(0, MAX_PROMPT_CHARS),
        fewShotExamples: Array.isArray(fewShotExamples)
          ? fewShotExamples.slice(0, 12)
          : [],
        outputFormat: (
          outputFormat === "json" || outputFormat === "plain"
            ? outputFormat
            : "markdown"
        ) as "markdown" | "json" | "plain",
        thinkingLevel: (
          thinkingLevel === "LOW" || thinkingLevel === "HIGH"
            ? thinkingLevel
            : "MEDIUM"
        ) as "LOW" | "MEDIUM" | "HIGH",
      };

      if (!isDatabaseConfigured()) {
        res.status(201).json({
          template: {
            ...record,
            createdAt: new Date().toISOString(),
          },
        });
        return;
      }

      try {
        const saved = await upsertPromptTemplate(record);
        res.status(201).json({ template: saved });
      } catch (err) {
        handleRouteError(res, err, "prompts:save");
      }
    }
  );

  app.delete(
    "/api/prompts/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.params.id || "");
      if (!id) {
        res.status(400).json({ error: "Template ID is required." });
        return;
      }
      if (!isDatabaseConfigured()) {
        res.json({ deleted: true, id });
        return;
      }
      try {
        const deleted = await deletePromptTemplateById(id, req.auth!.userId);
        if (!deleted) {
          res.status(404).json({
            error: "Prompt template not found for this account.",
            code: "NOT_FOUND",
          });
          return;
        }
        res.json({ deleted: true, id });
      } catch (err) {
        handleRouteError(res, err, "prompts:delete");
      }
    }
  );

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

        const formatNote =
          outputFormat === "json"
            ? "Respond strictly with valid JSON."
            : outputFormat === "plain"
            ? "Respond in plain text without Markdown formatting."
            : "";

        const sysParts = [systemInstruction?.trim().slice(0, 6000), formatNote].filter(
          Boolean
        );
        if (sysParts.length > 0) {
          messages.push({
            role: "system",
            content: sysParts.join("\n\n"),
          });
        }

        if (fewShotExamples && fewShotExamples.length > 0) {
          for (const ex of fewShotExamples.slice(0, 12)) {
            if (ex.input?.trim() && ex.output?.trim()) {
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

  // Explicit JSON 404 for unknown /api/* paths so SPA fallback never swallows API errors
  app.use("/api", (req: Request, res: Response) => {
    res.status(404).json({
      error: `API route not found: ${req.method} ${req.originalUrl}`,
      code: "API_ROUTE_NOT_FOUND",
    });
  });

  // Express error middleware (malformed JSON, payload too large, etc.)
  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: Request,
      res: Response,
      next: NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err.type === "entity.too.large") {
        res.status(413).json({
          error: "Request payload exceeds the maximum allowed size limit.",
          code: "PAYLOAD_TOO_LARGE",
        });
        return;
      }
      if (err instanceof SyntaxError && "body" in err) {
        res.status(400).json({
          error: "Invalid JSON request body.",
          code: "INVALID_JSON",
        });
        return;
      }
      handleRouteError(res, err, "express");
    }
  );

  return app;
}
