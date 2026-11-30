import { Pool } from "pg";
import { EMBEDDING_DIMENSIONS } from "./embeddings.ts";
import { ServiceConfigurationError } from "./groq.ts";

let poolInstance: Pool | null = null;
let schemaInitialized = false;
let useMockDatabase = false;

// In-memory mock fallback store (data lost on container sleep)
interface MockDocumentRecord {
  id: string;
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
  documentId: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
}

interface MockConversationRecord {
  id: string;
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

const mockDocuments = new Map<string, MockDocumentRecord>();
const mockChunks: MockChunkRecord[] = [];
const mockConversations = new Map<string, MockConversationRecord>();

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
    if (
      user === "username" ||
      user === "user" ||
      pass === "password" ||
      host === "host" ||
      host === "example.com" ||
      host === "ep-example.us-east-2.aws.neon.tech"
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function activateMockDatabase() {
  if (!useMockDatabase) {
    console.log("[database] Using in-memory store (external PostgreSQL unavailable).");
    useMockDatabase = true;
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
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
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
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
        title TEXT NOT NULL,
        system_instruction TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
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

    schemaInitialized = true;
  } catch (err) {
    activateMockDatabase();
  }
}

export async function insertDocumentWithChunks(params: {
  id: string;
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
      `INSERT INTO documents (id, name, size_label, mime_type, blob_url, blob_pathname, chunk_count, preview_excerpt)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        params.id,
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
      .filter((c) => allowedIds.has(c.documentId))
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
       WHERE dc.document_id = ANY($2::text[])
       ORDER BY dc.embedding <=> $1::vector
       LIMIT $3`,
      [vectorLiteral, params.documentIds, limit]
    );

    return res.rows.map((r) => ({
      documentId: r.document_id,
      documentName: r.document_name,
      chunkIndex: r.chunk_index,
      content: r.content,
      similarity: Number(r.similarity),
    }));
  } catch (err) {
    activateMockDatabase();
    return searchSimilarChunks(params);
  }
}

export async function listStoredDocuments(): Promise<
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
    return Array.from(mockDocuments.values()).sort((a, b) =>
      b.uploadedAt.localeCompare(a.uploadedAt)
    );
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
       ORDER BY uploaded_at DESC`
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
  } catch (err) {
    activateMockDatabase();
    return listStoredDocuments();
  }
}

export async function deleteStoredDocument(
  id: string
): Promise<{ blobUrl: string | null }> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const doc = mockDocuments.get(id);
    mockDocuments.delete(id);
    for (let i = mockChunks.length - 1; i >= 0; i--) {
      if (mockChunks[i].documentId === id) {
        mockChunks.splice(i, 1);
      }
    }
    return { blobUrl: doc?.blobUrl ?? null };
  }

  try {
    const pool = getPool();
    const res = await pool.query<{ blob_url: string | null }>(
      `DELETE FROM documents WHERE id = $1 RETURNING blob_url`,
      [id]
    );
    return { blobUrl: res.rows[0]?.blob_url ?? null };
  } catch (err) {
    activateMockDatabase();
    return deleteStoredDocument(id);
  }
}

export async function upsertConversationMessages(params: {
  conversationId: string;
  title: string;
  systemInstruction?: string;
  messages: Array<{ id: string; role: string; content: string; position?: number }>;
}): Promise<void> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    const now = new Date().toISOString();
    mockConversations.set(params.conversationId, {
      id: params.conversationId,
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
    return;
  }

  const pool = getPool();
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO conversations (id, title, system_instruction, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (id) DO UPDATE
       SET title = EXCLUDED.title,
           system_instruction = EXCLUDED.system_instruction,
           updated_at = NOW()`,
      [params.conversationId, params.title, params.systemInstruction ?? null]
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
  } catch {
    await client?.query("ROLLBACK").catch(() => {});
    activateMockDatabase();
    await upsertConversationMessages(params);
  } finally {
    client?.release();
  }
}

export async function listConversationsWithMessages(): Promise<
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
       ORDER BY updated_at DESC`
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
  } catch (err) {
    activateMockDatabase();
    return listConversationsWithMessages();
  }
}

export async function deleteConversationById(id: string): Promise<void> {
  await ensureVectorSchema();

  if (useMockDatabase) {
    mockConversations.delete(id);
    return;
  }

  try {
    const pool = getPool();
    await pool.query(`DELETE FROM conversations WHERE id = $1`, [id]);
  } catch (err) {
    activateMockDatabase();
    await deleteConversationById(id);
  }
}
