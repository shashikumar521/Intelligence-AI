import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  MessageSquare,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { MarkdownRenderer } from "../MarkdownRenderer";
import type { ChatMessage, Conversation, ThinkingDepth } from "../../types";

interface AiChatViewProps {
  conversations: Conversation[];
  activeConversationId: string;
  defaultThinking: ThinkingDepth;
  pendingPrompt?: string | null;
  onConsumePendingPrompt: () => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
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
  const [systemInstruction, setSystemInstruction] = useState(
    activeConv?.systemInstruction || ""
  );
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSystemInstruction(activeConv?.systemInstruction || "");
    setErrorMsg(null);
  }, [activeConv?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConv?.messages.length, streaming]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || streaming || !activeConv) return;

    setErrorMsg(null);
    setInput("");

    const nowLabel = new Date().toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });

    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: "user",
      text: trimmed,
      timestamp: nowLabel,
    };

    const assistantMessageId = `msg-${Date.now()}-m`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMessageId,
      role: "model",
      text: "",
      timestamp: nowLabel,
    };

    const nextTitle =
      activeConv.messages.length === 0
        ? trimmed.slice(0, 52) + (trimmed.length > 52 ? "..." : "")
        : activeConv.title;

    const updatedWithUser: Conversation = {
      ...activeConv,
      title: nextTitle,
      updatedAt: `Today, ${nowLabel}`,
      systemInstruction,
      messages: [...activeConv.messages, userMessage, placeholderAssistant],
    };

    onUpdateConversation(updatedWithUser);
    setStreaming(true);

    try {
      const historyPayload = [...activeConv.messages, userMessage].map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
      }));

      const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeConv.id,
          title: nextTitle,
          messages: historyPayload,
          systemInstruction,
          thinkingLevel,
          assistantMessageId,
        }),
      });

      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Request failed (${response.status})`);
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
      const msg =
        err instanceof Error ? err.message : "Failed to stream response.";
      setErrorMsg(msg);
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
    if (pendingPrompt && activeConv && !streaming) {
      const prompt = pendingPrompt;
      onConsumePendingPrompt();
      sendMessage(prompt);
    }
  }, [pendingPrompt, activeConv?.id]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Left Thread List */}
      <aside className="lg:col-span-4 bg-surface-card border border-outline rounded-md shadow-sm p-gutter-md flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-title-lg text-primary">
            Conversations
          </h2>
          <button
            type="button"
            onClick={onNewConversation}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-primary text-on-primary font-label text-label-md hover:bg-secondary transition-colors duration-150 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New</span>
          </button>
        </div>

        <div className="flex flex-col gap-1 max-h-[520px] overflow-y-auto">
          {conversations.map((conv) => {
            const isSelected = conv.id === activeConv?.id;
            return (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] transition-colors duration-150 ${
                  isSelected
                    ? "bg-primary-container text-primary"
                    : "hover:bg-surface-hover text-on-surface"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className="flex-1 min-w-0 text-left flex flex-col gap-0.5"
                >
                  <span className="font-title text-title-md truncate">
                    {conv.title}
                  </span>
                  <span className="font-label text-label-md text-on-surface-muted tabular-nums">
                    {conv.messages.length} messages · {conv.updatedAt}
                  </span>
                </button>
                {conversations.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Delete ${conv.title}`}
                    onClick={() => onDeleteConversation(conv.id)}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-on-surface-muted hover:text-error transition-opacity"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <section className="lg:col-span-8 bg-surface-card border border-outline rounded-md shadow-sm flex flex-col min-h-[600px] max-h-[75vh]">
        {/* Chat Header */}
        <header className="px-gutter-lg py-gutter-md border-b border-outline flex flex-wrap items-center justify-between gap-3">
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

          <div className="flex items-center gap-2">
            <label htmlFor="chat-thinking-select" className="sr-only">
              Reasoning depth
            </label>
            <select
              id="chat-thinking-select"
              value={thinkingLevel}
              onChange={(e) => setThinkingLevel(e.target.value as ThinkingDepth)}
              className="rounded-[10px] bg-surface border border-outline px-2.5 py-1.5 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
            >
              <option value="LOW">Fast Reasoning</option>
              <option value="MEDIUM">Balanced Reasoning</option>
              <option value="HIGH">Deep Reasoning</option>
            </select>

            <button
              type="button"
              onClick={() => setSystemPromptOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border font-label text-label-md transition-colors duration-150 whitespace-nowrap ${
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

        {systemPromptOpen && (
          <div className="px-gutter-lg py-gutter-md bg-surface border-b border-outline flex flex-col gap-2">
            <label className="font-label text-label-md text-on-surface">
              Custom System Instruction (optional)
            </label>
            <textarea
              rows={2}
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              placeholder="e.g., Act as a staff backend architect. Keep answers concise with TypeScript examples."
              className="w-full rounded-[10px] bg-surface-card border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
            />
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
          {activeConv?.messages.length === 0 ? (
            <div className="my-auto flex flex-col items-center text-center gap-gutter-md py-8">
              <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-primary-container text-brand-indigo">
                <MessageSquare className="w-6 h-6" />
              </span>
              <div className="max-w-md flex flex-col gap-1">
                <h4 className="font-headline text-headline-md text-primary">
                  Start a conversation
                </h4>
                <p className="font-body text-body-md text-on-surface-muted">
                  Ask complex technical questions, brainstorm product ideas, or
                  draft structured memos with real-time streaming.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 max-w-xl mt-2">
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => sendMessage(starter)}
                    className="px-3 py-2 rounded-[10px] border border-outline bg-surface hover:bg-surface-hover hover:border-outline-strong font-body text-body-md text-on-surface text-left transition-colors duration-150"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeConv?.messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-md px-gutter-md py-3 ${
                    msg.role === "user"
                      ? "bg-primary text-on-primary"
                      : "bg-surface border border-outline text-on-surface"
                  }`}
                >
                  {msg.role === "user" ? (
                    <p className="font-body text-body-md whitespace-pre-wrap leading-relaxed">
                      {msg.text}
                    </p>
                  ) : msg.text ? (
                    <MarkdownRenderer content={msg.text} />
                  ) : (
                    <span className="font-body text-body-md text-on-surface-muted">
                      Thinking...
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 px-1">
                  <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                    {msg.role === "user" ? "You" : "Intelligence AI"} ·{" "}
                    {msg.timestamp}
                  </span>
                  {msg.role === "model" && msg.text && (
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
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Error Display */}
        {errorMsg && (
          <div className="mx-gutter-lg mb-2 px-3 py-2 rounded-[10px] bg-error-container text-on-error-container font-body text-body-md">
            {errorMsg}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-gutter-md border-t border-outline flex items-end gap-gutter-sm"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="Message Intelligence AI..."
            disabled={streaming}
            className="flex-1 resize-none rounded-[10px] bg-surface border border-outline px-3 py-2 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:bg-surface-card focus:border-brand-indigo focus:outline-none"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2.5 rounded-[10px] bg-primary text-on-primary font-label text-label-lg hover:bg-secondary disabled:opacity-50 transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            <span>{streaming ? "Streaming..." : "Send"}</span>
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>
    </div>
  );
};
