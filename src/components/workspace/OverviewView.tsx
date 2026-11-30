import React, { useRef, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileText,
  MessageSquare,
  Paperclip,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import type { WorkspaceActivityItem, WorkspaceSection } from "../../types";

interface OverviewViewProps {
  activities: WorkspaceActivityItem[];
  onNavigate: (section: WorkspaceSection, targetId?: string) => void;
  onQuickLaunch: (
    prompt: string,
    targetModule: WorkspaceSection,
    attachedFile?: File | null
  ) => Promise<void> | void;
}

const MODULE_OPTIONS: Array<{ label: string; value: WorkspaceSection }> = [
  { label: "AI Chat", value: "ai-chat" },
  { label: "Document Intelligence", value: "document-intelligence" },
  { label: "AI Summarizer", value: "ai-summarizer" },
  { label: "Content Analysis", value: "content-analysis" },
  { label: "Prompt Studio", value: "prompt-studio" },
];

export const OverviewView: React.FC<OverviewViewProps> = ({
  activities,
  onNavigate,
  onQuickLaunch,
}) => {
  const [promptInput, setPromptInput] = useState("");
  const [selectedModule, setSelectedModule] =
    useState<WorkspaceSection>("ai-chat");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [activeFilter, setActiveFilter] = useState<
    "all" | "conversation" | "document" | "summary"
  >("all");
  const [validationHint, setValidationHint] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredActivities =
    activeFilter === "all"
      ? activities
      : activities.filter((item) => item.category === activeFilter);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (launching) return;
    const trimmed = promptInput.trim();
    if (!trimmed && !attachedFile) {
      setValidationHint(
        "Enter a prompt or attach a file to launch your workspace task."
      );
      return;
    }
    setValidationHint(null);
    setLaunching(true);
    try {
      await onQuickLaunch(trimmed, selectedModule, attachedFile);
      setPromptInput("");
      setAttachedFile(null);
    } catch (err) {
      setValidationHint(
        err instanceof Error ? err.message : "Failed to start task."
      );
    } finally {
      setLaunching(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;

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
    ]);
    const isTextMime =
      file.type.startsWith("text/") ||
      file.type === "application/json" ||
      file.type === "application/xml";

    if (!isTextMime && !allowedTextExts.has(ext)) {
      setValidationHint(
        `Unsupported file format (.${ext || "binary"}). Attach UTF-8 text files (.txt, .md, .csv, .json).`
      );
      e.target.value = "";
      return;
    }

    setAttachedFile(file);
    if (selectedModule === "ai-chat") {
      setSelectedModule("document-intelligence");
    }
    setValidationHint(null);
    e.target.value = "";
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Welcome & Prominent Prompt Bar */}
      <section aria-labelledby="welcome-heading" className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-2">
          <h2
            id="welcome-heading"
            className="font-display text-display-md-mobile md:text-display-md text-primary text-balance"
          >
            Welcome to Intelligence AI
          </h2>
          <p className="font-body text-body-lg text-on-surface-muted max-w-prose text-pretty">
            Your intelligent workspace for conversations, documents and
            productivity.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-surface-card border border-outline rounded-lg p-gutter-md shadow-sm focus-within:border-brand-indigo focus-within:ring-2 focus-within:ring-brand-indigo/15 transition-all duration-150"
        >
          <label htmlFor="quick-prompt-input" className="sr-only">
            Ask anything or start a new task
          </label>
          <textarea
            id="quick-prompt-input"
            rows={2}
            value={promptInput}
            onChange={(e) => {
              setPromptInput(e.target.value);
              if (validationHint) setValidationHint(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder="Ask anything or start a new task..."
            className="w-full resize-none border-0 bg-transparent p-0 font-body text-body-lg text-on-surface placeholder:text-on-surface-muted focus:ring-0 focus:outline-none"
          />

          {attachedFile && (
            <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 rounded bg-primary-container text-primary font-label text-label-md">
              <FileText className="w-3.5 h-3.5 text-brand-indigo shrink-0" />
              <span className="truncate max-w-xs">{attachedFile.name}</span>
              <button
                type="button"
                aria-label="Remove attached file"
                onClick={() => setAttachedFile(null)}
                className="text-on-surface-muted hover:text-on-surface"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {validationHint && (
            <p className="mt-2 font-label text-label-md text-error">
              {validationHint}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm mt-gutter-sm border-t border-outline">
            <div className="flex items-center gap-gutter-sm">
              <label htmlFor="workspace-selector" className="sr-only">
                Select AI workspace
              </label>
              <select
                id="workspace-selector"
                value={selectedModule}
                onChange={(e) =>
                  setSelectedModule(e.target.value as WorkspaceSection)
                }
                className="rounded-[10px] bg-surface border border-outline px-3 py-1.5 font-label text-label-md text-on-surface focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/20 focus:outline-none"
              >
                {MODULE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv,.json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={launching}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-on-surface-muted hover:bg-surface-hover hover:text-on-surface disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <Paperclip className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline font-label text-label-md">
                  Attach file
                </span>
              </button>
            </div>

            <button
              type="submit"
              disabled={launching}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-[10px] bg-primary text-on-primary font-label text-label-lg hover:bg-secondary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo focus-visible:ring-offset-2 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <span>{launching ? "Indexing..." : "Start task"}</span>
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>

      {/* Quick Action Cards */}
      <section aria-labelledby="quick-actions-heading" className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-md">
          <h3
            id="quick-actions-heading"
            className="font-headline text-title-lg text-on-surface"
          >
            Workspaces
          </h3>
          <span className="font-label text-label-md text-on-surface-muted">
            Choose a module to begin
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
          <button
            type="button"
            onClick={() => onNavigate("ai-chat")}
            className="group text-left h-full bg-surface-card border border-outline rounded-md p-gutter-lg shadow-sm hover:border-brand-indigo hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-150 flex flex-col justify-between gap-gutter-md"
          >
            <div className="flex items-start justify-between gap-gutter-md w-full">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-primary-container text-brand-indigo group-hover:bg-secondary group-hover:text-on-secondary transition-colors duration-150">
                <MessageSquare className="w-5 h-5" />
              </span>
              <ArrowRight className="w-[18px] h-[18px] text-on-surface-muted group-hover:text-brand-indigo transition-colors duration-150" />
            </div>
            <div className="flex flex-col gap-1">
              <h4 className="font-title text-title-md text-on-surface">
                AI Chat
              </h4>
              <p className="font-body text-body-md text-on-surface-muted text-pretty">
                Have intelligent conversations with an AI assistant.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("document-intelligence")}
            className="group text-left h-full bg-surface-card border border-outline rounded-md p-gutter-lg shadow-sm hover:border-brand-indigo hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-150 flex flex-col justify-between gap-gutter-md"
          >
            <div className="flex items-start justify-between gap-gutter-md w-full">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-primary-container text-brand-indigo group-hover:bg-secondary group-hover:text-on-secondary transition-colors duration-150">
                <FileText className="w-5 h-5" />
              </span>
              <ArrowRight className="w-[18px] h-[18px] text-on-surface-muted group-hover:text-brand-indigo transition-colors duration-150" />
            </div>
            <div className="flex flex-col gap-1">
              <h4 className="font-title text-title-md text-on-surface">
                Document AI
              </h4>
              <p className="font-body text-body-md text-on-surface-muted text-pretty">
                Upload documents and ask questions using source-grounded AI.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("ai-summarizer")}
            className="group text-left h-full bg-surface-card border border-outline rounded-md p-gutter-lg shadow-sm hover:border-brand-indigo hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-150 flex flex-col justify-between gap-gutter-md"
          >
            <div className="flex items-start justify-between gap-gutter-md w-full">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-primary-container text-brand-indigo group-hover:bg-secondary group-hover:text-on-secondary transition-colors duration-150">
                <Sparkles className="w-5 h-5" />
              </span>
              <ArrowRight className="w-[18px] h-[18px] text-on-surface-muted group-hover:text-brand-indigo transition-colors duration-150" />
            </div>
            <div className="flex flex-col gap-1">
              <h4 className="font-title text-title-md text-on-surface">
                AI Summarizer
              </h4>
              <p className="font-body text-body-md text-on-surface-muted text-pretty">
                Convert lengthy content into clear, concise summaries.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("content-analysis")}
            className="group text-left h-full bg-surface-card border border-outline rounded-md p-gutter-lg shadow-sm hover:border-brand-indigo hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-150 flex flex-col justify-between gap-gutter-md"
          >
            <div className="flex items-start justify-between gap-gutter-md w-full">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-primary-container text-brand-indigo group-hover:bg-secondary group-hover:text-on-secondary transition-colors duration-150">
                <BarChart3 className="w-5 h-5" />
              </span>
              <ArrowRight className="w-[18px] h-[18px] text-on-surface-muted group-hover:text-brand-indigo transition-colors duration-150" />
            </div>
            <div className="flex flex-col gap-1">
              <h4 className="font-title text-title-md text-on-surface">
                Content Analysis
              </h4>
              <p className="font-body text-body-md text-on-surface-muted text-pretty">
                Extract insights, understand information and analyze text.
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Recent Activity */}
      <section aria-labelledby="activity-heading" className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h3
            id="activity-heading"
            className="font-headline text-title-lg text-on-surface"
          >
            Recent activity
          </h3>
          <div
            className="flex flex-wrap items-center gap-1 bg-surface-card border border-outline rounded-[10px] p-1"
            role="tablist"
            aria-label="Filter recent activity"
          >
            {(
              [
                { id: "all", label: "All" },
                { id: "conversation", label: "Conversations" },
                { id: "document", label: "Documents" },
                { id: "summary", label: "Summaries" },
              ] as const
            ).map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-3 py-1 rounded-[6px] font-label text-label-md transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-surface-card border border-outline rounded-md shadow-sm divide-y divide-outline">
          {filteredActivities.length === 0 ? (
            <div className="p-gutter-lg text-center font-body text-body-md text-on-surface-muted">
              No items in this category yet.
            </div>
          ) : (
            filteredActivities.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.targetSection, item.targetId)}
                className="w-full text-left flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm p-gutter-md hover:bg-surface-hover/50 transition-colors duration-150"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] bg-primary-container text-brand-indigo shrink-0">
                    {item.category === "document" ? (
                      <FileText className="w-[18px] h-[18px]" />
                    ) : item.category === "conversation" ? (
                      <MessageSquare className="w-[18px] h-[18px]" />
                    ) : (
                      <Sparkles className="w-[18px] h-[18px]" />
                    )}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span className="font-title text-title-md text-on-surface truncate">
                      {item.title}
                    </span>
                    <span className="font-body text-body-md text-on-surface-muted truncate">
                      {item.subtitle}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 font-label text-label-md">
                  {item.statusLabel ? (
                    <span className="inline-flex items-center gap-1.5 text-success font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{item.statusLabel}</span>
                    </span>
                  ) : (
                    <span className="text-on-surface-muted capitalize">
                      {item.category}
                    </span>
                  )}
                  <span aria-hidden="true" className="text-outline-strong">
                    ·
                  </span>
                  <span className="text-on-surface-muted tabular-nums">
                    {item.timestamp}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
