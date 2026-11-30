import { extractText, getDocumentProxy } from "unpdf";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (safely under Vercel's 4.5 MB serverless limit)
export const MAX_EXTRACTED_CHARS = 300_000;

export const ALLOWED_EXTENSIONS = new Set([
  "pdf",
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

export const TEXT_EXTENSIONS = new Set([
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

export class DocumentParseError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, code: string, statusCode = 400) {
    super(message);
    this.name = "DocumentParseError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface ExtractedPage {
  pageNumber: number | null;
  text: string;
}

export interface ParsedDocumentResult {
  fileType: "pdf" | "text";
  extension: string;
  mimeType: string;
  pageCount: number | null;
  pages: ExtractedPage[];
  fullText: string;
  previewExcerpt: string;
}

export interface DocumentChunkInput {
  content: string;
  pageNumber: number | null;
}

const PDF_MAGIC = Buffer.from("%PDF-", "ascii");

// Common binary signatures that must never be accepted as plain UTF-8 text
const DISALLOWED_BINARY_PREFIXES: Buffer[] = [
  Buffer.from([0x7f, 0x45, 0x4c, 0x46]), // ELF executable
  Buffer.from([0x4d, 0x5a]), // Windows PE/MZ executable
  Buffer.from([0x50, 0x4b, 0x03, 0x04]), // ZIP / DOCX / JAR archive
  Buffer.from([0x89, 0x50, 0x4e, 0x47]), // PNG image
  Buffer.from([0xff, 0xd8, 0xff]), // JPEG image
  Buffer.from([0x47, 0x49, 0x46, 0x38]), // GIF image
  Buffer.from([0x1f, 0x8b]), // GZIP archive
  Buffer.from([0xca, 0xfe, 0xba, 0xbe]), // Mach-O / Java class
];

export function getFileExtension(fileName: string): string {
  const base = fileName.trim().split(/[\\/]/).pop() || "";
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === base.length - 1) return "";
  return base.slice(dotIdx + 1).toLowerCase();
}

export function isPdfFile(fileName: string, mimeType?: string): boolean {
  const ext = getFileExtension(fileName);
  const mime = (mimeType || "").toLowerCase().trim();
  return ext === "pdf" || mime === "application/pdf";
}

export function hasPdfMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  // PDF spec allows "%PDF-" anywhere within the first 1024 bytes
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024));
  return headerSlice.indexOf(PDF_MAGIC) !== -1;
}

function looksLikeBinaryPayload(buffer: Buffer): boolean {
  for (const sig of DISALLOWED_BINARY_PREFIXES) {
    if (buffer.length >= sig.length && buffer.subarray(0, sig.length).equals(sig)) {
      return true;
    }
  }
  const sampleLen = Math.min(buffer.length, 4096);
  let nullBytes = 0;
  let controlBytes = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = buffer[i];
    if (b === 0) {
      nullBytes++;
    } else if (b < 0x09 || (b > 0x0d && b < 0x20)) {
      controlBytes++;
    }
  }
  if (nullBytes > 0) return true;
  if (sampleLen > 32 && controlBytes / sampleLen > 0.1) return true;
  return false;
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildPreviewExcerpt(text: string): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  return compact.length > 160 ? `${compact.slice(0, 157)}...` : compact;
}

export function validateFileMetadata(
  fileName: string,
  mimeType?: string,
  byteLength?: number
): { extension: string; isPdf: boolean } {
  const trimmedName = fileName.trim();
  if (!trimmedName || trimmedName.length > 180) {
    throw new DocumentParseError(
      "Document name is required and must be under 180 characters.",
      "INVALID_FILENAME",
      400
    );
  }

  if (typeof byteLength === "number") {
    if (byteLength <= 0) {
      throw new DocumentParseError(
        "The uploaded file is empty (0 bytes).",
        "EMPTY_FILE",
        400
      );
    }
    if (byteLength > MAX_UPLOAD_BYTES) {
      throw new DocumentParseError(
        `File exceeds the ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB upload size limit.`,
        "FILE_TOO_LARGE",
        413
      );
    }
  }

  const ext = getFileExtension(trimmedName);
  const mime = (mimeType || "").toLowerCase().trim();
  const pdf = ext === "pdf" || mime === "application/pdf";

  if (pdf) {
    if (ext && ext !== "pdf") {
      throw new DocumentParseError(
        `File extension (.${ext}) does not match PDF content type.`,
        "MIME_EXTENSION_MISMATCH",
        400
      );
    }
    return { extension: "pdf", isPdf: true };
  }

  const mimeIsText =
    !mime ||
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime === "application/javascript" ||
    mime === "application/octet-stream";

  if (!ALLOWED_EXTENSIONS.has(ext) && !(mime.startsWith("text/") && !ext)) {
    throw new DocumentParseError(
      `Unsupported file format${ext ? ` (.${ext})` : ""}. Upload .pdf, .txt, .md, .csv, or .json files.`,
      "UNSUPPORTED_FILE_TYPE",
      400
    );
  }

  if (ext && TEXT_EXTENSIONS.has(ext) && !mimeIsText) {
    throw new DocumentParseError(
      `Unsupported MIME type (${mime}) for .${ext} file.`,
      "UNSUPPORTED_MIME_TYPE",
      400
    );
  }

  return { extension: ext || "txt", isPdf: false };
}

/**
 * Extracts text from a PDF buffer page-by-page using unpdf (Mozilla PDF.js),
 * preserving page boundaries and page numbers while safely handling
 * corrupted, empty, encrypted, and scanned/image-only PDFs.
 */
export async function extractPdfBuffer(
  buffer: Buffer,
  fileName: string
): Promise<ParsedDocumentResult> {
  if (buffer.length === 0) {
    throw new DocumentParseError(
      `PDF "${fileName}" is empty (0 bytes).`,
      "EMPTY_FILE",
      400
    );
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new DocumentParseError(
      `PDF exceeds the ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB limit.`,
      "FILE_TOO_LARGE",
      413
    );
  }

  if (!hasPdfMagicBytes(buffer)) {
    throw new DocumentParseError(
      `File "${fileName}" does not have a valid PDF signature (%PDF-). Ensure it is an authentic PDF file.`,
      "INVALID_PDF_SIGNATURE",
      400
    );
  }

  // Copy into a clean Uint8Array so PDF.js worker/proxy never mutates caller's Buffer pool
  const bytes = new Uint8Array(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
  );

  let pdfProxy: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  try {
    pdfProxy = await getDocumentProxy(bytes);
    const totalPages = pdfProxy.numPages;

    if (!totalPages || totalPages < 1) {
      throw new DocumentParseError(
        `PDF "${fileName}" contains 0 readable pages.`,
        "EMPTY_PDF",
        400
      );
    }

    const extracted = await extractText(pdfProxy, { mergePages: false });
    const rawPages = Array.isArray(extracted.text)
      ? extracted.text
      : [String(extracted.text || "")];

    const pages: ExtractedPage[] = [];
    let totalChars = 0;

    for (let idx = 0; idx < rawPages.length; idx++) {
      const cleaned = normalizeExtractedText(rawPages[idx] || "");
      totalChars += cleaned.replace(/\s+/g, "").length;
      if (cleaned) {
        pages.push({
          pageNumber: idx + 1,
          text: cleaned,
        });
      }
    }

    // Honest handling of scanned / image-only PDFs (no OCR enabled)
    if (pages.length === 0 || totalChars < 10) {
      throw new DocumentParseError(
        `No selectable text was found across ${totalPages} page${
          totalPages === 1 ? "" : "s"
        } of "${fileName}". This PDF appears to be scanned or image-only, and OCR is not enabled. Upload a text-based PDF or run OCR before uploading.`,
        "SCANNED_PDF_NO_OCR",
        422
      );
    }

    let fullText = pages
      .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
      .join("\n\n");

    if (fullText.length > MAX_EXTRACTED_CHARS) {
      fullText = fullText.slice(0, MAX_EXTRACTED_CHARS);
    }

    return {
      fileType: "pdf",
      extension: "pdf",
      mimeType: "application/pdf",
      pageCount: totalPages,
      pages,
      fullText,
      previewExcerpt: buildPreviewExcerpt(pages[0]?.text || fullText),
    };
  } catch (err) {
    if (err instanceof DocumentParseError) {
      throw err;
    }

    const name = err instanceof Error ? err.name : "";
    const msg = err instanceof Error ? err.message : String(err);
    const lower = `${name} ${msg}`.toLowerCase();

    if (
      lower.includes("password") ||
      lower.includes("encrypt") ||
      lower.includes("need a password")
    ) {
      throw new DocumentParseError(
        `PDF "${fileName}" is password-protected or encrypted. Remove the password and upload it again.`,
        "ENCRYPTED_PDF",
        422
      );
    }

    throw new DocumentParseError(
      `PDF "${fileName}" appears corrupted or malformed and could not be parsed.`,
      "CORRUPTED_PDF",
      422
    );
  } finally {
    if (pdfProxy) {
      const proxyWithCleanup = pdfProxy as unknown as {
        destroy?: () => Promise<void>;
        cleanup?: () => Promise<void>;
      };
      if (typeof proxyWithCleanup.destroy === "function") {
        await proxyWithCleanup.destroy().catch(() => {});
      } else if (typeof proxyWithCleanup.cleanup === "function") {
        await proxyWithCleanup.cleanup().catch(() => {});
      }
    }
  }
}

export function extractTextBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType?: string
): ParsedDocumentResult {
  if (buffer.length === 0) {
    throw new DocumentParseError("Document content cannot be empty.", "EMPTY_FILE", 400);
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new DocumentParseError(
      `Document exceeds the ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB limit.`,
      "FILE_TOO_LARGE",
      413
    );
  }

  if (hasPdfMagicBytes(buffer)) {
    throw new DocumentParseError(
      "This file contains PDF binary data. Rename it with a .pdf extension so it is processed as a PDF.",
      "MIME_EXTENSION_MISMATCH",
      400
    );
  }

  if (looksLikeBinaryPayload(buffer)) {
    throw new DocumentParseError(
      `File "${fileName}" appears to contain binary data rather than UTF-8 text.`,
      "BINARY_FILE_REJECTED",
      400
    );
  }

  const rawText = buffer.toString("utf8");
  const cleaned = normalizeExtractedText(rawText);
  if (!cleaned) {
    throw new DocumentParseError(
      "The selected text file has no extractable text content.",
      "EMPTY_TEXT",
      400
    );
  }

  if (cleaned.length > MAX_EXTRACTED_CHARS) {
    throw new DocumentParseError(
      `Document exceeds the ${MAX_EXTRACTED_CHARS.toLocaleString()} character extraction limit.`,
      "TEXT_TOO_LONG",
      413
    );
  }

  const ext = getFileExtension(fileName) || "txt";
  const resolvedMime =
    mimeType && mimeType !== "application/octet-stream"
      ? mimeType
      : ext === "json"
      ? "application/json"
      : ext === "csv"
      ? "text/csv"
      : ext === "md"
      ? "text/markdown"
      : "text/plain";

  return {
    fileType: "text",
    extension: ext,
    mimeType: resolvedMime,
    pageCount: null,
    pages: [{ pageNumber: null, text: cleaned }],
    fullText: cleaned,
    previewExcerpt: buildPreviewExcerpt(cleaned),
  };
}

export async function parseUploadedDocument(params: {
  fileName: string;
  mimeType?: string;
  buffer?: Buffer;
  contentText?: string;
}): Promise<ParsedDocumentResult> {
  const byteSize = params.buffer
    ? params.buffer.length
    : params.contentText
    ? Buffer.byteLength(params.contentText, "utf8")
    : 0;

  const { isPdf } = validateFileMetadata(
    params.fileName,
    params.mimeType,
    byteSize
  );

  if (isPdf) {
    if (!params.buffer) {
      throw new DocumentParseError(
        "PDF upload requires binary PDF file data.",
        "MISSING_PDF_BYTES",
        400
      );
    }
    return extractPdfBuffer(params.buffer, params.fileName);
  }

  const buf = params.buffer
    ? params.buffer
    : Buffer.from(params.contentText || "", "utf8");
  return extractTextBuffer(buf, params.fileName, params.mimeType);
}

/**
 * Splits extracted pages into semantic overlapping chunks while strictly
 * preserving each chunk's originating page number (1-indexed for PDFs, null for text).
 */
export function chunkExtractedPages(
  pages: ExtractedPage[],
  maxChars = 900,
  overlapChars = 150
): DocumentChunkInput[] {
  const chunks: DocumentChunkInput[] = [];

  for (const page of pages) {
    const normalized = normalizeExtractedText(page.text);
    if (!normalized) continue;

    if (normalized.length <= maxChars) {
      chunks.push({ content: normalized, pageNumber: page.pageNumber });
      continue;
    }

    let start = 0;
    while (start < normalized.length) {
      let end = Math.min(start + maxChars, normalized.length);
      if (end < normalized.length) {
        const lastParagraph = normalized.lastIndexOf("\n\n", end);
        const lastSentence = normalized.lastIndexOf(". ", end);
        const lastNewline = normalized.lastIndexOf("\n", end);
        if (lastParagraph > start + maxChars * 0.4) {
          end = lastParagraph;
        } else if (lastSentence > start + maxChars * 0.4) {
          end = lastSentence + 1;
        } else if (lastNewline > start + maxChars * 0.4) {
          end = lastNewline;
        }
      }

      const slice = normalized.slice(start, end).trim();
      if (slice) {
        chunks.push({ content: slice, pageNumber: page.pageNumber });
      }
      if (end >= normalized.length) break;
      start = Math.max(end - overlapChars, start + 1);
    }
  }

  return chunks;
}

/**
 * Reconstructs page boundaries from stored fullText when reprocessing a document.
 */
export function splitStoredTextIntoPages(
  fullText: string,
  fileType?: string | null
): ExtractedPage[] {
  if (fileType === "pdf" && /^\[Page \d+\]/m.test(fullText)) {
    const matches = Array.from(fullText.matchAll(/^\[Page (\d+)\]\n/gm));
    const pages: ExtractedPage[] = [];
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const pageNum = Number(m[1]);
      const start = (m.index ?? 0) + m[0].length;
      const end =
        i + 1 < matches.length ? matches[i + 1].index ?? fullText.length : fullText.length;
      const text = fullText.slice(start, end).trim();
      if (text) {
        pages.push({ pageNumber: Number.isFinite(pageNum) ? pageNum : i + 1, text });
      }
    }
    if (pages.length > 0) return pages;
  }

  const trimmed = fullText.trim();
  return trimmed ? [{ pageNumber: null, text: trimmed }] : [];
}
