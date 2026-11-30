import React, { useEffect, useMemo, useState } from "react";
import { Check, Copy, Play, Plus, Terminal, Trash2 } from "lucide-react";
import { MarkdownRenderer } from "../MarkdownRenderer";
import type {
  FewShotExample,
  PromptTemplate,
  ThinkingDepth,
} from "../../types";

interface PromptStudioViewProps {
  templates: PromptTemplate[];
  pendingPrompt?: string | null;
  onConsumePendingPrompt: () => void;
  onAddTemplate: (tpl: PromptTemplate) => void;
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
    "- Citation verification boosted Document AI adoption\n- Teams want shared variable-based prompt templates\n- Target Q4 launch for team workspaces",
  account_tier: "Enterprise",
  feedback_text:
    "Streaming chat is super fast, but we need shared prompt templates across our 40-person analyst team before expanding seats.",
};

export const PromptStudioView: React.FC<PromptStudioViewProps> = ({
  templates,
  pendingPrompt,
  onConsumePendingPrompt,
  onAddTemplate,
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
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState("");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const detectedVars = useMemo(
    () => extractVariables(userPrompt),
    [userPrompt]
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

  const compilePrompt = (raw: string) => {
    return raw.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
      return varValues[key]?.trim() || `[${key}]`;
    });
  };

  const handleRun = async (overridePrompt?: string) => {
    const compiled = overridePrompt ?? compilePrompt(userPrompt);
    if (!compiled.trim()) {
      setErrorMsg("Enter a prompt to run.");
      return;
    }

    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/prompt/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction,
          userPrompt: compiled,
          fewShotExamples:
            promptingMode === "few-shot" ? fewShotExamples : undefined,
          outputFormat,
          thinkingLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Prompt execution failed.");
      }
      setOutput(data.output || "");
      setLatencyMs(data.latencyMs ?? null);
      setModelUsed(data.model ?? null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to run prompt."
      );
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (pendingPrompt && !running) {
      const p = pendingPrompt;
      setSelectedId("custom");
      setName("Quick Studio Prompt");
      setPromptingMode("zero-shot");
      setFewShotExamples([]);
      setUserPrompt(p);
      onConsumePendingPrompt();
      handleRun(p);
    }
  }, [pendingPrompt]);

  const handleSaveAsTemplate = () => {
    const newTpl: PromptTemplate = {
      id: `tpl-${Date.now()}`,
      name: name.trim() || "Untitled Prompt Template",
      description: `${promptingMode} workspace prompt`,
      promptingMode,
      systemInstruction,
      fewShotExamples:
        promptingMode === "few-shot" ? fewShotExamples : undefined,
      userPrompt,
      outputFormat,
      thinkingLevel,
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Left Template Sidebar */}
      <aside className="lg:col-span-4 bg-surface-card border border-outline rounded-md shadow-sm p-gutter-md flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-title-lg text-primary">
            Prompt Library
          </h2>
          <button
            type="button"
            onClick={() => {
              setSelectedId("custom");
              setName("New Prompt Template");
              setPromptingMode("zero-shot");
              setSystemInstruction("");
              setFewShotExamples([]);
              setUserPrompt("");
              setOutput("");
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] bg-primary text-on-primary font-label text-label-md hover:bg-secondary whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New</span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          {templates.map((tpl) => {
            const active = tpl.id === selectedId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => selectTemplate(tpl)}
                className={`text-left p-3 rounded-[10px] border transition-colors duration-150 ${
                  active
                    ? "bg-primary-container/50 border-brand-indigo text-primary"
                    : "bg-surface-card border-outline hover:bg-surface-hover text-on-surface"
                }`}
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
            );
          })}
        </div>
      </aside>

      {/* Right Editor & Output */}
      <section className="lg:col-span-8 flex flex-col gap-gutter-lg">
        <div className="bg-surface-card border border-outline rounded-md shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Template name"
              className="font-headline text-title-lg text-primary bg-transparent border-b border-transparent focus:border-brand-indigo focus:outline-none flex-1 min-w-[200px]"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveAsTemplate}
                className="px-3 py-1.5 rounded-[10px] border border-outline bg-surface-card font-label text-label-md text-on-surface hover:bg-surface-hover whitespace-nowrap"
              >
                {savedNotice ? "Saved to Library" : "Save Template"}
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => handleRun()}
                className="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded-[10px] bg-primary text-on-primary font-label text-label-lg hover:bg-secondary disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                <span>{running ? "Running..." : "Run Prompt"}</span>
              </button>
            </div>
          </div>

          {/* Prompting Mode Segmented Control */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline">
            <span className="font-label text-label-md text-on-surface-muted">
              Prompting Strategy
            </span>
            <div className="flex items-center gap-1 bg-surface border border-outline rounded-[10px] p-1">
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
                  className={`px-3 py-1 rounded-[6px] font-label text-label-md transition-colors whitespace-nowrap ${
                    promptingMode === mode.id
                      ? "bg-primary text-on-primary"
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
              className="w-full rounded-[10px] bg-surface border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:outline-none"
            />
          </label>

          {promptingMode === "few-shot" && (
            <div className="p-gutter-md rounded-md bg-surface border border-outline flex flex-col gap-3">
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
                  Add input/output example pairs to guide the model&apos;s output
                  pattern.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {fewShotExamples.map((ex, idx) => (
                    <div
                      key={ex.id}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded bg-surface-card border border-outline relative"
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
                        className="rounded bg-surface border border-outline px-2.5 py-1.5 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder={`Expected output...`}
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
                          className="flex-1 rounded bg-surface border border-outline px-2.5 py-1.5 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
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

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-on-surface-muted">
              User Prompt Template (use {"{{variable}}"} for dynamic inputs)
            </span>
            <textarea
              rows={6}
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              placeholder="Write your prompt template..."
              className="w-full rounded-[10px] bg-surface border border-outline px-3 py-2 font-mono text-mono-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:outline-none"
            />
          </label>

          {detectedVars.length > 0 && (
            <div className="p-gutter-md rounded-md bg-surface border border-outline flex flex-col gap-3">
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
                      className="rounded-[10px] bg-surface-card border border-outline px-2.5 py-1.5 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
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
                className="rounded-[10px] bg-surface border border-outline px-3 py-1.5 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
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
                className="rounded-[10px] bg-surface border border-outline px-3 py-1.5 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
              >
                <option value="LOW">Deterministic (Low temp)</option>
                <option value="MEDIUM">Balanced</option>
                <option value="HIGH">Creative (Higher temp)</option>
              </select>
            </label>
          </div>

          {errorMsg && (
            <div className="px-3 py-2 rounded-[10px] bg-error-container text-on-error-container font-body text-body-md">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Output Panel */}
        <div className="bg-surface-card border border-outline rounded-md shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-brand-indigo" />
              <h3 className="font-headline text-title-lg text-primary">
                Prompt Output
              </h3>
            </div>
            <div className="flex items-center gap-3">
              {modelUsed && (
                <span className="font-mono text-mono-sm text-on-surface-muted">
                  {modelUsed}
                </span>
              )}
              {latencyMs !== null && (
                <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                  {latencyMs} ms
                </span>
              )}
              {output && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(output);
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
            <div className="flex flex-col gap-2.5 animate-pulse py-4">
              <div className="h-4 w-3/4 bg-surface-hover rounded" />
              <div className="h-4 w-full bg-surface-hover rounded" />
              <div className="h-4 w-4/5 bg-surface-hover rounded" />
            </div>
          ) : output ? (
            outputFormat === "json" ? (
              <pre className="p-3 rounded-md bg-primary text-on-primary font-mono text-mono-sm overflow-x-auto leading-relaxed">
                <code>{output}</code>
              </pre>
            ) : (
              <MarkdownRenderer content={output} />
            )
          ) : (
            <p className="font-body text-body-md text-on-surface-muted">
              Click &ldquo;Run Prompt&rdquo; to execute your prompt via Groq API.
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
