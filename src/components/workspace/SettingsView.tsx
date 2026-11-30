import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  LogIn,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import type {
  IntegrationStatus,
  ThinkingDepth,
  UserProfile,
  WorkspaceSection,
} from "../../types";

interface SettingsViewProps {
  user: UserProfile;
  isGuestSession: boolean;
  integrationStatus: IntegrationStatus | null;
  onUpdateUser: (next: UserProfile) => void;
  onResetWorkspace: () => void;
  onOpenSecurity: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  isGuestSession,
  integrationStatus,
  onUpdateUser,
  onResetWorkspace,
  onOpenSecurity,
  onOpenAuth,
  onSignOut,
}) => {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [defaultModule, setDefaultModule] = useState<WorkspaceSection>(
    user.defaultModule
  );
  const [defaultThinking, setDefaultThinking] = useState<ThinkingDepth>(
    user.defaultThinking
  );
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setName(user.name);
    setEmail(user.email);
    setDefaultModule(user.defaultModule);
    setDefaultThinking(user.defaultThinking);
  }, [user.name, user.email, user.defaultModule, user.defaultThinking]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg("Enter a valid work email address.");
      setSavedMsg(null);
      return;
    }
    setErrorMsg(null);
    const trimmedName = name.trim() || "Workspace Member";
    const parts = trimmedName.split(/\s+/);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
        : trimmedName.slice(0, 2).toUpperCase();

    onUpdateUser({
      name: trimmedName,
      email: trimmedEmail,
      initials,
      defaultModule,
      defaultThinking,
    });
    setSavedMsg("Workspace preferences saved.");
    setTimeout(() => setSavedMsg(null), 2400);
  };

  const integrationRows = integrationStatus
    ? [
        {
          name: "Groq LLM Text Generation",
          detail: `Model: ${integrationStatus.groq.model}`,
          envHint: "GROQ_API_KEY, GROQ_MODEL",
          configured: integrationStatus.groq.configured,
        },
        {
          name: "Cloudflare Embedding Generation",
          detail: `Model: ${integrationStatus.cloudflareEmbeddings.model} (${integrationStatus.cloudflareEmbeddings.dimensions} dims)`,
          envHint:
            "CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, CLOUDFLARE_EMBEDDING_MODEL",
          configured: integrationStatus.cloudflareEmbeddings.configured,
        },
        {
          name: "Neon PostgreSQL + pgvector",
          detail: integrationStatus.database.engine,
          envHint: "DATABASE_URL",
          configured: integrationStatus.database.configured,
        },
        {
          name: "Private Vercel Blob Storage (Optional)",
          detail: integrationStatus.blobStorage.provider,
          envHint: "BLOB_READ_WRITE_TOKEN",
          configured: integrationStatus.blobStorage.configured,
        },
      ]
    : [];

  return (
    <div className="max-w-3xl flex flex-col gap-gutter-lg">
      {/* Account Session Card */}
      <section className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#795BFF] to-[#4D8DFF] text-white flex items-center justify-center font-label text-title-md shrink-0">
            {user.initials}
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-headline text-title-lg text-primary truncate">
                {user.name}
              </h2>
              <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-primary-container text-brand-indigo">
                {isGuestSession ? "Guest Session" : "Signed-In Account"}
              </span>
            </div>
            <p className="font-body text-body-md text-on-surface-muted truncate">
              {isGuestSession
                ? "Isolated temporary workspace session. Sign in to keep records across devices."
                : user.email}
            </p>
          </div>
        </div>

        {isGuestSession ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-md hover:brightness-105 whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In / Register</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-outline text-error hover:bg-error-container/60 font-label text-label-md whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        )}
      </section>

      <form
        onSubmit={handleSave}
        className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-center gap-3">
          <BrandMark size="md" />
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-title-lg text-primary">
              Profile &amp; Workspace Preferences
            </h2>
            <p className="font-body text-body-md text-on-surface-muted">
              Customize your display profile and default workspace preferences.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-on-surface">
              Full name
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl bg-surface border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-on-surface">
              Work email
            </span>
            <input
              type="email"
              value={email}
              disabled={!isGuestSession}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl bg-surface border border-outline px-3 py-2 font-body text-body-md text-on-surface disabled:opacity-65 focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-on-surface">
              Default reasoning depth
            </span>
            <select
              value={defaultThinking}
              onChange={(e) =>
                setDefaultThinking(e.target.value as ThinkingDepth)
              }
              className="rounded-xl bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
            >
              <option value="LOW">Low (Fast responses)</option>
              <option value="MEDIUM">Medium (Balanced)</option>
              <option value="HIGH">High (Deep analysis)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-on-surface">
              Preferred workspace module
            </span>
            <select
              value={defaultModule}
              onChange={(e) =>
                setDefaultModule(e.target.value as WorkspaceSection)
              }
              className="rounded-xl bg-surface border border-outline px-3 py-2 font-label text-label-md text-on-surface focus:border-brand-indigo focus:outline-none"
            >
              <option value="overview">Overview</option>
              <option value="ai-chat">AI Chat</option>
              <option value="document-intelligence">
                Document Intelligence
              </option>
              <option value="ai-summarizer">AI Summarizer</option>
              <option value="content-analysis">Content Analysis</option>
              <option value="prompt-studio">Prompt Studio</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline">
          <span
            className={`font-label text-label-md ${
              errorMsg ? "text-error" : "text-success"
            }`}
          >
            {errorMsg || savedMsg || ""}
          </span>
          <button
            type="submit"
            className="px-gutter-md py-2 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white font-label text-label-lg hover:brightness-105 transition-all duration-150"
          >
            Save Preferences
          </button>
        </div>
      </form>

      {/* Privacy, Security & Trust Center Card */}
      <section className="bg-[#0B1020] text-white border border-white/12 rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white/10 border border-white/15 text-subtle-cyan shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-title-lg text-white">
              Privacy, Security &amp; Trust Center
            </h3>
            <p className="font-body text-body-md text-slate-300">
              Inspect verified details on PDF &amp; text processing, scrypt
              authentication, HttpOnly &amp; Bearer sessions, database
              isolation, and credential handling.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenSecurity}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white font-label text-label-md hover:bg-white/18 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open Trust Center</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>

      {/* Read-only Backend Environment Configuration Overview */}
      <section className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-1">
          <h3 className="font-headline text-title-lg text-primary">
            Backend Architecture &amp; Integrations
          </h3>
          <p className="font-body text-body-md text-on-surface-muted">
            API credentials are managed exclusively through backend server
            environment variables.
          </p>
        </div>

        <div className="divide-y divide-outline border border-outline rounded-xl overflow-hidden">
          {integrationRows.map((row) => (
            <div
              key={row.name}
              className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex flex-col min-w-0">
                <span className="font-title text-title-md text-on-surface">
                  {row.name}
                </span>
                <span className="font-body text-body-md text-on-surface-muted break-words">
                  {row.detail} · Env:{" "}
                  <code className="font-mono text-mono-sm text-primary">
                    {row.envHint}
                  </code>
                </span>
              </div>

              {row.configured ? (
                <span className="inline-flex items-center gap-1.5 font-label text-label-md text-success shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Configured</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-label text-label-md text-on-surface-muted shrink-0">
                  <AlertCircle className="w-4 h-4 text-brand-indigo" />
                  <span>Needs server env</span>
                </span>
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-md sm:p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <h3 className="font-title text-title-md text-primary">
            Clear Local Workspace Cache
          </h3>
          <p className="font-body text-body-md text-on-surface-muted">
            Clear browser-cached workspace views and re-sync cleanly with your
            server session.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetWorkspace}
          className="px-gutter-md py-2 rounded-xl border border-outline bg-surface-card font-label text-label-md text-error hover:bg-error-container transition-colors duration-150 whitespace-nowrap shrink-0"
        >
          Clear Local Cache
        </button>
      </div>
    </div>
  );
};
