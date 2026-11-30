import React, { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import type { AnalysisRecord } from "../../types";

interface ContentAnalysisViewProps {
  pendingText?: string | null;
  onConsumePendingText: () => void;
  onSaveAnalysis?: (record: AnalysisRecord) => void;
}

const SAMPLE_ANALYSIS_TEXT = `Customer Advisory Board Transcript Excerpt — Enterprise Rollout

"Our engineering team adopted Intelligence AI six weeks ago. The SSE streaming chat feels remarkably responsive, and our analysts love that Document Intelligence shows exact excerpts from policy PDFs before we cite them in compliance reviews. However, onboarding new department leads takes longer than expected because prompt templates aren't shared across workspaces yet. If you add variable-driven prompt presets and folder-level document permissions in Q4, we plan to expand from 40 seats to all 320 operations staff."`;

export const ContentAnalysisView: React.FC<ContentAnalysisViewProps> = ({
  pendingText,
  onConsumePendingText,
  onSaveAnalysis,
}) => {
  const [text, setText] = useState("");
  const [focus, setFocus] = useState("Comprehensive Insights");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisRecord | null>(null);

  const runAnalysis = async (inputText: string) => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setErrorMsg("Enter or paste content to analyze.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed, focus }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Analysis failed.");
      }

      const record: AnalysisRecord = {
        id: `ana-${Date.now()}`,
        title: trimmed.slice(0, 48) + (trimmed.length > 48 ? "..." : ""),
        overview: data.overview || "",
        sentimentLabel: data.sentimentLabel || "Neutral",
        sentimentRationale: data.sentimentRationale || "",
        readingAudience: data.readingAudience || "General",
        themes: data.themes || [],
        entities: data.entities || [],
        recommendations: data.recommendations || [],
        createdAt: `Today, ${new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })}`,
      };
      setResult(record);
      onSaveAnalysis?.(record);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to analyze content."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pendingText && !loading) {
      const t = pendingText;
      setText(t);
      onConsumePendingText();
      runAnalysis(t);
    }
  }, [pendingText]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Input Column */}
      <section className="lg:col-span-5 bg-surface-card border border-outline rounded-md shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-lg text-primary">
              Content Input
            </h2>
            <p className="font-body text-body-md text-on-surface-muted">
              Extract themes, entities, sentiment, and strategic signals.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setText(SAMPLE_ANALYSIS_TEXT)}
            className="font-label text-label-md text-brand-indigo hover:underline whitespace-nowrap"
          >
            Load sample transcript
          </button>
        </div>

        <textarea
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste customer feedback, research transcripts, articles, or reports..."
          className="w-full rounded-[10px] bg-surface border border-outline px-3 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:bg-surface-card focus:border-brand-indigo focus:outline-none"
        />

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-md text-on-surface-muted">
            Analysis focus
          </span>
          <select
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            className="rounded-[10px] bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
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
          <div className="px-3 py-2 rounded-[10px] bg-error-container text-on-error-container font-body text-body-md">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-outline">
          <button
            type="button"
            disabled={loading}
            onClick={() => runAnalysis(text)}
            className="inline-flex items-center gap-2 px-gutter-md py-2.5 rounded-[10px] bg-primary text-on-primary font-label text-label-lg hover:bg-secondary disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
          >
            <BarChart3 className="w-4 h-4" />
            <span>{loading ? "Analyzing..." : "Analyze Content"}</span>
          </button>
        </div>
      </section>

      {/* Structured Output Column */}
      <section className="lg:col-span-7 bg-surface-card border border-outline rounded-md shadow-sm p-gutter-lg flex flex-col gap-gutter-lg">
        {loading ? (
          <div className="flex flex-col gap-3 animate-pulse py-6">
            <div className="h-5 w-1/2 bg-surface-hover rounded" />
            <div className="h-4 w-full bg-surface-hover rounded" />
            <div className="h-4 w-5/6 bg-surface-hover rounded" />
          </div>
        ) : !result ? (
          <div className="py-12 text-center flex flex-col items-center gap-2">
            <span className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-primary-container text-brand-indigo">
              <BarChart3 className="w-5 h-5" />
            </span>
            <h3 className="font-headline text-title-lg text-primary">
              Structured Content Insights
            </h3>
            <p className="font-body text-body-md text-on-surface-muted max-w-md">
              Paste text or load the sample transcript on the left to extract
              themes, named entities, sentiment signals, and recommendations.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-headline text-headline-md text-primary">
                  Analysis Report
                </h3>
                <span className="font-label text-label-md text-on-surface-muted">
                  Sentiment:{" "}
                  <strong className="text-primary">
                    {result.sentimentLabel}
                  </strong>{" "}
                  · Audience: {result.readingAudience}
                </span>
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
                <div className="divide-y divide-outline border border-outline rounded-md">
                  {result.themes.map((theme, idx) => (
                    <div key={idx} className="p-3 flex flex-col gap-1">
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {result.entities.map((ent, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-surface border border-outline"
                    >
                      <span className="font-title text-body-md text-on-surface">
                        {ent.name}
                      </span>
                      <span className="font-label text-label-md text-on-surface-muted">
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
      </section>
    </div>
  );
};
