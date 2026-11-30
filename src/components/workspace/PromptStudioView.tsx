import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Eye,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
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

const STRATEGY_CARDS: Array<{
  id: "zero-shot" | "few-shot" | "structured";
  label: string;
  hint: string;
}> = [
  {
    id: "zero-shot",
    label: "Zero-shot",
    hint: "Direct prompt without examples",
  },
  {
    id: "few-shot",
    label: "Few-shot",
    hint: "Guide tone with sample pairs",
  },
  {
    id: "structured",
    label: "Structured",
    hint: "System role & variable rules",
  },
];

const StepBadge: React.FC<{ step: number }> = ({ step }) => (
  <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-primary-container text-brand-indigo ws-meta font-semibold tabular-nums shrink-0">
    {step}
  </span>
);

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

  // Collapsible advanced configuration sections
  const [instructionsOpen, setInstructionsOpen] = useState(
    Boolean(templates[0]?.promptingMode === "few-shot")
  );
  const [outputConfigOpen, setOutputConfigOpen] = useState(false);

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
    setInstructionsOpen(tpl.promptingMode === "few-shot");
    setErrorMsg(null);
  };

  const handleStrategyChange = (
    mode: "zero-shot" | "few-shot" | "structured"
  ) => {
    setPromptingMode(mode);
    if (mode === "few-shot") {
      setInstructionsOpen(true);
    }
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

  const formatSummaryLabel =
    outputFormat === "json"
      ? "Structured JSON"
      : outputFormat === "plain"
      ? "Plain Text"
      : "Markdown";

  const tempSummaryLabel =
    thinkingLevel === "LOW"
      ? "Deterministic"
      : thinkingLevel === "MEDIUM"
      ? "Balanced"
      : "Creative";

  const instructionsSummary = [
    systemInstruction.trim() ? "System instruction set" : "No system rule",
    promptingMode === "few-shot"
      ? `${fewShotExamples.length} ${
          fewShotExamples.length === 1 ? "example" : "examples"
        }`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
      {/* Step 1: Select Prompt Template */}
      <aside className="lg:col-span-4 bg-surface-card border border-outline rounded-2xl shadow-xs p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <StepBadge step={1} />
            <h2 className="ws-card-title text-primary truncate">
              Select Prompt Template
            </h2>
          </div>
          <button
            type="button"
            onClick={resetBlankTemplate}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-meta font-semibold hover:brightness-105 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        <div className="flex flex-col gap-2">
          {templates.length === 0 ? (
            <EmptyState
              compact
              icon={Terminal}
              title="No saved templates"
              description="Create a new template or save your current setup."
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
                  className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border transition-all duration-150 ${
                    active
                      ? "bg-primary-container/65 border-brand-indigo text-primary"
                      : "bg-surface-card border-outline hover:bg-surface-hover text-on-surface"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectTemplate(tpl)}
                    className="flex-1 min-w-0 text-left flex flex-col gap-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="ws-body-sm font-semibold truncate">
                        {tpl.name}
                      </span>
                      <span className="ws-meta text-brand-indigo capitalize shrink-0">
                        {tpl.promptingMode}
                      </span>
                    </div>
                    <p className="ws-meta text-on-surface-muted truncate">
                      {tpl.description}
                    </p>
                  </button>
                  {tpl.isCustom && onDeleteTemplate && (
                    <button
                      type="button"
                      aria-label={`Delete ${tpl.name}`}
                      onClick={() => onDeleteTemplate(tpl.id)}
                      className="p-1.5 rounded-lg text-on-surface-muted hover:text-error shrink-0"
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

      {/* Right Workflow Steps 2 - 7 */}
      <section className="lg:col-span-8 flex flex-col gap-5 min-w-0">
        {/* Builder Card (Steps 2 - 6) */}
        <div className="bg-surface-card border border-outline rounded-2xl shadow-xs p-5 sm:p-6 flex flex-col gap-5">
          {/* Template Title + Quick Top Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-outline">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Template name"
              className="ws-section-title text-primary bg-transparent border-b border-transparent focus:border-brand-indigo focus:outline-none flex-1 min-w-[180px]"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveAsTemplate}
                className="inline-flex items-center h-9 px-3.5 rounded-xl border border-outline bg-surface-card ws-label text-on-surface hover:bg-surface-hover whitespace-nowrap transition-colors"
              >
                {savedNotice ? "Saved" : "Save Template"}
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRun()}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text font-semibold hover:brightness-105 disabled:opacity-50 whitespace-nowrap transition-all"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{running ? "Running..." : "Run Prompt"}</span>
              </button>
            </div>
          </div>

          {/* Step 2: Choose Prompting Strategy */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5">
              <StepBadge step={2} />
              <h3 className="ws-card-title text-primary">
                Choose Prompting Strategy
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {STRATEGY_CARDS.map((mode) => {
                const selected = promptingMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => handleStrategyChange(mode.id)}
                    className={`p-3 rounded-xl border text-left transition-all duration-150 ${
                      selected
                        ? "bg-[#0B1020] text-white border-[#0B1020] shadow-xs"
                        : "bg-surface border-outline text-on-surface hover:bg-surface-hover hover:border-brand-indigo/40"
                    }`}
                  >
                    <div className="ws-body-sm font-semibold">{mode.label}</div>
                    <div
                      className={`ws-meta mt-0.5 ${
                        selected ? "text-slate-300" : "text-on-surface-muted"
                      }`}
                    >
                      {mode.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Configure Instructions and Examples (Collapsible) */}
          <div className="rounded-xl border border-outline bg-surface/60 overflow-hidden">
            <button
              type="button"
              aria-expanded={instructionsOpen}
              onClick={() => setInstructionsOpen((o) => !o)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-hover/50 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <StepBadge step={3} />
                <span className="ws-card-title text-primary truncate">
                  Configure Instructions and Examples
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline ws-meta text-on-surface-muted">
                  {instructionsSummary}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-on-surface-muted transition-transform duration-150 ${
                    instructionsOpen ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>

            {instructionsOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-outline flex flex-col gap-4 bg-surface-card">
                <label className="flex flex-col gap-1.5">
                  <span className="ws-label text-on-surface">
                    System Instructions
                  </span>
                  <textarea
                    rows={2}
                    value={systemInstruction}
                    onChange={(e) => setSystemInstruction(e.target.value)}
                    placeholder="Define role, tone, constraints, and rules..."
                    className="w-full rounded-xl bg-surface border border-outline px-3.5 py-2.5 ws-body-sm text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
                  />
                </label>

                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="ws-label text-on-surface">
                      Few-Shot Demonstrations
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (promptingMode !== "few-shot") {
                          setPromptingMode("few-shot");
                        }
                        addFewShotPair();
                      }}
                      className="inline-flex items-center gap-1 ws-meta text-brand-indigo hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add example</span>
                    </button>
                  </div>

                  {fewShotExamples.length === 0 ? (
                    <p className="ws-meta text-on-surface-muted">
                      {promptingMode === "few-shot"
                        ? "Add input/output pairs to demonstrate the expected response pattern."
                        : "Optional: switch to Few-shot or click Add example to provide input/output examples."}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {fewShotExamples.map((ex, idx) => (
                        <div
                          key={ex.id}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-surface border border-outline"
                        >
                          <input
                            type="text"
                            placeholder={`Example ${idx + 1} input`}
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
                            className="h-9 rounded-lg bg-surface-card border border-outline px-3 ws-body-sm text-on-surface focus:border-brand-indigo focus:outline-none"
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              placeholder="Expected output"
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
                              className="flex-1 min-w-0 h-9 rounded-lg bg-surface-card border border-outline px-3 ws-body-sm text-on-surface focus:border-brand-indigo focus:outline-none"
                            />
                            <button
                              type="button"
                              aria-label="Remove example"
                              onClick={() =>
                                setFewShotExamples((prev) =>
                                  prev.filter((item) => item.id !== ex.id)
                                )
                              }
                              className="p-1.5 rounded-lg text-on-surface-muted hover:text-error"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Step 4: Enter User Prompt and Variables */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <StepBadge step={4} />
                <h3 className="ws-card-title text-primary">
                  Enter User Prompt and Variables
                </h3>
              </div>
              {detectedVars.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPreviewCompiled((v) => !v)}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border ws-meta transition-colors ${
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
              <div className="w-full rounded-xl bg-surface border border-brand-indigo/30 px-4 py-3 font-mono text-mono-md text-on-surface whitespace-pre-wrap leading-relaxed min-h-[144px]">
                {compiledPreviewText}
              </div>
            ) : (
              <textarea
                rows={6}
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                placeholder="Write your prompt here. Use {{variable_name}} for dynamic inputs..."
                className="w-full rounded-xl bg-surface border border-outline px-4 py-3 font-mono text-mono-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
              />
            )}

            {detectedVars.length > 0 && (
              <div className="p-4 rounded-xl bg-surface border border-outline flex flex-col gap-3">
                <span className="ws-label text-primary">
                  Template Variables ({detectedVars.length})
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
                        placeholder={`Value for ${v}`}
                        className="h-9 rounded-xl bg-surface-card border border-outline px-3 ws-body-sm text-on-surface focus:border-brand-indigo focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Step 5: Configure Output Format (Collapsible) */}
          <div className="rounded-xl border border-outline bg-surface/60 overflow-hidden">
            <button
              type="button"
              aria-expanded={outputConfigOpen}
              onClick={() => setOutputConfigOpen((o) => !o)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-hover/50 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <StepBadge step={5} />
                <span className="ws-card-title text-primary truncate">
                  Configure Output Format
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-1.5 ws-meta text-on-surface-muted">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>
                    {formatSummaryLabel} · {tempSummaryLabel}
                  </span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-on-surface-muted transition-transform duration-150 ${
                    outputConfigOpen ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>

            {outputConfigOpen && (
              <div className="px-4 pb-4 pt-3 border-t border-outline grid grid-cols-1 sm:grid-cols-2 gap-4 bg-surface-card">
                <label className="flex flex-col gap-1.5">
                  <span className="ws-label text-on-surface">Output format</span>
                  <select
                    value={outputFormat}
                    onChange={(e) =>
                      setOutputFormat(
                        e.target.value as "markdown" | "json" | "plain"
                      )
                    }
                    className="h-10 rounded-xl bg-surface border border-outline px-3.5 ws-body-sm font-medium text-on-surface focus:border-brand-indigo focus:outline-none"
                  >
                    <option value="markdown">Markdown</option>
                    <option value="json">Structured JSON</option>
                    <option value="plain">Plain Text</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="ws-label text-on-surface">
                    Temperature profile
                  </span>
                  <select
                    value={thinkingLevel}
                    onChange={(e) =>
                      setThinkingLevel(e.target.value as ThinkingDepth)
                    }
                    className="h-10 rounded-xl bg-surface border border-outline px-3.5 ws-body-sm font-medium text-on-surface focus:border-brand-indigo focus:outline-none"
                  >
                    <option value="LOW">Deterministic (Low temp)</option>
                    <option value="MEDIUM">Balanced</option>
                    <option value="HIGH">Creative (Higher temp)</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="px-4 py-3 rounded-xl bg-error-container text-on-error-container ws-body-sm flex flex-wrap items-center justify-between gap-2"
            >
              <span className="flex-1 min-w-[200px]">{errorMsg}</span>
              <div className="flex items-center gap-2">
                {userPrompt.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleRun()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-card text-primary ws-meta hover:bg-surface"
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

          {/* Step 6: Run Prompt */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-outline">
            <div className="flex items-center gap-2.5">
              <StepBadge step={6} />
              <span className="ws-card-title text-primary">Run Prompt</span>
              <span className="hidden sm:inline ws-meta text-on-surface-muted">
                · Ready to execute
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={handleSaveAsTemplate}
                className="inline-flex items-center h-10 px-4 rounded-xl border border-outline bg-surface-card ws-btn-text text-on-surface hover:bg-surface-hover whitespace-nowrap transition-colors"
              >
                {savedNotice ? "Saved to Library" : "Save Template"}
              </button>
              {running && (
                <button
                  type="button"
                  onClick={handleCancelRun}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-outline bg-surface-card ws-btn-text text-on-surface hover:bg-surface-hover whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Cancel</span>
                </button>
              )}
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRun()}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text font-semibold shadow-xs hover:brightness-105 disabled:opacity-50 whitespace-nowrap transition-all"
              >
                <Play className="w-4 h-4" />
                <span>{running ? "Running..." : "Run Prompt"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Step 7: View Prompt Output */}
        <div className="bg-surface-card border border-outline rounded-2xl shadow-xs p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline">
            <div className="flex items-center gap-2.5">
              <StepBadge step={7} />
              <h3 className="ws-section-title text-primary">
                View Prompt Output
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
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border ws-meta transition-colors ${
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
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-outline ws-meta text-on-surface-muted hover:text-primary hover:bg-surface-hover transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-success" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {running ? (
            <BrandedLoader label="Executing prompt..." />
          ) : currentRun?.output ? (
            compareMode && previousRun ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-outline bg-surface p-4 flex flex-col gap-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline">
                    <span className="ws-meta text-on-surface-muted">
                      Previous · {previousRun.promptingMode}
                    </span>
                    {previousRun.latencyMs !== null && (
                      <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                        {previousRun.latencyMs} ms
                      </span>
                    )}
                  </div>
                  {outputFormat === "json" ? (
                    <pre className="p-3.5 rounded-xl bg-[#0B1020] text-white font-mono text-mono-sm overflow-x-auto leading-relaxed">
                      <code>{previousRun.output}</code>
                    </pre>
                  ) : (
                    <MarkdownRenderer content={previousRun.output} />
                  )}
                </div>

                <div className="rounded-xl border border-brand-indigo/35 bg-surface-card p-4 flex flex-col gap-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline">
                    <span className="ws-meta text-brand-indigo font-semibold">
                      Latest · {currentRun.promptingMode}
                    </span>
                    {currentRun.latencyMs !== null && (
                      <span className="font-mono text-mono-sm text-brand-indigo tabular-nums">
                        {currentRun.latencyMs} ms
                      </span>
                    )}
                  </div>
                  {outputFormat === "json" ? (
                    <pre className="p-3.5 rounded-xl bg-[#0B1020] text-white font-mono text-mono-sm overflow-x-auto leading-relaxed">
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
              <div className="p-1">
                <MarkdownRenderer content={currentRun.output} />
              </div>
            )
          ) : (
            <EmptyState
              compact
              icon={Terminal}
              title="Ready to execute your prompt"
              description="Complete steps 1–5 above and click Run Prompt. Execute twice to compare outputs side by side."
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
