import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FilePlus2,
  FileSearch,
  FileText,
  Quote,
  RotateCcw,
  Send,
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
  }>;
  followUpQuestions?: string[];
}

type IngestStage =
  | "idle"
  | "validating"
  | "chunking"
  | "embedding"
  | "saving";

const STAGE_LABEL: Record<IngestStage, string> = {
  idle: "",
  validating: "1/4 Validating document...",
  chunking: "2/4 Splitting into semantic chunks...",
  embedding: "3/4 Generating Cloudflare BGE-M3 embeddings...",
  saving: "4/4 Persisting vectors & metadata...",
};

const MAX_FILE_BYTES = 2 * 1024 * 1024;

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
    }
  }, [initialSelectedDocId, documents]);

  const toggleDoc = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAsk = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const chosenDocs = documents.filter((d) => selectedIds.includes(d.id));
    if (chosenDocs.length === 0) {
      setErrorMsg("Select at least one indexed document to query.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await authFetch("/api/document/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          documents: chosenDocs.map((d) => ({
            id: d.id,
            name: d.name,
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
      setErrorMsg(formatUserFacingError(err, "Unable to analyze documents."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pendingQuery && documents.length > 0 && !loading) {
      const q = pendingQuery;
      setQuestion(q);
      onConsumePendingQuery();
      void handleAsk(q);
    }
  }, [pendingQuery, documents.length]);

  const ingestDocument = async (params: {
    name: string;
    sizeLabel: string;
    mimeType: string;
    contentText: string;
  }) => {
    setIngestNotice(null);
    setErrorMsg(null);

    if (cloudIngestReady) {
      setIngestStage("validating");
      const stageTimer1 = window.setTimeout(
        () => setIngestStage((s) => (s === "validating" ? "chunking" : s)),
        250
      );
      const stageTimer2 = window.setTimeout(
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
          blobPathname?: string;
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
          blobPathname: data.blobPathname,
          storedInPgVector: true,
          previewExcerpt:
            params.contentText.slice(0, 140).replace(/\s+/g, " ") + "...",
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
        window.clearTimeout(stageTimer1);
        window.clearTimeout(stageTimer2);
        setIngestStage("idle");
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
      contentText: params.contentText,
      storedInPgVector: false,
      previewExcerpt:
        params.contentText.slice(0, 140).replace(/\s+/g, " ") + "...",
    };
    onAddDocument(newDoc);
    setSelectedIds([newDoc.id]);
    setIngestNotice(
      "Loaded into session context. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, CLOUDFLARE_EMBEDDING_MODEL, and DATABASE_URL on the server for pgvector indexing."
    );
  };

  const processSelectedFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(
        "File exceeds the 2 MB upload limit. Upload a smaller text file or split large documents."
      );
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const allowedTextExts = new Set([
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
    const isTextMime =
      file.type.startsWith("text/") ||
      file.type === "application/json" ||
      file.type === "application/xml";

    if (!isTextMime && !allowedTextExts.has(ext)) {
      setErrorMsg(
        `Unsupported file format (.${ext || "binary"}). Upload UTF-8 text files (.txt, .md, .csv, .json) or use Paste.`
      );
      return;
    }

    const sizeKB = Math.max(1, Math.round(file.size / 1024));
    const sizeLabel =
      sizeKB >= 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`;

    const text = await file.text();
    if (!text.trim()) {
      setErrorMsg("The selected file is empty.");
      return;
    }

    await ingestDocument({
      name: file.name,
      sizeLabel,
      mimeType: file.type || "text/plain",
      contentText: text,
    });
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
    if (!pasteTitle.trim() || !pasteContent.trim()) return;
    const bytes = new Blob([pasteContent]).size;
    if (bytes > MAX_FILE_BYTES) {
      setErrorMsg("Pasted content exceeds 2 MB.");
      return;
    }
    const sizeLabel = `${Math.max(1, Math.round(bytes / 1024))} KB`;

    await ingestDocument({
      name: pasteTitle.trim(),
      sizeLabel,
      mimeType: "text/plain",
      contentText: pasteContent.trim(),
    });
    setPasteTitle("");
    setPasteContent("");
    setPasteMode(false);
  };

  const handleDeleteDoc = async (doc: WorkspaceDocument) => {
    setErrorMsg(null);
    if (doc.storedInPgVector) {
      try {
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
      } catch (err) {
        setErrorMsg(formatUserFacingError(err, "Failed to remove document."));
        return;
      }
    }
    onRemoveDocument(doc.id);
    setSelectedIds((prev) => prev.filter((id) => id !== doc.id));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Document Library */}
      <aside className="lg:col-span-5 bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <div>
              <h2 className="font-headline text-title-lg text-primary">
                Document Library
              </h2>
              <p className="font-body text-body-md text-on-surface-muted">
                Select sources to query with RAG.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.csv,.json"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={ingesting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-md hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{ingesting ? "Indexing..." : "Upload"}</span>
            </button>
            <button
              type="button"
              onClick={() => setPasteMode((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-outline bg-surface-card text-on-surface font-label text-label-md hover:bg-surface-hover transition-colors duration-150 whitespace-nowrap"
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
          className={`rounded-xl border border-dashed p-3.5 text-center cursor-pointer transition-all duration-150 ${
            dragActive
              ? "border-brand-indigo bg-primary-container/60 scale-[1.01]"
              : "border-outline-strong bg-surface hover:border-brand-indigo/60 hover:bg-surface-hover/50"
          }`}
        >
          {ingesting ? (
            <div className="flex flex-col items-center gap-2 py-1">
              <BrandedLoader compact label={STAGE_LABEL[ingestStage]} />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <div className="flex items-center justify-center gap-2">
                <Upload className="w-4 h-4 text-brand-indigo shrink-0" />
                <span className="font-body text-body-md text-on-surface-muted">
                  Drop{" "}
                  <strong className="text-primary">.txt, .md, .csv, .json</strong>{" "}
                  here or click to browse
                </span>
              </div>
              <span className="font-label text-label-sm text-on-surface-muted">
                UTF-8 text files up to 2 MB
              </span>
            </div>
          )}
        </div>

        {ingestNotice && (
          <div className="p-3 rounded-xl bg-primary-container/60 border border-brand-indigo/20 text-primary font-body text-body-md flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-brand-indigo shrink-0 mt-0.5" />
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
            className="p-gutter-md rounded-xl bg-surface border border-outline flex flex-col gap-2.5"
          >
            <input
              type="text"
              required
              placeholder="Document title (e.g., Q4_Architecture_Notes.md)"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              className="w-full rounded-xl bg-surface-card border border-outline px-3 py-1.5 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
            />
            <textarea
              rows={4}
              required
              placeholder="Paste document content here..."
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              className="w-full rounded-xl bg-surface-card border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteMode(false)}
                className="px-3 py-1.5 rounded-xl font-label text-label-md text-on-surface-muted hover:text-on-surface"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={ingesting}
                className="px-3 py-1.5 rounded-xl bg-primary text-on-primary font-label text-label-md hover:bg-navy disabled:opacity-50"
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
              description="Upload a UTF-8 file (.txt, .md, .csv, .json) or paste notes to chunk, vector-index, and query with citations."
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
                      <div className="flex flex-col min-w-0">
                        <span className="font-title text-title-md text-on-surface truncate">
                          {doc.name}
                        </span>
                        <span className="inline-flex flex-wrap items-center gap-1.5 font-label text-label-md text-on-surface-muted tabular-nums">
                          <span>
                            {doc.sizeLabel} · {doc.chunkCount} chunks ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-success font-medium">
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-success"
                            />
                            <span>
                              {doc.storedInPgVector ? "pgvector" : doc.status}
                            </span>
                          </span>
                        </span>
                      </div>
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove ${doc.name}`}
                      onClick={() => void handleDeleteDoc(doc)}
                      className="p-1.5 rounded-lg text-on-surface-muted hover:text-error"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="mt-2 pl-6 font-body text-body-md text-on-surface-muted line-clamp-2">
                    {doc.previewExcerpt}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Source-Grounded Q&A Panel */}
      <section className="lg:col-span-7 bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-1">
          <h3 className="font-headline text-title-lg text-primary">
            Source-Grounded Q&amp;A
          </h3>
          <p className="font-body text-body-md text-on-surface-muted">
            Ask a question across {selectedIds.length} selected{" "}
            {selectedIds.length === 1 ? "document" : "documents"}. Grounded via
            Cloudflare BGE-M3 + Neon pgvector + Groq.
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
            placeholder={
              documents.length === 0
                ? "Upload or paste a document on the left to unlock source-grounded Q&A..."
                : "Ask a question about your selected documents..."
            }
            className="w-full rounded-xl bg-surface border border-outline px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {documents.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const q = "Summarize the core findings and key metrics.";
                    setQuestion(q);
                    void handleAsk(q);
                  }}
                  className="font-label text-label-md text-brand-indigo hover:underline"
                >
                  Ask: Core findings
                </button>
                <span className="text-outline-strong">·</span>
                <button
                  type="button"
                  onClick={() => {
                    const q = "List all action items, owners, or deadlines mentioned.";
                    setQuestion(q);
                    void handleAsk(q);
                  }}
                  className="font-label text-label-md text-brand-indigo hover:underline"
                >
                  Ask: Action items
                </button>
              </div>
            ) : (
              <span className="font-label text-label-sm text-on-surface-muted">
                No documents selected
              </span>
            )}
            <button
              type="submit"
              disabled={loading || !question.trim() || selectedIds.length === 0}
              className="inline-flex items-center gap-2 px-gutter-md py-2.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap ml-auto"
            >
              <span>{loading ? "Retrieving..." : "Ask Document AI"}</span>
              <Send className="w-4 h-4" />
            </button>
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
                  ? "Once you upload or paste a document, every answer will include verbatim excerpts from your files."
                  : "Submit a question above to retrieve relevant vector chunks and inspect cited excerpts."
              }
            />
          </div>
        )}

        {!loading && result && (
          <div className="flex flex-col gap-gutter-lg pt-gutter-md border-t border-outline">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-title text-title-md text-primary">
                  Grounded Answer
                </span>
                <div className="flex items-center gap-3 font-label text-label-md">
                  {result.retrievalMethod && (
                    <span className="text-on-surface-muted">
                      {result.retrievalMethod}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-success">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confidence: {result.confidence}</span>
                  </span>
                </div>
              </div>
              <p className="font-body text-body-lg text-on-surface leading-relaxed whitespace-pre-wrap">
                {result.answer}
              </p>
            </div>

            {result.citations && result.citations.length > 0 && (
              <div className="flex flex-col gap-2.5">
                <h4 className="font-title text-title-md text-primary">
                  Verified Source Excerpts
                </h4>
                <div className="flex flex-col gap-2.5">
                  {result.citations.map((cit, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-outline bg-surface p-3.5 flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-label text-label-md text-brand-indigo min-w-0">
                          <FileText className="w-4 h-4 shrink-0" />
                          <span className="truncate">{cit.documentName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              `${cit.documentName}: "${cit.excerpt}"`
                            );
                            setCopiedCitationIdx(idx);
                            setTimeout(() => setCopiedCitationIdx(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 font-label text-label-sm text-on-surface-muted hover:text-primary shrink-0"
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
                      <blockquote className="flex items-start gap-2 font-body text-body-md text-on-surface italic">
                        <Quote className="w-4 h-4 text-on-surface-muted shrink-0 mt-0.5" />
                        <span>{cit.excerpt}</span>
                      </blockquote>
                      {cit.relevanceNote && (
                        <p className="font-label text-label-md text-on-surface-muted">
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
                <span className="font-label text-label-md text-on-surface-muted">
                  Suggested follow-up questions
                </span>
                <div className="flex flex-wrap gap-2">
                  {result.followUpQuestions.map((fq, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setQuestion(fq);
                        void handleAsk(fq);
                      }}
                      className="px-3 py-1.5 rounded-xl border border-outline bg-surface hover:bg-surface-hover hover:border-brand-indigo/40 font-body text-body-md text-on-surface text-left transition-all duration-150"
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
