import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { EmptyState } from "../EmptyState";
import { BrandedLoader } from "../MotionPrimitives";
import { SAMPLE_SUMMARIZER_TEXT } from "../../data/seedData";
import { formatUserFacingError, parseApiErrorResponse } from "../../utils/errors";
import type { SummaryRecord } from "../../types";

interface AiSummarizerViewProps {
  summaries: SummaryRecord[];
  initialSelectedSummaryId?: string;
  pendingText?: string | null;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onConsumePendingText: () => void;
  onSaveSummary: (summary: SummaryRecord) => void;
  onDeleteSummary?: (id: string) => void;
}

export const AiSummarizerView: React.FC<AiSummarizerViewProps> = ({
  summaries,
  initialSelectedSummaryId,
  pendingText,
  authFetch,
  onConsumePendingText,
  onSaveSummary,
  onDeleteSummary,
}) => {
  const [sourceText, setSourceText] = useState("");
  const [lengthMode, setLengthMode] = useState<
    "concise" | "balanced" | "comprehensive"
  >("balanced");
  const [formatMode, setFormatMode] = useState<
    "executive" | "bullets" | "action-items" | "outline"
  >("executive");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeSummary, setActiveSummary] = useState<SummaryRecord | null>(
    () =>
      summaries.find((s) => s.id === initialSelectedSummaryId) ||
      summaries[0] ||
      null
  );
  const [copied, setCopied] = useState(false);

  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialSelectedSummaryId) {
      const match = summaries.find((s) => s.id === initialSelectedSummaryId);
      if (match) setActiveSummary(match);
    } else if (
      activeSummary &&
      !summaries.some((s) => s.id === activeSummary.id)
    ) {
      setActiveSummary(summaries[0] || null);
    } else if (!activeSummary && summaries.length > 0) {
      setActiveSummary(summaries[0]);
    }
  }, [initialSelectedSummaryId, summaries]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    runningRef.current = false;
    setLoading(false);
  };

  const runSummarize = async (textToSummarize: string) => {
    const trimmed = textToSummarize.trim();
    if (!trimmed) {
      setErrorMsg("Paste or load content before summarizing.");
      return;
    }
    if (runningRef.current) return;

    runningRef.current = true;
    setLoading(true);
    setErrorMsg(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await authFetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          text: trimmed,
          length: lengthMode,
          format: formatMode,
        }),
      });
      if (!res.ok) {
        const parsedErr = await parseApiErrorResponse(
          res,
          "Summarization failed."
        );
        throw new Error(parsedErr.message);
      }
      const data = (await res.json()) as {
        id?: string;
        title?: string;
        executiveSummary?: string;
        keyTakeaways?: string[];
        actionItems?: string[];
        originalWordCount?: number;
        summaryWordCount?: number;
      };
      const record: SummaryRecord = {
        id: data.id || `sum-${Date.now()}`,
        title: data.title || "Generated Summary",
        sourcePreview: trimmed.slice(0, 120),
        executiveSummary: data.executiveSummary || "",
        keyTakeaways: Array.isArray(data.keyTakeaways)
          ? data.keyTakeaways
          : [],
        actionItems: Array.isArray(data.actionItems) ? data.actionItems : [],
        originalWordCount: data.originalWordCount || 0,
        summaryWordCount: data.summaryWordCount || 0,
        lengthMode,
        createdAt: `Today, ${new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })}`,
      };
      onSaveSummary(record);
      setActiveSummary(record);
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        return;
      }
      setErrorMsg(formatUserFacingError(err, "Failed to summarize text."));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      runningRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pendingText && !runningRef.current) {
      const txt = pendingText;
      setSourceText(txt);
      onConsumePendingText();
      void runSummarize(txt);
    }
  }, [pendingText]);

  const handleCopySummary = () => {
    if (!activeSummary) return;
    const text = [
      activeSummary.title,
      "",
      activeSummary.executiveSummary,
      "",
      "Key Takeaways:",
      ...activeSummary.keyTakeaways.map((k) => `- ${k}`),
      "",
      "Action Items:",
      ...activeSummary.actionItems.map((a) => `- ${a}`),
    ].join("\n");
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const reductionPct =
    activeSummary &&
    activeSummary.originalWordCount > 0 &&
    activeSummary.summaryWordCount < activeSummary.originalWordCount
      ? Math.round(
          ((activeSummary.originalWordCount - activeSummary.summaryWordCount) /
            activeSummary.originalWordCount) *
            100
        )
      : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Input Column */}
      <section className="lg:col-span-6 bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <div>
              <h2 className="font-headline text-title-lg text-primary">
                Source Content
              </h2>
              <p className="font-body text-body-md text-on-surface-muted">
                Distill long documents, transcripts, or memos into clear
                takeaways.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSourceText(SAMPLE_SUMMARIZER_TEXT)}
            className="font-label text-label-md text-brand-indigo hover:underline whitespace-nowrap"
          >
            Load sample text
          </button>
        </div>

        <textarea
          rows={11}
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          placeholder="Paste lengthy text, meeting notes, or articles here..."
          className="w-full rounded-xl bg-surface border border-outline px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-muted">
              Summary length
            </span>
            <select
              value={lengthMode}
              onChange={(e) =>
                setLengthMode(
                  e.target.value as "concise" | "balanced" | "comprehensive"
                )
              }
              className="rounded-xl bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
            >
              <option value="concise">Concise</option>
              <option value="balanced">Balanced</option>
              <option value="comprehensive">Comprehensive</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-muted">
              Output focus
            </span>
            <select
              value={formatMode}
              onChange={(e) =>
                setFormatMode(
                  e.target.value as
                    | "executive"
                    | "bullets"
                    | "action-items"
                    | "outline"
                )
              }
              className="rounded-xl bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
            >
              <option value="executive">Executive Brief</option>
              <option value="bullets">Bullet Takeaways</option>
              <option value="action-items">Action Items</option>
              <option value="outline">Structured Outline</option>
            </select>
          </label>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-error-container text-on-error-container font-body text-body-md flex flex-wrap items-center justify-between gap-2"
          >
            <span className="flex-1 min-w-[200px]">{errorMsg}</span>
            <div className="flex items-center gap-2">
              {sourceText.trim() && (
                <button
                  type="button"
                  onClick={() => void runSummarize(sourceText)}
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline">
          <span className="font-label text-label-md text-on-surface-muted tabular-nums">
            {sourceText.trim()
              ? `${sourceText.trim().split(/\s+/).length} words`
              : "0 words"}
          </span>
          <div className="flex items-center gap-2">
            {loading && (
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-outline bg-surface-card text-on-surface font-label text-label-md hover:bg-surface-hover"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Cancel</span>
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void runSummarize(sourceText)}
              className="inline-flex items-center gap-2 px-gutter-md py-2.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>{loading ? "Summarizing..." : "Generate Summary"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Output Column */}
      <section className="lg:col-span-6 flex flex-col gap-gutter-md">
        <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
          {loading ? (
            <BrandedLoader label="Synthesizing summary & key takeaways..." />
          ) : activeSummary ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <h3 className="font-headline text-headline-md text-primary">
                    {activeSummary.title}
                  </h3>
                  <span className="font-label text-label-md text-on-surface-muted tabular-nums">
                    {activeSummary.originalWordCount} words →{" "}
                    {activeSummary.summaryWordCount} words
                    {reductionPct !== null ? ` (${reductionPct}% shorter)` : ""} ·{" "}
                    {activeSummary.lengthMode} · {activeSummary.createdAt}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-outline font-label text-label-md text-on-surface-muted hover:text-primary hover:bg-surface-hover shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-success" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="rounded-xl bg-surface border border-outline p-4">
                <p className="font-body text-body-lg text-on-surface leading-relaxed whitespace-pre-wrap">
                  {activeSummary.executiveSummary}
                </p>
              </div>

              {activeSummary.keyTakeaways.length > 0 && (
                <div className="flex flex-col gap-2 pt-3 border-t border-outline">
                  <h4 className="font-title text-title-md text-primary">
                    Key Takeaways
                  </h4>
                  <ul className="list-disc pl-5 space-y-1.5 font-body text-body-md text-on-surface">
                    {activeSummary.keyTakeaways.map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                </div>
              )}

              {activeSummary.actionItems.length > 0 && (
                <div className="flex flex-col gap-2 pt-3 border-t border-outline">
                  <h4 className="font-title text-title-md text-primary">
                    Recommended Next Steps
                  </h4>
                  <ul className="list-decimal pl-5 space-y-1.5 font-body text-body-md text-on-surface">
                    {activeSummary.actionItems.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <EmptyState
              icon={Sparkles}
              title="Turn your first document into clear, meaningful insights."
              description="Paste an article, transcript, or policy memo on the left—or load sample text to test executive summarization."
              secondaryAction={{
                label: "Load Sample Text",
                onClick: () => setSourceText(SAMPLE_SUMMARIZER_TEXT),
              }}
            />
          )}
        </div>

        {/* Recent Summaries Switcher */}
        {summaries.length > 0 && (
          <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md flex flex-col gap-2">
            <span className="font-title text-title-md text-primary">
              Saved Summaries ({summaries.length})
            </span>
            <div className="divide-y divide-outline max-h-64 overflow-y-auto">
              {summaries.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 py-2 px-2.5 rounded-xl transition-colors ${
                    activeSummary?.id === item.id
                      ? "bg-primary-container/70 text-primary"
                      : "hover:bg-surface-hover text-on-surface"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSummary(item)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="font-title text-title-md truncate">
                      {item.title}
                    </div>
                    <div className="font-label text-label-md text-on-surface-muted tabular-nums">
                      {item.createdAt} · {item.lengthMode} ·{" "}
                      {item.keyTakeaways.length} takeaways
                    </div>
                  </button>
                  {onDeleteSummary && (
                    <button
                      type="button"
                      aria-label={`Delete ${item.title}`}
                      onClick={() => onDeleteSummary(item.id)}
                      className="p-1.5 rounded-lg text-on-surface-muted hover:text-error shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
