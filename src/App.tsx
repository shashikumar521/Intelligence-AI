import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { CinematicHomepage, type AuthSessionPayload } from "./components/CinematicHomepage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { BrandedLoader } from "./components/MotionPrimitives";
import { getPathForRoute, parseLocationPath } from "./router";
import { DEFAULT_USER, SEED_PROMPT_TEMPLATES } from "./data/seedData";
import type {
  AnalysisRecord,
  AppRoute,
  Conversation,
  IntegrationStatus,
  NotificationItem,
  PromptTemplate,
  SummaryRecord,
  ThinkingDepth,
  ToastMessage,
  UserProfile,
  WorkspaceDocument,
  WorkspaceInsights,
  WorkspaceSection,
} from "./types";

const WorkspaceShell = lazy(() =>
  import("./components/WorkspaceShell").then((m) => ({
    default: m.WorkspaceShell,
  }))
);

const PrivacySecurityPage = lazy(() =>
  import("./components/PrivacySecurityPage").then((m) => ({
    default: m.PrivacySecurityPage,
  }))
);

const STORAGE_PREFIX = "intelligence_ai_workspace_v4";

interface PersistedWorkspaceCache {
  user: UserProfile;
  conversations: Conversation[];
  activeConversationId: string;
  documents: WorkspaceDocument[];
  summaries: SummaryRecord[];
  analyses: AnalysisRecord[];
  templates: PromptTemplate[];
}

function getCacheKey(email?: string): string {
  return `${STORAGE_PREFIX}:${(email || "guest").toLowerCase()}`;
}

function loadWorkspaceCache(email?: string): PersistedWorkspaceCache {
  try {
    const raw = localStorage.getItem(getCacheKey(email));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceCache>;
      return {
        user: parsed.user || DEFAULT_USER,
        conversations: Array.isArray(parsed.conversations)
          ? parsed.conversations
          : [],
        activeConversationId: parsed.activeConversationId || "",
        documents: Array.isArray(parsed.documents)
          ? parsed.documents.filter(
              (d) =>
                d &&
                (d.storedInPgVector ||
                  (typeof d.contentText === "string" && d.contentText.trim().length > 0))
            )
          : [],
        summaries: Array.isArray(parsed.summaries) ? parsed.summaries : [],
        analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
        templates:
          Array.isArray(parsed.templates) && parsed.templates.length > 0
            ? parsed.templates
            : SEED_PROMPT_TEMPLATES,
      };
    }
  } catch {
    // fallback to clean initial state
  }
  return {
    user: DEFAULT_USER,
    conversations: [],
    activeConversationId: "",
    documents: [],
    summaries: [],
    analyses: [],
    templates: SEED_PROMPT_TEMPLATES,
  };
}

function deriveInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || "AI").toUpperCase();
}

function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  if (sameDay) return `Today, ${timeStr}`;
  return `${d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  })}, ${timeStr}`;
}

function formatTimeOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function mergeTemplates(
  serverTemplates: PromptTemplate[]
): PromptTemplate[] {
  const map = new Map<string, PromptTemplate>();
  for (const tpl of serverTemplates) {
    map.set(tpl.id, { ...tpl, isCustom: true });
  }
  for (const seed of SEED_PROMPT_TEMPLATES) {
    if (!map.has(seed.id)) {
      map.set(seed.id, seed);
    }
  }
  return Array.from(map.values());
}

const SECTION_TITLE_MAP: Record<WorkspaceSection, string> = {
  overview: "Overview",
  "ai-chat": "AI Chat",
  "document-intelligence": "Document Intelligence",
  "ai-summarizer": "AI Summarizer",
  "content-analysis": "Content Analysis",
  "prompt-studio": "Prompt Studio",
  "conversation-history": "Conversation History",
  settings: "Settings",
};

export default function App() {
  const [initialUrl] = useState(() =>
    parseLocationPath(
      typeof window !== "undefined" ? window.location.pathname : "/"
    )
  );
  const [initialCache] = useState<PersistedWorkspaceCache>(() =>
    loadWorkspaceCache("guest")
  );

  const [route, setRoute] = useState<AppRoute>(initialUrl.route);
  const [section, setSection] = useState<WorkspaceSection>(initialUrl.section);
  const [user, setUser] = useState<UserProfile>(initialCache.user);
  const [isGuestSession, setIsGuestSession] = useState(true);

  // Auth bearer token held strictly in memory (restored across refreshes via HttpOnly session cookie)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const sessionBootstrapPromiseRef = useRef<Promise<string | null> | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>(
    initialCache.conversations
  );
  const [activeConversationId, setActiveConversationId] = useState<string>(
    initialCache.activeConversationId
  );
  const [documents, setDocuments] = useState<WorkspaceDocument[]>(
    initialCache.documents
  );
  const [summaries, setSummaries] = useState<SummaryRecord[]>(
    initialCache.summaries
  );
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>(
    initialCache.analyses
  );
  const [templates, setTemplates] = useState<PromptTemplate[]>(
    initialCache.templates
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [insights, setInsights] = useState<WorkspaceInsights>({
    totalConversations: 0,
    totalMessages: 0,
    totalDocuments: 0,
    totalChunks: 0,
    totalSummaries: 0,
    analysesCount: 0,
  });
  const [integrationStatus, setIntegrationStatus] =
    useState<IntegrationStatus | null>(null);
  const [hydrating, setHydrating] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((toast: Omit<ToastMessage, "id">) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Update dynamic document.title and robots meta tag per route
  useEffect(() => {
    const robotsMeta = document.querySelector('meta[name="robots"]');
    if (route === "home") {
      document.title = "Intelligence AI — One Platform. Limitless Intelligence.";
      if (robotsMeta) robotsMeta.setAttribute("content", "index, follow");
    } else if (route === "privacy-security") {
      document.title = "Privacy, Security & Trust Center — Intelligence AI";
      if (robotsMeta) robotsMeta.setAttribute("content", "index, follow");
    } else {
      const label = SECTION_TITLE_MAP[section] || "Workspace";
      document.title = `${label} — Intelligence AI`;
      if (robotsMeta) robotsMeta.setAttribute("content", "noindex, nofollow");
    }
  }, [route, section]);

  // Sync browser back/forward navigation with URL paths
  useEffect(() => {
    const onPopState = () => {
      const next = parseLocationPath(window.location.pathname);
      setRoute(next.route);
      setSection(next.section);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const applySessionPayload = useCallback(
    (data: {
      token: string;
      user: {
        id: string;
        email: string;
        name: string;
        isGuest: boolean;
        defaultModule?: string;
        defaultThinking?: string;
      };
    }) => {
      authTokenRef.current = data.token;
      setAuthToken(data.token);
      setIsGuestSession(data.user.isGuest);
      setUser((prev) => ({
        ...prev,
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        initials: deriveInitials(data.user.name),
        isGuest: data.user.isGuest,
        defaultModule:
          (data.user.defaultModule as WorkspaceSection) || prev.defaultModule,
        defaultThinking:
          (data.user.defaultThinking as ThinkingDepth) || prev.defaultThinking,
      }));
      return data.token;
    },
    []
  );

  // Restore existing HttpOnly cookie session first, or create an isolated guest session
  const ensureAuthToken = useCallback(
    async (allowGuestFallback = true): Promise<string | null> => {
      if (authTokenRef.current) return authTokenRef.current;
      if (sessionBootstrapPromiseRef.current) {
        return sessionBootstrapPromiseRef.current;
      }

      const promise = (async () => {
        try {
          const sessionRes = await fetch("/api/auth/session", {
            credentials: "include",
          });
          if (sessionRes.ok) {
            const sessionData = (await sessionRes.json()) as {
              authenticated?: boolean;
              token?: string;
              user?: {
                id: string;
                email: string;
                name: string;
                isGuest: boolean;
                defaultModule?: string;
                defaultThinking?: string;
              };
            };
            if (
              sessionData.authenticated &&
              sessionData.token &&
              sessionData.user
            ) {
              return applySessionPayload({
                token: sessionData.token,
                user: sessionData.user,
              });
            }
          }

          if (!allowGuestFallback) return null;

          const res = await fetch("/api/auth/guest", {
            method: "POST",
            credentials: "include",
            headers: { "X-Requested-With": "XMLHttpRequest" },
          });
          if (!res.ok) return null;
          const data = (await res.json()) as AuthSessionPayload;
          return applySessionPayload(data);
        } catch {
          return null;
        } finally {
          sessionBootstrapPromiseRef.current = null;
        }
      })();

      sessionBootstrapPromiseRef.current = promise;
      return promise;
    },
    [applySessionPayload]
  );

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const token = await ensureAuthToken(true);
      const headers = new Headers(init.headers);
      headers.set("X-Requested-With", "XMLHttpRequest");
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      const response = await fetch(input, {
        ...init,
        headers,
        credentials: "include",
      });
      if (response.status === 401 && authTokenRef.current) {
        authTokenRef.current = null;
        setAuthToken(null);
      }
      return response;
    },
    [ensureAuthToken]
  );

  // Fetch public integration status and restore existing session cookie on mount
  useEffect(() => {
    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((status: IntegrationStatus | null) => {
        if (status) setIntegrationStatus(status);
      })
      .catch(() => {});

    void ensureAuthToken(route === "workspace");
  }, []);

  // Automatically create guest session when entering workspace unauthenticated
  useEffect(() => {
    if (route === "workspace" && !authTokenRef.current) {
      void ensureAuthToken(true);
    }
  }, [route, ensureAuthToken]);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await authFetch("/api/notifications");
      if (res.ok) {
        const data = (await res.json()) as {
          notifications?: NotificationItem[];
        };
        if (data.notifications) {
          setNotifications(
            data.notifications.map((n) => ({
              ...n,
              createdAt: formatDateLabel(n.createdAt),
            }))
          );
        }
      }
    } catch {
      // ignore
    }
  }, [authFetch]);

  const hydrateWorkspaceFromServer = useCallback(async (token: string) => {
    setHydrating(true);
    const headers = {
      Authorization: `Bearer ${token}`,
      "X-Requested-With": "XMLHttpRequest",
    };

    try {
      const [
        docsRes,
        convsRes,
        sumsRes,
        analysesRes,
        promptsRes,
        notifsRes,
        insightsRes,
      ] = await Promise.all([
        fetch("/api/documents", { headers, credentials: "include" }).catch(
          () => null
        ),
        fetch("/api/conversations", { headers, credentials: "include" }).catch(
          () => null
        ),
        fetch("/api/summaries", { headers, credentials: "include" }).catch(
          () => null
        ),
        fetch("/api/analyses", { headers, credentials: "include" }).catch(
          () => null
        ),
        fetch("/api/prompts", { headers, credentials: "include" }).catch(
          () => null
        ),
        fetch("/api/notifications", { headers, credentials: "include" }).catch(
          () => null
        ),
        fetch("/api/insights", { headers, credentials: "include" }).catch(
          () => null
        ),
      ]);

      if (docsRes?.ok) {
        const docsData = (await docsRes.json().catch(() => null)) as {
          documents?: Array<{
            id: string;
            name: string;
            sizeLabel: string;
            mimeType: string;
            fileType?: string;
            pageCount?: number | null;
            blobPathname?: string | null;
            chunkCount: number;
            previewExcerpt: string;
            uploadedAt: string;
          }>;
        } | null;
        if (docsData?.documents) {
          setDocuments(
            docsData.documents.map((d) => ({
              id: d.id,
              name: d.name,
              sizeLabel: d.sizeLabel,
              chunkCount: d.chunkCount,
              status: "Indexed",
              uploadedAt: formatDateLabel(d.uploadedAt),
              mimeType: d.mimeType,
              fileType: d.fileType,
              pageCount: d.pageCount ?? null,
              blobPathname: d.blobPathname || undefined,
              storedInPgVector: true,
              previewExcerpt: d.previewExcerpt,
            }))
          );
        }
      }

      if (convsRes?.ok) {
        const convsData = (await convsRes.json().catch(() => null)) as {
          conversations?: Array<{
            id: string;
            title: string;
            systemInstruction: string | null;
            updatedAt: string;
            messages: Array<{
              id: string;
              role: "user" | "model";
              text: string;
              createdAt: string;
            }>;
          }>;
        } | null;
        if (convsData?.conversations) {
          const mapped: Conversation[] = convsData.conversations.map((c) => ({
            id: c.id,
            title: c.title,
            systemInstruction: c.systemInstruction || undefined,
            updatedAt: formatDateLabel(c.updatedAt),
            messages: c.messages.map((m) => ({
              id: m.id,
              role: m.role,
              text: m.text,
              timestamp: formatTimeOnly(m.createdAt),
            })),
          }));
          setConversations(mapped);
          setActiveConversationId((prev) =>
            mapped.some((c) => c.id === prev) ? prev : mapped[0]?.id || ""
          );
        }
      }

      if (sumsRes?.ok) {
        const sumsData = (await sumsRes.json().catch(() => null)) as {
          summaries?: Array<{
            id: string;
            title: string;
            sourcePreview: string;
            executiveSummary: string;
            keyTakeaways: string[];
            actionItems: string[];
            originalWordCount: number;
            summaryWordCount: number;
            lengthMode: "concise" | "balanced" | "comprehensive";
            createdAt: string;
          }>;
        } | null;
        if (sumsData?.summaries) {
          setSummaries(
            sumsData.summaries.map((s) => ({
              ...s,
              createdAt: formatDateLabel(s.createdAt),
            }))
          );
        }
      }

      if (analysesRes?.ok) {
        const anaData = (await analysesRes.json().catch(() => null)) as {
          analyses?: AnalysisRecord[];
        } | null;
        if (anaData?.analyses) {
          setAnalyses(
            anaData.analyses.map((a) => ({
              ...a,
              createdAt: formatDateLabel(a.createdAt),
            }))
          );
        }
      }

      if (promptsRes?.ok) {
        const pData = (await promptsRes.json().catch(() => null)) as {
          templates?: PromptTemplate[];
        } | null;
        if (pData?.templates) {
          setTemplates(mergeTemplates(pData.templates));
        }
      }

      if (notifsRes?.ok) {
        const notifsData = (await notifsRes.json().catch(() => null)) as {
          notifications?: NotificationItem[];
        } | null;
        if (notifsData?.notifications) {
          setNotifications(
            notifsData.notifications.map((n) => ({
              ...n,
              createdAt: formatDateLabel(n.createdAt),
            }))
          );
        }
      }

      if (insightsRes?.ok) {
        const insData = (await insightsRes.json().catch(() => null)) as {
          insights?: WorkspaceInsights;
        } | null;
        if (insData?.insights) {
          setInsights(insData.insights);
        }
      }
    } finally {
      setHydrating(false);
    }
  }, []);

  useEffect(() => {
    if (authToken) {
      void hydrateWorkspaceFromServer(authToken);
    }
  }, [authToken, hydrateWorkspaceFromServer]);

  const refreshInsights = useCallback(async () => {
    try {
      const res = await authFetch("/api/insights");
      if (res.ok) {
        const data = (await res.json()) as {
          insights?: WorkspaceInsights;
        };
        if (data.insights) {
          setInsights(data.insights);
        }
      }
    } catch {
      // ignore refresh failure
    }
  }, [authFetch]);

  // Persist non-sensitive UI cache (never auth tokens)
  useEffect(() => {
    try {
      const key = getCacheKey(isGuestSession ? "guest" : user.email);
      const payload: PersistedWorkspaceCache = {
        user,
        conversations,
        activeConversationId,
        documents,
        summaries,
        analyses,
        templates,
      };
      localStorage.setItem(key, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    user,
    isGuestSession,
    conversations,
    activeConversationId,
    documents,
    summaries,
    analyses,
    templates,
  ]);

  const navigate = (
    nextRoute: AppRoute,
    nextSection: WorkspaceSection = "overview"
  ) => {
    const targetPath = getPathForRoute(nextRoute, nextSection);
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, "", targetPath);
    }
    setRoute(nextRoute);
    setSection(nextSection);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleEnterWorkspace = (targetSection?: WorkspaceSection) => {
    navigate("workspace", targetSection || user.defaultModule || "overview");
  };

  const handleAuthSuccess = (auth: AuthSessionPayload) => {
    applySessionPayload(auth);
    showToast({
      title: `Signed in as ${auth.user.name}`,
      description: "Your account-isolated workspace is ready.",
      variant: "success",
    });
    navigate("workspace", "overview");
  };

  const handleSignOut = async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });
    } catch {
      // ignore logout network error
    }
    authTokenRef.current = null;
    setAuthToken(null);
    setIsGuestSession(true);
    setUser(DEFAULT_USER);
    setConversations([]);
    setActiveConversationId("");
    setDocuments([]);
    setSummaries([]);
    setAnalyses([]);
    setTemplates(SEED_PROMPT_TEMPLATES);
    setNotifications([]);
    setInsights({
      totalConversations: 0,
      totalMessages: 0,
      totalDocuments: 0,
      totalChunks: 0,
      totalSummaries: 0,
      analysesCount: 0,
    });
    showToast({
      title: "Signed out",
      description: "Session cleared safely.",
      variant: "info",
    });
    navigate("home", "overview");
  };

  const handleUpdateUser = async (next: UserProfile) => {
    setUser(next);
    if (authTokenRef.current) {
      try {
        const res = await authFetch("/api/auth/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: next.name,
            defaultModule: next.defaultModule,
            defaultThinking: next.defaultThinking,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as AuthSessionPayload;
          authTokenRef.current = data.token;
          setAuthToken(data.token);
        }
      } catch {
        // non-blocking
      }
    }
  };

  const handleNewConversation = (): Conversation => {
    const newConv: Conversation = {
      id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: "New Conversation",
      updatedAt: `Today, ${new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })}`,
      messages: [],
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveConversationId(newConv.id);
    return newConv;
  };

  const handleDeleteConversation = (id: string) => {
    authFetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
      .then(() => refreshInsights())
      .catch(() => {});

    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      if (activeConversationId === id) {
        setActiveConversationId(filtered[0]?.id || "");
      }
      return filtered;
    });
  };

  const handleUpdateConversation = (updated: Conversation) => {
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((c) => (c.id === updated.id ? updated : c));
    });
  };

  const handleDeleteSummary = (id: string) => {
    authFetch(`/api/summaries/${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
      .then(() => refreshInsights())
      .catch(() => {});
    setSummaries((prev) => prev.filter((s) => s.id !== id));
  };

  const handleDeleteAnalysis = (id: string) => {
    authFetch(`/api/analyses/${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
      .then(() => refreshInsights())
      .catch(() => {});
    setAnalyses((prev) => prev.filter((a) => a.id !== id));
  };

  const handleAddTemplate = async (tpl: PromptTemplate) => {
    setTemplates((prev) => {
      const filtered = prev.filter((t) => t.id !== tpl.id);
      return [{ ...tpl, isCustom: true }, ...filtered];
    });

    try {
      const res = await authFetch("/api/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tpl),
      });
      if (res.ok) {
        const data = (await res.json()) as { template?: PromptTemplate };
        if (data.template) {
          setTemplates((prev) => {
            const filtered = prev.filter(
              (t) => t.id !== tpl.id && t.id !== data.template!.id
            );
            return [{ ...data.template!, isCustom: true }, ...filtered];
          });
        }
      }
    } catch {
      // keep locally cached if offline
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setTemplates((prev) => prev.filter((t) => t.id !== id));
    try {
      await authFetch(`/api/prompts/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } catch {
      // non-blocking
    }
  };

  const handleAddNotification = useCallback(
    async (
      notif: Omit<NotificationItem, "read" | "createdAt"> & {
        read?: boolean;
        createdAt?: string;
      }
    ) => {
      const optimistic: NotificationItem = {
        ...notif,
        read: notif.read ?? false,
        createdAt: notif.createdAt || "Just now",
      };
      setNotifications((prev) => [optimistic, ...prev]);

      try {
        await authFetch("/api/notifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(optimistic),
        });
      } catch {
        // non-blocking
      }
    },
    [authFetch]
  );

  const handleMarkNotificationRead = useCallback(
    async (id: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      try {
        await authFetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
          method: "PATCH",
        });
      } catch {
        // non-blocking
      }
    },
    [authFetch]
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await authFetch("/api/notifications/read-all", { method: "POST" });
    } catch {
      // non-blocking
    }
  }, [authFetch]);

  const handleClearNotifications = useCallback(async () => {
    setNotifications([]);
    try {
      await authFetch("/api/notifications", { method: "DELETE" });
    } catch {
      // non-blocking
    }
  }, [authFetch]);

  const handleClearWorkspaceCache = () => {
    localStorage.removeItem(getCacheKey("guest"));
    if (user.email) {
      localStorage.removeItem(getCacheKey(user.email));
    }
    setConversations([]);
    setActiveConversationId("");
    setDocuments([]);
    setSummaries([]);
    setAnalyses([]);
    setTemplates(SEED_PROMPT_TEMPLATES);
    showToast({
      title: "Local workspace cache cleared",
      description: "Browser cache reset and re-synced with server.",
      variant: "info",
    });
    if (authTokenRef.current) {
      void hydrateWorkspaceFromServer(authTokenRef.current);
    }
  };

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#0B1020] flex items-center justify-center p-6">
              <BrandedLoader surface="dark" label="Loading Intelligence AI..." />
            </div>
          }
        >
          {route === "home" ? (
            <CinematicHomepage
              user={user}
              isAuthenticatedUser={!isGuestSession && Boolean(authToken)}
              onEnterWorkspace={handleEnterWorkspace}
              onOpenSecurity={() => navigate("privacy-security")}
              onAuthSuccess={handleAuthSuccess}
            />
          ) : route === "privacy-security" ? (
            <PrivacySecurityPage
              integrationStatus={integrationStatus}
              onReturnHome={() => navigate("home")}
              onEnterWorkspace={(targetSec) =>
                navigate("workspace", targetSec || "overview")
              }
            />
          ) : (
            <WorkspaceShell
              activeSection={section}
              integrationStatus={integrationStatus}
              hydrating={hydrating}
              authFetch={authFetch}
              isGuestSession={isGuestSession}
              insights={insights}
              toasts={toasts}
              onDismissToast={dismissToast}
              onShowToast={showToast}
              onRefreshInsights={refreshInsights}
              onRefreshNotifications={refreshNotifications}
              onSelectSection={(nextSec) => navigate("workspace", nextSec)}
              onReturnHome={() => navigate("home", "overview")}
              onOpenSecurity={() => navigate("privacy-security")}
              onSignOut={() => void handleSignOut()}
              onAuthSuccess={handleAuthSuccess}
              user={user}
              onUpdateUser={(next) => void handleUpdateUser(next)}
              conversations={conversations}
              activeConversationId={activeConversationId}
              onSelectConversation={setActiveConversationId}
              onNewConversation={handleNewConversation}
              onDeleteConversation={handleDeleteConversation}
              onUpdateConversation={handleUpdateConversation}
              documents={documents}
              onAddDocument={(doc) => {
                setDocuments((prev) => [doc, ...prev]);
                void refreshInsights();
                void refreshNotifications();
              }}
              onUpdateDocument={(updatedDoc) => {
                setDocuments((prev) =>
                  prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
                );
                void refreshInsights();
              }}
              onRemoveDocument={(id) => {
                setDocuments((prev) => prev.filter((d) => d.id !== id));
                void refreshInsights();
              }}
              summaries={summaries}
              onSaveSummary={(sum) => {
                setSummaries((prev) => [sum, ...prev]);
                void refreshInsights();
                void refreshNotifications();
              }}
              onDeleteSummary={handleDeleteSummary}
              analyses={analyses}
              onSaveAnalysis={(rec) => {
                setAnalyses((prev) => [rec, ...prev]);
                void refreshInsights();
                void refreshNotifications();
              }}
              onDeleteAnalysis={handleDeleteAnalysis}
              templates={templates}
              onAddTemplate={(tpl) => void handleAddTemplate(tpl)}
              onDeleteTemplate={(id) => void handleDeleteTemplate(id)}
              notifications={notifications}
              onAddNotification={handleAddNotification}
              onMarkNotificationRead={handleMarkNotificationRead}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              onClearNotifications={handleClearNotifications}
              onResetWorkspace={handleClearWorkspaceCache}
            />
          )}
        </Suspense>
      </MotionConfig>
    </ErrorBoundary>
  );
}
