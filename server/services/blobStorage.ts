import { del, put } from "@vercel/blob";
import { ServiceConfigurationError } from "./groq.ts";

export function isBlobStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "document.txt";
}

/**
 * Uploads an original document binary/text payload to Vercel Blob Storage
 * using the real @vercel/blob SDK when BLOB_READ_WRITE_TOKEN is configured.
 */
export async function uploadPrivateDocumentBlob(params: {
  fileName: string;
  content: Buffer | string;
  contentType: string;
}): Promise<{ url: string; pathname: string }> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) {
    throw new ServiceConfigurationError(
      "vercel_blob",
      "Private Vercel Blob storage is not configured. Set BLOB_READ_WRITE_TOKEN in server environment variables.",
      ["BLOB_READ_WRITE_TOKEN"]
    );
  }

  const safeName = sanitizeFileName(params.fileName);
  const objectPath = `intelligence-ai/documents/${Date.now()}-${safeName}`;

  const blob = await put(objectPath, params.content, {
    access: "private",
    contentType: params.contentType || "application/octet-stream",
    token,
    addRandomSuffix: true,
  });

  return {
    url: blob.url,
    pathname: blob.pathname,
  };
}

/**
 * Deletes an uploaded blob from Vercel Blob Storage using @vercel/blob.
 */
export async function deleteDocumentBlob(urlOrPathname: string): Promise<void> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token || !urlOrPathname || urlOrPathname.startsWith("memory://")) {
    return;
  }

  await del(urlOrPathname, { token });
}
