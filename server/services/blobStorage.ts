import { del, put } from "@vercel/blob";
import { ServiceConfigurationError } from "./groq.ts";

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

  const result = await put(objectPath, params.content, {
    access: "private",
    contentType: params.contentType,
    token,
  });

  return {
    url: result.url,
    pathname: result.pathname,
  };
}

export async function deleteDocumentBlob(urlOrPathname: string): Promise<void> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token || !urlOrPathname) return;
  await del(urlOrPathname, { token });
}
