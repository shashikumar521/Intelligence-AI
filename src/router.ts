import type { AppRoute, WorkspaceSection } from "./types";

const SECTION_TO_PATH: Record<WorkspaceSection, string> = {
  overview: "/app",
  "ai-chat": "/app/chat",
  "document-intelligence": "/app/documents",
  "ai-summarizer": "/app/summarizer",
  "content-analysis": "/app/analysis",
  "prompt-studio": "/app/prompts",
  "conversation-history": "/app/history",
  settings: "/app/settings",
};

const PATH_TO_SECTION: Record<string, WorkspaceSection> = {
  "/app": "overview",
  "/app/": "overview",
  "/app/chat": "ai-chat",
  "/app/documents": "document-intelligence",
  "/app/summarizer": "ai-summarizer",
  "/app/analysis": "content-analysis",
  "/app/prompts": "prompt-studio",
  "/app/history": "conversation-history",
  "/app/settings": "settings",
};

export function parseLocationPath(pathname: string): {
  route: AppRoute;
  section: WorkspaceSection;
} {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;

  if (
    normalized === "/security" ||
    normalized === "/privacy" ||
    normalized === "/trust"
  ) {
    return { route: "privacy-security", section: "overview" };
  }

  if (normalized in PATH_TO_SECTION) {
    return { route: "workspace", section: PATH_TO_SECTION[normalized] };
  }
  if (normalized.startsWith("/app")) {
    return { route: "workspace", section: "overview" };
  }
  return { route: "home", section: "overview" };
}

export function getPathForRoute(
  route: AppRoute,
  section: WorkspaceSection = "overview"
): string {
  if (route === "privacy-security") return "/security";
  if (route === "home") return "/";
  return SECTION_TO_PATH[section] || "/app";
}
