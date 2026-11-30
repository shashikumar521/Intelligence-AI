import React, { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Check,
  Copy,
  RotateCcw,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { EmptyState } from "../EmptyState";
import { BrandedLoader } from "../MotionPrimitives";
import { formatUserFacingError, parseApiErrorResponse } from "../../utils/errors";
import type { AnalysisRecord } from "../../types";

interface ContentAnalysisViewProps {
  analyses: AnalysisRecord[];
  initialSelectedAnalysisId?: string;
  pendingText?: string | null;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onConsumePendingText: () => void;
  onSaveAnalysis?: (record: AnalysisRecord) => void;
  onDeleteAnalysis?: (id: string) => void;
}

const SAMPLE_ANALYSIS_TEXT = `Customer Advisory Board Transcript Excerpt — Enterprise Rollout

"Our engineering team adopted Intelligence AI six weeks ago. The SSE streaming chat feels remarkably responsive, and our analysts love that Document Intelligence shows exact excerpts from source files before we cite them in compliance reviews. However, onboarding new department leads takes longer than expected because prompt templates aren't shared across workspaces yet. If you add variable-driven prompt presets and folder-level document permissions next quarter, we plan to expand from 40 seats to all 320 operations staff."`;

function getSentimentDotClass(label: string): string {
  const normalized = label.toLowerCase();
  if (normalized.includes("positive") || normalized.includes("constructive")) {
    return "bg-emerald-500";
  }
  if (normalized.includes("critical")) {
    return "bg-rose-500";
  }
  if (normalized.includes("mixed")) {
    return "bg-amber-500";
  }
  return "bg-slate-400";
}

export const ContentAnalysisView: React.FC<ContentAnalysisViewProps> = ({
  analyses,
  initialSelectedAnalysisId,
  pendingText,
  authFetch,
  onConsumePendingText,
  onSaveAnalysis,
  onDeleteAnalysis,
}) => {
  const [text, setText] = useState("");
  const [focus, setFocus] = useState("Comprehensive Insights");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisRecord | null>(
    () =>
      analyses.find((a) => a.id === initialSelectedAnalysisId) ||
      analyses[0] ||
      null
  );
  const [copied, setCopied] = useState(false);

  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialSelectedAnalysisId) {
      const match = analyses.find((a) => a.id === initialSelectedAnalysisId);
      if (match) setResult(match);
    } else if (result && !analyses.some((a) => a.id === result.id)) {
      setResult(analyses[0] || null);
    } else if (!result && analyses.length > 0) {
      setResult(analyses[0]);
    }
  }, [initialSelectedAnalysisId, analyses]);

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

  const runAnalysis = async (inputText: string) => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setErrorMsg("Enter or paste content to analyze.");
      return;
    }
    if (runningRef.current) return;

    runningRef.current = true;
    setLoading(true);
    setErrorMsg(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await authFetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ text: trimmed, focus }),
      });
      if (!res.ok) {
        const parsedErr = await parseApiErrorResponse(res, "Analysis failed.");
        throw new Error(parsedErr.message);
      }
      const data = (await res.json()) as {
        id?: string;
        title?: string;
        focus?: string;
        overview?: string;
        sentimentLabel?: string;
        sentimentRationale?: string;
        readingAudience?: string;
        themes?: Array<{ name: string; evidence: string }>;
        entities?: Array<{ name: string; category: string }>;
        recommendations?: string[];
      };

      const record: AnalysisRecord = {
        id: data.id || `ana-${Date.now()}`,
        title:
          data.title ||
          trimmed.slice(0, 64) + (trimmed.length > 64 ? "..." : ""),
        focus: data.focus || focus,
        overview: data.overview || "",
        sentimentLabel: data.sentimentLabel || "Neutral",
        sentimentRationale: data.sentimentRationale || "",
        readingAudience: data.readingAudience || "General",
        themes: Array.isArray(data.themes) ? data.themes : [],
        entities: Array.isArray(data.entities) ? data.entities : [],
        recommendations: Array.isArray(data.recommendations)
          ? data.recommendations
          : [],
        createdAt: `Today, ${new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })}`,
      };
      setResult(record);
      onSaveAnalysis?.(record);
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        return;
      }
      setErrorMsg(formatUserFacingError(err, "Failed to analyze content."));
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
      const t = pendingText;
      setText(t);
      onConsumePendingText();
      void runAnalysis(t);
    }
  }, [pendingText]);

  const handleCopyReport = () => {
    if (!result) return;
    const lines = [
      `Analysis Report (${result.sentimentLabel} · ${result.readingAudience})`,
      "",
      result.overview,
      result.sentimentRationale
        ? `\nSentiment Rationale: ${result.sentimentRationale}`
        : "",
      "",
      "Key Themes:",
      ...result.themes.map((t) => `- ${t.name}: ${t.evidence}`),
      "",
      "Entities:",
      ...result.entities.map((e) => `- ${e.name} (${e.category})`),
      "",
      "Recommendations:",
      ...result.recommendations.map((r) => `- ${r}`),
    ];
    navigator.clipboard?.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Input Column */}
      <section className="lg:col-span-5 bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <div>
              <h2 className="font-headline text-title-lg text-primary">
                Content Input
              </h2>
              <p className="font-body text-body-md text-on-surface-muted">
                Extract themes, entities, sentiment, and strategic signals.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setText(SAMPLE_ANALYSIS_TEXT)}
            className="font-label text-label-md text-brand-indigo hover:underline whitespace-nowrap"
          >
            Load sample text
          </button>
        </div>

        <textarea
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste customer feedback, research transcripts, articles, or reports..."
          className="w-full rounded-xl bg-surface border border-outline px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
        />

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-md text-on-surface-muted">
            Analysis focus
          </span>
          <select
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            className="rounded-xl bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
          >
            <option value="Comprehensive Insights">Comprehensive Insights</option>
            <option value="Sentiment & Tone">Sentiment &amp; Tone</option>
            <option value="Themes & Entities">Themes &amp; Entities</option>
            <option value="Risks & Opportunities">
              Risks &amp; Opportunities
            </option>
          </select>
        </label>

        {errorMsg && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-error-container text-on-error-container font-body text-body-md flex flex-wrap items-center justify-between gap-2"
          >
            <span className="flex-1 min-w-[200px]">{errorMsg}</span>
            <div className="flex items-center gap-2">
              {text.trim() && (
                <button
                  type="button"
                  onClick={() => void runAnalysis(text)}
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
            {text.trim() ? `${text.trim().split(/\s+/).length} words` : "0 words"}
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
              onClick={() => void runAnalysis(text)}
              className="inline-flex items-center gap-2 px-gutter-md py-2.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap"
            >
              <BarChart3 className="w-4 h-4" />
              <span>{loading ? "Analyzing..." : "Analyze Content"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Structured Output Column */}
      <section className="lg:col-span-7 flex flex-col gap-gutter-md">
        <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-lg">
          {loading ? (
            <BrandedLoader label="Extracting themes, entities, and sentiment..." />
          ) : !result ? (
            <EmptyState
              icon={BarChart3}
              title="Structured Content Insights"
              description="Paste text or load sample feedback on the left to extract sentiment posture, recurring themes, named entities, and recommended next actions."
              secondaryAction={{
                label: "Load Sample Transcript",
                onClick: () => setText(SAMPLE_ANALYSIS_TEXT),
              }}
            />
          ) : (
            <>
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h3 className="font-headline text-headline-md text-primary truncate">
                      {result.title || "Analysis Report"}
                    </h3>
                    <span className="font-label text-label-sm text-on-surface-muted">
                      {result.focus || "Comprehensive Insights"} ·{" "}
                      {result.createdAt}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyReport}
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
                        <span>Copy Report</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-surface border border-outline px-3.5 py-2.5 flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-on-surface-muted">
                      Sentiment Posture
                    </span>
                    <span className="inline-flex items-center gap-2 font-title text-title-md text-primary">
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full ${getSentimentDotClass(
                          result.sentimentLabel
                        )}`}
                      />
                      <span>{result.sentimentLabel}</span>
                    </span>
                  </div>
                  <div className="rounded-xl bg-surface border border-outline px-3.5 py-2.5 flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-on-surface-muted">
                      Target Audience
                    </span>
                    <span className="font-title text-title-md text-primary truncate">
                      {result.readingAudience}
                    </span>
                  </div>
                  <div className="rounded-xl bg-surface border border-outline px-3.5 py-2.5 flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-on-surface-muted">
                      Extracted Signals
                    </span>
                    <span className="font-title text-title-md text-primary tabular-nums">
                      {result.themes.length} themes · {result.entities.length}{" "}
                      entities
                    </span>
                  </div>
                </div>

                <p className="font-body text-body-lg text-on-surface leading-relaxed">
                  {result.overview}
                </p>
                {result.sentimentRationale && (
                  <p className="font-body text-body-md text-on-surface-muted">
                    {result.sentimentRationale}
                  </p>
                )}
              </div>

              {result.themes.length > 0 && (
                <div className="flex flex-col gap-2.5 pt-4 border-t border-outline">
                  <h4 className="font-title text-title-md text-primary">
                    Key Themes
                  </h4>
                  <div className="divide-y divide-outline border border-outline rounded-xl overflow-hidden">
                    {result.themes.map((theme, idx) => (
                      <div key={idx} className="p-3.5 flex flex-col gap-1">
                        <span className="font-title text-title-md text-on-surface">
                          {theme.name}
                        </span>
                        <span className="font-body text-body-md text-on-surface-muted">
                          {theme.evidence}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.entities.length > 0 && (
                <div className="flex flex-col gap-2 pt-4 border-t border-outline">
                  <h4 className="font-title text-title-md text-primary">
                    Extracted Entities
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {result.entities.map((ent, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-surface border border-outline"
                      >
                        <span className="font-title text-body-md text-on-surface truncate">
                          {ent.name}
                        </span>
                        <span className="font-label text-label-md text-on-surface-muted shrink-0">
                          {ent.category}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.recommendations.length > 0 && (
                <div className="flex flex-col gap-2 pt-4 border-t border-outline">
                  <h4 className="font-title text-title-md text-primary">
                    Actionable Recommendations
                  </h4>
                  <ul className="list-disc pl-5 space-y-1.5 font-body text-body-md text-on-surface">
                    {result.recommendations.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        {/* Saved Analysis Reports Switcher */}
        {analyses.length > 0 && (
          <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md flex flex-col gap-2">
            <span className="font-title text-title-md text-primary">
              Saved Analysis Reports ({analyses.length})
            </span>
            <div className="divide-y divide-outline max-h-60 overflow-y-auto">
              {analyses.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 py-2 px-2.5 rounded-xl transition-colors ${
                    result?.id === item.id
                      ? "bg-primary-container/70 text-primary"
                      : "hover:bg-surface-hover text-on-surface"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setResult(item)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="font-title text-title-md truncate">
                      {item.title}
                    </div>
                    <div className="font-label text-label-md text-on-surface-muted tabular-nums">
                      {item.sentimentLabel} · {item.themes.length} themes ·{" "}
                      {item.createdAt}
                    </div>
                  </button>
                  {onDeleteAnalysis && (
                    <button
                      type="button"
                      aria-label={`Delete ${item.title}`}
                      onClick={() => onDeleteAnalysis(item.id)}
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
