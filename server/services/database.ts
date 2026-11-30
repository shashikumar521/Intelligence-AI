import { Pool } from "pg";
import { EMBEDDING_DIMENSIONS } from "./embeddings.ts";
import { ServiceConfigurationError } from "./groq.ts";

let poolInstance: Pool | null = null;
let schemaInitialized = false;
let useMockDatabase = false;

export interface StoredUserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  salt: string;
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

export interface WorkspaceInsightsData {
  totalConversations: number;
  totalMessages: number;
  totalDocuments: number;
  totalChunks: number;
  totalSummaries: number;
  recentDocuments: Array<{
    id: string;
    name: string;
    chunkCount: number;
    sizeLabel: string;
    uploadedAt: string;
  }>;
  recentConversations: Array<{
    id: string;
    title: string;
    messageCount: number;
    updatedAt: string;
  }>;
}

// In-memory store fallback (used only when external PostgreSQL is unavailable)
interface MockDocumentRecord {
  id: string;
  ownerId: string;
  name: string;
  sizeLabel: string;
  mimeType: string;
  blobUrl: string | null;
  blobPathname: string | null;
  chunkCount: number;
  previewExcerpt: string;
  uploadedAt: string;
}

interface MockChunkRecord {
  id: string;
  ownerId: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
}

interface MockConversationRecord {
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

const mockUsers = new Map<string, StoredUserRecord>();
const mockDocuments = new Map<string, MockDocumentRecord>();
const mockChunks: MockChunkRecord[] = [];
const mockConversations = new Map<string, MockConversationRecord>();
const mockNotifications = new Map<string, StoredNotificationRecord>();
const mockSummaries = new Map<string, StoredSummaryRecord>();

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

function activateMockDatabase() {
  if (!useMockDatabase) {
    console.log(
      "[database] Using in-memory store (external PostgreSQL unavailable)."
    );
    useMockDatabase = true;
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function isUsingInMemoryFallback(): boolean {
  return useMockDatabase;
}

function createMockPool(): Pool {
  const mockClient = {
    query: async () => ({ rows: [] }),
    release: () => {},
  };
  return {
    query: async () => ({ rows: [] }),
    connect: async () => mockClient,
    on: () => {},
  } as unknown as Pool;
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

  if (!useMockDatabase && isPlaceholderDatabaseUrl(connectionString)) {
    activateMockDatabase();
  }

  if (useMockDatabase) {
    return createMockPool();
  }

  if (!poolInstance) {
    try {
      const pool = new Pool({
        connectionString,
        connectionTimeoutMillis: 3000,
        ssl: connectionString.includes("localhost")
          ? undefined
          : { rejectUnauthorized: false },
      });
      pool.on("error", () => {
        activateMockDatabase();
      });
      poolInstance = pool;
    } catch {
      activateMockDatabase();
      poolInstance = createMockPool();
    }
  }
  return poolInstance;
}

export async function ensureVectorSchema(): Promise<void> {
  if (schemaInitialized || useMockDatabase) return;
  const pool = getPool();

  try {
    await pool.query("CREATE EXTENSION IF NOT EXISTS vector;");

    await pool.query(`
      CREATE TABLE IF NOT EXISTS workspace_users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL DEFAULT 'legacy',
        name TEXT NOT NULL,
        size_label TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        blob_url TEXT,
        blob_pathname TEXT,
        chunk_count INTEGER NOT NULL DEFAULT 0,
        preview_excerpt TEXT NOT NULL,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      ALTER TABLE documents
      ADD COLUMN IF NOT EXISTS owner_id TEXT NOT NULL DEFAULT 'legacy';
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
        content TEXT NOT NULL,
        embedding vector(${EMBEDDING_DIMENSIONS}) NOT NULL
      );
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
  } catch {
    activateMockDatabase();
  }
}

export async function findWorkspaceUserByEmail(
  email: string
): Promise<StoredUserRecord | null> {
  await ensureVectorSchema();
  const normalized = email.trim().toLowerCase();

  if (useMockDatabase) {
    for (const u of mockUsers.values()) {
      if (u.email === normalized) return u;
    }
    return null;
  }

  try {
    const pool = getPool();
    const res = await pool.query<{
      id: string;
      email: string;
      name: string;
      password_hash: string;
      salt: string;
      created_at: Date;
    }>(
      `SELECT id, email, name, password_hash, salt, created_at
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
      createdAt: row.created_at.toISOString(),
    };
  } catch {
    activateMockDatabase();
    return findWorkspaceUserByEmail(email);
  }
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

  if (useMockDatabase) {
    const record: StoredUserRecord = {
      id: params.id,
      email: normalized,
      name: params.name,
      passwordHash: params.passwordHash,
      salt: params.salt,
      createdAt: new Date().toISOString(),
    };
    mockUsers.set(params.id, record);
    return record;
  }

  try {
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
      createdAt: res.rows[0].created_at.toISOString(),
    };
  } catch {
    activateMockDatabase();
    return createWorkspaceUser(params);
  }
}

export async function updateWorkspaceUserName(
  userId: string,
  name: string
): Promise<void> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const existing = mockUsers.get(userId);
    if (existing) {
      mockUsers.set(userId, { ...existing, name });
    }
    return;
  }

  try {
    const pool = getPool();
    await pool.query(`UPDATE workspace_users SET name = $2 WHERE id = $1`, [
      userId,
      name,
    ]);
  } catch {
    activateMockDatabase();
    await updateWorkspaceUserName(userId, name);
  }
}

export async function insertDocumentWithChunks(params: {
  id: string;
  ownerId: string;
  name: string;
  sizeLabel: string;
  mimeType: string;
  blobUrl: string | null;
  blobPathname: string | null;
  previewExcerpt: string;
  chunks: Array<{ content: string; embedding: number[] }>;
}): Promise<void> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    mockDocuments.set(params.id, {
      id: params.id,
      ownerId: params.ownerId,
      name: params.name,
      sizeLabel: params.sizeLabel,
      mimeType: params.mimeType,
      blobUrl: params.blobUrl,
      blobPathname: params.blobPathname,
      chunkCount: params.chunks.length,
      previewExcerpt: params.previewExcerpt,
      uploadedAt: new Date().toISOString(),
    });
    params.chunks.forEach((chunk, idx) => {
      mockChunks.push({
        id: `${params.id}-chunk-${idx}`,
        ownerId: params.ownerId,
        documentId: params.id,
        chunkIndex: idx,
        content: chunk.content,
        embedding: chunk.embedding,
      });
    });
    return;
  }

  const pool = getPool();
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO documents (id, owner_id, name, size_label, mime_type, blob_url, blob_pathname, chunk_count, preview_excerpt)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        params.id,
        params.ownerId,
        params.name,
        params.sizeLabel,
        params.mimeType,
        params.blobUrl,
        params.blobPathname,
        params.chunks.length,
        params.previewExcerpt,
      ]
    );

    for (let i = 0; i < params.chunks.length; i++) {
      const chunk = params.chunks[i];
      const vectorLiteral = `[${chunk.embedding.join(",")}]`;
      await client.query(
        `INSERT INTO document_chunks (id, document_id, chunk_index, content, embedding)
         VALUES ($1, $2, $3, $4, $5::vector)`,
        [`${params.id}-chunk-${i}`, params.id, i, chunk.content, vectorLiteral]
      );
    }

    await client.query("COMMIT");
  } catch {
    await client?.query("ROLLBACK").catch(() => {});
    activateMockDatabase();
    await insertDocumentWithChunks(params);
  } finally {
    client?.release();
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
    content: string;
    similarity: number;
  }>
> {
  await ensureVectorSchema();
  const limit = params.limit ?? 6;

  if (useMockDatabase) {
    const allowedIds = new Set(params.documentIds);
    return mockChunks
      .filter(
        (c) => c.ownerId === params.ownerId && allowedIds.has(c.documentId)
      )
      .map((c) => ({
        documentId: c.documentId,
        documentName: mockDocuments.get(c.documentId)?.name || "Document",
        chunkIndex: c.chunkIndex,
        content: c.content,
        similarity: cosineSimilarity(params.queryEmbedding, c.embedding),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }

  try {
    const pool = getPool();
    const vectorLiteral = `[${params.queryEmbedding.join(",")}]`;

    const res = await pool.query<{
      document_id: string;
      document_name: string;
      chunk_index: number;
      content: string;
      similarity: number;
    }>(
      `SELECT
         dc.document_id,
         d.name AS document_name,
         dc.chunk_index,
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

    return res.rows.map((r) => ({
      documentId: r.document_id,
      documentName: r.document_name,
      chunkIndex: r.chunk_index,
      content: r.content,
      similarity: Number(r.similarity),
    }));
  } catch {
    activateMockDatabase();
    return searchSimilarChunks(params);
  }
}

export async function listStoredDocuments(ownerId: string): Promise<
  Array<{
    id: string;
    name: string;
    sizeLabel: string;
    mimeType: string;
    blobUrl: string | null;
    chunkCount: number;
    previewExcerpt: string;
    uploadedAt: string;
  }>
> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    return Array.from(mockDocuments.values())
      .filter((d) => d.ownerId === ownerId)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }

  try {
    const pool = getPool();
    const res = await pool.query<{
      id: string;
      name: string;
      size_label: string;
      mime_type: string;
      blob_url: string | null;
      chunk_count: number;
      preview_excerpt: string;
      uploaded_at: Date;
    }>(
      `SELECT id, name, size_label, mime_type, blob_url, chunk_count, preview_excerpt, uploaded_at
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
      blobUrl: r.blob_url,
      chunkCount: r.chunk_count,
      previewExcerpt: r.preview_excerpt,
      uploadedAt: r.uploaded_at.toISOString(),
    }));
  } catch {
    activateMockDatabase();
    return listStoredDocuments(ownerId);
  }
}

export async function deleteStoredDocument(
  id: string,
  ownerId: string
): Promise<{ deleted: boolean; blobUrl: string | null }> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const doc = mockDocuments.get(id);
    if (!doc || doc.ownerId !== ownerId) {
      return { deleted: false, blobUrl: null };
    }
    mockDocuments.delete(id);
    for (let i = mockChunks.length - 1; i >= 0; i--) {
      if (mockChunks[i].documentId === id && mockChunks[i].ownerId === ownerId) {
        mockChunks.splice(i, 1);
      }
    }
    return { deleted: true, blobUrl: doc.blobUrl ?? null };
  }

  try {
    const pool = getPool();
    const res = await pool.query<{ blob_url: string | null }>(
      `DELETE FROM documents WHERE id = $1 AND owner_id = $2 RETURNING blob_url`,
      [id, ownerId]
    );
    if (res.rows.length === 0) {
      return { deleted: false, blobUrl: null };
    }
    return { deleted: true, blobUrl: res.rows[0]?.blob_url ?? null };
  } catch {
    activateMockDatabase();
    return deleteStoredDocument(id, ownerId);
  }
}

export async function upsertConversationMessages(params: {
  conversationId: string;
  ownerId: string;
  title: string;
  systemInstruction?: string;
  messages: Array<{ id: string; role: string; content: string; position?: number }>;
}): Promise<boolean> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const existing = mockConversations.get(params.conversationId);
    if (existing && existing.ownerId !== params.ownerId) {
      return false;
    }
    const now = new Date().toISOString();
    mockConversations.set(params.conversationId, {
      id: params.conversationId,
      ownerId: params.ownerId,
      title: params.title,
      systemInstruction: params.systemInstruction ?? null,
      updatedAt: now,
      messages: params.messages.map((m, idx) => ({
        id: m.id,
        role: m.role === "user" ? "user" : "model",
        text: m.content,
        position: m.position ?? idx,
        createdAt: now,
      })),
    });
    return true;
  }

  const pool = getPool();
  let client;
  try {
    client = await pool.connect();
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

    for (let i = 0; i < params.messages.length; i++) {
      const msg = params.messages[i];
      const pos = msg.position ?? i;
      await client.query(
        `INSERT INTO conversation_messages (id, conversation_id, role, content, position)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE
         SET content = EXCLUDED.content,
             position = EXCLUDED.position`,
        [msg.id, params.conversationId, msg.role, msg.content, pos]
      );
    }

    await client.query("COMMIT");
    return true;
  } catch {
    await client?.query("ROLLBACK").catch(() => {});
    activateMockDatabase();
    return upsertConversationMessages(params);
  } finally {
    client?.release();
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

  if (useMockDatabase) {
    return Array.from(mockConversations.values())
      .filter((c) => c.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => ({
        id: c.id,
        title: c.title,
        systemInstruction: c.systemInstruction,
        updatedAt: c.updatedAt,
        messages: c.messages.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          createdAt: m.createdAt,
        })),
      }));
  }

  try {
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
  } catch {
    activateMockDatabase();
    return listConversationsWithMessages(ownerId);
  }
}

export async function deleteConversationById(
  id: string,
  ownerId: string
): Promise<boolean> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const existing = mockConversations.get(id);
    if (!existing || existing.ownerId !== ownerId) return false;
    mockConversations.delete(id);
    return true;
  }

  try {
    const pool = getPool();
    const res = await pool.query(
      `DELETE FROM conversations WHERE id = $1 AND owner_id = $2 RETURNING id`,
      [id, ownerId]
    );
    return res.rows.length > 0;
  } catch {
    activateMockDatabase();
    return deleteConversationById(id, ownerId);
  }
}

export async function insertSummary(
  summary: Omit<StoredSummaryRecord, "createdAt">
): Promise<StoredSummaryRecord> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const rec: StoredSummaryRecord = {
      ...summary,
      createdAt: new Date().toISOString(),
    };
    mockSummaries.set(rec.id, rec);
    return rec;
  }

  try {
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
  } catch {
    activateMockDatabase();
    return insertSummary(summary);
  }
}

export async function listSummaries(
  ownerId: string
): Promise<StoredSummaryRecord[]> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    return Array.from(mockSummaries.values())
      .filter((s) => s.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  try {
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
  } catch {
    activateMockDatabase();
    return listSummaries(ownerId);
  }
}

export async function listNotifications(
  ownerId: string
): Promise<StoredNotificationRecord[]> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    return Array.from(mockNotifications.values())
      .filter((n) => n.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
  }

  try {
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
  } catch {
    activateMockDatabase();
    return listNotifications(ownerId);
  }
}

export async function createNotification(
  notif: Omit<StoredNotificationRecord, "createdAt">
): Promise<StoredNotificationRecord> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const rec: StoredNotificationRecord = {
      ...notif,
      createdAt: new Date().toISOString(),
    };
    mockNotifications.set(rec.id, rec);
    return rec;
  }

  try {
    const pool = getPool();
    const res = await pool.query<{ created_at: Date }>(
      `INSERT INTO notifications (id, owner_id, title, subtitle, type, is_read, target_section, target_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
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
      createdAt: res.rows[0].created_at.toISOString(),
    };
  } catch {
    activateMockDatabase();
    return createNotification(notif);
  }
}

export async function markNotificationRead(
  id: string,
  ownerId: string
): Promise<boolean> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const existing = mockNotifications.get(id);
    if (!existing || existing.ownerId !== ownerId) return false;
    mockNotifications.set(id, { ...existing, read: true });
    return true;
  }

  try {
    const pool = getPool();
    const res = await pool.query(
      `UPDATE notifications SET is_read = TRUE WHERE id = $1 AND owner_id = $2 RETURNING id`,
      [id, ownerId]
    );
    return res.rows.length > 0;
  } catch {
    activateMockDatabase();
    return markNotificationRead(id, ownerId);
  }
}

export async function markAllNotificationsRead(ownerId: string): Promise<void> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    for (const [id, n] of mockNotifications.entries()) {
      if (n.ownerId === ownerId) {
        mockNotifications.set(id, { ...n, read: true });
      }
    }
    return;
  }

  try {
    const pool = getPool();
    await pool.query(
      `UPDATE notifications SET is_read = TRUE WHERE owner_id = $1`,
      [ownerId]
    );
  } catch {
    activateMockDatabase();
    await markAllNotificationsRead(ownerId);
  }
}

export async function clearNotifications(ownerId: string): Promise<void> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    for (const [id, n] of mockNotifications.entries()) {
      if (n.ownerId === ownerId) {
        mockNotifications.delete(id);
      }
    }
    return;
  }

  try {
    const pool = getPool();
    await pool.query(`DELETE FROM notifications WHERE owner_id = $1`, [
      ownerId,
    ]);
  } catch {
    activateMockDatabase();
    await clearNotifications(ownerId);
  }
}

export async function getWorkspaceInsights(
  ownerId: string
): Promise<WorkspaceInsightsData> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const docs = Array.from(mockDocuments.values())
      .filter((d) => d.ownerId === ownerId)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    const convs = Array.from(mockConversations.values())
      .filter((c) => c.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const sums = Array.from(mockSummaries.values()).filter(
      (s) => s.ownerId === ownerId
    );
    return {
      totalConversations: convs.length,
      totalMessages: convs.reduce((acc, c) => acc + c.messages.length, 0),
      totalDocuments: docs.length,
      totalChunks: docs.reduce((acc, d) => acc + d.chunkCount, 0),
      totalSummaries: sums.length,
      recentDocuments: docs.slice(0, 4).map((d) => ({
        id: d.id,
        name: d.name,
        chunkCount: d.chunkCount,
        sizeLabel: d.sizeLabel,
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

  try {
    const pool = getPool();
    const [docStats, convStats, sumStats, recentDocs, recentConvs] =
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
        pool.query<{
          id: string;
          name: string;
          chunk_count: number;
          size_label: string;
          uploaded_at: Date;
        }>(
          `SELECT id, name, chunk_count, size_label, uploaded_at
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
      recentDocuments: recentDocs.rows.map((d) => ({
        id: d.id,
        name: d.name,
        chunkCount: d.chunk_count,
        sizeLabel: d.size_label,
        uploadedAt: d.uploaded_at.toISOString(),
      })),
      recentConversations: recentConvs.rows.map((c) => ({
        id: c.id,
        title: c.title,
        messageCount: Number(c.message_count || 0),
        updatedAt: c.updated_at.toISOString(),
      })),
    };
  } catch {
    activateMockDatabase();
    return getWorkspaceInsights(ownerId);
  }
}
