import React, { useRef, useState } from "react";
import { motion } from "motion/react";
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
import { BrandMark } from "../BrandMark";
import { BrandedLoader, EASE_CINEMATIC } from "../MotionPrimitives";
import type { WorkspaceActivityItem, WorkspaceSection } from "../../types";

interface OverviewViewProps {
  userName?: string;
  hydrating?: boolean;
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
  userName,
  hydrating = false,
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

  const firstName = userName?.trim().split(/\s+/)[0];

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

  const formatFileSize = (bytes: number) => {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Welcome & Prominent Prompt Bar */}
      <section aria-labelledby="welcome-heading" className="flex flex-col gap-gutter-lg">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE_CINEMATIC }}
          className="flex items-start sm:items-center gap-3.5"
        >
          <BrandMark size="lg" />
          <div className="flex flex-col gap-1">
            <h2
              id="welcome-heading"
              className="font-display text-display-md-mobile md:text-display-md text-primary text-balance"
            >
              {firstName
                ? `Welcome back, ${firstName}`
                : "Welcome to Intelligence AI"}
            </h2>
            <p className="font-body text-body-lg text-on-surface-muted max-w-prose text-pretty">
              Your intelligent workspace for conversations, documents and
              productivity.
            </p>
          </div>
        </motion.div>

        <form
          onSubmit={handleSubmit}
          className="bg-surface-card border border-outline rounded-2xl p-gutter-md shadow-sm focus-within:border-brand-indigo focus-within:ring-4 focus-within:ring-brand-indigo/10 transition-all duration-150"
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
            className="w-full resize-none border-0 bg-transparent p-1 font-body text-body-lg text-on-surface placeholder:text-on-surface-muted focus:ring-0 focus:outline-none"
          />

          {attachedFile && (
            <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-primary-container text-primary font-label text-label-md border border-brand-indigo/20">
              <FileText className="w-3.5 h-3.5 text-brand-indigo shrink-0" />
              <span className="truncate max-w-xs">{attachedFile.name}</span>
              <span className="text-on-surface-muted tabular-nums">
                · {formatFileSize(attachedFile.size)}
              </span>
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
                className="rounded-xl bg-surface border border-outline px-3 py-1.5 font-label text-label-md text-on-surface focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none"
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-on-surface-muted hover:bg-surface-hover hover:text-on-surface disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <Paperclip className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline font-label text-label-md">
                  Attach file
                </span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden md:inline font-label text-label-sm text-on-surface-muted">
                Enter to launch
              </span>
              <button
                type="submit"
                disabled={launching}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg shadow-sm hover:brightness-105 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo focus-visible:ring-offset-2 transition-all duration-150 whitespace-nowrap shrink-0"
              >
                <span>{launching ? "Indexing..." : "Start task"}</span>
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Quick Action Cards */}
      <section aria-labelledby="quick-actions-heading" className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-md">
          <h3
            id="quick-actions-heading"
            className="font-headline text-title-lg text-primary"
          >
            Workspaces
          </h3>
          <span className="font-label text-label-md text-on-surface-muted">
            Choose a module to begin
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
          {[
            {
              section: "ai-chat" as WorkspaceSection,
              title: "AI Chat",
              desc: "Have intelligent conversations with an AI assistant.",
              icon: MessageSquare,
            },
            {
              section: "document-intelligence" as WorkspaceSection,
              title: "Document AI",
              desc: "Upload documents and ask questions using source-grounded AI.",
              icon: FileText,
            },
            {
              section: "ai-summarizer" as WorkspaceSection,
              title: "AI Summarizer",
              desc: "Convert lengthy content into clear, concise summaries.",
              icon: Sparkles,
            },
            {
              section: "content-analysis" as WorkspaceSection,
              title: "Content Analysis",
              desc: "Extract insights, understand information and analyze text.",
              icon: BarChart3,
            },
          ].map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.button
                key={card.section}
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.35,
                  delay: 0.05 * idx,
                  ease: EASE_CINEMATIC,
                }}
                onClick={() => onNavigate(card.section)}
                className="group text-left h-full bg-surface-card border border-outline rounded-xl p-gutter-lg shadow-sm hover:-translate-y-1 hover:border-brand-indigo/60 hover:shadow-[0_14px_30px_-10px_rgba(121,91,255,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-200 flex flex-col justify-between gap-gutter-md"
              >
                <div className="flex items-start justify-between gap-gutter-md w-full">
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-primary-container text-brand-indigo group-hover:bg-gradient-to-br group-hover:from-[#795BFF] group-hover:to-[#4D8DFF] group-hover:text-white group-hover:scale-105 transition-all duration-200">
                    <Icon className="w-5 h-5" />
                  </span>
                  <ArrowRight className="w-[18px] h-[18px] text-on-surface-muted group-hover:text-brand-indigo group-hover:translate-x-1 transition-all duration-200" />
                </div>
                <div className="flex flex-col gap-1">
                  <h4 className="font-title text-title-md text-primary">
                    {card.title}
                  </h4>
                  <p className="font-body text-body-md text-on-surface-muted text-pretty">
                    {card.desc}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Recent Activity */}
      <section aria-labelledby="activity-heading" className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h3
            id="activity-heading"
            className="font-headline text-title-lg text-primary"
          >
            Recent activity
          </h3>
          <div
            className="flex flex-wrap items-center gap-1 bg-surface-card border border-outline rounded-xl p-1"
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
                  className={`px-3 py-1 rounded-lg font-label text-label-md transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-[#0B1020] text-white"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-surface-card border border-outline rounded-xl shadow-sm divide-y divide-outline overflow-hidden">
          {hydrating && filteredActivities.length === 0 ? (
            <div className="p-gutter-lg flex justify-center">
              <BrandedLoader compact label="Loading workspace activity..." />
            </div>
          ) : filteredActivities.length === 0 ? (
            <div className="p-gutter-lg text-center font-body text-body-md text-on-surface-muted">
              No saved items in this category yet.
            </div>
          ) : (
            filteredActivities.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.targetSection, item.targetId)}
                className="w-full text-left flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm p-gutter-md hover:bg-surface-hover/55 transition-colors duration-150 group"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary-container text-brand-indigo shrink-0 group-hover:scale-105 transition-transform">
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
