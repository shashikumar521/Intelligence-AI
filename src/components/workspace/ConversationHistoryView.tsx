import React, { useState } from "react";
import {
  BarChart3,
  FileText,
  History,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { EmptyState } from "../EmptyState";
import type {
  AnalysisRecord,
  Conversation,
  SummaryRecord,
  WorkspaceDocument,
  WorkspaceSection,
} from "../../types";

interface ConversationHistoryViewProps {
  conversations: Conversation[];
  documents: WorkspaceDocument[];
  summaries: SummaryRecord[];
  analyses: AnalysisRecord[];
  onOpenItem: (section: WorkspaceSection, targetId?: string) => void;
  onDeleteConversation: (id: string) => void;
  onDeleteSummary?: (id: string) => void;
  onDeleteAnalysis?: (id: string) => void;
}

export const ConversationHistoryView: React.FC<
  ConversationHistoryViewProps
> = ({
  conversations,
  documents,
  summaries,
  analyses,
  onOpenItem,
  onDeleteConversation,
  onDeleteSummary,
  onDeleteAnalysis,
}) => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<
    "all" | "chat" | "docs" | "summaries" | "analyses"
  >("all");

  const q = query.trim().toLowerCase();

  const matchingConvs = conversations.filter(
    (c) =>
      (filter === "all" || filter === "chat") &&
      (!q ||
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.text.toLowerCase().includes(q)))
  );

  const matchingDocs = documents.filter(
    (d) =>
      (filter === "all" || filter === "docs") &&
      (!q ||
        d.name.toLowerCase().includes(q) ||
        d.previewExcerpt.toLowerCase().includes(q))
  );

  const matchingSummaries = summaries.filter(
    (s) =>
      (filter === "all" || filter === "summaries") &&
      (!q ||
        s.title.toLowerCase().includes(q) ||
        s.executiveSummary.toLowerCase().includes(q))
  );

  const matchingAnalyses = analyses.filter(
    (a) =>
      (filter === "all" || filter === "analyses") &&
      (!q ||
        a.title.toLowerCase().includes(q) ||
        a.overview.toLowerCase().includes(q) ||
        a.sentimentLabel.toLowerCase().includes(q))
  );

  const totalResults =
    matchingConvs.length +
    matchingDocs.length +
    matchingSummaries.length +
    matchingAnalyses.length;

  return (
    <div className="flex flex-col gap-5">
      <div className="bg-surface-card border border-outline rounded-2xl shadow-xs p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <BrandMark size="sm" />
        <label className="relative flex items-center flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-on-surface-muted absolute left-3.5 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter history by keyword, filename, or topic..."
            className="w-full h-10 rounded-xl bg-surface border border-outline pl-9 pr-3.5 ws-body-sm text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
          />
        </label>

        <div className="flex items-center gap-1 bg-surface border border-outline rounded-xl p-1 max-w-full overflow-x-auto sidebar-scroll">
          {(
            [
              { id: "all", label: "All" },
              { id: "chat", label: "Chats" },
              { id: "docs", label: "Documents" },
              { id: "summaries", label: "Summaries" },
              { id: "analyses", label: "Analyses" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg ws-meta transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? "bg-[#0B1020] text-white"
                  : "text-on-surface-muted hover:text-on-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-surface-card border border-outline rounded-2xl shadow-xs divide-y divide-outline overflow-hidden">
        {totalResults === 0 ? (
          <EmptyState
            icon={History}
            title={
              query.trim()
                ? `No history matched "${query}"`
                : "Your conversations will appear here once you start exploring."
            }
            description={
              query.trim()
                ? "Try another keyword or clear your search filter."
                : "Every chat thread, indexed document, saved summary, and content analysis report in your workspace is organized here for instant recall."
            }
            primaryAction={
              query.trim()
                ? {
                    label: "Clear Filter",
                    onClick: () => {
                      setQuery("");
                      setFilter("all");
                    },
                  }
                : {
                    label: "Start AI Chat",
                    onClick: () => onOpenItem("ai-chat"),
                    icon: MessageSquare,
                  }
            }
            secondaryAction={
              !query.trim()
                ? {
                    label: "Upload Document",
                    onClick: () => onOpenItem("document-intelligence"),
                  }
                : undefined
            }
          />
        ) : (
          <>
            {matchingConvs.map((conv) => (
              <div
                key={conv.id}
                className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-surface-hover/55 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem("ai-chat", conv.id)}
                  className="flex items-start gap-3.5 text-left min-w-0 flex-1"
                >
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary-container text-brand-indigo shrink-0">
                    <MessageSquare className="w-[18px] h-[18px]" />
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="ws-card-title text-on-surface truncate">
                      {conv.title}
                    </span>
                    <span className="ws-description truncate tabular-nums">
                      AI Chat · {conv.messages.length}{" "}
                      {conv.messages.length === 1 ? "message" : "messages"} ·{" "}
                      {conv.updatedAt}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${conv.title}`}
                  onClick={() => onDeleteConversation(conv.id)}
                  className="p-2 rounded-lg text-on-surface-muted hover:text-error shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            {matchingDocs.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => onOpenItem("document-intelligence", doc.id)}
                className="w-full text-left flex items-start gap-3.5 px-5 py-4 hover:bg-surface-hover/55 transition-colors"
              >
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary-container text-brand-indigo shrink-0">
                  <FileText className="w-[18px] h-[18px]" />
                </span>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="ws-card-title text-on-surface truncate">
                    {doc.name}
                  </span>
                  <span className="ws-description truncate tabular-nums">
                    Document Intelligence · {doc.sizeLabel}
                    {typeof doc.pageCount === "number" && doc.pageCount > 0
                      ? ` · ${doc.pageCount} ${
                          doc.pageCount === 1 ? "page" : "pages"
                        }`
                      : ""}{" "}
                    · {doc.chunkCount}{" "}
                    {doc.chunkCount === 1 ? "chunk" : "chunks"} · {doc.uploadedAt}
                  </span>
                </div>
              </button>
            ))}

            {matchingSummaries.map((sum) => (
              <div
                key={sum.id}
                className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-surface-hover/55 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem("ai-summarizer", sum.id)}
                  className="flex items-start gap-3.5 text-left min-w-0 flex-1"
                >
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary-container text-brand-indigo shrink-0">
                    <Sparkles className="w-[18px] h-[18px]" />
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="ws-card-title text-on-surface truncate">
                      {sum.title}
                    </span>
                    <span className="ws-description truncate tabular-nums">
                      AI Summarizer · {sum.keyTakeaways.length}{" "}
                      {sum.keyTakeaways.length === 1
                        ? "takeaway"
                        : "takeaways"}{" "}
                      · {sum.createdAt}
                    </span>
                  </div>
                </button>
                {onDeleteSummary && (
                  <button
                    type="button"
                    aria-label={`Delete ${sum.title}`}
                    onClick={() => onDeleteSummary(sum.id)}
                    className="p-2 rounded-lg text-on-surface-muted hover:text-error shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}

            {matchingAnalyses.map((ana) => (
              <div
                key={ana.id}
                className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-surface-hover/55 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem("content-analysis", ana.id)}
                  className="flex items-start gap-3.5 text-left min-w-0 flex-1"
                >
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary-container text-brand-indigo shrink-0">
                    <BarChart3 className="w-[18px] h-[18px]" />
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="ws-card-title text-on-surface truncate">
                      {ana.title}
                    </span>
                    <span className="ws-description truncate tabular-nums">
                      Content Analysis · {ana.sentimentLabel} ·{" "}
                      {ana.themes.length}{" "}
                      {ana.themes.length === 1 ? "theme" : "themes"} ·{" "}
                      {ana.createdAt}
                    </span>
                  </div>
                </button>
                {onDeleteAnalysis && (
                  <button
                    type="button"
                    aria-label={`Delete ${ana.title}`}
                    onClick={() => onDeleteAnalysis(ana.id)}
                    className="p-2 rounded-lg text-on-surface-muted hover:text-error shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
