import React, { useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  FileText,
  History,
  MessageSquare,
  Paperclip,
  Send,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { EASE_CINEMATIC } from "../MotionPrimitives";
import type {
  WorkspaceActivityItem,
  WorkspaceInsights,
  WorkspaceSection,
} from "../../types";

interface OverviewViewProps {
  userName?: string;
  hydrating?: boolean;
  insights: WorkspaceInsights;
  activities?: WorkspaceActivityItem[];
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

const QUICK_STARTERS: Array<{
  label: string;
  module: WorkspaceSection;
  prompt: string;
}> = [
  {
    label: "Brainstorm architecture",
    module: "ai-chat",
    prompt:
      "Outline a clean architecture and milestone plan for a multi-tenant web application.",
  },
  {
    label: "Summarize key takeaways",
    module: "ai-summarizer",
    prompt:
      "Summarize the core goals, decisions, and next steps from our recent product sync.",
  },
  {
    label: "Analyze feedback themes",
    module: "content-analysis",
    prompt:
      "Identify recurring themes, sentiment posture, and prioritized recommendations from user feedback.",
  },
  {
    label: "Build structured prompt",
    module: "prompt-studio",
    prompt:
      "Create a reusable prompt template that extracts action items and owners from meeting notes.",
  },
];

const MAX_FILE_BYTES = 4 * 1024 * 1024;

export const OverviewView: React.FC<OverviewViewProps> = ({
  userName,
  hydrating = false,
  insights,
  onNavigate,
  onQuickLaunch,
}) => {
  const [promptInput, setPromptInput] = useState("");
  const [selectedModule, setSelectedModule] =
    useState<WorkspaceSection>("ai-chat");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [validationHint, setValidationHint] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const firstName =
    userName && !userName.toLowerCase().includes("guest")
      ? userName.trim().split(/\s+/)[0]
      : undefined;

  const totalItems =
    insights.totalConversations +
    insights.totalDocuments +
    insights.totalSummaries +
    insights.analysesCount;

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

    if (file.size > MAX_FILE_BYTES) {
      setValidationHint(
        "File exceeds the 4 MB size limit. Upload a smaller PDF or UTF-8 text document."
      );
      e.target.value = "";
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const allowedExts = new Set([
      "pdf",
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
    const isPdf = ext === "pdf" || file.type.toLowerCase() === "application/pdf";
    const isTextMime =
      file.type.startsWith("text/") ||
      file.type === "application/json" ||
      file.type === "application/xml";

    if (!isPdf && !isTextMime && !allowedExts.has(ext)) {
      setValidationHint(
        `Unsupported file format (.${ext || "binary"}). Attach .pdf, .txt, .md, .csv, or .json files.`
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
    <div className="flex flex-col gap-7 sm:gap-8">
      {/* Welcome & Prominent Quick Prompt Launcher */}
      <section aria-labelledby="welcome-heading" className="flex flex-col gap-5">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: EASE_CINEMATIC }}
          className="flex items-start sm:items-center gap-4"
        >
          <BrandMark variant="lockup" surface="light" size="lg" />
          <div className="flex flex-col gap-1 min-w-0">
            <h1
              id="welcome-heading"
              className="ws-page-title text-primary text-balance"
            >
              {firstName
                ? `Welcome back, ${firstName}`
                : "Welcome to Intelligence AI"}
            </h1>
            <p className="ws-description max-w-2xl text-pretty">
              Your unified workspace for real-time AI conversations, grounded
              document retrieval, summaries, and prompt engineering.
            </p>
          </div>
        </motion.div>

        <form
          onSubmit={handleSubmit}
          className="bg-surface-card border border-outline rounded-2xl p-5 sm:p-6 shadow-xs focus-within:border-brand-indigo focus-within:ring-4 focus-within:ring-brand-indigo/10 transition-all duration-150 flex flex-col gap-4"
        >
          <div>
            <label htmlFor="quick-prompt-input" className="sr-only">
              Ask anything or start a new task
            </label>
            <textarea
              id="quick-prompt-input"
              rows={3}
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
              placeholder="Ask anything, paste notes to analyze, or attach a PDF to query..."
              className="w-full resize-none border-0 bg-transparent ws-body text-on-surface placeholder:text-on-surface-muted focus:ring-0 focus:outline-none"
            />
          </div>

          {/* Quick Starter Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="ws-meta text-on-surface-muted mr-1">
              Quick starters:
            </span>
            {QUICK_STARTERS.map((starter) => (
              <button
                key={starter.label}
                type="button"
                onClick={() => {
                  setPromptInput(starter.prompt);
                  setSelectedModule(starter.module);
                  setValidationHint(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-outline bg-surface hover:bg-surface-hover hover:border-brand-indigo/40 ws-meta text-on-surface transition-colors whitespace-nowrap"
              >
                {starter.label}
              </button>
            ))}
          </div>

          {attachedFile && (
            <div className="inline-flex items-center self-start gap-2 px-3 py-1.5 rounded-xl bg-primary-container text-primary ws-label border border-brand-indigo/20 max-w-full">
              <FileText className="w-4 h-4 text-brand-indigo shrink-0" />
              <span className="truncate max-w-[180px] sm:max-w-xs">
                {attachedFile.name}
              </span>
              <span className="text-on-surface-muted tabular-nums shrink-0">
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
            <p role="alert" className="ws-label text-error">
              {validationHint}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-outline">
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="workspace-selector" className="sr-only">
                Select AI workspace
              </label>
              <select
                id="workspace-selector"
                value={selectedModule}
                onChange={(e) =>
                  setSelectedModule(e.target.value as WorkspaceSection)
                }
                className="h-10 rounded-xl bg-surface border border-outline px-3.5 ws-label text-on-surface focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none"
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
                accept=".pdf,.txt,.md,.csv,.json,application/pdf"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={launching}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-outline bg-surface-card text-on-surface-muted hover:bg-surface-hover hover:text-on-surface disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0 ws-btn-text"
              >
                <Paperclip className="w-4 h-4" aria-hidden="true" />
                <span>Attach file</span>
              </button>
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <span className="hidden md:inline ws-meta text-on-surface-muted">
                Press Enter to launch
              </span>
              <button
                type="submit"
                disabled={launching}
                className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text font-semibold shadow-xs hover:brightness-105 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo focus-visible:ring-offset-2 transition-all duration-150 whitespace-nowrap shrink-0"
              >
                <span>{launching ? "Indexing..." : "Start task"}</span>
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Workspace Activity Insights */}
      <section aria-labelledby="insights-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="insights-heading" className="ws-section-title text-primary">
            Workspace Activity Insights
          </h2>
          <span className="ws-label text-on-surface-muted tabular-nums">
            {hydrating
              ? "Syncing..."
              : `${insights.totalMessages} ${
                  insights.totalMessages === 1 ? "message" : "messages"
                } logged`}
          </span>
        </div>

        {hydrating && totalItems === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 rounded-2xl border border-outline bg-surface-card p-5 animate-pulse flex flex-col justify-between"
              >
                <div className="h-3.5 w-24 rounded bg-outline" />
                <div className="h-7 w-14 rounded bg-outline" />
                <div className="h-2 w-full rounded bg-outline/70" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 items-stretch">
            {[
              {
                label: "Conversations",
                value: insights.totalConversations,
                detail:
                  insights.totalMessages > 0
                    ? `${insights.totalMessages} ${
                        insights.totalMessages === 1 ? "message" : "messages"
                      }`
                    : "Start your first chat",
                pct:
                  totalItems > 0
                    ? Math.round(
                        (insights.totalConversations / totalItems) * 100
                      )
                    : 0,
                barClass: "bg-electric-violet",
                section: "ai-chat" as WorkspaceSection,
              },
              {
                label: "Documents",
                value: insights.totalDocuments,
                detail:
                  insights.totalChunks > 0
                    ? `${insights.totalChunks} ${
                        insights.totalChunks === 1 ? "chunk" : "chunks"
                      } indexed`
                    : "Upload PDF or text files",
                pct:
                  totalItems > 0
                    ? Math.round((insights.totalDocuments / totalItems) * 100)
                    : 0,
                barClass: "bg-electric-blue",
                section: "document-intelligence" as WorkspaceSection,
              },
              {
                label: "Summaries",
                value: insights.totalSummaries,
                detail:
                  insights.totalSummaries > 0
                    ? "Saved executive briefs"
                    : "Distill long documents",
                pct:
                  totalItems > 0
                    ? Math.round((insights.totalSummaries / totalItems) * 100)
                    : 0,
                barClass: "bg-subtle-cyan",
                section: "ai-summarizer" as WorkspaceSection,
              },
              {
                label: "Analyses",
                value: insights.analysesCount,
                detail:
                  insights.analysesCount > 0
                    ? "Saved content reports"
                    : "Extract themes & tone",
                pct:
                  totalItems > 0
                    ? Math.round((insights.analysesCount / totalItems) * 100)
                    : 0,
                barClass: "bg-soft-lavender",
                section: "content-analysis" as WorkspaceSection,
              },
            ].map((kpi) => (
              <button
                key={kpi.label}
                type="button"
                onClick={() => onNavigate(kpi.section)}
                className="group text-left h-full min-h-[142px] bg-surface-card border border-outline rounded-2xl p-5 shadow-xs hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 hover:border-brand-indigo/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-200 motion-reduce:transition-none flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="ws-label text-on-surface-muted">
                    {kpi.label}
                  </span>
                  <ArrowRight className="w-4 h-4 text-on-surface-muted opacity-0 group-hover:opacity-100 group-hover:text-brand-indigo transition-all" />
                </div>
                <span className="font-headline text-[1.75rem] leading-none font-semibold text-primary tabular-nums">
                  {kpi.value}
                </span>
                <div className="flex flex-col gap-2">
                  <div className="w-full h-1.5 rounded-full bg-surface overflow-hidden">
                    <div
                      className={`h-full rounded-full ${kpi.barClass} transition-all duration-300 motion-reduce:transition-none`}
                      style={{
                        width: `${kpi.value > 0 ? Math.max(8, kpi.pct) : 0}%`,
                      }}
                    />
                  </div>
                  <span className="ws-meta text-on-surface-muted tabular-nums">
                    {kpi.detail}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Primary Actions & Workspace Navigation Balance */}
      <section
        aria-label="Primary actions"
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
      >
        <div className="lg:col-span-7 bg-surface-card border border-outline rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="ws-section-title text-primary">Primary Actions</h2>
            <p className="ws-description">
              Jump directly into a core workflow to create, query, or refine
              your work.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => onNavigate("ai-chat")}
              className="flex items-center gap-3 p-3.5 rounded-xl border border-outline bg-surface hover:bg-surface-hover hover:border-brand-indigo/40 text-left transition-colors"
            >
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-primary-container text-brand-indigo shrink-0">
                <MessageSquare className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="ws-card-title text-primary truncate">
                  New Chat
                </div>
                <div className="ws-meta text-on-surface-muted truncate">
                  Stream AI answers
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("document-intelligence")}
              className="flex items-center gap-3 p-3.5 rounded-xl border border-outline bg-surface hover:bg-surface-hover hover:border-brand-indigo/40 text-left transition-colors"
            >
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-primary-container text-brand-indigo shrink-0">
                <FileText className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="ws-card-title text-primary truncate">
                  Query Docs
                </div>
                <div className="ws-meta text-on-surface-muted truncate">
                  PDF &amp; text RAG
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("prompt-studio")}
              className="flex items-center gap-3 p-3.5 rounded-xl border border-outline bg-surface hover:bg-surface-hover hover:border-brand-indigo/40 text-left transition-colors"
            >
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-primary-container text-brand-indigo shrink-0">
                <Terminal className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="ws-card-title text-primary truncate">
                  Prompt Studio
                </div>
                <div className="ws-meta text-on-surface-muted truncate">
                  Templates &amp; runs
                </div>
              </div>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0B1020] text-white border border-white/10 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/10 border border-white/15 text-soft-lavender shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="flex flex-col gap-1 min-w-0">
              <h2 className="ws-section-title text-white">
                {totalItems > 0
                  ? "Continue Where You Left Off"
                  : "Your Workspace Is Ready"}
              </h2>
              <p className="ws-description text-slate-300">
                {totalItems > 0
                  ? `You have ${totalItems} saved ${
                      totalItems === 1 ? "record" : "records"
                    } searchable in Conversation History.`
                  : "All chats, indexed files, summaries, and analyses are saved automatically for quick recall."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate("conversation-history")}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white/10 border border-white/15 text-white ws-btn-text hover:bg-white/18 transition-colors whitespace-nowrap"
            >
              <History className="w-4 h-4" />
              <span>Open History</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("ai-summarizer")}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text font-semibold hover:brightness-105 transition-all whitespace-nowrap"
            >
              <span>Summarize Content</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
