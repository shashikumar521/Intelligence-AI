import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Columns2,
  Copy,
  Eye,
  Play,
  Plus,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { EmptyState } from "../EmptyState";
import { BrandedLoader } from "../MotionPrimitives";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { formatUserFacingError, parseApiErrorResponse } from "../../utils/errors";
import type {
  FewShotExample,
  PromptTemplate,
  ThinkingDepth,
} from "../../types";

interface PromptStudioViewProps {
  templates: PromptTemplate[];
  pendingPrompt?: string | null;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onConsumePendingPrompt: () => void;
  onAddTemplate: (tpl: PromptTemplate) => void;
  onDeleteTemplate?: (id: string) => void;
}

interface PromptRunRecord {
  output: string;
  latencyMs: number | null;
  model: string | null;
  promptingMode: string;
  thinkingLevel: ThinkingDepth;
}

function extractVariables(templateStr: string): string[] {
  const matches = templateStr.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g);
  const seen = new Set<string>();
  for (const m of matches) {
    seen.add(m[1]);
  }
  return Array.from(seen);
}

const DEFAULT_VAR_VALUES: Record<string, string> = {
  system_name: "Intelligence AI Document Pipeline",
  scale_target: "5,000 concurrent workspace teams",
  architecture_notes:
    "Express API + Groq SSE token streaming + Cloudflare BGE-M3 embeddings + Neon pgvector + Private Vercel Blob.",
  audience: "VP of Product & Engineering Leads",
  notes:
    "- Citation verification boosted Document AI adoption\n- Teams want shared variable-based prompt templates\n- Target next-quarter launch for team workspaces",
  account_tier: "Enterprise",
  feedback_text:
    "Streaming chat is fast, and we need shared prompt templates across our analyst team before expanding seats.",
};

export const PromptStudioView: React.FC<PromptStudioViewProps> = ({
  templates,
  pendingPrompt,
  authFetch,
  onConsumePendingPrompt,
  onAddTemplate,
  onDeleteTemplate,
}) => {
  const [selectedId, setSelectedId] = useState<string>(templates[0]?.id || "");
  const [name, setName] = useState(templates[0]?.name || "Custom Prompt");
  const [promptingMode, setPromptingMode] = useState<
    "zero-shot" | "few-shot" | "structured"
  >(templates[0]?.promptingMode || "structured");
  const [systemInstruction, setSystemInstruction] = useState(
    templates[0]?.systemInstruction || ""
  );
  const [fewShotExamples, setFewShotExamples] = useState<FewShotExample[]>(
    templates[0]?.fewShotExamples || []
  );
  const [userPrompt, setUserPrompt] = useState(templates[0]?.userPrompt || "");
  const [outputFormat, setOutputFormat] = useState<
    "markdown" | "json" | "plain"
  >(templates[0]?.outputFormat || "markdown");
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingDepth>(
    templates[0]?.thinkingLevel || "HIGH"
  );
  const [varValues, setVarValues] = useState<Record<string, string>>(
    DEFAULT_VAR_VALUES
  );
  const [previewCompiled, setPreviewCompiled] = useState(false);
  const [running, setRunning] = useState(false);
  const [currentRun, setCurrentRun] = useState<PromptRunRecord | null>(null);
  const [previousRun, setPreviousRun] = useState<PromptRunRecord | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const detectedVars = useMemo(
    () => extractVariables(userPrompt),
    [userPrompt]
  );

  const compilePrompt = (raw: string) => {
    return raw.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
      return varValues[key]?.trim() || `[${key}]`;
    });
  };

  const compiledPreviewText = useMemo(
    () => compilePrompt(userPrompt),
    [userPrompt, varValues]
  );

  const selectTemplate = (tpl: PromptTemplate) => {
    setSelectedId(tpl.id);
    setName(tpl.name);
    setPromptingMode(tpl.promptingMode);
    setSystemInstruction(tpl.systemInstruction);
    setFewShotExamples(tpl.fewShotExamples || []);
    setUserPrompt(tpl.userPrompt);
    setOutputFormat(tpl.outputFormat);
    setThinkingLevel(tpl.thinkingLevel);
    setErrorMsg(null);
  };

  const handleCancelRun = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    runningRef.current = false;
    setRunning(false);
  };

  const handleRun = async (overridePrompt?: string) => {
    const compiled = overridePrompt ?? compilePrompt(userPrompt);
    if (!compiled.trim()) {
      setErrorMsg("Enter a prompt to run.");
      return;
    }
    if (runningRef.current) return;

    runningRef.current = true;
    setRunning(true);
    setErrorMsg(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await authFetch("/api/prompt/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction,
          userPrompt: compiled,
          fewShotExamples:
            promptingMode === "few-shot" ? fewShotExamples : undefined,
          outputFormat,
          thinkingLevel,
        }),
      });
      if (!res.ok) {
        const parsedErr = await parseApiErrorResponse(
          res,
          "Prompt execution failed."
        );
        throw new Error(parsedErr.message);
      }
      const data = (await res.json()) as {
        output?: string;
        latencyMs?: number;
        model?: string;
      };
      if (currentRun) {
        setPreviousRun(currentRun);
      }
      setCurrentRun({
        output: data.output || "",
        latencyMs: data.latencyMs ?? null,
        model: data.model ?? null,
        promptingMode,
        thinkingLevel,
      });
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        return;
      }
      setErrorMsg(formatUserFacingError(err, "Failed to run prompt."));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      runningRef.current = false;
      setRunning(false);
    }
  };

  useEffect(() => {
    if (pendingPrompt && !runningRef.current) {
      const p = pendingPrompt;
      setSelectedId("custom");
      setName("Quick Studio Prompt");
      setPromptingMode("zero-shot");
      setFewShotExamples([]);
      setUserPrompt(p);
      onConsumePendingPrompt();
      void handleRun(p);
    }
  }, [pendingPrompt]);

  const handleSaveAsTemplate = () => {
    const trimmedPrompt = userPrompt.trim();
    if (!trimmedPrompt) {
      setErrorMsg("Write a user prompt before saving a template.");
      return;
    }
    const newTpl: PromptTemplate = {
      id: `tpl-${Date.now()}`,
      name: name.trim() || "Untitled Prompt Template",
      description: `${promptingMode} workspace prompt`,
      promptingMode,
      systemInstruction,
      fewShotExamples:
        promptingMode === "few-shot" ? fewShotExamples : undefined,
      userPrompt: trimmedPrompt,
      outputFormat,
      thinkingLevel,
      isCustom: true,
    };
    onAddTemplate(newTpl);
    setSelectedId(newTpl.id);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const addFewShotPair = () => {
    setFewShotExamples((prev) => [
      ...prev,
      { id: `ex-${Date.now()}`, input: "", output: "" },
    ]);
  };

  const resetBlankTemplate = () => {
    setSelectedId("custom");
    setName("New Prompt Template");
    setPromptingMode("zero-shot");
    setSystemInstruction("");
    setFewShotExamples([]);
    setUserPrompt("");
    setCurrentRun(null);
    setPreviousRun(null);
    setCompareMode(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Left Template Sidebar */}
      <aside className="lg:col-span-4 bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <h2 className="font-headline text-title-lg text-primary">
              Prompt Library
            </h2>
          </div>
          <button
            type="button"
            onClick={resetBlankTemplate}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-md hover:brightness-105 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New</span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          {templates.length === 0 ? (
            <EmptyState
              compact
              icon={Terminal}
              title="No saved templates"
              description="Create a new prompt template or save your current editor setup."
              primaryAction={{
                label: "New Template",
                onClick: resetBlankTemplate,
                icon: Plus,
              }}
            />
          ) : (
            templates.map((tpl) => {
              const active = tpl.id === selectedId;
              return (
                <div
                  key={tpl.id}
                  className={`flex items-start gap-1.5 p-3 rounded-xl border transition-all duration-150 ${
                    active
                      ? "bg-primary-container/60 border-brand-indigo text-primary"
                      : "bg-surface-card border-outline hover:bg-surface-hover text-on-surface"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectTemplate(tpl)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-title text-title-md truncate">
                        {tpl.name}
                      </span>
                      <span className="font-label text-label-sm text-on-surface-muted capitalize shrink-0">
                        {tpl.promptingMode}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-muted mt-0.5 line-clamp-2">
                      {tpl.description}
                    </p>
                  </button>
                  {tpl.isCustom && onDeleteTemplate && (
                    <button
                      type="button"
                      aria-label={`Delete ${tpl.name}`}
                      onClick={() => onDeleteTemplate(tpl.id)}
                      className="p-1 rounded-lg text-on-surface-muted hover:text-error shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Editor & Output */}
      <section className="lg:col-span-8 flex flex-col gap-gutter-lg min-w-0">
        <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Template name"
              className="font-headline text-title-lg text-primary bg-transparent border-b border-transparent focus:border-brand-indigo focus:outline-none flex-1 min-w-[180px]"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveAsTemplate}
                className="px-3 py-1.5 rounded-xl border border-outline bg-surface-card font-label text-label-md text-on-surface hover:bg-surface-hover whitespace-nowrap"
              >
                {savedNotice ? "Saved to Library" : "Save Template"}
              </button>
              {running && (
                <button
                  type="button"
                  onClick={handleCancelRun}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-outline bg-surface-card font-label text-label-md text-on-surface hover:bg-surface-hover whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Cancel</span>
                </button>
              )}
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRun()}
                className="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg hover:brightness-105 disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                <span>{running ? "Running..." : "Run Prompt"}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline">
            <span className="font-label text-label-md text-on-surface-muted">
              Prompting Strategy
            </span>
            <div className="flex flex-wrap items-center gap-1 bg-surface border border-outline rounded-xl p-1">
              {(
                [
                  { id: "zero-shot", label: "Zero-shot" },
                  { id: "few-shot", label: "Few-shot" },
                  { id: "structured", label: "Structured" },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setPromptingMode(mode.id)}
                  className={`px-3 py-1 rounded-lg font-label text-label-md transition-colors whitespace-nowrap ${
                    promptingMode === mode.id
                      ? "bg-[#0B1020] text-white"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-on-surface-muted">
              System Instruction
            </span>
            <textarea
              rows={2}
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              placeholder="Define role, tone, constraints, and output rules..."
              className="w-full rounded-xl bg-surface border border-outline px-3.5 py-2 font-body text-body-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
            />
          </label>

          {promptingMode === "few-shot" && (
            <div className="p-gutter-md rounded-xl bg-surface border border-outline flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-title text-title-md text-primary">
                  Few-Shot Demonstrations
                </span>
                <button
                  type="button"
                  onClick={addFewShotPair}
                  className="inline-flex items-center gap-1 font-label text-label-md text-brand-indigo hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add example</span>
                </button>
              </div>
              {fewShotExamples.length === 0 ? (
                <p className="font-body text-body-md text-on-surface-muted">
                  Add input/output example pairs to guide the model&apos;s
                  output pattern.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {fewShotExamples.map((ex, idx) => (
                    <div
                      key={ex.id}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-surface-card border border-outline relative"
                    >
                      <input
                        type="text"
                        placeholder={`Example ${idx + 1} input...`}
                        value={ex.input}
                        onChange={(e) =>
                          setFewShotExamples((prev) =>
                            prev.map((item) =>
                              item.id === ex.id
                                ? { ...item, input: e.target.value }
                                : item
                            )
                          )
                        }
                        className="rounded-lg bg-surface border border-outline px-2.5 py-1.5 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Expected output..."
                          value={ex.output}
                          onChange={(e) =>
                            setFewShotExamples((prev) =>
                              prev.map((item) =>
                                item.id === ex.id
                                  ? { ...item, output: e.target.value }
                                  : item
                              )
                            )
                          }
                          className="flex-1 min-w-0 rounded-lg bg-surface border border-outline px-2.5 py-1.5 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label="Remove example"
                          onClick={() =>
                            setFewShotExamples((prev) =>
                              prev.filter((item) => item.id !== ex.id)
                            )
                          }
                          className="p-1 text-on-surface-muted hover:text-error"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-label text-label-md text-on-surface-muted">
                User Prompt Template (use {"{{variable}}"} for dynamic inputs)
              </span>
              {detectedVars.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPreviewCompiled((v) => !v)}
                  className={`inline-flex items-center gap-1 font-label text-label-sm px-2.5 py-1 rounded-lg border transition-colors ${
                    previewCompiled
                      ? "bg-primary-container border-brand-indigo text-primary"
                      : "bg-surface border-outline text-on-surface-muted hover:text-primary"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>
                    {previewCompiled ? "Edit Template" : "Preview Compiled"}
                  </span>
                </button>
              )}
            </div>
            {previewCompiled ? (
              <div className="w-full rounded-xl bg-surface border border-brand-indigo/30 px-3.5 py-2.5 font-mono text-mono-md text-on-surface whitespace-pre-wrap leading-relaxed min-h-[144px]">
                {compiledPreviewText}
              </div>
            ) : (
              <textarea
                rows={6}
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                placeholder="Write your prompt template..."
                className="w-full rounded-xl bg-surface border border-outline px-3.5 py-2.5 font-mono text-mono-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
              />
            )}
          </div>

          {detectedVars.length > 0 && (
            <div className="p-gutter-md rounded-xl bg-surface border border-outline flex flex-col gap-3">
              <span className="font-title text-title-md text-primary">
                Template Variables
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {detectedVars.map((v) => (
                  <label key={v} className="flex flex-col gap-1">
                    <span className="font-mono text-mono-sm text-brand-indigo">
                      {v}
                    </span>
                    <input
                      type="text"
                      value={varValues[v] || ""}
                      onChange={(e) =>
                        setVarValues((prev) => ({
                          ...prev,
                          [v]: e.target.value,
                        }))
                      }
                      placeholder={`Enter ${v}...`}
                      className="rounded-xl bg-surface-card border border-outline px-3 py-1.5 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-muted">
                Output format
              </span>
              <select
                value={outputFormat}
                onChange={(e) =>
                  setOutputFormat(
                    e.target.value as "markdown" | "json" | "plain"
                  )
                }
                className="rounded-xl bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
              >
                <option value="markdown">Markdown</option>
                <option value="json">Structured JSON</option>
                <option value="plain">Plain Text</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-muted">
                Temperature profile
              </span>
              <select
                value={thinkingLevel}
                onChange={(e) =>
                  setThinkingLevel(e.target.value as ThinkingDepth)
                }
                className="rounded-xl bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
              >
                <option value="LOW">Deterministic (Low temp)</option>
                <option value="MEDIUM">Balanced</option>
                <option value="HIGH">Creative (Higher temp)</option>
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
                {userPrompt.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleRun()}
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
        </div>

        {/* Output Panel */}
        <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-brand-indigo" />
              <h3 className="font-headline text-title-lg text-primary">
                Prompt Output
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {currentRun?.model && (
                <span className="font-mono text-mono-sm text-on-surface-muted">
                  {currentRun.model}
                </span>
              )}
              {currentRun?.latencyMs !== null &&
                currentRun?.latencyMs !== undefined && (
                  <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                    {currentRun.latencyMs} ms
                  </span>
                )}
              {previousRun && currentRun && (
                <button
                  type="button"
                  onClick={() => setCompareMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-label text-label-sm transition-colors ${
                    compareMode
                      ? "bg-primary-container border-brand-indigo text-primary"
                      : "bg-surface border-outline text-on-surface-muted hover:text-primary"
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>
                    {compareMode ? "Single View" : "Compare Previous"}
                  </span>
                </button>
              )}
              {currentRun?.output && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(currentRun.output);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 font-label text-label-md text-on-surface-muted hover:text-primary"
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
              )}
            </div>
          </div>

          {running ? (
            <BrandedLoader label="Executing prompt via Groq..." />
          ) : currentRun?.output ? (
            compareMode && previousRun ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-outline bg-surface p-3.5 flex flex-col gap-2 min-w-0">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline">
                    <span className="font-label text-label-sm text-on-surface-muted">
                      Previous Run · {previousRun.promptingMode}
                    </span>
                    {previousRun.latencyMs !== null && (
                      <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                        {previousRun.latencyMs} ms
                      </span>
                    )}
                  </div>
                  {outputFormat === "json" ? (
                    <pre className="p-3 rounded-xl bg-[#0B1020] text-white font-mono text-mono-sm overflow-x-auto leading-relaxed">
                      <code>{previousRun.output}</code>
                    </pre>
                  ) : (
                    <MarkdownRenderer content={previousRun.output} />
                  )}
                </div>

                <div className="rounded-xl border border-brand-indigo/35 bg-surface-card p-3.5 flex flex-col gap-2 min-w-0">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline">
                    <span className="font-label text-label-sm text-brand-indigo font-semibold">
                      Latest Run · {currentRun.promptingMode}
                    </span>
                    {currentRun.latencyMs !== null && (
                      <span className="font-mono text-mono-sm text-brand-indigo tabular-nums">
                        {currentRun.latencyMs} ms
                      </span>
                    )}
                  </div>
                  {outputFormat === "json" ? (
                    <pre className="p-3 rounded-xl bg-[#0B1020] text-white font-mono text-mono-sm overflow-x-auto leading-relaxed">
                      <code>{currentRun.output}</code>
                    </pre>
                  ) : (
                    <MarkdownRenderer content={currentRun.output} />
                  )}
                </div>
              </div>
            ) : outputFormat === "json" ? (
              <pre className="p-4 rounded-xl bg-[#0B1020] text-white border border-white/10 font-mono text-mono-sm overflow-x-auto leading-relaxed">
                <code>{currentRun.output}</code>
              </pre>
            ) : (
              <MarkdownRenderer content={currentRun.output} />
            )
          ) : (
            <EmptyState
              compact
              icon={Terminal}
              title="Ready to execute your prompt"
              description="Configure your system instructions, variables, and temperature above, then click Run Prompt. Run twice to compare versions side by side."
              primaryAction={{
                label: "Run Prompt",
                onClick: () => void handleRun(),
                icon: Play,
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
};
