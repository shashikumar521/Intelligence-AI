import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronDown,
  Copy,
  FileText,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { EmptyState } from "../EmptyState";
import { BrandedLoader, EASE_CINEMATIC } from "../MotionPrimitives";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { formatUserFacingError, parseApiErrorResponse } from "../../utils/errors";
import type { ChatMessage, Conversation, ThinkingDepth } from "../../types";

interface AiChatViewProps {
  conversations: Conversation[];
  activeConversationId: string;
  defaultThinking: ThinkingDepth;
  pendingPrompt?: string | null;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onConsumePendingPrompt: () => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => Conversation;
  onDeleteConversation: (id: string) => void;
  onUpdateConversation: (conv: Conversation) => void;
}

const STARTER_PROMPTS = [
  "Compare RAG chunking strategies for legal vs. technical PDFs.",
  "Draft a crisp 5-bullet launch checklist for a B2B SaaS feature.",
  "Explain SSE vs. WebSockets for streaming AI token responses.",
];

export const AiChatView: React.FC<AiChatViewProps> = ({
  conversations,
  activeConversationId,
  defaultThinking,
  pendingPrompt,
  authFetch,
  onConsumePendingPrompt,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onUpdateConversation,
}) => {
  const activeConv =
    conversations.find((c) => c.id === activeConversationId) || conversations[0];

  const [input, setInput] = useState("");
  const [thinkingLevel, setThinkingLevel] =
    useState<ThinkingDepth>(defaultThinking);
  const [systemPromptOpen, setSystemPromptOpen] = useState(false);
  const [mobileThreadsOpen, setMobileThreadsOpen] = useState(false);
  const [systemInstruction, setSystemInstruction] = useState(
    activeConv?.systemInstruction || ""
  );
  const [attachedDoc, setAttachedDoc] = useState<{
    name: string;
    sizeLabel: string;
    content: string;
  } | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSystemInstruction(activeConv?.systemInstruction || "");
    setErrorMsg(null);
    setLastFailedPrompt(null);
  }, [activeConv?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConv?.messages.length, streaming]);

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg("Attachment exceeds the 2 MB limit.");
      e.target.value = "";
      return;
    }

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
      setErrorMsg(
        `Unsupported attachment (.${ext || "binary"}). Attach UTF-8 text files (.txt, .md, .csv, .json).`
      );
      e.target.value = "";
      return;
    }

    const content = await file.text();
    if (!content.trim()) {
      setErrorMsg("The selected file is empty.");
      e.target.value = "";
      return;
    }

    const kb = Math.max(1, Math.round(file.size / 1024));
    setAttachedDoc({
      name: file.name,
      sizeLabel: kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`,
      content: content.slice(0, 24000),
    });
    setErrorMsg(null);
    e.target.value = "";
  };

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if ((!trimmed && !attachedDoc) || streaming) return;

    const targetConv = activeConv || onNewConversation();

    setErrorMsg(null);
    setLastFailedPrompt(null);
    setInput("");
    const currentAttachment = attachedDoc;
    setAttachedDoc(null);

    const displayPrompt = currentAttachment
      ? `${trimmed || "Analyze the attached file."}\n\n[Attached: ${currentAttachment.name} (${currentAttachment.sizeLabel})]`
      : trimmed;

    const apiPrompt = currentAttachment
      ? `${trimmed || "Analyze the attached file."}\n\n---\nAttached File (${currentAttachment.name}):\n${currentAttachment.content}`
      : trimmed;

    const nowLabel = new Date().toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });

    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: "user",
      text: displayPrompt,
      timestamp: nowLabel,
    };

    const assistantMessageId = `msg-${Date.now()}-m`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMessageId,
      role: "model",
      text: "",
      timestamp: nowLabel,
    };

    const titleSeed = trimmed || currentAttachment?.name || "New Conversation";
    const nextTitle =
      targetConv.messages.length === 0
        ? titleSeed.slice(0, 52) + (titleSeed.length > 52 ? "..." : "")
        : targetConv.title;

    const updatedWithUser: Conversation = {
      ...targetConv,
      title: nextTitle,
      updatedAt: `Today, ${nowLabel}`,
      systemInstruction,
      messages: [...targetConv.messages, userMessage, placeholderAssistant],
    };

    onUpdateConversation(updatedWithUser);
    setStreaming(true);

    try {
      const historyPayload = [
        ...targetConv.messages.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
        })),
        {
          id: userMessage.id,
          role: userMessage.role,
          text: apiPrompt,
        },
      ];

      const response = await authFetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: targetConv.id,
          title: nextTitle,
          messages: historyPayload,
          systemInstruction,
          thinkingLevel,
          assistantMessageId,
        }),
      });

      if (!response.ok || !response.body) {
        const parsedErr = await parseApiErrorResponse(
          response,
          `Request failed (${response.status})`
        );
        throw new Error(parsedErr.message);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;
          const parsed = JSON.parse(payloadStr) as {
            text?: string;
            done?: boolean;
            error?: string;
          };
          if (parsed.error) {
            throw new Error(parsed.error);
          }
          if (parsed.text) {
            accumulated += parsed.text;
            onUpdateConversation({
              ...updatedWithUser,
              messages: updatedWithUser.messages.map((m) =>
                m.id === assistantMessageId ? { ...m, text: accumulated } : m
              ),
            });
          }
        }
      }

      if (!accumulated) {
        onUpdateConversation({
          ...updatedWithUser,
          messages: updatedWithUser.messages.filter(
            (m) => m.id !== assistantMessageId
          ),
        });
      }
    } catch (err) {
      setErrorMsg(formatUserFacingError(err, "Failed to stream response."));
      setLastFailedPrompt(trimmed);
      onUpdateConversation({
        ...updatedWithUser,
        messages: updatedWithUser.messages.filter(
          (m) => m.id !== assistantMessageId || m.text.length > 0
        ),
      });
    } finally {
      setStreaming(false);
    }
  };

  useEffect(() => {
    if (pendingPrompt && !streaming) {
      const prompt = pendingPrompt;
      onConsumePendingPrompt();
      void sendMessage(prompt);
    }
  }, [pendingPrompt]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const lastMessageId =
    activeConv?.messages[activeConv.messages.length - 1]?.id;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Left Thread List (Collapsible on Mobile) */}
      <aside className="lg:col-span-4 bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileThreadsOpen((o) => !o)}
            aria-expanded={mobileThreadsOpen}
            className="lg:pointer-events-none flex items-center gap-2 text-left min-w-0"
          >
            <h2 className="font-headline text-title-lg text-primary">
              Conversations
            </h2>
            <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
              ({conversations.length})
            </span>
            <ChevronDown
              className={`lg:hidden w-4 h-4 text-on-surface-muted transition-transform ${
                mobileThreadsOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => {
              onNewConversation();
              setMobileThreadsOpen(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-md hover:brightness-105 transition-all duration-150 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New</span>
          </button>
        </div>

        <div
          className={`${
            mobileThreadsOpen ? "flex" : "hidden lg:flex"
          } flex-col gap-1.5 max-h-[520px] overflow-y-auto`}
        >
          {conversations.length === 0 ? (
            <EmptyState
              compact
              icon={MessageSquare}
              title="No saved threads"
              description="Send a message or click New to begin your first conversation."
            />
          ) : (
            conversations.map((conv) => {
              const isSelected = conv.id === activeConv?.id;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-all duration-150 ${
                    isSelected
                      ? "bg-primary-container/70 border-brand-indigo/35 text-primary"
                      : "border-transparent hover:bg-surface-hover text-on-surface"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      setMobileThreadsOpen(false);
                    }}
                    className="flex-1 min-w-0 text-left flex flex-col gap-0.5"
                  >
                    <span className="font-title text-title-md truncate">
                      {conv.title}
                    </span>
                    <span className="font-label text-label-md text-on-surface-muted tabular-nums">
                      {conv.messages.length} messages · {conv.updatedAt}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${conv.title}`}
                    onClick={() => onDeleteConversation(conv.id)}
                    className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1 rounded-lg text-on-surface-muted hover:text-error transition-opacity"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <section className="lg:col-span-8 bg-surface-card border border-outline rounded-xl shadow-sm flex flex-col min-h-[540px] lg:min-h-[600px] max-h-[78vh] overflow-hidden">
        <header className="px-gutter-md sm:px-gutter-lg py-gutter-md border-b border-outline flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark size="sm" />
            <div className="flex flex-col min-w-0">
              <h3 className="font-headline text-title-lg text-primary truncate">
                {activeConv?.title || "New Conversation"}
              </h3>
              <span className="font-label text-label-md text-on-surface-muted">
                Streaming dialogue · Reasoning depth:{" "}
                {thinkingLevel === "LOW"
                  ? "Fast"
                  : thinkingLevel === "MEDIUM"
                  ? "Balanced"
                  : "Deep"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="chat-thinking-select" className="sr-only">
              Reasoning depth
            </label>
            <select
              id="chat-thinking-select"
              value={thinkingLevel}
              onChange={(e) => setThinkingLevel(e.target.value as ThinkingDepth)}
              className="rounded-xl bg-surface border border-outline px-2.5 py-1.5 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
            >
              <option value="LOW">Fast Reasoning</option>
              <option value="MEDIUM">Balanced Reasoning</option>
              <option value="HIGH">Deep Reasoning</option>
            </select>

            <button
              type="button"
              onClick={() => setSystemPromptOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-label text-label-md transition-colors duration-150 whitespace-nowrap ${
                systemPromptOpen
                  ? "bg-primary-container border-brand-indigo text-primary"
                  : "bg-surface-card border-outline text-on-surface-muted hover:text-on-surface"
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Instructions</span>
            </button>
          </div>
        </header>

        <AnimatePresence>
          {systemPromptOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden border-b border-outline bg-surface"
            >
              <div className="px-gutter-md sm:px-gutter-lg py-gutter-md flex flex-col gap-2">
                <label className="font-label text-label-md text-on-surface">
                  Custom System Instruction (optional)
                </label>
                <textarea
                  rows={2}
                  value={systemInstruction}
                  onChange={(e) => setSystemInstruction(e.target.value)}
                  placeholder="e.g., Act as a staff backend architect. Keep answers concise with TypeScript examples."
                  className="w-full rounded-xl bg-surface-card border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
          {!activeConv || activeConv.messages.length === 0 ? (
            <EmptyState
              title="Your next great conversation starts here."
              description="Ask technical questions, attach UTF-8 text files for inline context, or choose a starter prompt below."
            >
              <div className="flex flex-wrap justify-center gap-2 max-w-xl mt-1">
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => void sendMessage(starter)}
                    className="px-3.5 py-2 rounded-xl border border-outline bg-surface hover:bg-surface-hover hover:border-brand-indigo/40 font-body text-body-md text-on-surface text-left transition-all duration-150"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </EmptyState>
          ) : (
            activeConv.messages.map((msg) => {
              const isActiveStreamingMsg =
                streaming && msg.role === "model" && msg.id === lastMessageId;

              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: EASE_CINEMATIC }}
                  className={`flex flex-col gap-1.5 ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-gutter-md py-3 ${
                      msg.role === "user"
                        ? "bg-[#0B1020] text-white rounded-br-sm shadow-sm"
                        : "bg-surface border border-outline text-on-surface rounded-bl-sm"
                    }`}
                  >
                    {msg.role === "user" ? (
                      <p className="font-body text-body-md whitespace-pre-wrap leading-relaxed">
                        {msg.text}
                      </p>
                    ) : msg.text ? (
                      <div className="flex flex-col gap-2">
                        <MarkdownRenderer content={msg.text} />
                        {isActiveStreamingMsg && (
                          <div className="flex items-center gap-2 pt-1 text-brand-indigo font-label text-label-sm">
                            <span className="inline-block w-1.5 h-3.5 rounded-xs bg-electric-violet animate-pulse" />
                            <span>Streaming response...</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <BrandedLoader compact label="Thinking..." />
                    )}
                  </div>

                  <div className="flex items-center gap-2 px-1">
                    <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                      {msg.role === "user" ? "You" : "Intelligence AI"} ·{" "}
                      {msg.timestamp}
                    </span>
                    {msg.role === "model" && msg.text && !isActiveStreamingMsg && (
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.text)}
                        aria-label="Copy response"
                        className="inline-flex items-center gap-1 font-label text-label-sm text-on-surface-muted hover:text-primary"
                      >
                        {copiedId === msg.id ? (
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
                </motion.div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Error Display with Retry */}
        {errorMsg && (
          <div
            role="alert"
            className="mx-gutter-md sm:mx-gutter-lg mb-2 px-3.5 py-2.5 rounded-xl bg-error-container text-on-error-container font-body text-body-md flex flex-wrap items-center justify-between gap-2"
          >
            <span className="flex-1 min-w-[200px]">{errorMsg}</span>
            <div className="flex items-center gap-2">
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedPrompt)}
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

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="p-gutter-md border-t border-outline bg-surface/50 flex flex-col gap-2"
        >
          {attachedDoc && (
            <div className="inline-flex items-center gap-2 self-start px-3 py-1.5 rounded-xl bg-primary-container border border-brand-indigo/20 text-primary font-label text-label-md max-w-full">
              <FileText className="w-3.5 h-3.5 text-brand-indigo shrink-0" />
              <span className="truncate max-w-[180px] sm:max-w-xs">
                {attachedDoc.name}
              </span>
              <span className="text-on-surface-muted tabular-nums shrink-0">
                · {attachedDoc.sizeLabel}
              </span>
              <button
                type="button"
                aria-label="Remove attachment"
                onClick={() => setAttachedDoc(null)}
                className="text-on-surface-muted hover:text-on-surface"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.csv,.json"
              onChange={handleAttachFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={streaming}
              title="Attach text context (.txt, .md, .csv, .json)"
              aria-label="Attach context file"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-outline bg-surface-card text-on-surface-muted hover:bg-surface-hover hover:text-on-surface disabled:opacity-50 transition-colors shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              placeholder="Message Intelligence AI..."
              disabled={streaming}
              className="flex-1 min-w-0 resize-none rounded-xl bg-surface-card border border-outline px-3 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
            />

            <button
              type="submit"
              disabled={streaming || (!input.trim() && !attachedDoc)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-gutter-md py-2.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg hover:brightness-105 disabled:opacity-50 transition-all duration-150 whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">
                {streaming ? "Streaming..." : "Send"}
              </span>
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
