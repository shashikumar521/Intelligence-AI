import React, {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  BarChart3,
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  HelpCircle,
  History,
  Home,
  Info,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { BrandMark } from "./BrandMark";
import { EmptyState } from "./EmptyState";
import { BrandedLoader, EASE_CINEMATIC } from "./MotionPrimitives";
import type { AuthSessionPayload } from "./CinematicHomepage";
import { parseApiErrorResponse } from "../utils/errors";
import type {
  AnalysisRecord,
  Conversation,
  IntegrationStatus,
  NotificationItem,
  PromptTemplate,
  SummaryRecord,
  ToastMessage,
  UserProfile,
  WorkspaceActivityItem,
  WorkspaceDocument,
  WorkspaceInsights,
  WorkspaceSection,
} from "../types";

const OverviewView = lazy(() =>
  import("./workspace/OverviewView").then((m) => ({ default: m.OverviewView }))
);
const AiChatView = lazy(() =>
  import("./workspace/AiChatView").then((m) => ({ default: m.AiChatView }))
);
const DocumentIntelligenceView = lazy(() =>
  import("./workspace/DocumentIntelligenceView").then((m) => ({
    default: m.DocumentIntelligenceView,
  }))
);
const AiSummarizerView = lazy(() =>
  import("./workspace/AiSummarizerView").then((m) => ({
    default: m.AiSummarizerView,
  }))
);
const ContentAnalysisView = lazy(() =>
  import("./workspace/ContentAnalysisView").then((m) => ({
    default: m.ContentAnalysisView,
  }))
);
const PromptStudioView = lazy(() =>
  import("./workspace/PromptStudioView").then((m) => ({
    default: m.PromptStudioView,
  }))
);
const ConversationHistoryView = lazy(() =>
  import("./workspace/ConversationHistoryView").then((m) => ({
    default: m.ConversationHistoryView,
  }))
);
const SettingsView = lazy(() =>
  import("./workspace/SettingsView").then((m) => ({ default: m.SettingsView }))
);

interface WorkspaceShellProps {
  activeSection: WorkspaceSection;
  integrationStatus: IntegrationStatus | null;
  hydrating?: boolean;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  isGuestSession: boolean;
  insights: WorkspaceInsights;
  toasts: ToastMessage[];
  onDismissToast: (id: string) => void;
  onShowToast: (toast: Omit<ToastMessage, "id">) => void;
  onRefreshInsights: () => Promise<void>;
  onRefreshNotifications: () => Promise<void>;
  onSelectSection: (section: WorkspaceSection) => void;
  onReturnHome: () => void;
  onOpenSecurity: () => void;
  onSignOut: () => void;
  onAuthSuccess: (auth: AuthSessionPayload) => void;
  user: UserProfile;
  onUpdateUser: (next: UserProfile) => void;
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => Conversation;
  onDeleteConversation: (id: string) => void;
  onUpdateConversation: (conv: Conversation) => void;
  documents: WorkspaceDocument[];
  onAddDocument: (doc: WorkspaceDocument) => void;
  onUpdateDocument: (doc: WorkspaceDocument) => void;
  onRemoveDocument: (id: string) => void;
  summaries: SummaryRecord[];
  onSaveSummary: (summary: SummaryRecord) => void;
  onDeleteSummary: (id: string) => void;
  analyses: AnalysisRecord[];
  onSaveAnalysis: (record: AnalysisRecord) => void;
  onDeleteAnalysis: (id: string) => void;
  templates: PromptTemplate[];
  onAddTemplate: (tpl: PromptTemplate) => void;
  onDeleteTemplate: (id: string) => void;
  notifications: NotificationItem[];
  onAddNotification: (
    notif: Omit<NotificationItem, "read" | "createdAt"> & {
      read?: boolean;
      createdAt?: string;
    }
  ) => void;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onClearNotifications: () => void;
  onResetWorkspace: () => void;
}

interface SearchHit {
  id: string;
  label: string;
  subtitle: string;
  category:
    | "Conversations"
    | "Documents"
    | "Summaries"
    | "Analyses"
    | "Prompt Templates";
  section: WorkspaceSection;
  targetId?: string;
}

const SECTION_META: Array<{
  id: WorkspaceSection;
  label: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: "overview",
    label: "Overview",
    subtitle: "Your unified workspace hub.",
    icon: LayoutDashboard,
  },
  {
    id: "ai-chat",
    label: "AI Chat",
    subtitle: "Real-time streaming dialogue with conversation memory and file context.",
    icon: MessageSquare,
  },
  {
    id: "document-intelligence",
    label: "Document Intelligence",
    subtitle: "Upload PDFs or text files and ask source-grounded questions with citations.",
    icon: FileText,
  },
  {
    id: "ai-summarizer",
    label: "AI Summarizer",
    subtitle: "Distill long documents, transcripts, and memos into structured takeaways.",
    icon: Sparkles,
  },
  {
    id: "content-analysis",
    label: "Content Analysis",
    subtitle: "Extract themes, sentiment posture, named entities, and recommendations.",
    icon: BarChart3,
  },
  {
    id: "prompt-studio",
    label: "Prompt Studio",
    subtitle: "Build, parameterize, run, and compare structured prompt workflows.",
    icon: Terminal,
  },
  {
    id: "conversation-history",
    label: "Conversation History",
    subtitle: "Search and reopen saved chats, indexed documents, summaries, and analyses.",
    icon: History,
  },
  {
    id: "settings",
    label: "Settings",
    subtitle: "Manage your session account, workspace defaults, and privacy controls.",
    icon: Settings,
  },
];

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  activeSection,
  integrationStatus,
  hydrating = false,
  authFetch,
  isGuestSession,
  insights,
  toasts,
  onDismissToast,
  onShowToast,
  onRefreshInsights,
  onRefreshNotifications,
  onSelectSection,
  onReturnHome,
  onOpenSecurity,
  onSignOut,
  onAuthSuccess,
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
  onUpdateDocument,
  onRemoveDocument,
  summaries,
  onSaveSummary,
  onDeleteSummary,
  analyses,
  onSaveAnalysis,
  onDeleteAnalysis,
  templates,
  onAddTemplate,
  onDeleteTemplate,
  notifications,
  onAddNotification,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClearNotifications,
  onResetWorkspace,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [serverSearchHits, setServerSearchHits] = useState<SearchHit[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeSearchIdx, setActiveSearchIdx] = useState(-1);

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
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<
    string | undefined
  >(undefined);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const mainScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [activeSection]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Debounce search query and query backend /api/search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedQuery("");
      setServerSearchHits([]);
      setSearching(false);
      setActiveSearchIdx(-1);
      return;
    }
    setSearching(true);
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setDebouncedQuery(trimmed.toLowerCase());
      setActiveSearchIdx(-1);
      try {
        const res = await authFetch(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (res.ok && !cancelled) {
          const data = (await res.json()) as {
            results?: Array<{
              id: string;
              title: string;
              subtitle: string;
              category:
                | "conversation"
                | "document"
                | "summary"
                | "analysis"
                | "prompt";
              targetSection: WorkspaceSection;
            }>;
          };
          const mapped: SearchHit[] = (data.results || []).map((r) => ({
            id: r.id,
            label: r.title,
            subtitle: r.subtitle,
            category:
              r.category === "conversation"
                ? "Conversations"
                : r.category === "document"
                ? "Documents"
                : r.category === "summary"
                ? "Summaries"
                : r.category === "analysis"
                ? "Analyses"
                : "Prompt Templates",
            section: r.targetSection,
            targetId: r.category === "prompt" ? undefined : r.id,
          }));
          setServerSearchHits(mapped);
        }
      } catch {
        // Ignore abort / offline search fallback to client state
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [searchQuery, authFetch]);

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
        setAuthModalOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setSearchFocused(false);
        setMobileSearchOpen(false);
        setMobileDrawerOpen(false);
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditing =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement | null)?.isContentEditable;

      if (e.key === "/" && !isEditing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (window.innerWidth >= 768) {
          searchInputRef.current?.focus();
          setSearchFocused(true);
        } else {
          setMobileSearchOpen(true);
          window.setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const currentSectionMeta =
    SECTION_META.find((s) => s.id === activeSection) || SECTION_META[0];
  const currentTitle = currentSectionMeta.label;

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
      subtitle: `AI Summarizer · ${s.lengthMode} · ${s.keyTakeaways.length} takeaways`,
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

  const searchHits: SearchHit[] = useMemo(() => {
    if (!debouncedQuery) return [];
    const items: SearchHit[] = [];
    const seen = new Set<string>();
    const pushUnique = (hit: SearchHit) => {
      const key = `${hit.section}:${hit.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(hit);
    };

    conversations.forEach((c) => {
      const msgMatch = c.messages.some((m) =>
        m.text.toLowerCase().includes(debouncedQuery)
      );
      if (c.title.toLowerCase().includes(debouncedQuery) || msgMatch) {
        pushUnique({
          id: c.id,
          label: c.title,
          subtitle: `${c.messages.length} messages · ${c.updatedAt}`,
          category: "Conversations",
          section: "ai-chat",
          targetId: c.id,
        });
      }
    });

    documents.forEach((d) => {
      if (
        d.name.toLowerCase().includes(debouncedQuery) ||
        d.previewExcerpt.toLowerCase().includes(debouncedQuery)
      ) {
        pushUnique({
          id: d.id,
          label: d.name,
          subtitle: `${d.chunkCount} chunks · ${d.sizeLabel}`,
          category: "Documents",
          section: "document-intelligence",
          targetId: d.id,
        });
      }
    });

    summaries.forEach((s) => {
      if (
        s.title.toLowerCase().includes(debouncedQuery) ||
        s.executiveSummary.toLowerCase().includes(debouncedQuery)
      ) {
        pushUnique({
          id: s.id,
          label: s.title,
          subtitle: `${s.keyTakeaways.length} takeaways · ${s.createdAt}`,
          category: "Summaries",
          section: "ai-summarizer",
          targetId: s.id,
        });
      }
    });

    analyses.forEach((a) => {
      if (
        a.title.toLowerCase().includes(debouncedQuery) ||
        a.overview.toLowerCase().includes(debouncedQuery) ||
        a.sentimentLabel.toLowerCase().includes(debouncedQuery)
      ) {
        pushUnique({
          id: a.id,
          label: a.title,
          subtitle: `${a.sentimentLabel} · ${a.themes.length} themes`,
          category: "Analyses",
          section: "content-analysis",
          targetId: a.id,
        });
      }
    });

    templates.forEach((t) => {
      if (
        t.name.toLowerCase().includes(debouncedQuery) ||
        t.description.toLowerCase().includes(debouncedQuery)
      ) {
        pushUnique({
          id: t.id,
          label: t.name,
          subtitle: `${t.promptingMode} · ${t.outputFormat}`,
          category: "Prompt Templates",
          section: "prompt-studio",
        });
      }
    });

    serverSearchHits.forEach(pushUnique);

    return items.slice(0, 12);
  }, [
    debouncedQuery,
    conversations,
    documents,
    summaries,
    analyses,
    templates,
    serverSearchHits,
  ]);

  const groupedSearchHits = useMemo(() => {
    const groups: Array<{ category: SearchHit["category"]; items: SearchHit[] }> =
      [];
    const categories: SearchHit["category"][] = [
      "Conversations",
      "Documents",
      "Summaries",
      "Analyses",
      "Prompt Templates",
    ];
    for (const cat of categories) {
      const matched = searchHits.filter((h) => h.category === cat);
      if (matched.length > 0) {
        groups.push({ category: cat, items: matched });
      }
    }
    return groups;
  }, [searchHits]);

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
    } else if (section === "content-analysis" && targetId) {
      setSelectedAnalysisId(targetId);
    }
    onSelectSection(section);
    setMobileDrawerOpen(false);
    setSearchFocused(false);
    setMobileSearchOpen(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!searchHits.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSearchIdx((idx) => (idx + 1) % searchHits.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSearchIdx((idx) =>
        idx <= 0 ? searchHits.length - 1 : idx - 1
      );
    } else if (e.key === "Enter" && activeSearchIdx >= 0) {
      e.preventDefault();
      const target = searchHits[activeSearchIdx];
      if (target) {
        handleNavigateWithTarget(target.section, target.targetId);
      }
    }
  };

  const handleQuickLaunch = async (
    prompt: string,
    targetModule: WorkspaceSection,
    attachedFile?: File | null
  ) => {
    if (attachedFile) {
      const sizeKB = Math.max(1, Math.round(attachedFile.size / 1024));
      const sizeLabel =
        sizeKB >= 1024 ? `${(sizeKB / 1024).toFixed(2)} MB` : `${sizeKB} KB`;
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });

      const formData = new FormData();
      formData.append("file", attachedFile);

      let cloudReady = Boolean(
        integrationStatus?.cloudflareEmbeddings.configured &&
          integrationStatus?.database.configured
      );
      if (!integrationStatus) {
        try {
          const statusRes = await fetch("/api/status");
          if (statusRes.ok) {
            const liveStatus = (await statusRes.json()) as IntegrationStatus;
            cloudReady = Boolean(
              liveStatus.cloudflareEmbeddings.configured &&
                liveStatus.database.configured
            );
          }
        } catch {
          // fall back to current state
        }
      }

      if (cloudReady) {
        const res = await authFetch("/api/documents/ingest", {
          method: "POST",
          body: formData,
        });
        if (!res.ok) {
          const parsedErr = await parseApiErrorResponse(
            res,
            "Failed to index attached document."
          );
          throw new Error(parsedErr.message);
        }
        const data = (await res.json()) as {
          id: string;
          name?: string;
          sizeLabel?: string;
          mimeType?: string;
          fileType?: string;
          pageCount?: number | null;
          chunkCount: number;
          blobPathname?: string | null;
          previewExcerpt?: string;
        };

        const newDoc: WorkspaceDocument = {
          id: data.id,
          name: data.name || attachedFile.name,
          sizeLabel: data.sizeLabel || sizeLabel,
          chunkCount: data.chunkCount,
          status: "Indexed",
          uploadedAt: `Today, ${nowLabel}`,
          mimeType:
            data.mimeType || attachedFile.type || "application/octet-stream",
          fileType: data.fileType,
          pageCount: data.pageCount ?? null,
          blobPathname: data.blobPathname || undefined,
          storedInPgVector: true,
          previewExcerpt:
            data.previewExcerpt ||
            `${attachedFile.name} (${data.chunkCount} chunks indexed)`,
        };
        onAddDocument(newDoc);
        void onRefreshNotifications();
        onShowToast({
          title: "Document indexed",
          description: `${newDoc.name} (${newDoc.chunkCount} chunks)`,
          variant: "success",
        });
        setSelectedDocId(newDoc.id);
        if (prompt) setPendingDocQuery(prompt);
        onSelectSection("document-intelligence");
        return;
      }

      const res = await authFetch("/api/documents/extract", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const parsedErr = await parseApiErrorResponse(
          res,
          "Failed to extract text from the attached file."
        );
        throw new Error(parsedErr.message);
      }
      const extracted = (await res.json()) as {
        name?: string;
        sizeLabel?: string;
        mimeType?: string;
        fileType?: string;
        pageCount?: number | null;
        wordCount?: number;
        chunkEstimate?: number;
        previewExcerpt?: string;
        text?: string;
        contentText?: string;
      };

      const extractedText = (extracted.contentText || extracted.text || "").trim();
      if (!extractedText) {
        throw new Error(
          `No extractable text was returned from "${attachedFile.name}".`
        );
      }
      const computedWords =
        extracted.wordCount ?? extractedText.split(/\s+/).filter(Boolean).length;
      const computedChunks =
        typeof extracted.chunkEstimate === "number" && extracted.chunkEstimate > 0
          ? extracted.chunkEstimate
          : Math.max(1, Math.ceil(computedWords / 180));

      const newDoc: WorkspaceDocument = {
        id: `doc-${Date.now()}`,
        name: extracted.name || attachedFile.name,
        sizeLabel: extracted.sizeLabel || sizeLabel,
        chunkCount: computedChunks,
        status: "Indexed",
        uploadedAt: `Today, ${nowLabel}`,
        mimeType: extracted.mimeType || attachedFile.type || "text/plain",
        fileType: extracted.fileType,
        pageCount: extracted.pageCount ?? null,
        contentText: extractedText,
        storedInPgVector: false,
        previewExcerpt:
          extracted.previewExcerpt ||
          extractedText.slice(0, 180).replace(/\s+/g, " ") + "...",
      };
      onAddDocument(newDoc);
      onAddNotification({
        id: `notif-${Date.now()}`,
        title: `${newDoc.name} loaded`,
        subtitle: `${newDoc.chunkCount} chunks ready in session context`,
        type: "success",
        targetSection: "document-intelligence",
        targetId: newDoc.id,
      });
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

  const handleInlineAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    const email = authEmail.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError("Please enter a valid work email address.");
      return;
    }
    if (!authPassword || (authMode === "register" && authPassword.length < 8)) {
      setAuthError(
        authMode === "register"
          ? "Password must be at least 8 characters."
          : "Please enter your password."
      );
      return;
    }

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch(
        authMode === "register" ? "/api/auth/register" : "/api/auth/login",
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({
            email,
            password: authPassword,
            name: authMode === "register" ? authName.trim() : undefined,
          }),
        }
      );
      if (!res.ok) {
        const parsedErr = await parseApiErrorResponse(
          res,
          "Authentication failed."
        );
        setAuthError(parsedErr.message);
        return;
      }
      const data = (await res.json()) as AuthSessionPayload;
      setAuthPassword("");
      setAuthModalOpen(false);
      onAuthSuccess(data);
    } catch {
      setAuthError("Unable to reach authentication server. Please retry.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const renderSearchDropdown = () => {
    if (!searchQuery.trim()) return null;

    return (
      <div
        role="listbox"
        aria-label="Search results"
        className="mt-2 bg-surface-card border border-outline rounded-xl shadow-xl p-2 z-30 max-h-[380px] overflow-y-auto"
      >
        {searching ? (
          <div className="px-3 py-4 flex items-center justify-center gap-2 font-body text-body-md text-on-surface-muted">
            <Loader2 className="w-4 h-4 animate-spin text-brand-indigo" />
            <span>Searching workspace...</span>
          </div>
        ) : groupedSearchHits.length === 0 ? (
          <EmptyState
            compact
            icon={Search}
            title="No matching workspace items"
            description={`No conversations, documents, summaries, or prompt templates matched "${searchQuery}".`}
            secondaryAction={{
              label: "Clear search",
              onClick: () => setSearchQuery(""),
            }}
          />
        ) : (
          <div className="flex flex-col gap-2">
            {groupedSearchHits.map((group) => (
              <div key={group.category} className="flex flex-col gap-0.5">
                <span className="px-2.5 py-1 font-label text-label-sm uppercase tracking-wider text-on-surface-muted">
                  {group.category}
                </span>
                {group.items.map((item) => {
                  const flatIndex = searchHits.findIndex(
                    (h) => h.id === item.id && h.section === item.section
                  );
                  const highlighted = flatIndex === activeSearchIdx;
                  return (
                    <button
                      key={`${item.section}-${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={highlighted}
                      onClick={() =>
                        handleNavigateWithTarget(item.section, item.targetId)
                      }
                      className={`w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg transition-colors ${
                        highlighted
                          ? "bg-primary-container text-primary"
                          : "hover:bg-surface-hover text-on-surface"
                      }`}
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-title text-title-md truncate">
                          {item.label}
                        </span>
                        <span className="font-label text-label-sm text-on-surface-muted truncate">
                          {item.subtitle}
                        </span>
                      </div>
                      <ChevronRight
                        className="w-4 h-4 text-on-surface-muted shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-[100dvh] flex bg-surface text-on-surface overflow-hidden">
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

      {/* Persistent Left Midnight Navy Sidebar (Fixed & Independently Scrollable) */}
      <aside
        aria-label="Workspace sidebar"
        className={`fixed lg:static inset-y-0 left-0 z-40 h-full bg-[#0B1020] text-white border-r border-white/10 flex flex-col transition-[width,transform] duration-200 motion-reduce:transition-none shrink-0 ${
          sidebarCollapsed ? "lg:w-[76px]" : "lg:w-64"
        } w-64 ${
          mobileDrawerOpen
            ? "translate-x-0"
            : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Pinned Sidebar Top Header & Primary CTA */}
        <div className="shrink-0 px-4 pt-4 pb-3 border-b border-white/[0.06] flex flex-col gap-3.5">
          <div
            className={`flex gap-2 px-0.5 py-0.5 ${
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
                variant={sidebarCollapsed ? "emblem" : "lockup"}
                surface="dark"
                size={sidebarCollapsed ? "sm" : "md"}
              />
              {!sidebarCollapsed && (
                <div className="flex flex-col min-w-0">
                  <span className="ws-meta text-white/75 leading-snug">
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
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-lg text-white/55 hover:bg-white/10 hover:text-white transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender"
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
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-white/65 hover:bg-white/10 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            title={sidebarCollapsed ? "New Chat" : undefined}
            onClick={() => {
              onNewConversation();
              onSelectSection("ai-chat");
              setMobileDrawerOpen(false);
            }}
            className="w-full inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text font-semibold shadow-[0_8px_22px_-6px_rgba(121,91,255,0.65)] hover:brightness-110 active:scale-[0.99] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1020] transition-all duration-150 whitespace-nowrap"
          >
            <Plus className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            {!sidebarCollapsed && <span>New Chat</span>}
          </button>
        </div>

        {/* Independently Scrollable Sidebar Navigation */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain sidebar-scroll px-3 py-3">
          <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
            <button
              type="button"
              title={sidebarCollapsed ? "Public Homepage" : undefined}
              onClick={() => {
                setMobileDrawerOpen(false);
                onReturnHome();
              }}
              className={`group relative flex items-center ${
                sidebarCollapsed ? "justify-center px-2" : "px-3"
              } gap-3 py-2.5 rounded-xl transition-colors duration-150 motion-reduce:transition-none text-left text-white/65 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender`}
            >
              <Home className="relative z-10 w-[18px] h-[18px] shrink-0 text-white/55 group-hover:text-white/90 transition-colors" />
              {!sidebarCollapsed && (
                <span className="relative z-10 ws-btn-text truncate">
                  Public Homepage
                </span>
              )}
            </button>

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
                  className={`group relative flex items-center ${
                    sidebarCollapsed ? "justify-center px-2" : "px-3"
                  } gap-3 py-2.5 rounded-xl transition-colors duration-150 motion-reduce:transition-none text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender ${
                    isActive
                      ? "text-white font-semibold"
                      : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={{ duration: 0.2, ease: EASE_CINEMATIC }}
                      className="absolute inset-0 rounded-xl bg-white/[0.11] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    >
                      {!sidebarCollapsed && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-gradient-to-b from-[#A99AFF] via-[#795BFF] to-[#4D8DFF]"
                        />
                      )}
                    </motion.span>
                  )}
                  <Icon
                    className={`relative z-10 w-[18px] h-[18px] shrink-0 transition-colors ${
                      isActive
                        ? "text-soft-lavender"
                        : "text-white/55 group-hover:text-white/90"
                    }`}
                  />
                  {!sidebarCollapsed && (
                    <span className="relative z-10 ws-btn-text truncate">
                      {item.label}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Fixed Bottom Sidebar Footer & User Profile */}
        <div className="shrink-0 px-3 pt-2.5 pb-3.5 border-t border-white/10 bg-[#0B1020] flex flex-col gap-2.5">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              title={sidebarCollapsed ? "Privacy & Security" : undefined}
              onClick={() => {
                setMobileDrawerOpen(false);
                onOpenSecurity();
              }}
              className={`group flex items-center ${
                sidebarCollapsed ? "justify-center px-2" : "px-3"
              } gap-3 py-2 rounded-xl text-white/65 hover:bg-white/[0.06] hover:text-white transition-colors duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender`}
            >
              <ShieldCheck className="w-[18px] h-[18px] shrink-0 text-white/55 group-hover:text-white/90 transition-colors" />
              {!sidebarCollapsed && (
                <span className="ws-btn-text truncate">
                  Privacy &amp; Security
                </span>
              )}
            </button>
            <button
              type="button"
              title={sidebarCollapsed ? "Help & Support" : undefined}
              onClick={() => {
                setMobileDrawerOpen(false);
                setHelpOpen(true);
              }}
              className={`group flex items-center ${
                sidebarCollapsed ? "justify-center px-2" : "px-3"
              } gap-3 py-2 rounded-xl text-white/65 hover:bg-white/[0.06] hover:text-white transition-colors duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender`}
            >
              <HelpCircle className="w-[18px] h-[18px] shrink-0 text-white/55 group-hover:text-white/90 transition-colors" />
              {!sidebarCollapsed && (
                <span className="ws-btn-text truncate">Help &amp; Support</span>
              )}
            </button>
          </div>

          <button
            type="button"
            title={sidebarCollapsed ? `${user.name} · Settings` : "Open Settings"}
            onClick={() => {
              onSelectSection("settings");
              setMobileDrawerOpen(false);
            }}
            className={`flex items-center gap-2.5 rounded-xl bg-[#151B32]/90 border border-white/10 hover:border-white/20 hover:bg-[#19213D] transition-colors duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender ${
              sidebarCollapsed ? "justify-center p-1.5" : "p-2.5"
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#795BFF] to-[#4D8DFF] text-white flex items-center justify-center ws-label font-semibold shrink-0 ring-1 ring-white/20">
              {user.initials}
            </div>
            {!sidebarCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="ws-btn-text text-white truncate">
                  {user.name}
                </span>
                <span className="ws-meta text-white/55 truncate">
                  {isGuestSession ? "Guest session" : user.email}
                </span>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* Main Column (Independently Scrollable) */}
      <div
        ref={mainScrollRef}
        className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto overflow-x-hidden overscroll-y-contain"
      >
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 shrink-0 h-16 bg-white/94 backdrop-blur-md border-b border-outline px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl bg-surface-card text-on-surface border border-outline hover:bg-surface-hover transition-colors duration-150 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <BrandMark
              variant="emblem"
              surface="light"
              size="xs"
              className="lg:hidden"
            />
            <div className="flex items-center gap-2 min-w-0">
              <nav
                aria-label="Breadcrumb"
                className="hidden sm:flex items-center gap-1.5 text-on-surface-muted"
              >
                <button
                  type="button"
                  onClick={() => onSelectSection("overview")}
                  className="ws-label hover:text-on-surface transition-colors"
                >
                  Workspace
                </button>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </nav>
              <span className="ws-card-title text-primary truncate">
                {currentTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Desktop Global Search */}
            <div
              ref={searchBoxRef}
              className="relative hidden md:block w-64 lg:w-80"
            >
              <label className="relative flex items-center">
                <span className="sr-only">Global search</span>
                <Search
                  className="w-4 h-4 text-on-surface-muted absolute left-3.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search workspace (press /)"
                  aria-label="Search conversations, documents, summaries, and templates"
                  className="w-full h-10 rounded-xl bg-surface border border-outline pl-9 pr-8 ws-body-sm text-on-surface placeholder:text-on-surface-muted focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all duration-150"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 p-0.5 rounded text-on-surface-muted hover:text-primary"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </label>

              <AnimatePresence>
                {searchFocused && searchQuery.trim() && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-0 right-0 z-30"
                  >
                    {renderSearchDropdown()}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Mobile Search Toggle */}
            <button
              type="button"
              aria-label="Search workspace"
              aria-expanded={mobileSearchOpen}
              onClick={() => {
                setMobileSearchOpen((v) => !v);
                setNotifOpen(false);
                setProfileOpen(false);
                window.setTimeout(
                  () => mobileSearchInputRef.current?.focus(),
                  60
                );
              }}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl bg-surface-card text-on-surface-muted border border-outline hover:bg-surface-hover hover:text-on-surface transition-colors"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>

            {/* Notifications Center */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label={
                  unreadCount > 0
                    ? `Notifications (${unreadCount} unread)`
                    : "Notifications"
                }
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative inline-flex items-center justify-center w-10 h-10 rounded-xl bg-surface-card text-on-surface-muted border border-outline hover:bg-surface-hover hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-colors duration-150"
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-electric-violet to-electric-blue text-white ws-meta text-[11px] font-semibold flex items-center justify-center shadow-sm tabular-nums">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.15 }}
                    className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-16 sm:top-auto sm:mt-2 sm:w-96 bg-surface-card border border-outline rounded-2xl shadow-xl p-4 z-30 flex flex-col gap-3 max-h-[75vh]"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-outline">
                      <div className="flex items-center gap-2">
                        <span className="ws-card-title text-on-surface">
                          Notifications
                        </span>
                        {unreadCount > 0 && (
                          <span className="ws-meta text-brand-indigo tabular-nums">
                            · {unreadCount} new
                          </span>
                        )}
                      </div>
                      {notifications.length > 0 && (
                        <div className="flex items-center gap-2">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={onMarkAllNotificationsRead}
                              title="Mark all as read"
                              className="inline-flex items-center gap-1 font-label text-label-sm text-brand-indigo hover:underline"
                            >
                              <CheckCheck className="w-3.5 h-3.5" />
                              <span>Read all</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={onClearNotifications}
                            title="Clear all notifications"
                            className="inline-flex items-center gap-1 font-label text-label-sm text-on-surface-muted hover:text-error"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Clear</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {notifications.length === 0 ? (
                      <EmptyState
                        compact
                        icon={Bell}
                        title="No notifications yet"
                        description="Document indexing updates, generated summaries, and error alerts appear here in real time."
                      />
                    ) : (
                      <ul className="flex flex-col gap-1.5 overflow-y-auto pr-0.5">
                        {notifications.map((n) => (
                          <li key={n.id}>
                            <button
                              type="button"
                              onClick={() => {
                                if (!n.read) onMarkNotificationRead(n.id);
                                if (n.targetSection) {
                                  handleNavigateWithTarget(
                                    n.targetSection,
                                    n.targetId || undefined
                                  );
                                  setNotifOpen(false);
                                }
                              }}
                              className={`w-full text-left flex items-start gap-2.5 p-2.5 rounded-xl transition-colors ${
                                n.read
                                  ? "hover:bg-surface-hover/70"
                                  : "bg-primary-container/45 hover:bg-primary-container/70"
                              }`}
                            >
                              {n.type === "success" ? (
                                <CheckCircle2 className="w-[18px] h-[18px] text-success mt-0.5 shrink-0" />
                              ) : n.type === "error" ? (
                                <AlertCircle className="w-[18px] h-[18px] text-error mt-0.5 shrink-0" />
                              ) : (
                                <Sparkles className="w-[18px] h-[18px] text-brand-indigo mt-0.5 shrink-0" />
                              )}
                              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-title text-label-lg text-on-surface truncate">
                                    {n.title}
                                  </span>
                                  {!n.read && (
                                    <span
                                      aria-label="Unread"
                                      className="w-2 h-2 rounded-full bg-electric-violet shrink-0"
                                    />
                                  )}
                                </div>
                                {n.subtitle && (
                                  <span className="font-body text-label-md text-on-surface-muted line-clamp-2">
                                    {n.subtitle}
                                  </span>
                                )}
                                <span className="font-label text-label-sm text-on-surface-muted/80 tabular-nums">
                                  {n.createdAt}
                                </span>
                              </div>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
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
                className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-full bg-surface-card border border-outline hover:bg-surface-hover transition-colors duration-150"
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
                    className="absolute right-0 mt-2 w-60 bg-surface-card border border-outline rounded-xl shadow-xl p-1.5 z-30"
                  >
                    <div className="px-3 py-2 border-b border-outline mb-1">
                      <p className="font-label text-label-lg text-on-surface truncate">
                        {user.name}
                      </p>
                      <p className="font-label text-label-sm text-on-surface-muted truncate">
                        {isGuestSession
                          ? "Guest Session (Isolated)"
                          : user.email}
                      </p>
                    </div>
                    {isGuestSession ? (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          setAuthError(null);
                          setAuthModalOpen(true);
                        }}
                        className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-brand-indigo hover:bg-primary-container/60 transition-colors"
                      >
                        <LogIn className="w-[18px] h-[18px]" />
                        <span className="font-label text-label-md">
                          Sign in / Create account
                        </span>
                      </button>
                    ) : null}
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
                        onOpenSecurity();
                      }}
                      className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-on-surface hover:bg-surface-hover transition-colors"
                    >
                      <ShieldCheck className="w-[18px] h-[18px] text-on-surface-muted" />
                      <span className="font-body text-body-md">
                        Privacy &amp; Security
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
                        Help &amp; Support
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
                    {!isGuestSession && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onSignOut();
                        }}
                        className="w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-error hover:bg-error-container/60 transition-colors mt-1 border-t border-outline"
                      >
                        <LogOut className="w-[18px] h-[18px]" />
                        <span className="font-body text-body-md">Sign out</span>
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Expandable Mobile Global Search Bar */}
        <AnimatePresence>
          {mobileSearchOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="md:hidden sticky top-16 z-20 bg-surface-card border-b border-outline px-gutter-md py-3 shadow-md"
            >
              <div className="relative flex items-center">
                <Search
                  className="w-4 h-4 text-on-surface-muted absolute left-3 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search chats, documents, summaries..."
                  aria-label="Mobile workspace search"
                  className="w-full rounded-xl bg-surface border border-outline pl-9 pr-16 py-2 font-body text-body-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-10 p-1 text-on-surface-muted hover:text-primary"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close mobile search"
                  onClick={() => setMobileSearchOpen(false)}
                  className="absolute right-2 px-2 py-1 rounded-lg font-label text-label-sm text-brand-indigo"
                >
                  Done
                </button>
              </div>
              {searchQuery.trim() && renderSearchDropdown()}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Workspace Content */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <Suspense
            fallback={
              <div className="py-20 flex justify-center">
                <BrandedLoader label={`Loading ${currentTitle}...`} />
              </div>
            }
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeSection}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: EASE_CINEMATIC }}
                className="flex flex-col gap-6"
              >
                {activeSection !== "overview" && (
                  <header className="flex flex-col gap-1">
                    <h1 className="ws-page-title text-primary">
                      {currentSectionMeta.label}
                    </h1>
                    <p className="ws-description max-w-2xl">
                      {currentSectionMeta.subtitle}
                    </p>
                  </header>
                )}

                {activeSection === "overview" && (
                  <OverviewView
                    userName={user.name}
                    hydrating={hydrating}
                    insights={insights}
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
                    authFetch={authFetch}
                    onConsumePendingPrompt={() => setPendingChatPrompt(null)}
                    onSelectConversation={onSelectConversation}
                    onNewConversation={onNewConversation}
                    onDeleteConversation={onDeleteConversation}
                    onUpdateConversation={onUpdateConversation}
                    onStreamComplete={() => {
                      void onRefreshInsights();
                    }}
                  />
                )}

                {activeSection === "document-intelligence" && (
                  <DocumentIntelligenceView
                    documents={documents}
                    initialSelectedDocId={selectedDocId}
                    pendingQuery={pendingDocQuery}
                    integrationStatus={integrationStatus}
                    authFetch={authFetch}
                    onConsumePendingQuery={() => setPendingDocQuery(null)}
                    onAddDocument={(doc) => {
                      onAddDocument(doc);
                      if (!doc.storedInPgVector) {
                        onAddNotification({
                          id: `notif-${Date.now()}`,
                          title: `${doc.name} loaded`,
                          subtitle: `${doc.chunkCount} chunks ready for Q&A`,
                          type: "success",
                          targetSection: "document-intelligence",
                          targetId: doc.id,
                        });
                      }
                      onShowToast({
                        title: "Document indexed",
                        description: `${doc.name} is ready for grounded Q&A.`,
                        variant: "success",
                      });
                    }}
                    onUpdateDocument={(doc) => {
                      onUpdateDocument(doc);
                      onShowToast({
                        title: "Document reprocessed",
                        description: `${doc.name} (${doc.chunkCount} chunks)`,
                        variant: "success",
                      });
                    }}
                    onIndexingError={(docName, errorText) => {
                      onAddNotification({
                        id: `notif-err-${Date.now()}`,
                        title: `Indexing failed: ${docName}`,
                        subtitle: errorText,
                        type: "error",
                        targetSection: "document-intelligence",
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
                    authFetch={authFetch}
                    onConsumePendingText={() => setPendingSummaryText(null)}
                    onSaveSummary={(sum) => {
                      onSaveSummary(sum);
                      onShowToast({
                        title: "Summary saved",
                        description: sum.title,
                        variant: "success",
                      });
                    }}
                    onDeleteSummary={onDeleteSummary}
                  />
                )}

                {activeSection === "content-analysis" && (
                  <ContentAnalysisView
                    analyses={analyses}
                    initialSelectedAnalysisId={selectedAnalysisId}
                    pendingText={pendingAnalysisText}
                    authFetch={authFetch}
                    onConsumePendingText={() => setPendingAnalysisText(null)}
                    onSaveAnalysis={(rec) => {
                      onSaveAnalysis(rec);
                      onShowToast({
                        title: "Content analysis saved",
                        description: `${rec.sentimentLabel} · ${rec.themes.length} themes`,
                        variant: "success",
                      });
                    }}
                    onDeleteAnalysis={onDeleteAnalysis}
                  />
                )}

                {activeSection === "prompt-studio" && (
                  <PromptStudioView
                    templates={templates}
                    pendingPrompt={pendingStudioPrompt}
                    authFetch={authFetch}
                    onConsumePendingPrompt={() => setPendingStudioPrompt(null)}
                    onAddTemplate={(tpl) => {
                      onAddTemplate(tpl);
                      onShowToast({
                        title: "Prompt template saved",
                        description: tpl.name,
                        variant: "success",
                      });
                    }}
                    onDeleteTemplate={onDeleteTemplate}
                  />
                )}

                {activeSection === "conversation-history" && (
                  <ConversationHistoryView
                    conversations={conversations}
                    documents={documents}
                    summaries={summaries}
                    analyses={analyses}
                    onOpenItem={handleNavigateWithTarget}
                    onDeleteConversation={onDeleteConversation}
                    onDeleteSummary={onDeleteSummary}
                    onDeleteAnalysis={onDeleteAnalysis}
                  />
                )}

                {activeSection === "settings" && (
                  <SettingsView
                    user={user}
                    isGuestSession={isGuestSession}
                    integrationStatus={integrationStatus}
                    onUpdateUser={onUpdateUser}
                    onResetWorkspace={onResetWorkspace}
                    onOpenSecurity={onOpenSecurity}
                    onOpenAuth={() => {
                      setAuthError(null);
                      setAuthModalOpen(true);
                    }}
                    onSignOut={onSignOut}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </Suspense>
        </main>
      </div>

      {/* Accessible Toast Stack */}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto rounded-xl border border-outline bg-surface-card shadow-lg p-3.5 flex items-start gap-2.5"
            >
              {toast.variant === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-success mt-0.5 shrink-0" />
              ) : toast.variant === "error" ? (
                <AlertCircle className="w-4 h-4 text-error mt-0.5 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-brand-indigo mt-0.5 shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <p className="font-title text-label-lg text-primary truncate">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="font-body text-label-md text-on-surface-muted truncate">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => onDismissToast(toast.id)}
                className="p-0.5 rounded text-on-surface-muted hover:text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Sign In / Create Account Modal inside Workspace */}
      <AnimatePresence>
        {authModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-[#0B1020]/70 backdrop-blur-sm flex items-center justify-center p-gutter-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ws-auth-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setAuthModalOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: EASE_CINEMATIC }}
              className="bg-surface-card border border-outline rounded-2xl shadow-2xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <BrandMark variant="lockup" surface="light" size="md" />
                  <div>
                    <h2
                      id="ws-auth-title"
                      className="font-headline text-headline-md text-primary"
                    >
                      {authMode === "login" ? "Sign in" : "Create account"}
                    </h2>
                    <p className="font-body text-body-md text-on-surface-muted">
                      Sync workspace history under your account.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close sign in dialog"
                  onClick={() => setAuthModalOpen(false)}
                  className="p-1.5 rounded-lg text-on-surface-muted hover:bg-surface-hover"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface border border-outline">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-lg font-label text-label-md transition-colors ${
                    authMode === "login"
                      ? "bg-[#0B1020] text-white"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("register");
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-lg font-label text-label-md transition-colors ${
                    authMode === "register"
                      ? "bg-[#0B1020] text-white"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form
                onSubmit={handleInlineAuthSubmit}
                noValidate
                className="flex flex-col gap-3.5"
              >
                {authMode === "register" && (
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-on-surface">
                      Full name
                    </span>
                    <input
                      type="text"
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="rounded-xl bg-surface border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
                    />
                  </label>
                )}
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-on-surface">
                    Work email
                  </span>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="rounded-xl bg-surface border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-on-surface">
                    Password
                  </span>
                  <input
                    type="password"
                    required
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="••••••••"
                    className="rounded-xl bg-surface border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:border-brand-indigo focus:outline-none"
                  />
                </label>

                {authError && (
                  <p
                    role="alert"
                    className="px-3 py-2 rounded-xl bg-error-container text-on-error-container font-body text-body-md"
                  >
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg hover:brightness-105 disabled:opacity-60"
                >
                  {authSubmitting
                    ? "Authenticating..."
                    : authMode === "register"
                    ? "Create Account"
                    : "Sign In"}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Help & Support Modal */}
      <AnimatePresence>
        {helpOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-[#0B1020]/65 backdrop-blur-xs flex items-center justify-center p-4"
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
              className="bg-surface-card border border-outline rounded-2xl shadow-xl w-full max-w-lg p-6 flex flex-col gap-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <BrandMark variant="emblem" surface="light" size="md" />
                  <div>
                    <h2
                      id="help-modal-title"
                      className="ws-section-title text-primary"
                    >
                      Help &amp; Support
                    </h2>
                    <p className="ws-meta text-on-surface-muted">
                      Quick guide to Intelligence AI workspace modules
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close help dialog"
                  onClick={() => setHelpOpen(false)}
                  className="p-1.5 rounded-lg text-on-surface-muted hover:bg-surface-hover transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="divide-y divide-outline border border-outline rounded-xl overflow-hidden">
                {[
                  {
                    icon: MessageSquare,
                    title: "AI Chat",
                    desc: "Real-time streaming dialogue with persistent conversation history and optional file context.",
                  },
                  {
                    icon: FileText,
                    title: "Document Intelligence",
                    desc: "Upload PDFs or text files for semantic indexing and source-grounded Q&A with page citations.",
                  },
                  {
                    icon: Sparkles,
                    title: "AI Summarizer & Content Analysis",
                    desc: "Generate executive briefs, takeaways, action items, themes, and sentiment signals.",
                  },
                  {
                    icon: Terminal,
                    title: "Prompt Studio",
                    desc: "Build Zero-shot, Few-shot, and Structured templates with dynamic variables and side-by-side comparison.",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="flex items-start gap-3 p-3.5 bg-surface-card"
                    >
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-primary-container text-brand-indigo shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="ws-card-title text-primary">
                          {item.title}
                        </span>
                        <span className="ws-description">{item.desc}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setHelpOpen(false);
                    onOpenSecurity();
                  }}
                  className="ws-btn-text text-brand-indigo hover:underline"
                >
                  Privacy &amp; Security Trust Center
                </button>
                <button
                  type="button"
                  onClick={() => setHelpOpen(false)}
                  className="h-10 px-5 rounded-xl bg-primary text-on-primary ws-btn-text font-semibold hover:bg-navy transition-colors"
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
