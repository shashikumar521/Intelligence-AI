import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  HelpCircle,
  History,
  Home,
  LayoutDashboard,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sparkles,
  Terminal,
  UserCog,
  X,
} from "lucide-react";
import { BrandMark } from "./BrandMark";
import { EASE_CINEMATIC } from "./MotionPrimitives";
import { OverviewView } from "./workspace/OverviewView";
import { AiChatView } from "./workspace/AiChatView";
import { DocumentIntelligenceView } from "./workspace/DocumentIntelligenceView";
import { AiSummarizerView } from "./workspace/AiSummarizerView";
import { ContentAnalysisView } from "./workspace/ContentAnalysisView";
import { PromptStudioView } from "./workspace/PromptStudioView";
import { ConversationHistoryView } from "./workspace/ConversationHistoryView";
import { SettingsView } from "./workspace/SettingsView";
import type {
  Conversation,
  IntegrationStatus,
  NotificationItem,
  PromptTemplate,
  SummaryRecord,
  UserProfile,
  WorkspaceActivityItem,
  WorkspaceDocument,
  WorkspaceSection,
} from "../types";

interface WorkspaceShellProps {
  activeSection: WorkspaceSection;
  integrationStatus: IntegrationStatus | null;
  hydrating?: boolean;
  onSelectSection: (section: WorkspaceSection) => void;
  onReturnHome: () => void;
  user: UserProfile;
  onUpdateUser: (next: UserProfile) => void;
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onUpdateConversation: (conv: Conversation) => void;
  documents: WorkspaceDocument[];
  onAddDocument: (doc: WorkspaceDocument) => void;
  onRemoveDocument: (id: string) => void;
  summaries: SummaryRecord[];
  onSaveSummary: (summary: SummaryRecord) => void;
  templates: PromptTemplate[];
  onAddTemplate: (tpl: PromptTemplate) => void;
  notifications: NotificationItem[];
  onAddNotification: (notif: NotificationItem) => void;
  onResetWorkspace: () => void;
}

const SECTION_META: Array<{
  id: WorkspaceSection;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "ai-chat", label: "AI Chat", icon: MessageSquare },
  { id: "document-intelligence", label: "Document Intelligence", icon: FileText },
  { id: "ai-summarizer", label: "AI Summarizer", icon: Sparkles },
  { id: "content-analysis", label: "Content Analysis", icon: BarChart3 },
  { id: "prompt-studio", label: "Prompt Studio", icon: Terminal },
  { id: "conversation-history", label: "Conversation History", icon: History },
  { id: "settings", label: "Settings", icon: Settings },
];

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  activeSection,
  integrationStatus,
  hydrating = false,
  onSelectSection,
  onReturnHome,
  user,
  onUpdateUser,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onUpdateConversation,
  documents,
  onAddDocument,
  onRemoveDocument,
  summaries,
  onSaveSummary,
  templates,
  onAddTemplate,
  notifications,
  onAddNotification,
  onResetWorkspace,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  // Deep-link / quick-launch routing states
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(
    null
  );
  const [pendingDocQuery, setPendingDocQuery] = useState<string | null>(null);
  const [pendingSummaryText, setPendingSummaryText] = useState<string | null>(
    null
  );
  const [pendingAnalysisText, setPendingAnalysisText] = useState<string | null>(
    null
  );
  const [pendingStudioPrompt, setPendingStudioPrompt] = useState<string | null>(
    null
  );
  const [selectedDocId, setSelectedDocId] = useState<string | undefined>(
    undefined
  );
  const [selectedSummaryId, setSelectedSummaryId] = useState<
    string | undefined
  >(undefined);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (
        profileRef.current &&
        !profileRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setHelpOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setSearchFocused(false);
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const currentTitle =
    SECTION_META.find((s) => s.id === activeSection)?.label || "Overview";

  const activities: WorkspaceActivityItem[] = useMemo(() => {
    const docItems: WorkspaceActivityItem[] = documents.map((d) => ({
      id: d.id,
      title: d.name,
      subtitle: `Document Intelligence · ${d.sizeLabel} · ${d.chunkCount} chunks`,
      category: "document",
      statusLabel: d.storedInPgVector ? "pgvector" : d.status,
      timestamp: d.uploadedAt,
      targetSection: "document-intelligence",
      targetId: d.id,
    }));

    const convItems: WorkspaceActivityItem[] = conversations.map((c) => ({
      id: c.id,
      title: c.title,
      subtitle: `AI Chat · ${c.messages.length} messages`,
      category: "conversation",
      timestamp: c.updatedAt,
      targetSection: "ai-chat",
      targetId: c.id,
    }));

    const sumItems: WorkspaceActivityItem[] = summaries.map((s) => ({
      id: s.id,
      title: s.title,
      subtitle: `AI Summarizer · ${s.lengthMode} length · ${s.keyTakeaways.length} key takeaways`,
      category: "summary",
      timestamp: s.createdAt,
      targetSection: "ai-summarizer",
      targetId: s.id,
    }));

    const combined: WorkspaceActivityItem[] = [];
    const maxLen = Math.max(docItems.length, convItems.length, sumItems.length);
    for (let i = 0; i < maxLen; i++) {
      if (docItems[i]) combined.push(docItems[i]);
      if (convItems[i]) combined.push(convItems[i]);
      if (sumItems[i]) combined.push(sumItems[i]);
    }
    return combined;
  }, [documents, conversations, summaries]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const items: Array<{
      id: string;
      label: string;
      meta: string;
      section: WorkspaceSection;
      targetId?: string;
    }> = [];

    conversations.forEach((c) => {
      if (c.title.toLowerCase().includes(q)) {
        items.push({
          id: c.id,
          label: c.title,
          meta: "AI Chat",
          section: "ai-chat",
          targetId: c.id,
        });
      }
    });
    documents.forEach((d) => {
      if (d.name.toLowerCase().includes(q)) {
        items.push({
          id: d.id,
          label: d.name,
          meta: "Document Intelligence",
          section: "document-intelligence",
          targetId: d.id,
        });
      }
    });
    summaries.forEach((s) => {
      if (s.title.toLowerCase().includes(q)) {
        items.push({
          id: s.id,
          label: s.title,
          meta: "AI Summarizer",
          section: "ai-summarizer",
          targetId: s.id,
        });
      }
    });
    templates.forEach((t) => {
      if (t.name.toLowerCase().includes(q)) {
        items.push({
          id: t.id,
          label: t.name,
          meta: "Prompt Studio",
          section: "prompt-studio",
        });
      }
    });
    return items.slice(0, 6);
  }, [searchQuery, conversations, documents, summaries, templates]);

  const handleNavigateWithTarget = (
    section: WorkspaceSection,
    targetId?: string
  ) => {
    if (section === "ai-chat" && targetId) {
      onSelectConversation(targetId);
    } else if (section === "document-intelligence" && targetId) {
      setSelectedDocId(targetId);
    } else if (section === "ai-summarizer" && targetId) {
      setSelectedSummaryId(targetId);
    }
    onSelectSection(section);
    setMobileDrawerOpen(false);
    setSearchFocused(false);
  };

  const handleQuickLaunch = async (
    prompt: string,
    targetModule: WorkspaceSection,
    attachedFile?: File | null
  ) => {
    if (attachedFile) {
      const sizeKB = Math.max(1, Math.round(attachedFile.size / 1024));
      const sizeLabel =
        sizeKB >= 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`;
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });

      const text = await attachedFile.text();
      if (!text.trim()) {
        throw new Error("The attached file has no readable text.");
      }

      const cloudReady = Boolean(
        integrationStatus?.cloudflareEmbeddings.configured &&
          integrationStatus?.database.configured
      );

      if (cloudReady) {
        const res = await fetch("/api/documents/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: attachedFile.name,
            sizeLabel,
            mimeType: attachedFile.type || "text/plain",
            contentText: text,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to index attached document.");
        }

        const newDoc: WorkspaceDocument = {
          id: data.id,
          name: attachedFile.name,
          sizeLabel,
          chunkCount: data.chunkCount,
          status: "Indexed",
          uploadedAt: `Today, ${nowLabel}`,
          mimeType: attachedFile.type || "text/plain",
          blobPathname: data.blobPathname,
          storedInPgVector: true,
          previewExcerpt: text.slice(0, 140).replace(/\s+/g, " ") + "...",
        };
        onAddDocument(newDoc);
        onAddNotification({
          id: `notif-${Date.now()}`,
          title: `${newDoc.name} indexed`,
          subtitle: `${newDoc.chunkCount} chunks in Neon pgvector · Just now`,
          type: "success",
        });
        setSelectedDocId(newDoc.id);
        if (prompt) setPendingDocQuery(prompt);
        onSelectSection("document-intelligence");
        return;
      }

      const words = text.trim().split(/\s+/).length;
      const newDoc: WorkspaceDocument = {
        id: `doc-${Date.now()}`,
        name: attachedFile.name,
        sizeLabel,
        chunkCount: Math.max(1, Math.ceil(words / 180)),
        status: "Indexed",
        uploadedAt: `Today, ${nowLabel}`,
        mimeType: attachedFile.type || "text/plain",
        contentText: text,
        storedInPgVector: false,
        previewExcerpt: text.slice(0, 140).replace(/\s+/g, " ") + "...",
      };
      onAddDocument(newDoc);
      setSelectedDocId(newDoc.id);
      if (prompt) setPendingDocQuery(prompt);
      onSelectSection("document-intelligence");
      return;
    }

    if (targetModule === "ai-chat") {
      onNewConversation();
      setPendingChatPrompt(prompt);
      onSelectSection("ai-chat");
    } else if (targetModule === "document-intelligence") {
      setPendingDocQuery(prompt);
      onSelectSection("document-intelligence");
    } else if (targetModule === "ai-summarizer") {
      setPendingSummaryText(prompt);
      onSelectSection("ai-summarizer");
    } else if (targetModule === "content-analysis") {
      setPendingAnalysisText(prompt);
      onSelectSection("content-analysis");
    } else if (targetModule === "prompt-studio") {
      setPendingStudioPrompt(prompt);
      onSelectSection("prompt-studio");
    } else {
      onSelectSection(targetModule);
    }
  };

  return (
    <div className="min-h-screen flex bg-surface text-on-surface">
      {/* Mobile Drawer Backdrop */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-30 bg-[#0B1020]/60 backdrop-blur-xs lg:hidden"
            aria-hidden="true"
            onClick={() => setMobileDrawerOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Persistent Left Midnight Navy Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-[#0B1020] text-white border-r border-white/10 flex flex-col justify-between transition-[width,transform] duration-200 shrink-0 ${
          sidebarCollapsed ? "lg:w-[76px]" : "lg:w-64"
        } w-64 ${
          mobileDrawerOpen
            ? "translate-x-0"
            : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex flex-col gap-4 p-4 overflow-y-auto">
          {/* Brand Header */}
          <div
            className={`flex gap-2 px-0.5 py-1 ${
              sidebarCollapsed
                ? "flex-col items-center"
                : "items-center justify-between"
            }`}
          >
            <button
              type="button"
              onClick={onReturnHome}
              title="Return to Intelligence AI homepage"
              aria-label="Intelligence AI"
              className="flex items-center gap-2.5 min-w-0 text-left transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender rounded-lg"
            >
              <BrandMark
                size={sidebarCollapsed ? "sm" : "md"}
                className="border-white/15 shadow-[0_0_20px_-6px_rgba(121,91,255,0.55)]"
              />
              {!sidebarCollapsed && (
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-sm text-white/60 leading-snug">
                    One Platform. Limitless Intelligence.
                  </span>
                </div>
              )}
            </button>

            <button
              type="button"
              aria-label={
                sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-lg text-white/55 hover:bg-white/10 hover:text-white transition-colors duration-150 shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-[17px] h-[17px]" />
              ) : (
                <PanelLeftClose className="w-[17px] h-[17px]" />
              )}
            </button>

            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileDrawerOpen(false)}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg text-white/65 hover:bg-white/10 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Primary Action: New Chat */}
          <button
            type="button"
            onClick={() => {
              onNewConversation();
              onSelectSection("ai-chat");
              setMobileDrawerOpen(false);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg shadow-[0_8px_22px_-6px_rgba(121,91,255,0.65)] hover:brightness-110 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1020] transition-all duration-150 whitespace-nowrap"
          >
            <Plus className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            {!sidebarCollapsed && <span>New Chat</span>}
          </button>

          {/* Primary Navigation */}
          <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
            {SECTION_META.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => {
                    onSelectSection(item.id);
                    setMobileDrawerOpen(false);
                  }}
                  className={`relative flex items-center ${
                    sidebarCollapsed ? "justify-center px-2" : "px-3"
                  } gap-3 py-2.5 rounded-xl transition-colors duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender ${
                    isActive
                      ? "text-white font-medium"
                      : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={{ duration: 0.2, ease: EASE_CINEMATIC }}
                      className="absolute inset-0 rounded-xl bg-white/10 border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    />
                  )}
                  <Icon
                    className={`relative z-10 w-[19px] h-[19px] shrink-0 transition-colors ${
                      isActive ? "text-soft-lavender" : "text-white/55"
                    }`}
                  />
                  {!sidebarCollapsed && (
                    <span className="relative z-10 font-label text-label-lg truncate">
                      {item.label}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-white/10 flex flex-col gap-2">
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={onReturnHome}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-white/60 hover:bg-white/[0.06] hover:text-white transition-colors duration-150 text-left"
            >
              <Home className="w-[17px] h-[17px] shrink-0" />
              {!sidebarCollapsed && (
                <span className="font-label text-label-md truncate">
                  Public homepage
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectSection("settings");
                setMobileDrawerOpen(false);
              }}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-white/60 hover:bg-white/[0.06] hover:text-white transition-colors duration-150 text-left"
            >
              <UserCog className="w-[17px] h-[17px] shrink-0" />
              {!sidebarCollapsed && (
                <span className="font-label text-label-md truncate">
                  Account settings
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-white/60 hover:bg-white/[0.06] hover:text-white transition-colors duration-150 text-left"
            >
              <HelpCircle className="w-[17px] h-[17px] shrink-0" />
              {!sidebarCollapsed && (
                <span className="font-label text-label-md truncate">
                  Help and support
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-[#151B32] border border-white/10">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#795BFF] to-[#4D8DFF] text-white flex items-center justify-center font-label text-label-md shrink-0">
              {user.initials}
            </div>
            {!sidebarCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="font-label text-label-lg text-white truncate">
                  {user.name}
                </span>
                <span className="font-label text-label-sm text-white/55 truncate">
                  {user.email}
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/90 backdrop-blur-md border-b border-outline px-gutter-md lg:px-gutter-lg flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl bg-surface-card text-on-surface border border-outline hover:bg-surface-hover transition-colors duration-150"
            >
              <Menu className="w-5 h-5" />
            </button>
            <BrandMark size="xs" className="lg:hidden" />
            <div className="flex items-center gap-2 min-w-0">
              <nav
                aria-label="Breadcrumb"
                className="hidden sm:flex items-center gap-1.5 text-on-surface-muted"
              >
                <button
                  type="button"
                  onClick={() => onSelectSection("overview")}
                  className="font-label text-label-md hover:text-on-surface transition-colors"
                >
                  Workspace
                </button>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </nav>
              <h1 className="font-headline text-title-lg text-primary truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-gutter-sm sm:gap-gutter-md">
            {/* Global Search */}
            <div
              ref={searchBoxRef}
              className="relative hidden md:block w-64 lg:w-80"
            >
              <label className="relative flex items-center">
                <span className="sr-only">Global search</span>
                <Search
                  className="w-[17px] h-[17px] text-on-surface-muted absolute left-3 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search chats, documents, prompts..."
                  className="w-full rounded-xl bg-surface border border-outline pl-9 pr-3 py-1.5 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all duration-150"
                />
              </label>

              <AnimatePresence>
                {searchFocused && searchQuery.trim() && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-0 right-0 mt-2 bg-surface-card border border-outline rounded-xl shadow-lg p-1.5 z-30"
                  >
                    {searchResults.length === 0 ? (
                      <div className="px-3 py-2 font-body text-body-md text-on-surface-muted">
                        No matching workspace items.
                      </div>
                    ) : (
                      searchResults.map((item) => (
                        <button
                          key={`${item.section}-${item.id}`}
                          type="button"
                          onClick={() =>
                            handleNavigateWithTarget(item.section, item.targetId)
                          }
                          className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-surface-hover transition-colors"
                        >
                          <span className="font-body text-body-md text-on-surface truncate">
                            {item.label}
                          </span>
                          <span className="font-label text-label-sm text-on-surface-muted shrink-0">
                            {item.meta}
                          </span>
                        </button>
                      ))
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl bg-surface-card text-on-surface-muted border border-outline hover:bg-surface-hover hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-colors duration-150"
              >
                <Bell className="w-[18px] h-[18px]" />
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-80 bg-surface-card border border-outline rounded-xl shadow-lg p-gutter-md z-30"
                  >
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-outline">
                      <span className="font-title text-title-md text-on-surface">
                        Notifications
                      </span>
                      <span className="font-label text-label-md text-on-surface-muted tabular-nums">
                        {notifications.length} updates
                      </span>
                    </div>
                    <ul className="flex flex-col gap-2.5">
                      {notifications.map((n) => (
                        <li key={n.id} className="flex items-start gap-2.5">
                          {n.type === "success" ? (
                            <CheckCircle2 className="w-[18px] h-[18px] text-success mt-0.5 shrink-0" />
                          ) : (
                            <Sparkles className="w-[18px] h-[18px] text-brand-indigo mt-0.5 shrink-0" />
                          )}
                          <div className="flex flex-col">
                            <span className="font-body text-body-md text-on-surface">
                              {n.title}
                            </span>
                            <span className="font-label text-label-md text-on-surface-muted">
                              {n.subtitle}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Profile Menu */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                aria-label="User profile menu"
                aria-expanded={profileOpen}
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-surface-card border border-outline hover:bg-surface-hover transition-colors duration-150"
              >
                <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#795BFF] to-[#4D8DFF] text-white flex items-center justify-center font-label text-label-md">
                  {user.initials}
                </span>
                <span className="hidden sm:inline font-label text-label-md text-on-surface whitespace-nowrap">
                  {user.name}
                </span>
                <ChevronDown className="w-4 h-4 text-on-surface-muted" />
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-56 bg-surface-card border border-outline rounded-xl shadow-lg p-1.5 z-30"
                  >
                    <div className="px-3 py-2 border-b border-outline mb-1">
                      <p className="font-label text-label-lg text-on-surface">
                        {user.name}
                      </p>
                      <p className="font-label text-label-md text-on-surface-muted truncate">
                        {user.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onSelectSection("settings");
                      }}
                      className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-on-surface hover:bg-surface-hover transition-colors"
                    >
                      <Settings className="w-[18px] h-[18px] text-on-surface-muted" />
                      <span className="font-body text-body-md">
                        Workspace settings
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setHelpOpen(true);
                      }}
                      className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-on-surface hover:bg-surface-hover transition-colors"
                    >
                      <HelpCircle className="w-[18px] h-[18px] text-on-surface-muted" />
                      <span className="font-body text-body-md">
                        Documentation
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onReturnHome();
                      }}
                      className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-on-surface hover:bg-surface-hover transition-colors"
                    >
                      <Home className="w-[18px] h-[18px] text-on-surface-muted" />
                      <span className="font-body text-body-md">
                        Public homepage
                      </span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg lg:py-gutter-xl">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: EASE_CINEMATIC }}
            >
              {activeSection === "overview" && (
                <OverviewView
                  userName={user.name}
                  hydrating={hydrating}
                  activities={activities}
                  onNavigate={handleNavigateWithTarget}
                  onQuickLaunch={handleQuickLaunch}
                />
              )}

              {activeSection === "ai-chat" && (
                <AiChatView
                  conversations={conversations}
                  activeConversationId={activeConversationId}
                  defaultThinking={user.defaultThinking}
                  pendingPrompt={pendingChatPrompt}
                  onConsumePendingPrompt={() => setPendingChatPrompt(null)}
                  onSelectConversation={onSelectConversation}
                  onNewConversation={() => onNewConversation()}
                  onDeleteConversation={onDeleteConversation}
                  onUpdateConversation={onUpdateConversation}
                />
              )}

              {activeSection === "document-intelligence" && (
                <DocumentIntelligenceView
                  documents={documents}
                  initialSelectedDocId={selectedDocId}
                  pendingQuery={pendingDocQuery}
                  integrationStatus={integrationStatus}
                  onConsumePendingQuery={() => setPendingDocQuery(null)}
                  onAddDocument={(doc) => {
                    onAddDocument(doc);
                    onAddNotification({
                      id: `notif-${Date.now()}`,
                      title: `${doc.name} indexed`,
                      subtitle: `${doc.chunkCount} chunks ready for Q&A · Just now`,
                      type: "success",
                    });
                  }}
                  onRemoveDocument={onRemoveDocument}
                />
              )}

              {activeSection === "ai-summarizer" && (
                <AiSummarizerView
                  summaries={summaries}
                  initialSelectedSummaryId={selectedSummaryId}
                  pendingText={pendingSummaryText}
                  onConsumePendingText={() => setPendingSummaryText(null)}
                  onSaveSummary={(sum) => {
                    onSaveSummary(sum);
                    onAddNotification({
                      id: `notif-${Date.now()}`,
                      title: "Summary generated",
                      subtitle: `${sum.title} · Just now`,
                      type: "indigo",
                    });
                  }}
                />
              )}

              {activeSection === "content-analysis" && (
                <ContentAnalysisView
                  pendingText={pendingAnalysisText}
                  onConsumePendingText={() => setPendingAnalysisText(null)}
                />
              )}

              {activeSection === "prompt-studio" && (
                <PromptStudioView
                  templates={templates}
                  pendingPrompt={pendingStudioPrompt}
                  onConsumePendingPrompt={() => setPendingStudioPrompt(null)}
                  onAddTemplate={onAddTemplate}
                />
              )}

              {activeSection === "conversation-history" && (
                <ConversationHistoryView
                  conversations={conversations}
                  documents={documents}
                  summaries={summaries}
                  onOpenItem={handleNavigateWithTarget}
                  onDeleteConversation={onDeleteConversation}
                />
              )}

              {activeSection === "settings" && (
                <SettingsView
                  user={user}
                  integrationStatus={integrationStatus}
                  onUpdateUser={onUpdateUser}
                  onResetWorkspace={onResetWorkspace}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Help & Documentation Modal */}
      <AnimatePresence>
        {helpOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-[#0B1020]/65 backdrop-blur-xs flex items-center justify-center p-gutter-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setHelpOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: EASE_CINEMATIC }}
              className="bg-surface-card border border-outline rounded-2xl shadow-xl w-full max-w-lg p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <BrandMark size="md" />
                  <h2
                    id="help-modal-title"
                    className="font-headline text-headline-md text-primary"
                  >
                    Architecture &amp; Guide
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close guide"
                  onClick={() => setHelpOpen(false)}
                  className="p-1.5 rounded-lg text-on-surface-muted hover:bg-surface-hover"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ul className="space-y-2.5 font-body text-body-md text-on-surface">
                <li>
                  <strong>AI Chat:</strong> Real-time Groq SSE streaming
                  dialogue with PostgreSQL conversation memory.
                </li>
                <li>
                  <strong>Document Intelligence:</strong> Private document storage,
                  Cloudflare BGE-M3 embeddings (1024d), and pgvector retrieval with
                  source citations.
                </li>
                <li>
                  <strong>AI Summarizer &amp; Content Analysis:</strong>{" "}
                  Executive summaries, takeaways, entities, and sentiment signals
                  via Groq API.
                </li>
                <li>
                  <strong>Prompt Studio:</strong> Zero-shot, few-shot, and
                  structured variable templates executed via Groq API.
                </li>
              </ul>
              <div className="flex justify-end pt-3 border-t border-outline">
                <button
                  type="button"
                  onClick={() => setHelpOpen(false)}
                  className="px-gutter-md py-2 rounded-xl bg-primary text-on-primary font-label text-label-lg hover:bg-navy transition-colors"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
