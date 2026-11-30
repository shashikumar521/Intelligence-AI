import React, { useEffect, useState } from "react";
import { Check, Copy, Sparkles, X } from "lucide-react";
import { BrandMark } from "../BrandMark";
import { BrandedLoader } from "../MotionPrimitives";
import { SAMPLE_SUMMARIZER_TEXT } from "../../data/seedData";
import type { SummaryRecord } from "../../types";

interface AiSummarizerViewProps {
  summaries: SummaryRecord[];
  initialSelectedSummaryId?: string;
  pendingText?: string | null;
  onConsumePendingText: () => void;
  onSaveSummary: (summary: SummaryRecord) => void;
}

export const AiSummarizerView: React.FC<AiSummarizerViewProps> = ({
  summaries,
  initialSelectedSummaryId,
  pendingText,
  onConsumePendingText,
  onSaveSummary,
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

  useEffect(() => {
    if (initialSelectedSummaryId) {
      const match = summaries.find((s) => s.id === initialSelectedSummaryId);
      if (match) setActiveSummary(match);
    }
  }, [initialSelectedSummaryId, summaries]);

  const runSummarize = async (textToSummarize: string) => {
    const trimmed = textToSummarize.trim();
    if (!trimmed) {
      setErrorMsg("Paste or load content before summarizing.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          length: lengthMode,
          format: formatMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Summarization failed.");
      }
      const record: SummaryRecord = {
        id: `sum-${Date.now()}`,
        title: data.title || "Generated Summary",
        sourcePreview: trimmed.slice(0, 120),
        executiveSummary: data.executiveSummary || "",
        keyTakeaways: data.keyTakeaways || [],
        actionItems: data.actionItems || [],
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
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to summarize text."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pendingText && !loading) {
      const txt = pendingText;
      setSourceText(txt);
      onConsumePendingText();
      runSummarize(txt);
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
      <section className="lg:col-span-6 bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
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
            Load sample brief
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
          <div className="px-3.5 py-2 rounded-xl bg-error-container text-on-error-container font-body text-body-md flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setErrorMsg(null)}
              className="p-0.5 rounded hover:bg-black/5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline">
          <span className="font-label text-label-md text-on-surface-muted tabular-nums">
            {sourceText.trim()
              ? `${sourceText.trim().split(/\s+/).length} words`
              : "0 words"}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => runSummarize(sourceText)}
            className="inline-flex items-center gap-2 px-gutter-md py-2.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>{loading ? "Summarizing..." : "Generate Summary"}</span>
          </button>
        </div>
      </section>

      {/* Output Column */}
      <section className="lg:col-span-6 flex flex-col gap-gutter-md">
        <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
          {loading ? (
            <BrandedLoader label="Synthesizing summary & key takeaways..." />
          ) : activeSummary ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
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
                <p className="font-body text-body-lg text-on-surface leading-relaxed">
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
            <p className="font-body text-body-md text-on-surface-muted">
              Generated summaries will appear here.
            </p>
          )}
        </div>

        {/* Recent Summaries Switcher */}
        {summaries.length > 1 && (
          <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md flex flex-col gap-2">
            <span className="font-title text-title-md text-primary">
              Saved Summaries
            </span>
            <div className="divide-y divide-outline">
              {summaries.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSummary(item)}
                  className={`w-full text-left py-2.5 px-3 rounded-xl transition-colors ${
                    activeSummary?.id === item.id
                      ? "bg-primary-container/70 text-primary"
                      : "hover:bg-surface-hover text-on-surface"
                  }`}
                >
                  <div className="font-title text-title-md truncate">
                    {item.title}
                  </div>
                  <div className="font-label text-label-md text-on-surface-muted tabular-nums">
                    {item.createdAt} · {item.keyTakeaways.length} takeaways
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
