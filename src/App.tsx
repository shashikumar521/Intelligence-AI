import { useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { CinematicHomepage } from "./components/CinematicHomepage";
import { WorkspaceShell } from "./components/WorkspaceShell";
import { getPathForRoute, parseLocationPath } from "./router";
import {
  DEFAULT_USER,
  SEED_CONVERSATIONS,
  SEED_DOCUMENTS,
  SEED_NOTIFICATIONS,
  SEED_PROMPT_TEMPLATES,
  SEED_SUMMARIES,
} from "./data/seedData";
import type {
  AppRoute,
  Conversation,
  IntegrationStatus,
  NotificationItem,
  PromptTemplate,
  SummaryRecord,
  UserProfile,
  WorkspaceDocument,
  WorkspaceSection,
} from "./types";

const STORAGE_KEY = "intelligence_ai_workspace_v2";

interface PersistedWorkspace {
  user: UserProfile;
  conversations: Conversation[];
  activeConversationId: string;
  documents: WorkspaceDocument[];
  summaries: SummaryRecord[];
  templates: PromptTemplate[];
}

function loadPersistedWorkspace(): PersistedWorkspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      return {
        user: parsed.user || DEFAULT_USER,
        conversations:
          parsed.conversations && parsed.conversations.length > 0
            ? parsed.conversations
            : SEED_CONVERSATIONS,
        activeConversationId:
          parsed.activeConversationId || SEED_CONVERSATIONS[0].id,
        documents:
          parsed.documents && parsed.documents.length > 0
            ? parsed.documents
            : SEED_DOCUMENTS,
        summaries:
          parsed.summaries && parsed.summaries.length > 0
            ? parsed.summaries
            : SEED_SUMMARIES,
        templates:
          parsed.templates && parsed.templates.length > 0
            ? parsed.templates
            : SEED_PROMPT_TEMPLATES,
      };
    }
  } catch {
    // fallback to defaults
  }
  return {
    user: DEFAULT_USER,
    conversations: SEED_CONVERSATIONS,
    activeConversationId: SEED_CONVERSATIONS[0].id,
    documents: SEED_DOCUMENTS,
    summaries: SEED_SUMMARIES,
    templates: SEED_PROMPT_TEMPLATES,
  };
}

export default function App() {
  const [initialUrl] = useState(() =>
    parseLocationPath(
      typeof window !== "undefined" ? window.location.pathname : "/"
    )
  );
  const [initialData] = useState<PersistedWorkspace>(() =>
    loadPersistedWorkspace()
  );

  const [route, setRoute] = useState<AppRoute>(initialUrl.route);
  const [section, setSection] = useState<WorkspaceSection>(initialUrl.section);
  const [user, setUser] = useState<UserProfile>(initialData.user);
  const [conversations, setConversations] = useState<Conversation[]>(
    initialData.conversations
  );
  const [activeConversationId, setActiveConversationId] = useState<string>(
    initialData.activeConversationId
  );
  const [documents, setDocuments] = useState<WorkspaceDocument[]>(
    initialData.documents
  );
  const [summaries, setSummaries] = useState<SummaryRecord[]>(
    initialData.summaries
  );
  const [templates, setTemplates] = useState<PromptTemplate[]>(
    initialData.templates
  );
  const [notifications, setNotifications] =
    useState<NotificationItem[]>(SEED_NOTIFICATIONS);
  const [integrationStatus, setIntegrationStatus] =
    useState<IntegrationStatus | null>(null);
  const [hydrating, setHydrating] = useState(true);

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

  // Fetch integration status & hydrate persisted Neon PostgreSQL records
  useEffect(() => {
    const formatDateLabel = (iso: string) => {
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
    };

    const formatTimeOnly = (iso: string) => {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    };

    let cancelled = false;

    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then(async (status: IntegrationStatus | null) => {
        if (cancelled || !status) return;
        setIntegrationStatus(status);

        if (!status.database.configured) return;

        const [docsRes, convsRes] = await Promise.all([
          fetch("/api/documents").catch(() => null),
          fetch("/api/conversations").catch(() => null),
        ]);

        if (cancelled) return;

        if (docsRes && docsRes.ok) {
          const docsData = (await docsRes.json().catch(() => null)) as {
            documents?: Array<{
              id: string;
              name: string;
              sizeLabel: string;
              mimeType: string;
              chunkCount: number;
              previewExcerpt: string;
              uploadedAt: string;
            }>;
          } | null;

          if (docsData?.documents) {
            const dbDocs: WorkspaceDocument[] = docsData.documents.map((d) => ({
              id: d.id,
              name: d.name,
              sizeLabel: d.sizeLabel,
              chunkCount: d.chunkCount,
              status: "Indexed",
              uploadedAt: formatDateLabel(d.uploadedAt),
              mimeType: d.mimeType,
              storedInPgVector: true,
              previewExcerpt: d.previewExcerpt,
            }));

            setDocuments((prev) => {
              const dbIds = new Set(dbDocs.map((d) => d.id));
              const nonDbDocs = prev.filter(
                (d) => !d.storedInPgVector && !dbIds.has(d.id)
              );
              return [...dbDocs, ...nonDbDocs];
            });
          }
        }

        if (convsRes && convsRes.ok) {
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

          if (convsData?.conversations && convsData.conversations.length > 0) {
            const dbConvs: Conversation[] = convsData.conversations.map(
              (c) => ({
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
              })
            );

            setConversations((prev) => {
              const dbIds = new Set(dbConvs.map((c) => c.id));
              const localOnly = prev.filter((c) => !dbIds.has(c.id));
              return [...dbConvs, ...localOnly];
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHydrating(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      const payload: PersistedWorkspace = {
        user,
        conversations,
        activeConversationId,
        documents,
        summaries,
        templates,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [user, conversations, activeConversationId, documents, summaries, templates]);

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
    navigate("workspace", targetSection || "overview");
  };

  const handleSignIn = (email: string) => {
    const localPart = email.split("@")[0] || "avery.chen";
    const words = localPart
      .split(/[._-]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
    const displayName = words.length > 0 ? words.join(" ") : user.name;
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : displayName.slice(0, 2).toUpperCase();

    setUser((prev) => ({
      ...prev,
      name: displayName,
      email,
      initials,
    }));
  };

  const handleNewConversation = () => {
    const newConv: Conversation = {
      id: `conv-${Date.now()}`,
      title: "New Conversation",
      updatedAt: `Today, ${new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })}`,
      messages: [],
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveConversationId(newConv.id);
  };

  const handleDeleteConversation = (id: string) => {
    fetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => {});

    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      if (filtered.length === 0) return SEED_CONVERSATIONS;
      if (activeConversationId === id) {
        setActiveConversationId(filtered[0].id);
      }
      return filtered;
    });
  };

  const handleUpdateConversation = (updated: Conversation) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c))
    );
  };

  const handleResetWorkspace = () => {
    localStorage.removeItem(STORAGE_KEY);
    setUser(DEFAULT_USER);
    setConversations(SEED_CONVERSATIONS);
    setActiveConversationId(SEED_CONVERSATIONS[0].id);
    setDocuments(SEED_DOCUMENTS);
    setSummaries(SEED_SUMMARIES);
    setTemplates(SEED_PROMPT_TEMPLATES);
    setNotifications(SEED_NOTIFICATIONS);
    navigate("workspace", "overview");
  };

  return (
    <MotionConfig reducedMotion="user">
      {route === "home" ? (
        <CinematicHomepage
          user={user}
          onEnterWorkspace={handleEnterWorkspace}
          onSignIn={handleSignIn}
        />
      ) : (
        <WorkspaceShell
          activeSection={section}
          integrationStatus={integrationStatus}
          hydrating={hydrating}
          onSelectSection={(nextSec) => navigate("workspace", nextSec)}
          onReturnHome={() => navigate("home", "overview")}
          user={user}
          onUpdateUser={setUser}
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={setActiveConversationId}
          onNewConversation={handleNewConversation}
          onDeleteConversation={handleDeleteConversation}
          onUpdateConversation={handleUpdateConversation}
          documents={documents}
          onAddDocument={(doc) => setDocuments((prev) => [doc, ...prev])}
          onRemoveDocument={(id) =>
            setDocuments((prev) => prev.filter((d) => d.id !== id))
          }
          summaries={summaries}
          onSaveSummary={(sum) => setSummaries((prev) => [sum, ...prev])}
          templates={templates}
          onAddTemplate={(tpl) => setTemplates((prev) => [tpl, ...prev])}
          notifications={notifications}
          onAddNotification={(n) => setNotifications((prev) => [n, ...prev])}
          onResetWorkspace={handleResetWorkspace}
        />
      )}
    </MotionConfig>
  );
}
