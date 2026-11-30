import { ServiceConfigurationError } from "./groq.ts";

// MOCKED — in-memory Map stub replacing @vercel/blob, data lost on container sleep
const blobStore = new Map<
  string,
  { content: Buffer | string; contentType: string; pathname: string; url: string }
>();

export function isBlobStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "document.txt";
}

export async function uploadPrivateDocumentBlob(params: {
  fileName: string;
  content: Buffer | string;
  contentType: string;
}): Promise<{ url: string; pathname: string }> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) {
    throw new ServiceConfigurationError(
      "vercel_blob",
      "Private Vercel Blob storage is not configured. Set BLOB_READ_WRITE_TOKEN in server environment variables."
    );
  }

  const safeName = sanitizeFileName(params.fileName);
  const objectPath = `intelligence-ai/documents/${Date.now()}-${safeName}`;
  const url = `memory://blob/${objectPath}`;

  blobStore.set(objectPath, {
    content: params.content,
    contentType: params.contentType,
    pathname: objectPath,
    url,
  });

  return {
    url,
    pathname: objectPath,
  };
}

export async function deleteDocumentBlob(urlOrPathname: string): Promise<void> {
  if (!urlOrPathname) return;
  for (const [key, entry] of blobStore.entries()) {
    if (key === urlOrPathname || entry.url === urlOrPathname) {
      blobStore.delete(key);
    }
  }
}
