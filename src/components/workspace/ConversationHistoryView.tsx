import React, { useState } from "react";
import {
  FileText,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  Conversation,
  SummaryRecord,
  WorkspaceDocument,
  WorkspaceSection,
} from "../../types";

interface ConversationHistoryViewProps {
  conversations: Conversation[];
  documents: WorkspaceDocument[];
  summaries: SummaryRecord[];
  onOpenItem: (section: WorkspaceSection, targetId: string) => void;
  onDeleteConversation: (id: string) => void;
}

export const ConversationHistoryView: React.FC<
  ConversationHistoryViewProps
> = ({
  conversations,
  documents,
  summaries,
  onOpenItem,
  onDeleteConversation,
}) => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "chat" | "docs" | "summaries">(
    "all"
  );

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

  const totalResults =
    matchingConvs.length + matchingDocs.length + matchingSummaries.length;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="bg-surface-card border border-outline rounded-md shadow-sm p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <label className="relative flex items-center flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-on-surface-muted absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter history by keyword, filename, or topic..."
            className="w-full rounded-[10px] bg-surface border border-outline pl-9 pr-3 py-2 font-body text-body-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:outline-none"
          />
        </label>

        <div className="flex flex-wrap items-center gap-1 bg-surface border border-outline rounded-[10px] p-1">
          {(
            [
              { id: "all", label: "All" },
              { id: "chat", label: "Chats" },
              { id: "docs", label: "Documents" },
              { id: "summaries", label: "Summaries" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1 rounded-[6px] font-label text-label-md transition-colors ${
                filter === tab.id
                  ? "bg-primary text-on-primary"
                  : "text-on-surface-muted hover:text-on-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-surface-card border border-outline rounded-md shadow-sm divide-y divide-outline">
        {totalResults === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-md text-on-surface-muted">
            No workspace history matches &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <>
            {matchingConvs.map((conv) => (
              <div
                key={conv.id}
                className="flex items-center justify-between gap-3 p-gutter-md hover:bg-surface-hover/50 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem("ai-chat", conv.id)}
                  className="flex items-start gap-3 text-left min-w-0 flex-1"
                >
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] bg-primary-container text-brand-indigo shrink-0">
                    <MessageSquare className="w-[18px] h-[18px]" />
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span className="font-title text-title-md text-on-surface truncate">
                      {conv.title}
                    </span>
                    <span className="font-body text-body-md text-on-surface-muted truncate">
                      AI Chat · {conv.messages.length} messages · {conv.updatedAt}
                    </span>
                  </div>
                </button>
                {conversations.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Delete ${conv.title}`}
                    onClick={() => onDeleteConversation(conv.id)}
                    className="p-2 rounded text-on-surface-muted hover:text-error"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}

            {matchingDocs.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => onOpenItem("document-intelligence", doc.id)}
                className="w-full text-left flex items-start gap-3 p-gutter-md hover:bg-surface-hover/50 transition-colors"
              >
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] bg-primary-container text-brand-indigo shrink-0">
                  <FileText className="w-[18px] h-[18px]" />
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="font-title text-title-md text-on-surface truncate">
                    {doc.name}
                  </span>
                  <span className="font-body text-body-md text-on-surface-muted truncate">
                    Document Intelligence · {doc.sizeLabel} · {doc.chunkCount}{" "}
                    chunks · {doc.uploadedAt}
                  </span>
                </div>
              </button>
            ))}

            {matchingSummaries.map((sum) => (
              <button
                key={sum.id}
                type="button"
                onClick={() => onOpenItem("ai-summarizer", sum.id)}
                className="w-full text-left flex items-start gap-3 p-gutter-md hover:bg-surface-hover/50 transition-colors"
              >
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] bg-primary-container text-brand-indigo shrink-0">
                  <Sparkles className="w-[18px] h-[18px]" />
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="font-title text-title-md text-on-surface truncate">
                    {sum.title}
                  </span>
                  <span className="font-body text-body-md text-on-surface-muted truncate">
                    AI Summarizer · {sum.keyTakeaways.length} takeaways ·{" "}
                    {sum.createdAt}
                  </span>
                </div>
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
