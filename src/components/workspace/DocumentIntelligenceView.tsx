import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FilePlus2,
  FileSearch,
  FileText,
  HelpCircle,
  Loader2,
  Quote,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { EmptyState } from "../EmptyState";
import { BrandedLoader } from "../MotionPrimitives";
import { formatUserFacingError, parseApiErrorResponse } from "../../utils/errors";
import type { IntegrationStatus, WorkspaceDocument } from "../../types";

interface DocumentIntelligenceViewProps {
  documents: WorkspaceDocument[];
  initialSelectedDocId?: string;
  pendingQuery?: string | null;
  integrationStatus: IntegrationStatus | null;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onConsumePendingQuery: () => void;
  onAddDocument: (doc: WorkspaceDocument) => void;
  onUpdateDocument?: (doc: WorkspaceDocument) => void;
  onIndexingError?: (docName: string, message: string) => void;
  onRemoveDocument: (id: string) => void;
}

interface DocumentAnswer {
  answer: string;
  confidence: string;
  retrievalMethod?: string;
  citations: Array<{
    documentName: string;
    excerpt: string;
    relevanceNote: string;
    pageNumber?: number | null;
  }>;
  followUpQuestions?: string[];
}

type IngestStage =
  | "idle"
  | "uploading"
  | "extracting"
  | "chunking"
  | "embedding"
  | "saving";

const STAGE_LABEL: Record<IngestStage, string> = {
  idle: "",
  uploading: "1/5 Uploading & validating file...",
  extracting: "2/5 Extracting text & page structure...",
  chunking: "3/5 Splitting into semantic chunks...",
  embedding: "4/5 Generating Cloudflare BGE-M3 embeddings...",
  saving: "5/5 Storing vectors in Neon pgvector...",
};

const MAX_FILE_BYTES = 4 * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set([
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
]);

function formatFileSizeLabel(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb} KB`;
}

function getFileTypeBadge(doc: WorkspaceDocument): string {
  if (doc.fileType) return doc.fileType.toUpperCase();
  if (doc.mimeType?.toLowerCase().includes("pdf")) return "PDF";
  const ext = doc.name.split(".").pop()?.toLowerCase();
  if (ext && ALLOWED_EXTENSIONS.has(ext)) return ext.toUpperCase();
  return "TXT";
}

export const DocumentIntelligenceView: React.FC<
  DocumentIntelligenceViewProps
> = ({
  documents,
  initialSelectedDocId,
  pendingQuery,
  integrationStatus,
  authFetch,
  onConsumePendingQuery,
  onAddDocument,
  onUpdateDocument,
  onIndexingError,
  onRemoveDocument,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialSelectedDocId
      ? [initialSelectedDocId]
      : documents.length > 0
      ? [documents[0].id]
      : []
  );
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [ingestStage, setIngestStage] = useState<IngestStage>("idle");
  const [uploadingFileMeta, setUploadingFileMeta] = useState<{
    name: string;
    sizeLabel: string;
    typeBadge: string;
  } | null>(null);
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ingestNotice, setIngestNotice] = useState<string | null>(null);
  const [result, setResult] = useState<DocumentAnswer | null>(null);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteContent, setPasteContent] = useState("");
  const [copiedCitationIdx, setCopiedCitationIdx] = useState<number | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const askingRef = useRef(false);
  const askAbortRef = useRef<AbortController | null>(null);

  const ingesting = ingestStage !== "idle";
  const cloudIngestReady = Boolean(
    integrationStatus?.cloudflareEmbeddings.configured &&
      integrationStatus?.database.configured
  );

  useEffect(() => {
    if (
      initialSelectedDocId &&
      documents.some((d) => d.id === initialSelectedDocId)
    ) {
      setSelectedIds([initialSelectedDocId]);
    } else if (selectedIds.length === 0 && documents.length > 0) {
      setSelectedIds([documents[0].id]);
    } else {
      setSelectedIds((prev) =>
        prev.filter((id) => documents.some((d) => d.id === id))
      );
    }
  }, [initialSelectedDocId, documents]);

  useEffect(() => {
    return () => {
      askAbortRef.current?.abort();
    };
  }, []);

  const toggleDoc = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCancelAsk = () => {
    askAbortRef.current?.abort();
    askAbortRef.current = null;
    askingRef.current = false;
    setLoading(false);
  };

  const handleAsk = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || askingRef.current) return;
    const chosenDocs = documents.filter((d) => selectedIds.includes(d.id));
    if (chosenDocs.length === 0) {
      setErrorMsg("Select at least one indexed document to query.");
      return;
    }

    askingRef.current = true;
    setLoading(true);
    setErrorMsg(null);

    const controller = new AbortController();
    askAbortRef.current = controller;

    try {
      const res = await authFetch("/api/document/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          question: trimmed,
          documents: chosenDocs.map((d) => ({
            id: d.id,
            name: d.name,
            fileType: d.fileType,
            contentText: d.contentText,
            storedInPgVector: d.storedInPgVector,
          })),
        }),
      });
      if (!res.ok) {
        const parsedErr = await parseApiErrorResponse(
          res,
          "Failed to query documents."
        );
        throw new Error(parsedErr.message);
      }
      const data = (await res.json()) as DocumentAnswer;
      setResult(data);
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        return;
      }
      setErrorMsg(formatUserFacingError(err, "Unable to analyze documents."));
    } finally {
      if (askAbortRef.current === controller) {
        askAbortRef.current = null;
      }
      askingRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pendingQuery && documents.length > 0 && !askingRef.current) {
      const q = pendingQuery;
      setQuestion(q);
      onConsumePendingQuery();
      void handleAsk(q);
    }
  }, [pendingQuery, documents.length]);

  const ingestUploadedFile = async (file: File) => {
    const sizeLabel = formatFileSizeLabel(file.size);
    const ext = file.name.split(".").pop()?.toLowerCase() || "txt";
    const typeBadge =
      file.type.toLowerCase().includes("pdf") || ext === "pdf"
        ? "PDF"
        : ext.toUpperCase();

    setIngestNotice(null);
    setErrorMsg(null);
    setUploadingFileMeta({ name: file.name, sizeLabel, typeBadge });

    const formData = new FormData();
    formData.append("file", file);

    let resolvedCloudReady = cloudIngestReady;
    if (!integrationStatus) {
      try {
        const statusRes = await fetch("/api/status");
        if (statusRes.ok) {
          const liveStatus = (await statusRes.json()) as IntegrationStatus;
          resolvedCloudReady = Boolean(
            liveStatus.cloudflareEmbeddings.configured &&
              liveStatus.database.configured
          );
        }
      } catch {
        // fall back to current state
      }
    }

    setIngestStage("uploading");
    const t1 = window.setTimeout(
      () => setIngestStage((s) => (s === "uploading" ? "extracting" : s)),
      220
    );
    const t2 = window.setTimeout(
      () =>
        setIngestStage((s) =>
          s === "extracting" && resolvedCloudReady ? "chunking" : s
        ),
      700
    );
    const t3 = window.setTimeout(
      () =>
        setIngestStage((s) =>
          s === "chunking" && resolvedCloudReady ? "embedding" : s
        ),
      1300
    );

    try {
      if (resolvedCloudReady) {
        const res = await authFetch("/api/documents/ingest", {
          method: "POST",
          body: formData,
        });
        setIngestStage("saving");
        if (!res.ok) {
          const parsedErr = await parseApiErrorResponse(
            res,
            "Document ingestion failed."
          );
          throw new Error(parsedErr.message);
        }
        const data = (await res.json()) as {
          id: string;
          name: string;
          sizeLabel: string;
          mimeType: string;
          fileType?: string;
          pageCount?: number | null;
          chunkCount: number;
          blobPathname?: string | null;
          previewExcerpt?: string;
          embeddingModel: string;
          dimensions: number;
        };

        const newDoc: WorkspaceDocument = {
          id: data.id,
          name: data.name || file.name,
          sizeLabel: data.sizeLabel || sizeLabel,
          chunkCount: data.chunkCount,
          status: "Indexed",
          uploadedAt: `Today, ${new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}`,
          mimeType: data.mimeType || file.type || "application/octet-stream",
          fileType: data.fileType || typeBadge.toLowerCase(),
          pageCount: data.pageCount ?? null,
          blobPathname: data.blobPathname || undefined,
          storedInPgVector: true,
          previewExcerpt:
            data.previewExcerpt ||
            `${data.name || file.name} (${data.chunkCount} chunks indexed)`,
        };

        onAddDocument(newDoc);
        setSelectedIds([newDoc.id]);
        const pageDetail =
          typeof data.pageCount === "number" && data.pageCount > 0
            ? `${data.pageCount} ${data.pageCount === 1 ? "page" : "pages"} · `
            : "";
        setIngestNotice(
          `Indexed ${newDoc.name} (${pageDetail}${data.chunkCount} chunks · ${data.embeddingModel}, ${data.dimensions}d).`
        );
      } else {
        // Extract on server so PDFs & text files share identical validation and multi-page parsing
        const res = await authFetch("/api/documents/extract", {
          method: "POST",
          body: formData,
        });
        if (!res.ok) {
          const parsedErr = await parseApiErrorResponse(
            res,
            "Failed to extract document text."
          );
          throw new Error(parsedErr.message);
        }
        const extracted = (await res.json()) as {
          name: string;
          sizeLabel: string;
          mimeType: string;
          fileType: string;
          pageCount: number | null;
          wordCount?: number;
          chunkEstimate?: number;
          previewExcerpt: string;
          text?: string;
          contentText?: string;
        };

        const extractedText = (extracted.contentText || extracted.text || "").trim();
        if (!extractedText) {
          throw new Error(
            `No extractable text was returned from "${file.name}".`
          );
        }
        const computedWords =
          extracted.wordCount ?? extractedText.split(/\s+/).filter(Boolean).length;
        const computedChunks =
          typeof extracted.chunkEstimate === "number" && extracted.chunkEstimate > 0
            ? extracted.chunkEstimate
            : Math.max(1, Math.ceil(computedWords / 180));

        const newDoc: WorkspaceDocument = {
          id: `doc-${Date.now()}`,
          name: extracted.name || file.name,
          sizeLabel: extracted.sizeLabel || sizeLabel,
          chunkCount: computedChunks,
          status: "Indexed",
          uploadedAt: `Today, ${new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}`,
          mimeType: extracted.mimeType || file.type || "text/plain",
          fileType: extracted.fileType || typeBadge.toLowerCase(),
          pageCount: extracted.pageCount ?? null,
          contentText: extractedText,
          storedInPgVector: false,
          previewExcerpt: extracted.previewExcerpt,
        };
        onAddDocument(newDoc);
        setSelectedIds([newDoc.id]);
        const pageDetail =
          typeof extracted.pageCount === "number" && extracted.pageCount > 0
            ? `Extracted ${extracted.pageCount} ${
                extracted.pageCount === 1 ? "page" : "pages"
              } (${computedChunks} chunks) into session context. `
            : `Loaded ${computedChunks} chunks into session context. `;
        setIngestNotice(
          `${pageDetail}Configure CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, CLOUDFLARE_EMBEDDING_MODEL, and DATABASE_URL on the server for persistent pgvector indexing.`
        );
      }
    } catch (err) {
      const msg = formatUserFacingError(err, "Failed to process document.");
      setErrorMsg(msg);
      onIndexingError?.(file.name, msg);
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      setIngestStage("idle");
      setUploadingFileMeta(null);
    }
  };

  const ingestPastedDocument = async (params: {
    name: string;
    sizeLabel: string;
    mimeType: string;
    contentText: string;
  }) => {
    setIngestNotice(null);
    setErrorMsg(null);
    setUploadingFileMeta({
      name: params.name,
      sizeLabel: params.sizeLabel,
      typeBadge: "TXT",
    });

    if (cloudIngestReady) {
      setIngestStage("uploading");
      const t1 = window.setTimeout(
        () => setIngestStage((s) => (s === "uploading" ? "chunking" : s)),
        250
      );
      const t2 = window.setTimeout(
        () => setIngestStage((s) => (s === "chunking" ? "embedding" : s)),
        650
      );

      try {
        const res = await authFetch("/api/documents/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(params),
        });
        setIngestStage("saving");
        if (!res.ok) {
          const parsedErr = await parseApiErrorResponse(
            res,
            "Document ingestion failed."
          );
          throw new Error(parsedErr.message);
        }
        const data = (await res.json()) as {
          id: string;
          chunkCount: number;
          fileType?: string;
          blobPathname?: string | null;
          previewExcerpt?: string;
          embeddingModel: string;
          dimensions: number;
        };
        const newDoc: WorkspaceDocument = {
          id: data.id,
          name: params.name,
          sizeLabel: params.sizeLabel,
          chunkCount: data.chunkCount,
          status: "Indexed",
          uploadedAt: `Today, ${new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}`,
          mimeType: params.mimeType,
          fileType: data.fileType || "txt",
          pageCount: null,
          blobPathname: data.blobPathname || undefined,
          storedInPgVector: true,
          previewExcerpt:
            data.previewExcerpt ||
            params.contentText.slice(0, 180).replace(/\s+/g, " "),
        };
        onAddDocument(newDoc);
        setSelectedIds([newDoc.id]);
        setIngestNotice(
          `Indexed ${data.chunkCount} chunks (${data.embeddingModel}, ${data.dimensions}d).`
        );
      } catch (err) {
        const msg = formatUserFacingError(err, "Failed to ingest document.");
        setErrorMsg(msg);
        onIndexingError?.(params.name, msg);
      } finally {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        setIngestStage("idle");
        setUploadingFileMeta(null);
      }
      return;
    }

    const words = params.contentText.trim().split(/\s+/).filter(Boolean).length;
    const newDoc: WorkspaceDocument = {
      id: `doc-${Date.now()}`,
      name: params.name,
      sizeLabel: params.sizeLabel,
      chunkCount: Math.max(1, Math.ceil(words / 180)),
      status: "Indexed",
      uploadedAt: `Today, ${new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })}`,
      mimeType: params.mimeType,
      fileType: "txt",
      pageCount: null,
      contentText: params.contentText,
      storedInPgVector: false,
      previewExcerpt:
        params.contentText.slice(0, 180).replace(/\s+/g, " ") + "...",
    };
    onAddDocument(newDoc);
    setSelectedIds([newDoc.id]);
    setUploadingFileMeta(null);
    setIngestNotice(
      "Loaded into session context. Configure CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, CLOUDFLARE_EMBEDDING_MODEL, and DATABASE_URL on the server for persistent pgvector indexing."
    );
  };

  const processSelectedFile = async (file: File) => {
    if (ingesting) return;
    if (file.size === 0) {
      setErrorMsg("The selected file is empty.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(
        "File exceeds the 4 MB upload limit. Upload a smaller PDF or text document."
      );
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const isPdf =
      ext === "pdf" || file.type.toLowerCase() === "application/pdf";
    const isTextMime =
      file.type.startsWith("text/") ||
      file.type === "application/json" ||
      file.type === "application/xml";

    if (!isPdf && !isTextMime && !ALLOWED_EXTENSIONS.has(ext)) {
      setErrorMsg(
        `Unsupported file format (.${ext || "binary"}). Upload .pdf, .txt, .md, .csv, or .json files, or use Paste.`
      );
      return;
    }

    await ingestUploadedFile(file);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processSelectedFile(file);
    e.target.value = "";
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (ingesting) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processSelectedFile(file);
    }
  };

  const handleAddPasted = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ingesting || !pasteTitle.trim() || !pasteContent.trim()) return;
    const bytes = new Blob([pasteContent]).size;
    if (bytes > MAX_FILE_BYTES) {
      setErrorMsg("Pasted content exceeds 4 MB.");
      return;
    }
    const sizeLabel = formatFileSizeLabel(bytes);

    await ingestPastedDocument({
      name: pasteTitle.trim(),
      sizeLabel,
      mimeType: "text/plain",
      contentText: pasteContent.trim(),
    });
    setPasteTitle("");
    setPasteContent("");
    setPasteMode(false);
  };

  const handleReprocessDoc = async (doc: WorkspaceDocument) => {
    if (!doc.storedInPgVector || reprocessingId) return;
    setErrorMsg(null);
    setIngestNotice(null);
    setReprocessingId(doc.id);
    try {
      const res = await authFetch(
        `/api/documents/${encodeURIComponent(doc.id)}/reprocess`,
        { method: "POST" }
      );
      if (!res.ok) {
        const parsedErr = await parseApiErrorResponse(
          res,
          "Failed to reprocess document."
        );
        throw new Error(parsedErr.message);
      }
      const data = (await res.json()) as {
        id: string;
        chunkCount: number;
        pageCount?: number | null;
        embeddingModel: string;
        dimensions: number;
      };
      onUpdateDocument?.({
        ...doc,
        chunkCount: data.chunkCount,
        pageCount: data.pageCount ?? doc.pageCount,
        status: "Indexed",
      });
      setIngestNotice(
        `Reprocessed ${doc.name} into ${data.chunkCount} fresh ${data.embeddingModel} (${data.dimensions}d) vector chunks.`
      );
    } catch (err) {
      setErrorMsg(formatUserFacingError(err, "Failed to reprocess document."));
    } finally {
      setReprocessingId(null);
    }
  };

  const handleDeleteDoc = async (doc: WorkspaceDocument) => {
    if (deletingId) return;
    setErrorMsg(null);
    setDeletingId(doc.id);
    try {
      if (doc.storedInPgVector) {
        const res = await authFetch(
          `/api/documents/${encodeURIComponent(doc.id)}`,
          { method: "DELETE" }
        );
        if (!res.ok) {
          const parsedErr = await parseApiErrorResponse(
            res,
            "Failed to delete document from database."
          );
          throw new Error(parsedErr.message);
        }
      }
      onRemoveDocument(doc.id);
      setSelectedIds((prev) => prev.filter((id) => id !== doc.id));
    } catch (err) {
      setErrorMsg(formatUserFacingError(err, "Failed to remove document."));
    } finally {
      setDeletingId(null);
    }
  };

  const confidenceStyle = (confidence: string) => {
    const c = confidence.toLowerCase();
    if (c.includes("not found")) {
      return {
        colorClass: "text-on-surface-muted",
        Icon: HelpCircle,
      };
    }
    if (c.includes("partial") || c.includes("medium")) {
      return {
        colorClass: "text-amber-600",
        Icon: AlertCircle,
      };
    }
    return {
      colorClass: "text-success",
      Icon: CheckCircle2,
    };
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
      {/* Document Library */}
      <aside className="lg:col-span-5 bg-surface-card border border-outline rounded-2xl shadow-xs p-5 sm:p-6 flex flex-col gap-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark size="sm" />
            <div className="min-w-0">
              <h2 className="ws-card-title text-primary">
                Document Library
              </h2>
              <p className="ws-description">
                Select sources to query with RAG.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,.csv,.json,application/pdf"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={ingesting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{ingesting ? "Processing..." : "Upload"}</span>
            </button>
            <button
              type="button"
              disabled={ingesting}
              onClick={() => setPasteMode((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-outline bg-surface-card text-on-surface ws-btn-text hover:bg-surface-hover disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Paste</span>
            </button>
          </div>
        </div>

        {/* Drag and Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => !ingesting && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !ingesting) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`rounded-xl border border-dashed p-4 text-center cursor-pointer transition-all duration-150 ${
            dragActive
              ? "border-brand-indigo bg-primary-container/60 scale-[1.01]"
              : "border-outline-strong bg-surface hover:border-brand-indigo/60 hover:bg-surface-hover/50"
          }`}
        >
          {ingesting ? (
            <div className="flex flex-col items-center gap-2 py-1">
              {uploadingFileMeta && (
                <div className="inline-flex items-center gap-2 ws-meta text-primary max-w-full">
                  <span className="px-1.5 py-0.5 rounded bg-primary-container text-brand-indigo font-semibold">
                    {uploadingFileMeta.typeBadge}
                  </span>
                  <span className="truncate max-w-[180px]">
                    {uploadingFileMeta.name}
                  </span>
                  <span className="text-on-surface-muted tabular-nums">
                    ({uploadingFileMeta.sizeLabel})
                  </span>
                </div>
              )}
              <BrandedLoader compact label={STAGE_LABEL[ingestStage]} />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <div className="flex items-center justify-center gap-2">
                <Upload className="w-4 h-4 text-brand-indigo shrink-0" />
                <span className="ws-body-sm text-on-surface-muted">
                  Drop{" "}
                  <strong className="font-semibold text-primary">
                    .pdf, .txt, .md, .csv, .json
                  </strong>{" "}
                  here or click to browse
                </span>
              </div>
              <span className="ws-meta">
                Multi-page PDF &amp; UTF-8 documents up to 4 MB
              </span>
            </div>
          )}
        </div>

        {ingestNotice && (
          <div className="p-3 rounded-xl bg-primary-container/60 border border-brand-indigo/20 text-primary ws-body-sm flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-brand-indigo shrink-0 mt-0.5" />
              <span>{ingestNotice}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setIngestNotice(null)}
              className="text-on-surface-muted hover:text-primary shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {pasteMode && (
          <form
            onSubmit={handleAddPasted}
            className="p-4 rounded-xl bg-surface border border-outline flex flex-col gap-3"
          >
            <input
              type="text"
              required
              placeholder="Document title (e.g., Q4_Architecture_Notes.md)"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              className="w-full h-10 rounded-xl bg-surface-card border border-outline px-3 ws-body-sm text-on-surface focus:border-brand-indigo focus:outline-none"
            />
            <textarea
              rows={4}
              required
              placeholder="Paste document content here..."
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              className="w-full rounded-xl bg-surface-card border border-outline px-3 py-2.5 ws-body-sm text-on-surface focus:border-brand-indigo focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteMode(false)}
                className="h-9 px-3 rounded-xl ws-btn-text text-on-surface-muted hover:text-on-surface"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={ingesting}
                className="h-9 px-4 rounded-xl bg-primary text-on-primary ws-btn-text hover:bg-navy disabled:opacity-50 whitespace-nowrap"
              >
                {ingesting ? "Indexing..." : "Add Document"}
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-col gap-2">
          {documents.length === 0 ? (
            <EmptyState
              compact
              icon={FileSearch}
              title="Upload your first document to discover its intelligence."
              description="Upload a PDF or UTF-8 file (.pdf, .txt, .md, .csv, .json) or paste notes to extract pages, vector-index, and query with citations."
              primaryAction={{
                label: "Upload File",
                onClick: () => fileInputRef.current?.click(),
                icon: Upload,
              }}
              secondaryAction={{
                label: "Paste Text",
                onClick: () => setPasteMode(true),
              }}
            />
          ) : (
            documents.map((doc) => {
              const checked = selectedIds.includes(doc.id);
              const badge = getFileTypeBadge(doc);
              const isReprocessing = reprocessingId === doc.id;
              const isDeleting = deletingId === doc.id;
              return (
                <div
                  key={doc.id}
                  className={`rounded-xl border p-3 transition-all duration-150 ${
                    checked
                      ? "border-brand-indigo bg-primary-container/50"
                      : "border-outline bg-surface-card hover:bg-surface-hover/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDoc(doc.id)}
                        className="mt-1 rounded border-outline-strong text-brand-indigo focus:ring-brand-indigo"
                      />
                      <div className="flex flex-col min-w-0 gap-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded ws-meta font-semibold shrink-0 ${
                              badge === "PDF"
                                ? "bg-brand-indigo/15 text-brand-indigo"
                                : "bg-surface text-on-surface-muted border border-outline"
                            }`}
                          >
                            {badge}
                          </span>
                          <span className="ws-card-title text-on-surface truncate">
                            {doc.name}
                          </span>
                        </div>
                        <span className="inline-flex flex-wrap items-center gap-1.5 ws-meta tabular-nums">
                          <span>{doc.sizeLabel}</span>
                          {typeof doc.pageCount === "number" &&
                            doc.pageCount > 0 && (
                              <>
                                <span>·</span>
                                <span>
                                  {doc.pageCount}{" "}
                                  {doc.pageCount === 1 ? "page" : "pages"}
                                </span>
                              </>
                            )}
                          <span>·</span>
                          <span>
                            {doc.chunkCount}{" "}
                            {doc.chunkCount === 1 ? "chunk" : "chunks"}
                          </span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-success font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {doc.storedInPgVector ? "pgvector" : doc.status}
                            </span>
                          </span>
                        </span>
                      </div>
                    </label>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {doc.storedInPgVector && cloudIngestReady && (
                        <button
                          type="button"
                          disabled={isReprocessing || isDeleting}
                          title="Re-chunk and regenerate BGE-M3 embeddings"
                          aria-label={`Reprocess ${doc.name}`}
                          onClick={() => void handleReprocessDoc(doc)}
                          className="p-1.5 rounded-lg text-on-surface-muted hover:text-brand-indigo disabled:opacity-40"
                        >
                          {isReprocessing ? (
                            <Loader2 className="w-4 h-4 animate-spin text-brand-indigo" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isDeleting || isReprocessing}
                        aria-label={`Remove ${doc.name}`}
                        onClick={() => void handleDeleteDoc(doc)}
                        className="p-1.5 rounded-lg text-on-surface-muted hover:text-error disabled:opacity-40"
                      >
                        {isDeleting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 pl-6 ws-description line-clamp-2">
                    {doc.previewExcerpt}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Source-Grounded Q&A Panel */}
      <section className="lg:col-span-7 bg-surface-card border border-outline rounded-2xl shadow-xs p-5 sm:p-6 flex flex-col gap-5 min-h-[480px] min-w-0">
        <div className="flex flex-col gap-1">
          <h3 className="ws-card-title text-primary">
            Source-Grounded Q&amp;A
          </h3>
          <p className="ws-description">
            Ask a question across {selectedIds.length} selected{" "}
            {selectedIds.length === 1 ? "document" : "documents"} to retrieve
            verified excerpts and page citations.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAsk(question);
          }}
          className="flex flex-col gap-3"
        >
          <textarea
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleAsk(question);
              }
            }}
            placeholder={
              documents.length === 0
                ? "Upload a PDF or text file on the left to unlock source-grounded Q&A..."
                : "Ask a question about your selected documents..."
            }
            className="w-full rounded-xl bg-surface border border-outline px-3.5 py-2.5 ws-body-sm text-on-surface placeholder:text-on-surface-muted focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {documents.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    const q = "Summarize the core findings and key metrics.";
                    setQuestion(q);
                    void handleAsk(q);
                  }}
                  className="ws-label text-brand-indigo hover:underline disabled:opacity-50"
                >
                  Ask: Core findings
                </button>
                <span className="text-outline-strong">·</span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    const q =
                      "List all action items, owners, or deadlines mentioned.";
                    setQuestion(q);
                    void handleAsk(q);
                  }}
                  className="ws-label text-brand-indigo hover:underline disabled:opacity-50"
                >
                  Ask: Action items
                </button>
              </div>
            ) : (
              <span className="ws-meta">
                No documents selected
              </span>
            )}
            <div className="flex items-center gap-2 ml-auto">
              {loading && (
                <button
                  type="button"
                  onClick={handleCancelAsk}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl border border-outline bg-surface-card text-on-surface ws-btn-text hover:bg-surface-hover whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Cancel</span>
                </button>
              )}
              <button
                type="submit"
                disabled={
                  loading || !question.trim() || selectedIds.length === 0
                }
                className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap"
              >
                <span>{loading ? "Retrieving..." : "Ask Document AI"}</span>
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>

        {errorMsg && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-error-container text-on-error-container font-body text-body-md flex flex-wrap items-center justify-between gap-2"
          >
            <span className="flex-1 min-w-[200px]">{errorMsg}</span>
            <div className="flex items-center gap-2">
              {question.trim() && selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleAsk(question)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-card text-primary font-label text-label-sm hover:bg-surface"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setErrorMsg(null)}
                className="p-0.5 rounded hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {loading && (
          <BrandedLoader label="Retrieving vector chunks & grounding answer..." />
        )}

        {!loading && !result && (
          <div className="pt-4 border-t border-outline">
            <EmptyState
              compact
              icon={FileText}
              title="Ready for source-grounded answers"
              description={
                documents.length === 0
                  ? "Once you upload a PDF or text file, every answer will include verbatim excerpts and page citations from your files."
                  : "Submit a question above to retrieve relevant vector chunks and inspect verified source excerpts."
              }
            />
          </div>
        )}

        {!loading && result && (
          <div className="flex flex-col gap-5 pt-4 border-t border-outline">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="ws-card-title text-primary">
                  Grounded Answer
                </span>
                <div className="flex flex-wrap items-center gap-3 ws-label">
                  {result.retrievalMethod && (
                    <span className="ws-meta">
                      {result.retrievalMethod}
                    </span>
                  )}
                  {(() => {
                    const { colorClass, Icon } = confidenceStyle(
                      result.confidence
                    );
                    return (
                      <span
                        className={`inline-flex items-center gap-1.5 ${colorClass}`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>Confidence: {result.confidence}</span>
                      </span>
                    );
                  })()}
                </div>
              </div>
              <p className="ws-body whitespace-pre-wrap">
                {result.answer}
              </p>
            </div>

            {result.citations && result.citations.length > 0 && (
              <div className="flex flex-col gap-2.5">
                <h4 className="ws-card-title text-primary">
                  Verified Source Excerpts
                </h4>
                <div className="flex flex-col gap-2.5">
                  {result.citations.map((cit, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-outline bg-surface p-4 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 ws-label text-brand-indigo min-w-0">
                          <FileText className="w-4 h-4 shrink-0" />
                          <span className="truncate">{cit.documentName}</span>
                          {typeof cit.pageNumber === "number" &&
                            cit.pageNumber > 0 && (
                              <span className="px-2 py-0.5 rounded bg-primary-container text-primary ws-meta tabular-nums shrink-0">
                                Page {cit.pageNumber}
                              </span>
                            )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const pageSuffix =
                              typeof cit.pageNumber === "number" &&
                              cit.pageNumber > 0
                                ? ` (Page ${cit.pageNumber})`
                                : "";
                            navigator.clipboard?.writeText(
                              `${cit.documentName}${pageSuffix}: "${cit.excerpt}"`
                            );
                            setCopiedCitationIdx(idx);
                            setTimeout(() => setCopiedCitationIdx(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 ws-meta hover:text-primary shrink-0"
                        >
                          {copiedCitationIdx === idx ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-success" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Cite</span>
                            </>
                          )}
                        </button>
                      </div>
                      <blockquote className="flex items-start gap-2 ws-body-sm italic">
                        <Quote className="w-4 h-4 text-on-surface-muted shrink-0 mt-0.5" />
                        <span>{cit.excerpt}</span>
                      </blockquote>
                      {cit.relevanceNote && (
                        <p className="ws-description">
                          {cit.relevanceNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.followUpQuestions && result.followUpQuestions.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="ws-label">
                  Suggested follow-up questions
                </span>
                <div className="flex flex-wrap gap-2">
                  {result.followUpQuestions.map((fq, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setQuestion(fq);
                        void handleAsk(fq);
                      }}
                      className="px-3 py-1.5 rounded-xl border border-outline bg-surface hover:bg-surface-hover hover:border-brand-indigo/40 ws-body-sm text-left transition-all duration-150 disabled:opacity-50"
                    >
                      {fq}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
