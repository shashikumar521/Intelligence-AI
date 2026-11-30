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
import { EmptyState } from "../EmptyState";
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

const MAX_FILE_BYTES = 4 * 1024 * 1024;

export const OverviewView: React.FC<OverviewViewProps> = ({
  userName,
  hydrating = false,
  insights,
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
  const [showAllActivity, setShowAllActivity] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const firstName =
    userName && !userName.toLowerCase().includes("guest")
      ? userName.trim().split(/\s+/)[0]
      : undefined;

  const filteredActivities =
    activeFilter === "all"
      ? activities
      : activities.filter((item) => item.category === activeFilter);

  const visibleActivities = showAllActivity
    ? filteredActivities
    : filteredActivities.slice(0, 6);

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
        "Enter a prompt or attach a text file to launch your workspace task."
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
    <div className="flex flex-col gap-gutter-xl">
      {/* Welcome & Prominent Prompt Bar */}
      <section aria-labelledby="welcome-heading" className="flex flex-col gap-gutter-lg">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE_CINEMATIC }}
          className="flex items-start sm:items-center gap-3.5"
        >
          <BrandMark variant="lockup" surface="light" size="lg" />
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
            <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-primary-container text-primary font-label text-label-md border border-brand-indigo/20 max-w-full">
              <FileText className="w-3.5 h-3.5 text-brand-indigo shrink-0" />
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
            <p role="alert" className="mt-2 font-label text-label-md text-error">
              {validationHint}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm mt-gutter-sm border-t border-outline">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="workspace-selector" className="sr-only">
                Select AI workspace
              </label>
              <select
                id="workspace-selector"
                value={selectedModule}
                onChange={(e) =>
                  setSelectedModule(e.target.value as WorkspaceSection)
                }
                className="rounded-xl bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none"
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-on-surface-muted hover:bg-surface-hover hover:text-on-surface disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <Paperclip className="w-4 h-4" aria-hidden="true" />
                <span className="font-label text-label-md">Attach</span>
              </button>
            </div>

            <div className="flex items-center gap-3 ml-auto">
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

      {/* Workspace Activity Insights (Real Database / Session Totals) */}
      <section aria-labelledby="insights-heading" className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="insights-heading"
            className="font-headline text-title-lg text-primary"
          >
            Workspace Activity Insights
          </h3>
          <span className="font-label text-label-md text-on-surface-muted tabular-nums">
            {hydrating ? "Syncing..." : `${insights.totalMessages} messages logged`}
          </span>
        </div>

        {hydrating && totalItems === 0 ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 rounded-xl border border-outline bg-surface-card p-4 animate-pulse flex flex-col justify-between"
              >
                <div className="h-3 w-24 rounded bg-outline" />
                <div className="h-7 w-12 rounded bg-outline" />
                <div className="h-2 w-full rounded bg-outline/70" />
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
              {[
                {
                  label: "Conversations",
                  value: insights.totalConversations,
                  detail:
                    insights.totalMessages > 0
                      ? `${insights.totalMessages} messages`
                      : "No chats yet",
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
                      ? `${insights.totalChunks} chunks indexed`
                      : "No files indexed",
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
                      : "No summaries yet",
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
                      : "No reports yet",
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
                  className="text-left h-full min-h-[126px] bg-surface-card border border-outline rounded-xl p-4 shadow-sm hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 hover:border-brand-indigo/50 hover:shadow-[0_10px_24px_-12px_rgba(121,91,255,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-200 motion-reduce:transition-none flex flex-col justify-between gap-2"
                >
                  <span className="font-label text-label-md text-on-surface-muted">
                    {kpi.label}
                  </span>
                  <span className="font-display text-headline-lg text-primary tabular-nums">
                    {kpi.value}
                  </span>
                  <div className="w-full h-1.5 rounded-full bg-surface overflow-hidden">
                    <div
                      className={`h-full rounded-full ${kpi.barClass} transition-all duration-300 motion-reduce:transition-none`}
                      style={{
                        width: `${kpi.value > 0 ? Math.max(8, kpi.pct) : 0}%`,
                      }}
                    />
                  </div>
                  <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                    {kpi.detail}
                  </span>
                </button>
              ))}
            </div>

            {totalItems === 0 && (
              <div className="rounded-xl border border-brand-indigo/20 bg-primary-container/45 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <p className="font-title text-title-md text-primary">
                    Ready when you are — 0 activity recorded yet
                  </p>
                  <p className="font-body text-body-md text-on-surface-muted">
                    Launch an AI Chat or index your first document to populate
                    real workspace insights here.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate("ai-chat")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-md shadow-xs hover:brightness-105 transition-all"
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Start Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("document-intelligence")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-outline bg-surface-card text-on-surface font-label text-label-md hover:bg-surface-hover transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload Document</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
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
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.3,
                  delay: 0.04 * idx,
                  ease: EASE_CINEMATIC,
                }}
                onClick={() => onNavigate(card.section)}
                className="group relative overflow-hidden text-left h-full min-h-[168px] sm:min-h-[178px] bg-surface-card border border-outline rounded-xl p-gutter-lg shadow-sm hover:-translate-y-1 motion-reduce:hover:translate-y-0 hover:border-brand-indigo/60 hover:shadow-[0_14px_30px_-10px_rgba(121,91,255,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-200 motion-reduce:transition-none flex flex-col justify-between gap-gutter-md"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                />
                <div className="flex items-start justify-between gap-gutter-md w-full">
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-primary-container text-brand-indigo group-hover:bg-gradient-to-br group-hover:from-[#795BFF] group-hover:to-[#4D8DFF] group-hover:text-white group-hover:scale-105 motion-reduce:group-hover:scale-100 transition-all duration-200">
                    <Icon className="w-5 h-5" />
                  </span>
                  <ArrowRight className="w-[18px] h-[18px] text-on-surface-muted group-hover:text-brand-indigo group-hover:translate-x-1 motion-reduce:group-hover:translate-x-0 transition-all duration-200" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <h4 className="font-title text-title-md text-primary">
                    {card.title}
                  </h4>
                  <p className="font-body text-body-md text-on-surface-muted text-pretty line-clamp-2 min-h-[2.75rem]">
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
          <div className="flex items-center gap-2.5">
            <h3
              id="activity-heading"
              className="font-headline text-title-lg text-primary"
            >
              Recent activity
            </h3>
            {filteredActivities.length > 0 && (
              <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-surface-card border border-outline text-on-surface-muted tabular-nums">
                {filteredActivities.length}
              </span>
            )}
          </div>
          <div
            className="flex items-center gap-1 bg-surface-card border border-outline rounded-xl p-1 max-w-full overflow-x-auto sidebar-scroll"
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
                  onClick={() => {
                    setActiveFilter(tab.id);
                    setShowAllActivity(false);
                  }}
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
            <div className="p-gutter-lg space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-surface animate-pulse" />
              ))}
            </div>
          ) : filteredActivities.length === 0 ? (
            activeFilter === "conversation" ? (
              <EmptyState
                compact
                icon={MessageSquare}
                title="No conversations yet"
                description="Start a streaming dialogue in AI Chat to see your conversation threads here."
                primaryAction={{
                  label: "Start AI Chat",
                  onClick: () => onNavigate("ai-chat"),
                  icon: MessageSquare,
                }}
                secondaryAction={
                  activities.length > 0
                    ? {
                        label: "Show all activity",
                        onClick: () => setActiveFilter("all"),
                      }
                    : undefined
                }
              />
            ) : activeFilter === "document" ? (
              <EmptyState
                compact
                icon={FileText}
                title="No documents indexed yet"
                description="Upload a PDF or UTF-8 file (.pdf, .txt, .md, .csv, .json) to Document Intelligence to enable vector indexing and Q&A."
                primaryAction={{
                  label: "Upload Document",
                  onClick: () => onNavigate("document-intelligence"),
                  icon: FileText,
                }}
                secondaryAction={
                  activities.length > 0
                    ? {
                        label: "Show all activity",
                        onClick: () => setActiveFilter("all"),
                      }
                    : undefined
                }
              />
            ) : activeFilter === "summary" ? (
              <EmptyState
                compact
                icon={Sparkles}
                title="No saved summaries yet"
                description="Run AI Summarizer on notes, memos, or transcripts to save executive briefs here."
                primaryAction={{
                  label: "Open AI Summarizer",
                  onClick: () => onNavigate("ai-summarizer"),
                  icon: Sparkles,
                }}
                secondaryAction={
                  activities.length > 0
                    ? {
                        label: "Show all activity",
                        onClick: () => setActiveFilter("all"),
                      }
                    : undefined
                }
              />
            ) : (
              <EmptyState
                compact
                title="No workspace activity yet"
                description="Start an AI Chat, upload a file to Document Intelligence, or generate a summary to see your real activity timeline here."
                primaryAction={{
                  label: "Start AI Chat",
                  onClick: () => onNavigate("ai-chat"),
                  icon: MessageSquare,
                }}
                secondaryAction={{
                  label: "Upload Document",
                  onClick: () => onNavigate("document-intelligence"),
                }}
              />
            )
          ) : (
            <>
              {visibleActivities.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.targetSection, item.targetId)}
                  className="w-full text-left flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm p-gutter-md hover:bg-surface-hover/55 focus-visible:outline-none focus-visible:bg-surface-hover/70 transition-colors duration-150 group"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary-container text-brand-indigo shrink-0 group-hover:scale-105 motion-reduce:group-hover:scale-100 transition-transform">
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
              ))}

              {filteredActivities.length > 6 && (
                <div className="px-gutter-md py-3 bg-surface/60 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                    Showing {visibleActivities.length} of{" "}
                    {filteredActivities.length} items
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowAllActivity((prev) => !prev)}
                      className="font-label text-label-md text-brand-indigo hover:underline"
                    >
                      {showAllActivity ? "Show less" : "Show all"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate("conversation-history")}
                      className="inline-flex items-center gap-1 font-label text-label-md text-on-surface-muted hover:text-primary"
                    >
                      <span>Open History</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
};
