import { Pool } from "pg";
import { EMBEDDING_DIMENSIONS } from "./embeddings.ts";
import { ServiceConfigurationError } from "./groq.ts";

let poolInstance: Pool | null = null;
let schemaInitialized = false;
let schemaInitPromise: Promise<void> | null = null;
let useInMemoryStore = false;

export interface StoredUserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  salt: string;
  defaultModule: string;
  defaultThinking: string;
  createdAt: string;
}

export interface StoredNotificationRecord {
  id: string;
  ownerId: string;
  title: string;
  subtitle: string;
  type: "success" | "indigo" | "error";
  read: boolean;
  targetSection?: string | null;
  targetId?: string | null;
  createdAt: string;
}

export interface StoredSummaryRecord {
  id: string;
  ownerId: string;
  title: string;
  sourcePreview: string;
  executiveSummary: string;
  keyTakeaways: string[];
  actionItems: string[];
  originalWordCount: number;
  summaryWordCount: number;
  lengthMode: "concise" | "balanced" | "comprehensive";
  createdAt: string;
}

export interface StoredAnalysisRecord {
  id: string;
  ownerId: string;
  title: string;
  focus: string;
  overview: string;
  sentimentLabel: string;
  sentimentRationale: string;
  readingAudience: string;
  themes: Array<{ name: string; evidence: string }>;
  entities: Array<{ name: string; category: string }>;
  recommendations: string[];
  createdAt: string;
}

export interface StoredPromptTemplateRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  promptingMode: "zero-shot" | "few-shot" | "structured";
  systemInstruction: string;
  userPrompt: string;
  fewShotExamples: Array<{ id: string; input: string; output: string }>;
  outputFormat: "markdown" | "json" | "plain";
  thinkingLevel: "LOW" | "MEDIUM" | "HIGH";
  createdAt: string;
}

export interface StoredDocumentRecord {
  id: string;
  ownerId: string;
  name: string;
  sizeLabel: string;
  mimeType: string;
  fileType: string;
  pageCount: number | null;
  blobUrl: string | null;
  blobPathname: string | null;
  chunkCount: number;
  previewExcerpt: string;
  sourceText: string | null;
  uploadedAt: string;
}

export interface WorkspaceInsightsData {
  totalConversations: number;
  totalMessages: number;
  totalDocuments: number;
  totalChunks: number;
  totalSummaries: number;
  analysesCount: number;
  recentDocuments: Array<{
    id: string;
    name: string;
    chunkCount: number;
    sizeLabel: string;
    pageCount: number | null;
    fileType: string;
    uploadedAt: string;
  }>;
  recentConversations: Array<{
    id: string;
    title: string;
    messageCount: number;
    updatedAt: string;
  }>;
}

export interface WorkspaceSearchHit {
  id: string;
  label: string;
  subtitle: string;
  category:
    | "Conversations"
    | "Documents"
    | "Summaries"
    | "Analyses"
    | "Prompt Templates";
  section:
    | "ai-chat"
    | "document-intelligence"
    | "ai-summarizer"
    | "content-analysis"
    | "prompt-studio";
  targetId?: string;
}

interface InMemoryChunkRecord {
  id: string;
  ownerId: string;
  documentId: string;
  chunkIndex: number;
  pageNumber: number | null;
  content: string;
  embedding: number[];
}

interface InMemoryConversationRecord {
  id: string;
  ownerId: string;
  title: string;
  systemInstruction: string | null;
  updatedAt: string;
  messages: Array<{
    id: string;
    role: "user" | "model";
    text: string;
    position: number;
    createdAt: string;
  }>;
}

const memUsers = new Map<string, StoredUserRecord>();
const memDocuments = new Map<string, StoredDocumentRecord>();
const memChunks: InMemoryChunkRecord[] = [];
const memConversations = new Map<string, InMemoryConversationRecord>();
const memNotifications = new Map<string, StoredNotificationRecord>();
const memSummaries = new Map<string, StoredSummaryRecord>();
const memAnalyses = new Map<string, StoredAnalysisRecord>();
const memTemplates = new Map<string, StoredPromptTemplateRecord>();

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function isProductionDeployment(): boolean {
  return Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
}

function isPlaceholderDatabaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const user = decodeURIComponent(parsed.username || "").toLowerCase();
    const pass = decodeURIComponent(parsed.password || "").toLowerCase();
    const host = (parsed.hostname || "").toLowerCase();
    return (
      user === "username" ||
      user === "user" ||
      pass === "password" ||
      host === "host" ||
      host === "example.com" ||
      host === "ep-example.us-east-2.aws.neon.tech"
    );
  } catch {
    return true;
  }
}

function isConnectivityError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String((err as { code?: string }).code || "");
  const msg = String((err as { message?: string }).message || "").toLowerCase();
  return (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "ETIMEDOUT" ||
    code === "EAI_AGAIN" ||
    msg.includes("connection terminated") ||
    msg.includes("timeout expired") ||
    msg.includes("getaddrinfo")
  );
}

function activateInMemoryFallback(reason: string) {
  if (!useInMemoryStore) {
    console.warn(`[database] Activating in-memory fallback (${reason}).`);
    useInMemoryStore = true;
  }
}

export function isDatabaseConfigured(): boolean {
  if (useInMemoryStore) return true;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return false;
  if (isPlaceholderDatabaseUrl(url) && isProductionDeployment()) return false;
  return true;
}

export function isUsingInMemoryFallback(): boolean {
  return useInMemoryStore;
}

export function resetDatabaseStateForTests(): void {
  memUsers.clear();
  memDocuments.clear();
  memChunks.length = 0;
  memConversations.clear();
  memNotifications.clear();
  memSummaries.clear();
  memAnalyses.clear();
  memTemplates.clear();
}

export function enableInMemoryStoreForTests(): void {
  useInMemoryStore = true;
  schemaInitialized = true;
}

function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new ServiceConfigurationError(
      "neon_postgres",
      "Database configuration error: missing server environment variable DATABASE_URL.",
      ["DATABASE_URL"]
    );
  }

  if (isPlaceholderDatabaseUrl(connectionString)) {
    if (isProductionDeployment()) {
      throw new ServiceConfigurationError(
        "neon_postgres",
        "Database configuration error: DATABASE_URL is still set to a placeholder value.",
        ["DATABASE_URL"]
      );
    }
    activateInMemoryFallback("placeholder DATABASE_URL in non-production");
    return null as unknown as Pool;
  }

  if (!poolInstance) {
    const isLocal =
      connectionString.includes("localhost") ||
      connectionString.includes("127.0.0.1");
    const pool = new Pool({
      connectionString,
      max: isProductionDeployment() ? 5 : 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
    pool.on("error", (err) => {
      console.error(`[database] Idle pool client error: ${err.message}`);
    });
    poolInstance = pool;
  }
  return poolInstance;
}

export async function ensureVectorSchema(): Promise<void> {
  if (schemaInitialized || useInMemoryStore) return;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    const pool = getPool();
    if (useInMemoryStore || !pool) {
      schemaInitialized = true;
      return;
    }

    try {
      await pool.query("CREATE EXTENSION IF NOT EXISTS vector;");

      await pool.query(`
        CREATE TABLE IF NOT EXISTS workspace_users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          salt TEXT NOT NULL,
          default_module TEXT NOT NULL DEFAULT 'overview',
          default_thinking TEXT NOT NULL DEFAULT 'MEDIUM',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        ALTER TABLE workspace_users
        ADD COLUMN IF NOT EXISTS default_module TEXT NOT NULL DEFAULT 'overview';
      `);
      await pool.query(`
        ALTER TABLE workspace_users
        ADD COLUMN IF NOT EXISTS default_thinking TEXT NOT NULL DEFAULT 'MEDIUM';
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS documents (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL DEFAULT 'legacy',
          name TEXT NOT NULL,
          size_label TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_type TEXT NOT NULL DEFAULT 'text',
          page_count INTEGER,
          blob_url TEXT,
          blob_pathname TEXT,
          chunk_count INTEGER NOT NULL DEFAULT 0,
          preview_excerpt TEXT NOT NULL,
          source_text TEXT,
          uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        ALTER TABLE documents
        ADD COLUMN IF NOT EXISTS owner_id TEXT NOT NULL DEFAULT 'legacy';
      `);
      await pool.query(`
        ALTER TABLE documents
        ADD COLUMN IF NOT EXISTS file_type TEXT NOT NULL DEFAULT 'text';
      `);
      await pool.query(`
        ALTER TABLE documents
        ADD COLUMN IF NOT EXISTS page_count INTEGER;
      `);
      await pool.query(`
        ALTER TABLE documents
        ADD COLUMN IF NOT EXISTS source_text TEXT;
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_documents_owner_uploaded
        ON documents (owner_id, uploaded_at DESC);
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS document_chunks (
          id TEXT PRIMARY KEY,
          document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          chunk_index INTEGER NOT NULL,
          page_number INTEGER,
          content TEXT NOT NULL,
          embedding vector(${EMBEDDING_DIMENSIONS}) NOT NULL
        );
      `);
      await pool.query(`
        ALTER TABLE document_chunks
        ADD COLUMN IF NOT EXISTS page_number INTEGER;
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_document_chunks_doc_idx
        ON document_chunks (document_id, chunk_index);
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL DEFAULT 'legacy',
          title TEXT NOT NULL,
          system_instruction TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        ALTER TABLE conversations
        ADD COLUMN IF NOT EXISTS owner_id TEXT NOT NULL DEFAULT 'legacy';
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_conversations_owner_updated
        ON conversations (owner_id, updated_at DESC);
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS conversation_messages (
          id TEXT PRIMARY KEY,
          conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          position INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        ALTER TABLE conversation_messages
        ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0;
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_conv_messages_conv_pos
        ON conversation_messages (conversation_id, position ASC, created_at ASC);
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS summaries (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          title TEXT NOT NULL,
          source_preview TEXT NOT NULL,
          executive_summary TEXT NOT NULL,
          key_takeaways JSONB NOT NULL DEFAULT '[]'::jsonb,
          action_items JSONB NOT NULL DEFAULT '[]'::jsonb,
          original_word_count INTEGER NOT NULL DEFAULT 0,
          summary_word_count INTEGER NOT NULL DEFAULT 0,
          length_mode TEXT NOT NULL DEFAULT 'balanced',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_summaries_owner_created
        ON summaries (owner_id, created_at DESC);
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS content_analyses (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          title TEXT NOT NULL,
          focus TEXT NOT NULL DEFAULT 'Comprehensive Insights',
          overview TEXT NOT NULL,
          sentiment_label TEXT NOT NULL DEFAULT 'Neutral',
          sentiment_rationale TEXT NOT NULL DEFAULT '',
          reading_audience TEXT NOT NULL DEFAULT 'General',
          themes JSONB NOT NULL DEFAULT '[]'::jsonb,
          entities JSONB NOT NULL DEFAULT '[]'::jsonb,
          recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_content_analyses_owner_created
        ON content_analyses (owner_id, created_at DESC);
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS prompt_templates (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          prompting_mode TEXT NOT NULL DEFAULT 'structured',
          system_instruction TEXT NOT NULL DEFAULT '',
          user_prompt TEXT NOT NULL,
          few_shot_examples JSONB NOT NULL DEFAULT '[]'::jsonb,
          output_format TEXT NOT NULL DEFAULT 'markdown',
          thinking_level TEXT NOT NULL DEFAULT 'MEDIUM',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_prompt_templates_owner_created
        ON prompt_templates (owner_id, created_at DESC);
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          title TEXT NOT NULL,
          subtitle TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'indigo',
          is_read BOOLEAN NOT NULL DEFAULT FALSE,
          target_section TEXT,
          target_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_notifications_owner_created
        ON notifications (owner_id, created_at DESC);
      `);

      schemaInitialized = true;
    } catch (err) {
      if (!isProductionDeployment() && isConnectivityError(err)) {
        activateInMemoryFallback("external PostgreSQL unreachable in dev");
        schemaInitialized = true;
        return;
      }
      throw err;
    } finally {
      schemaInitPromise = null;
    }
  })();

  return schemaInitPromise;
}

export async function checkDatabaseConnection(): Promise<{
  connected: boolean;
  pgvectorEnabled: boolean;
  error?: string;
}> {
  if (useInMemoryStore) {
    return { connected: true, pgvectorEnabled: false };
  }
  if (!isDatabaseConfigured()) {
    return {
      connected: false,
      pgvectorEnabled: false,
      error: "DATABASE_URL is not configured.",
    };
  }
  try {
    await ensureVectorSchema();
    if (useInMemoryStore) {
      return { connected: true, pgvectorEnabled: false };
    }
    const pool = getPool();
    const res = await pool.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname = 'vector' LIMIT 1`
    );
    return {
      connected: true,
      pgvectorEnabled: res.rows.length > 0,
    };
  } catch (err) {
    return {
      connected: false,
      pgvectorEnabled: false,
      error: err instanceof Error ? err.message : "Connection failed",
    };
  }
}

// ============================================================================
// Users & Profile Preferences
// ============================================================================

export async function findWorkspaceUserByEmail(
  email: string
): Promise<StoredUserRecord | null> {
  await ensureVectorSchema();
  const normalized = email.trim().toLowerCase();

  if (useInMemoryStore) {
    for (const u of memUsers.values()) {
      if (u.email === normalized) return u;
    }
    return null;
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    email: string;
    name: string;
    password_hash: string;
    salt: string;
    default_module: string;
    default_thinking: string;
    created_at: Date;
  }>(
    `SELECT id, email, name, password_hash, salt, default_module, default_thinking, created_at
     FROM workspace_users
     WHERE email = $1
     LIMIT 1`,
    [normalized]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    salt: row.salt,
    defaultModule: row.default_module || "overview",
    defaultThinking: row.default_thinking || "MEDIUM",
    createdAt: row.created_at.toISOString(),
  };
}

export async function findWorkspaceUserById(
  id: string
): Promise<StoredUserRecord | null> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    return memUsers.get(id) || null;
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    email: string;
    name: string;
    password_hash: string;
    salt: string;
    default_module: string;
    default_thinking: string;
    created_at: Date;
  }>(
    `SELECT id, email, name, password_hash, salt, default_module, default_thinking, created_at
     FROM workspace_users
     WHERE id = $1
     LIMIT 1`,
    [id]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    salt: row.salt,
    defaultModule: row.default_module || "overview",
    defaultThinking: row.default_thinking || "MEDIUM",
    createdAt: row.created_at.toISOString(),
  };
}

export async function createWorkspaceUser(params: {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  salt: string;
}): Promise<StoredUserRecord> {
  await ensureVectorSchema();
  const normalized = params.email.trim().toLowerCase();

  if (useInMemoryStore) {
    const record: StoredUserRecord = {
      id: params.id,
      email: normalized,
      name: params.name,
      passwordHash: params.passwordHash,
      salt: params.salt,
      defaultModule: "overview",
      defaultThinking: "MEDIUM",
      createdAt: new Date().toISOString(),
    };
    memUsers.set(params.id, record);
    return record;
  }

  const pool = getPool();
  const res = await pool.query<{ created_at: Date }>(
    `INSERT INTO workspace_users (id, email, name, password_hash, salt)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING created_at`,
    [params.id, normalized, params.name, params.passwordHash, params.salt]
  );
  return {
    id: params.id,
    email: normalized,
    name: params.name,
    passwordHash: params.passwordHash,
    salt: params.salt,
    defaultModule: "overview",
    defaultThinking: "MEDIUM",
    createdAt: res.rows[0].created_at.toISOString(),
  };
}

export async function updateWorkspaceUserProfile(params: {
  userId: string;
  name: string;
  defaultModule?: string;
  defaultThinking?: string;
}): Promise<void> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const existing = memUsers.get(params.userId);
    if (existing) {
      memUsers.set(params.userId, {
        ...existing,
        name: params.name,
        defaultModule: params.defaultModule || existing.defaultModule,
        defaultThinking: params.defaultThinking || existing.defaultThinking,
      });
    }
    return;
  }

  const pool = getPool();
  await pool.query(
    `UPDATE workspace_users
     SET name = $2,
         default_module = COALESCE($3, default_module),
         default_thinking = COALESCE($4, default_thinking)
     WHERE id = $1`,
    [
      params.userId,
      params.name,
      params.defaultModule || null,
      params.defaultThinking || null,
    ]
  );
}

// ============================================================================
// Documents & pgvector Chunks (Page-Aware)
// ============================================================================

export async function insertDocumentWithChunks(params: {
  id: string;
  ownerId: string;
  name: string;
  sizeLabel: string;
  mimeType: string;
  fileType: string;
  pageCount: number | null;
  blobUrl: string | null;
  blobPathname: string | null;
  previewExcerpt: string;
  sourceText: string | null;
  chunks: Array<{ content: string; pageNumber: number | null; embedding: number[] }>;
}): Promise<void> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    memDocuments.set(params.id, {
      id: params.id,
      ownerId: params.ownerId,
      name: params.name,
      sizeLabel: params.sizeLabel,
      mimeType: params.mimeType,
      fileType: params.fileType,
      pageCount: params.pageCount,
      blobUrl: params.blobUrl,
      blobPathname: params.blobPathname,
      chunkCount: params.chunks.length,
      previewExcerpt: params.previewExcerpt,
      sourceText: params.sourceText,
      uploadedAt: new Date().toISOString(),
    });
    params.chunks.forEach((chunk, idx) => {
      memChunks.push({
        id: `${params.id}-chunk-${idx}`,
        ownerId: params.ownerId,
        documentId: params.id,
        chunkIndex: idx,
        pageNumber: chunk.pageNumber,
        content: chunk.content,
        embedding: chunk.embedding,
      });
    });
    return;
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO documents (
         id, owner_id, name, size_label, mime_type, file_type, page_count,
         blob_url, blob_pathname, chunk_count, preview_excerpt, source_text
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        params.id,
        params.ownerId,
        params.name,
        params.sizeLabel,
        params.mimeType,
        params.fileType,
        params.pageCount,
        params.blobUrl,
        params.blobPathname,
        params.chunks.length,
        params.previewExcerpt,
        params.sourceText,
      ]
    );

    for (let i = 0; i < params.chunks.length; i++) {
      const chunk = params.chunks[i];
      const vectorLiteral = `[${chunk.embedding.join(",")}]`;
      await client.query(
        `INSERT INTO document_chunks (id, document_id, chunk_index, page_number, content, embedding)
         VALUES ($1, $2, $3, $4, $5, $6::vector)`,
        [
          `${params.id}-chunk-${i}`,
          params.id,
          i,
          chunk.pageNumber,
          chunk.content,
          vectorLiteral,
        ]
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getStoredDocumentForOwner(
  id: string,
  ownerId: string
): Promise<StoredDocumentRecord | null> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const doc = memDocuments.get(id);
    if (!doc || doc.ownerId !== ownerId) return null;
    return doc;
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    owner_id: string;
    name: string;
    size_label: string;
    mime_type: string;
    file_type: string;
    page_count: number | null;
    blob_url: string | null;
    blob_pathname: string | null;
    chunk_count: number;
    preview_excerpt: string;
    source_text: string | null;
    uploaded_at: Date;
  }>(
    `SELECT id, owner_id, name, size_label, mime_type, file_type, page_count,
            blob_url, blob_pathname, chunk_count, preview_excerpt, source_text, uploaded_at
     FROM documents
     WHERE id = $1 AND owner_id = $2
     LIMIT 1`,
    [id, ownerId]
  );

  const r = res.rows[0];
  if (!r) return null;
  return {
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    sizeLabel: r.size_label,
    mimeType: r.mime_type,
    fileType: r.file_type || "text",
    pageCount: r.page_count,
    blobUrl: r.blob_url,
    blobPathname: r.blob_pathname,
    chunkCount: r.chunk_count,
    previewExcerpt: r.preview_excerpt,
    sourceText: r.source_text,
    uploadedAt: r.uploaded_at.toISOString(),
  };
}

export async function replaceDocumentChunks(params: {
  documentId: string;
  ownerId: string;
  previewExcerpt?: string;
  chunks: Array<{ content: string; pageNumber: number | null; embedding: number[] }>;
}): Promise<boolean> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const doc = memDocuments.get(params.documentId);
    if (!doc || doc.ownerId !== params.ownerId) return false;
    for (let i = memChunks.length - 1; i >= 0; i--) {
      if (memChunks[i].documentId === params.documentId) {
        memChunks.splice(i, 1);
      }
    }
    params.chunks.forEach((chunk, idx) => {
      memChunks.push({
        id: `${params.documentId}-chunk-${idx}`,
        ownerId: params.ownerId,
        documentId: params.documentId,
        chunkIndex: idx,
        pageNumber: chunk.pageNumber,
        content: chunk.content,
        embedding: chunk.embedding,
      });
    });
    memDocuments.set(params.documentId, {
      ...doc,
      chunkCount: params.chunks.length,
      previewExcerpt: params.previewExcerpt || doc.previewExcerpt,
      uploadedAt: new Date().toISOString(),
    });
    return true;
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const owned = await client.query<{ id: string }>(
      `SELECT id FROM documents WHERE id = $1 AND owner_id = $2 LIMIT 1`,
      [params.documentId, params.ownerId]
    );
    if (owned.rows.length === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    await client.query(`DELETE FROM document_chunks WHERE document_id = $1`, [
      params.documentId,
    ]);

    for (let i = 0; i < params.chunks.length; i++) {
      const chunk = params.chunks[i];
      const vectorLiteral = `[${chunk.embedding.join(",")}]`;
      await client.query(
        `INSERT INTO document_chunks (id, document_id, chunk_index, page_number, content, embedding)
         VALUES ($1, $2, $3, $4, $5, $6::vector)`,
        [
          `${params.documentId}-chunk-${i}`,
          params.documentId,
          i,
          chunk.pageNumber,
          chunk.content,
          vectorLiteral,
        ]
      );
    }

    await client.query(
      `UPDATE documents
       SET chunk_count = $2,
           preview_excerpt = COALESCE($3, preview_excerpt),
           uploaded_at = NOW()
       WHERE id = $1 AND owner_id = $4`,
      [
        params.documentId,
        params.chunks.length,
        params.previewExcerpt || null,
        params.ownerId,
      ]
    );

    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function searchSimilarChunks(params: {
  ownerId: string;
  queryEmbedding: number[];
  documentIds: string[];
  limit?: number;
}): Promise<
  Array<{
    documentId: string;
    documentName: string;
    chunkIndex: number;
    pageNumber: number | null;
    content: string;
    similarity: number;
  }>
> {
  await ensureVectorSchema();
  const limit = params.limit ?? 6;

  if (useInMemoryStore) {
    const allowedIds = new Set(params.documentIds);
    return memChunks
      .filter(
        (c) => c.ownerId === params.ownerId && allowedIds.has(c.documentId)
      )
      .map((c) => ({
        documentId: c.documentId,
        documentName: memDocuments.get(c.documentId)?.name || "Document",
        chunkIndex: c.chunkIndex,
        pageNumber: c.pageNumber,
        content: c.content,
        similarity: cosineSimilarity(params.queryEmbedding, c.embedding),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }

  const pool = getPool();
  const vectorLiteral = `[${params.queryEmbedding.join(",")}]`;

  const res = await pool.query<{
    document_id: string;
    document_name: string;
    chunk_index: number;
    page_number: number | null;
    content: string;
    similarity: number;
  }>(
    `SELECT
       dc.document_id,
       d.name AS document_name,
       dc.chunk_index,
       dc.page_number,
       dc.content,
       1 - (dc.embedding <=> $1::vector) AS similarity
     FROM document_chunks dc
     JOIN documents d ON d.id = dc.document_id
     WHERE d.owner_id = $2
       AND dc.document_id = ANY($3::text[])
     ORDER BY dc.embedding <=> $1::vector
     LIMIT $4`,
    [vectorLiteral, params.ownerId, params.documentIds, limit]
  );

  return res.rows.map((r) => {
    const sim = Number(r.similarity);
    return {
      documentId: r.document_id,
      documentName: r.document_name,
      chunkIndex: r.chunk_index,
      pageNumber: r.page_number,
      content: r.content,
      similarity: Number.isFinite(sim) ? sim : 0,
    };
  });
}

export async function getDocumentChunkStatus(
  ownerId: string,
  documentIds: string[]
): Promise<{ ownedCount: number; chunkCount: number }> {
  await ensureVectorSchema();
  if (documentIds.length === 0) {
    return { ownedCount: 0, chunkCount: 0 };
  }

  if (useInMemoryStore) {
    const ownedDocs = documentIds.filter((id) => {
      const doc = memDocuments.get(id);
      return Boolean(doc && doc.ownerId === ownerId);
    });
    const ownedSet = new Set(ownedDocs);
    const chunkCount = memChunks.filter(
      (c) => c.ownerId === ownerId && ownedSet.has(c.documentId)
    ).length;
    return { ownedCount: ownedDocs.length, chunkCount };
  }

  const pool = getPool();
  const res = await pool.query<{ owned_count: string; chunk_count: string }>(
    `SELECT
       COUNT(DISTINCT d.id)::text AS owned_count,
       COUNT(dc.id)::text AS chunk_count
     FROM documents d
     LEFT JOIN document_chunks dc ON dc.document_id = d.id
     WHERE d.owner_id = $1
       AND d.id = ANY($2::text[])`,
    [ownerId, documentIds]
  );

  return {
    ownedCount: Number(res.rows[0]?.owned_count || 0),
    chunkCount: Number(res.rows[0]?.chunk_count || 0),
  };
}

export async function listStoredDocuments(ownerId: string): Promise<
  Array<{
    id: string;
    name: string;
    sizeLabel: string;
    mimeType: string;
    fileType: string;
    pageCount: number | null;
    blobUrl: string | null;
    blobPathname: string | null;
    chunkCount: number;
    previewExcerpt: string;
    uploadedAt: string;
  }>
> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    return Array.from(memDocuments.values())
      .filter((d) => d.ownerId === ownerId)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .map((d) => ({
        id: d.id,
        name: d.name,
        sizeLabel: d.sizeLabel,
        mimeType: d.mimeType,
        fileType: d.fileType,
        pageCount: d.pageCount,
        blobUrl: d.blobUrl,
        blobPathname: d.blobPathname,
        chunkCount: d.chunkCount,
        previewExcerpt: d.previewExcerpt,
        uploadedAt: d.uploadedAt,
      }));
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    name: string;
    size_label: string;
    mime_type: string;
    file_type: string;
    page_count: number | null;
    blob_url: string | null;
    blob_pathname: string | null;
    chunk_count: number;
    preview_excerpt: string;
    uploaded_at: Date;
  }>(
    `SELECT id, name, size_label, mime_type, file_type, page_count,
            blob_url, blob_pathname, chunk_count, preview_excerpt, uploaded_at
     FROM documents
     WHERE owner_id = $1
     ORDER BY uploaded_at DESC`,
    [ownerId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    sizeLabel: r.size_label,
    mimeType: r.mime_type,
    fileType: r.file_type || "text",
    pageCount: r.page_count,
    blobUrl: r.blob_url,
    blobPathname: r.blob_pathname,
    chunkCount: r.chunk_count,
    previewExcerpt: r.preview_excerpt,
    uploadedAt: r.uploaded_at.toISOString(),
  }));
}

export async function deleteStoredDocument(
  id: string,
  ownerId: string
): Promise<{ deleted: boolean; blobUrl: string | null }> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const doc = memDocuments.get(id);
    if (!doc || doc.ownerId !== ownerId) {
      return { deleted: false, blobUrl: null };
    }
    memDocuments.delete(id);
    for (let i = memChunks.length - 1; i >= 0; i--) {
      if (memChunks[i].documentId === id && memChunks[i].ownerId === ownerId) {
        memChunks.splice(i, 1);
      }
    }
    return { deleted: true, blobUrl: doc.blobUrl ?? null };
  }

  const pool = getPool();
  const res = await pool.query<{ blob_url: string | null }>(
    `DELETE FROM documents WHERE id = $1 AND owner_id = $2 RETURNING blob_url`,
    [id, ownerId]
  );
  if (res.rows.length === 0) {
    return { deleted: false, blobUrl: null };
  }
  return { deleted: true, blobUrl: res.rows[0]?.blob_url ?? null };
}

// ============================================================================
// Conversations & Messages (Deduplicated, Owner-Scoped)
// ============================================================================

export async function upsertConversationMessages(params: {
  conversationId: string;
  ownerId: string;
  title: string;
  systemInstruction?: string;
  messages: Array<{ id: string; role: string; content: string; position?: number }>;
}): Promise<boolean> {
  await ensureVectorSchema();

  // Deduplicate incoming message array by ID while preserving order
  const deduped: Array<{ id: string; role: string; content: string; position: number }> = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < params.messages.length; i++) {
    const m = params.messages[i];
    if (!m.id || seenIds.has(m.id)) continue;
    seenIds.add(m.id);
    deduped.push({
      id: m.id,
      role: m.role === "user" ? "user" : "model",
      content: m.content,
      position: m.position ?? deduped.length,
    });
  }

  if (useInMemoryStore) {
    const existing = memConversations.get(params.conversationId);
    if (existing && existing.ownerId !== params.ownerId) {
      return false;
    }
    const now = new Date().toISOString();
    memConversations.set(params.conversationId, {
      id: params.conversationId,
      ownerId: params.ownerId,
      title: params.title,
      systemInstruction: params.systemInstruction ?? null,
      updatedAt: now,
      messages: deduped.map((m) => ({
        id: m.id,
        role: m.role === "user" ? "user" : "model",
        text: m.content,
        position: m.position,
        createdAt: now,
      })),
    });
    return true;
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const ownerCheck = await client.query<{ owner_id: string }>(
      `SELECT owner_id FROM conversations WHERE id = $1 LIMIT 1`,
      [params.conversationId]
    );
    if (
      ownerCheck.rows.length > 0 &&
      ownerCheck.rows[0].owner_id !== params.ownerId
    ) {
      await client.query("ROLLBACK");
      return false;
    }

    await client.query(
      `INSERT INTO conversations (id, owner_id, title, system_instruction, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (id) DO UPDATE
       SET title = EXCLUDED.title,
           system_instruction = EXCLUDED.system_instruction,
           updated_at = NOW()`,
      [
        params.conversationId,
        params.ownerId,
        params.title,
        params.systemInstruction ?? null,
      ]
    );

    for (const msg of deduped) {
      await client.query(
        `INSERT INTO conversation_messages (id, conversation_id, role, content, position)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE
         SET content = EXCLUDED.content,
             position = EXCLUDED.position`,
        [msg.id, params.conversationId, msg.role, msg.content, msg.position]
      );
    }

    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function listConversationsWithMessages(ownerId: string): Promise<
  Array<{
    id: string;
    title: string;
    systemInstruction: string | null;
    updatedAt: string;
    messages: Array<{
      id: string;
      role: "user" | "model";
      text: string;
      createdAt: string;
    }>;
  }>
> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    return Array.from(memConversations.values())
      .filter((c) => c.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => ({
        id: c.id,
        title: c.title,
        systemInstruction: c.systemInstruction,
        updatedAt: c.updatedAt,
        messages: [...c.messages]
          .sort((a, b) => a.position - b.position)
          .map((m) => ({
            id: m.id,
            role: m.role,
            text: m.text,
            createdAt: m.createdAt,
          })),
      }));
  }

  const pool = getPool();
  const convRes = await pool.query<{
    id: string;
    title: string;
    system_instruction: string | null;
    updated_at: Date;
  }>(
    `SELECT id, title, system_instruction, updated_at
     FROM conversations
     WHERE owner_id = $1
     ORDER BY updated_at DESC`,
    [ownerId]
  );

  if (convRes.rows.length === 0) {
    return [];
  }

  const convIds = convRes.rows.map((r) => r.id);
  const msgRes = await pool.query<{
    id: string;
    conversation_id: string;
    role: string;
    content: string;
    created_at: Date;
  }>(
    `SELECT id, conversation_id, role, content, created_at
     FROM conversation_messages
     WHERE conversation_id = ANY($1::text[])
     ORDER BY position ASC, created_at ASC`,
    [convIds]
  );

  const grouped = new Map<
    string,
    Array<{
      id: string;
      role: "user" | "model";
      text: string;
      createdAt: string;
    }>
  >();

  for (const row of msgRes.rows) {
    const arr = grouped.get(row.conversation_id) || [];
    arr.push({
      id: row.id,
      role: row.role === "user" ? "user" : "model",
      text: row.content,
      createdAt: row.created_at.toISOString(),
    });
    grouped.set(row.conversation_id, arr);
  }

  return convRes.rows.map((c) => ({
    id: c.id,
    title: c.title,
    systemInstruction: c.system_instruction,
    updatedAt: c.updated_at.toISOString(),
    messages: grouped.get(c.id) || [],
  }));
}

export async function deleteConversationById(
  id: string,
  ownerId: string
): Promise<boolean> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const existing = memConversations.get(id);
    if (!existing || existing.ownerId !== ownerId) return false;
    memConversations.delete(id);
    return true;
  }

  const pool = getPool();
  const res = await pool.query(
    `DELETE FROM conversations WHERE id = $1 AND owner_id = $2 RETURNING id`,
    [id, ownerId]
  );
  return res.rows.length > 0;
}

// ============================================================================
// Summaries
// ============================================================================

export async function insertSummary(
  summary: Omit<StoredSummaryRecord, "createdAt">
): Promise<StoredSummaryRecord> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const rec: StoredSummaryRecord = {
      ...summary,
      createdAt: new Date().toISOString(),
    };
    memSummaries.set(rec.id, rec);
    return rec;
  }

  const pool = getPool();
  const res = await pool.query<{ created_at: Date }>(
    `INSERT INTO summaries (
      id, owner_id, title, source_preview, executive_summary,
      key_takeaways, action_items, original_word_count, summary_word_count, length_mode
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10)
    RETURNING created_at`,
    [
      summary.id,
      summary.ownerId,
      summary.title,
      summary.sourcePreview,
      summary.executiveSummary,
      JSON.stringify(summary.keyTakeaways),
      JSON.stringify(summary.actionItems),
      summary.originalWordCount,
      summary.summaryWordCount,
      summary.lengthMode,
    ]
  );
  return {
    ...summary,
    createdAt: res.rows[0].created_at.toISOString(),
  };
}

export async function listSummaries(
  ownerId: string
): Promise<StoredSummaryRecord[]> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    return Array.from(memSummaries.values())
      .filter((s) => s.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    owner_id: string;
    title: string;
    source_preview: string;
    executive_summary: string;
    key_takeaways: string[];
    action_items: string[];
    original_word_count: number;
    summary_word_count: number;
    length_mode: "concise" | "balanced" | "comprehensive";
    created_at: Date;
  }>(
    `SELECT id, owner_id, title, source_preview, executive_summary,
            key_takeaways, action_items, original_word_count, summary_word_count,
            length_mode, created_at
     FROM summaries
     WHERE owner_id = $1
     ORDER BY created_at DESC`,
    [ownerId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    sourcePreview: r.source_preview,
    executiveSummary: r.executive_summary,
    keyTakeaways: Array.isArray(r.key_takeaways) ? r.key_takeaways : [],
    actionItems: Array.isArray(r.action_items) ? r.action_items : [],
    originalWordCount: r.original_word_count,
    summaryWordCount: r.summary_word_count,
    lengthMode: r.length_mode,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function deleteSummaryById(
  id: string,
  ownerId: string
): Promise<boolean> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const existing = memSummaries.get(id);
    if (!existing || existing.ownerId !== ownerId) return false;
    memSummaries.delete(id);
    return true;
  }

  const pool = getPool();
  const res = await pool.query(
    `DELETE FROM summaries WHERE id = $1 AND owner_id = $2 RETURNING id`,
    [id, ownerId]
  );
  return res.rows.length > 0;
}

// ============================================================================
// Content Analyses (Persisted per Account)
// ============================================================================

export async function insertAnalysis(
  analysis: Omit<StoredAnalysisRecord, "createdAt">
): Promise<StoredAnalysisRecord> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const rec: StoredAnalysisRecord = {
      ...analysis,
      createdAt: new Date().toISOString(),
    };
    memAnalyses.set(rec.id, rec);
    return rec;
  }

  const pool = getPool();
  const res = await pool.query<{ created_at: Date }>(
    `INSERT INTO content_analyses (
      id, owner_id, title, focus, overview, sentiment_label,
      sentiment_rationale, reading_audience, themes, entities, recommendations
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb)
    RETURNING created_at`,
    [
      analysis.id,
      analysis.ownerId,
      analysis.title,
      analysis.focus,
      analysis.overview,
      analysis.sentimentLabel,
      analysis.sentimentRationale,
      analysis.readingAudience,
      JSON.stringify(analysis.themes),
      JSON.stringify(analysis.entities),
      JSON.stringify(analysis.recommendations),
    ]
  );
  return {
    ...analysis,
    createdAt: res.rows[0].created_at.toISOString(),
  };
}

export async function listAnalyses(
  ownerId: string
): Promise<StoredAnalysisRecord[]> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    return Array.from(memAnalyses.values())
      .filter((a) => a.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    owner_id: string;
    title: string;
    focus: string;
    overview: string;
    sentiment_label: string;
    sentiment_rationale: string;
    reading_audience: string;
    themes: Array<{ name: string; evidence: string }>;
    entities: Array<{ name: string; category: string }>;
    recommendations: string[];
    created_at: Date;
  }>(
    `SELECT id, owner_id, title, focus, overview, sentiment_label,
            sentiment_rationale, reading_audience, themes, entities, recommendations, created_at
     FROM content_analyses
     WHERE owner_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [ownerId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    focus: r.focus,
    overview: r.overview,
    sentimentLabel: r.sentiment_label,
    sentimentRationale: r.sentiment_rationale,
    readingAudience: r.reading_audience,
    themes: Array.isArray(r.themes) ? r.themes : [],
    entities: Array.isArray(r.entities) ? r.entities : [],
    recommendations: Array.isArray(r.recommendations) ? r.recommendations : [],
    createdAt: r.created_at.toISOString(),
  }));
}

export async function deleteAnalysisById(
  id: string,
  ownerId: string
): Promise<boolean> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const existing = memAnalyses.get(id);
    if (!existing || existing.ownerId !== ownerId) return false;
    memAnalyses.delete(id);
    return true;
  }

  const pool = getPool();
  const res = await pool.query(
    `DELETE FROM content_analyses WHERE id = $1 AND owner_id = $2 RETURNING id`,
    [id, ownerId]
  );
  return res.rows.length > 0;
}

// ============================================================================
// Prompt Templates (Persisted per Account)
// ============================================================================

export async function upsertPromptTemplate(
  tpl: Omit<StoredPromptTemplateRecord, "createdAt">
): Promise<StoredPromptTemplateRecord> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const existing = memTemplates.get(tpl.id);
    if (existing && existing.ownerId !== tpl.ownerId) {
      throw new Error("Template belongs to another account.");
    }
    const rec: StoredPromptTemplateRecord = {
      ...tpl,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    memTemplates.set(rec.id, rec);
    return rec;
  }

  const pool = getPool();
  const res = await pool.query<{ created_at: Date }>(
    `INSERT INTO prompt_templates (
      id, owner_id, name, description, prompting_mode, system_instruction,
      user_prompt, few_shot_examples, output_format, thinking_level
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)
    ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name,
        description = EXCLUDED.description,
        prompting_mode = EXCLUDED.prompting_mode,
        system_instruction = EXCLUDED.system_instruction,
        user_prompt = EXCLUDED.user_prompt,
        few_shot_examples = EXCLUDED.few_shot_examples,
        output_format = EXCLUDED.output_format,
        thinking_level = EXCLUDED.thinking_level
    WHERE prompt_templates.owner_id = $2
    RETURNING created_at`,
    [
      tpl.id,
      tpl.ownerId,
      tpl.name,
      tpl.description,
      tpl.promptingMode,
      tpl.systemInstruction,
      tpl.userPrompt,
      JSON.stringify(tpl.fewShotExamples || []),
      tpl.outputFormat,
      tpl.thinkingLevel,
    ]
  );

  if (res.rows.length === 0) {
    throw new Error("Template belongs to another account.");
  }

  return {
    ...tpl,
    createdAt: res.rows[0].created_at.toISOString(),
  };
}

export async function listPromptTemplates(
  ownerId: string
): Promise<StoredPromptTemplateRecord[]> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    return Array.from(memTemplates.values())
      .filter((t) => t.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    owner_id: string;
    name: string;
    description: string;
    prompting_mode: "zero-shot" | "few-shot" | "structured";
    system_instruction: string;
    user_prompt: string;
    few_shot_examples: Array<{ id: string; input: string; output: string }>;
    output_format: "markdown" | "json" | "plain";
    thinking_level: "LOW" | "MEDIUM" | "HIGH";
    created_at: Date;
  }>(
    `SELECT id, owner_id, name, description, prompting_mode, system_instruction,
            user_prompt, few_shot_examples, output_format, thinking_level, created_at
     FROM prompt_templates
     WHERE owner_id = $1
     ORDER BY created_at DESC`,
    [ownerId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    description: r.description,
    promptingMode: r.prompting_mode,
    systemInstruction: r.system_instruction,
    userPrompt: r.user_prompt,
    fewShotExamples: Array.isArray(r.few_shot_examples) ? r.few_shot_examples : [],
    outputFormat: r.output_format,
    thinkingLevel: r.thinking_level,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function deletePromptTemplateById(
  id: string,
  ownerId: string
): Promise<boolean> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const existing = memTemplates.get(id);
    if (!existing || existing.ownerId !== ownerId) return false;
    memTemplates.delete(id);
    return true;
  }

  const pool = getPool();
  const res = await pool.query(
    `DELETE FROM prompt_templates WHERE id = $1 AND owner_id = $2 RETURNING id`,
    [id, ownerId]
  );
  return res.rows.length > 0;
}

// ============================================================================
// Notifications
// ============================================================================

export async function listNotifications(
  ownerId: string
): Promise<StoredNotificationRecord[]> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    return Array.from(memNotifications.values())
      .filter((n) => n.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
  }

  const pool = getPool();
  const res = await pool.query<{
    id: string;
    owner_id: string;
    title: string;
    subtitle: string;
    type: "success" | "indigo" | "error";
    is_read: boolean;
    target_section: string | null;
    target_id: string | null;
    created_at: Date;
  }>(
    `SELECT id, owner_id, title, subtitle, type, is_read, target_section, target_id, created_at
     FROM notifications
     WHERE owner_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [ownerId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    subtitle: r.subtitle,
    type: r.type,
    read: r.is_read,
    targetSection: r.target_section,
    targetId: r.target_id,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function createNotification(
  notif: Omit<StoredNotificationRecord, "createdAt">
): Promise<StoredNotificationRecord> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const rec: StoredNotificationRecord = {
      ...notif,
      createdAt: new Date().toISOString(),
    };
    memNotifications.set(rec.id, rec);
    return rec;
  }

  const pool = getPool();
  const res = await pool.query<{ created_at: Date }>(
    `INSERT INTO notifications (id, owner_id, title, subtitle, type, is_read, target_section, target_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (id) DO NOTHING
     RETURNING created_at`,
    [
      notif.id,
      notif.ownerId,
      notif.title,
      notif.subtitle,
      notif.type,
      notif.read,
      notif.targetSection ?? null,
      notif.targetId ?? null,
    ]
  );
  return {
    ...notif,
    createdAt: (res.rows[0]?.created_at || new Date()).toISOString(),
  };
}

export async function markNotificationRead(
  id: string,
  ownerId: string
): Promise<boolean> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const existing = memNotifications.get(id);
    if (!existing || existing.ownerId !== ownerId) return false;
    memNotifications.set(id, { ...existing, read: true });
    return true;
  }

  const pool = getPool();
  const res = await pool.query(
    `UPDATE notifications SET is_read = TRUE WHERE id = $1 AND owner_id = $2 RETURNING id`,
    [id, ownerId]
  );
  return res.rows.length > 0;
}

export async function markAllNotificationsRead(ownerId: string): Promise<void> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    for (const [id, n] of memNotifications.entries()) {
      if (n.ownerId === ownerId) {
        memNotifications.set(id, { ...n, read: true });
      }
    }
    return;
  }

  const pool = getPool();
  await pool.query(
    `UPDATE notifications SET is_read = TRUE WHERE owner_id = $1`,
    [ownerId]
  );
}

export async function clearNotifications(ownerId: string): Promise<void> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    for (const [id, n] of memNotifications.entries()) {
      if (n.ownerId === ownerId) {
        memNotifications.delete(id);
      }
    }
    return;
  }

  const pool = getPool();
  await pool.query(`DELETE FROM notifications WHERE owner_id = $1`, [ownerId]);
}

// ============================================================================
// Insights & Server-Backed Search
// ============================================================================

export async function getWorkspaceInsights(
  ownerId: string
): Promise<WorkspaceInsightsData> {
  await ensureVectorSchema();

  if (useInMemoryStore) {
    const docs = Array.from(memDocuments.values())
      .filter((d) => d.ownerId === ownerId)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    const convs = Array.from(memConversations.values())
      .filter((c) => c.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const sums = Array.from(memSummaries.values()).filter(
      (s) => s.ownerId === ownerId
    );
    const analyses = Array.from(memAnalyses.values()).filter(
      (a) => a.ownerId === ownerId
    );
    return {
      totalConversations: convs.length,
      totalMessages: convs.reduce((acc, c) => acc + c.messages.length, 0),
      totalDocuments: docs.length,
      totalChunks: docs.reduce((acc, d) => acc + d.chunkCount, 0),
      totalSummaries: sums.length,
      analysesCount: analyses.length,
      recentDocuments: docs.slice(0, 4).map((d) => ({
        id: d.id,
        name: d.name,
        chunkCount: d.chunkCount,
        sizeLabel: d.sizeLabel,
        pageCount: d.pageCount,
        fileType: d.fileType,
        uploadedAt: d.uploadedAt,
      })),
      recentConversations: convs.slice(0, 4).map((c) => ({
        id: c.id,
        title: c.title,
        messageCount: c.messages.length,
        updatedAt: c.updatedAt,
      })),
    };
  }

  const pool = getPool();
  const [docStats, convStats, sumStats, anaStats, recentDocs, recentConvs] =
    await Promise.all([
      pool.query<{ total_docs: string; total_chunks: string }>(
        `SELECT COUNT(*)::text AS total_docs, COALESCE(SUM(chunk_count), 0)::text AS total_chunks
         FROM documents WHERE owner_id = $1`,
        [ownerId]
      ),
      pool.query<{ total_convs: string; total_msgs: string }>(
        `SELECT COUNT(DISTINCT c.id)::text AS total_convs, COUNT(m.id)::text AS total_msgs
         FROM conversations c
         LEFT JOIN conversation_messages m ON m.conversation_id = c.id
         WHERE c.owner_id = $1`,
        [ownerId]
      ),
      pool.query<{ total_sums: string }>(
        `SELECT COUNT(*)::text AS total_sums FROM summaries WHERE owner_id = $1`,
        [ownerId]
      ),
      pool.query<{ total_analyses: string }>(
        `SELECT COUNT(*)::text AS total_analyses FROM content_analyses WHERE owner_id = $1`,
        [ownerId]
      ),
      pool.query<{
        id: string;
        name: string;
        chunk_count: number;
        size_label: string;
        page_count: number | null;
        file_type: string;
        uploaded_at: Date;
      }>(
        `SELECT id, name, chunk_count, size_label, page_count, file_type, uploaded_at
         FROM documents WHERE owner_id = $1
         ORDER BY uploaded_at DESC LIMIT 4`,
        [ownerId]
      ),
      pool.query<{
        id: string;
        title: string;
        message_count: string;
        updated_at: Date;
      }>(
        `SELECT c.id, c.title, COUNT(m.id)::text AS message_count, c.updated_at
         FROM conversations c
         LEFT JOIN conversation_messages m ON m.conversation_id = c.id
         WHERE c.owner_id = $1
         GROUP BY c.id
         ORDER BY c.updated_at DESC
         LIMIT 4`,
        [ownerId]
      ),
    ]);

  return {
    totalConversations: Number(convStats.rows[0]?.total_convs || 0),
    totalMessages: Number(convStats.rows[0]?.total_msgs || 0),
    totalDocuments: Number(docStats.rows[0]?.total_docs || 0),
    totalChunks: Number(docStats.rows[0]?.total_chunks || 0),
    totalSummaries: Number(sumStats.rows[0]?.total_sums || 0),
    analysesCount: Number(anaStats.rows[0]?.total_analyses || 0),
    recentDocuments: recentDocs.rows.map((d) => ({
      id: d.id,
      name: d.name,
      chunkCount: d.chunk_count,
      sizeLabel: d.size_label,
      pageCount: d.page_count,
      fileType: d.file_type || "text",
      uploadedAt: d.uploaded_at.toISOString(),
    })),
    recentConversations: recentConvs.rows.map((c) => ({
      id: c.id,
      title: c.title,
      messageCount: Number(c.message_count || 0),
      updatedAt: c.updated_at.toISOString(),
    })),
  };
}

export async function searchWorkspace(
  ownerId: string,
  rawQuery: string
): Promise<WorkspaceSearchHit[]> {
  await ensureVectorSchema();
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const [convs, docs, sums, analyses, templates] = await Promise.all([
    listConversationsWithMessages(ownerId),
    listStoredDocuments(ownerId),
    listSummaries(ownerId),
    listAnalyses(ownerId),
    listPromptTemplates(ownerId),
  ]);

  const hits: WorkspaceSearchHit[] = [];

  for (const c of convs) {
    if (
      c.title.toLowerCase().includes(q) ||
      c.messages.some((m) => m.text.toLowerCase().includes(q))
    ) {
      hits.push({
        id: c.id,
        label: c.title,
        subtitle: `${c.messages.length} messages`,
        category: "Conversations",
        section: "ai-chat",
        targetId: c.id,
      });
    }
  }

  for (const d of docs) {
    if (
      d.name.toLowerCase().includes(q) ||
      d.previewExcerpt.toLowerCase().includes(q)
    ) {
      hits.push({
        id: d.id,
        label: d.name,
        subtitle: `${d.chunkCount} chunks · ${d.sizeLabel}${
          d.pageCount ? ` · ${d.pageCount} pages` : ""
        }`,
        category: "Documents",
        section: "document-intelligence",
        targetId: d.id,
      });
    }
  }

  for (const s of sums) {
    if (
      s.title.toLowerCase().includes(q) ||
      s.executiveSummary.toLowerCase().includes(q)
    ) {
      hits.push({
        id: s.id,
        label: s.title,
        subtitle: `${s.keyTakeaways.length} takeaways · ${s.lengthMode}`,
        category: "Summaries",
        section: "ai-summarizer",
        targetId: s.id,
      });
    }
  }

  for (const a of analyses) {
    if (
      a.title.toLowerCase().includes(q) ||
      a.overview.toLowerCase().includes(q)
    ) {
      hits.push({
        id: a.id,
        label: a.title,
        subtitle: `${a.sentimentLabel} · ${a.themes.length} themes`,
        category: "Analyses",
        section: "content-analysis",
        targetId: a.id,
      });
    }
  }

  for (const t of templates) {
    if (
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.userPrompt.toLowerCase().includes(q)
    ) {
      hits.push({
        id: t.id,
        label: t.name,
        subtitle: `${t.promptingMode} · ${t.outputFormat}`,
        category: "Prompt Templates",
        section: "prompt-studio",
        targetId: t.id,
      });
    }
  }

  return hits.slice(0, 15);
}
