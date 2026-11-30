import React, { useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { BrandMark } from "../BrandMark";
import type {
  IntegrationStatus,
  ThinkingDepth,
  UserProfile,
  WorkspaceSection,
} from "../../types";

interface SettingsViewProps {
  user: UserProfile;
  integrationStatus: IntegrationStatus | null;
  onUpdateUser: (next: UserProfile) => void;
  onResetWorkspace: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  integrationStatus,
  onUpdateUser,
  onResetWorkspace,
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

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg("Enter a valid work email address.");
      setSavedMsg(null);
      return;
    }
    setErrorMsg(null);
    const trimmedName = name.trim() || "Avery Chen";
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
      <form
        onSubmit={handleSave}
        className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-center gap-3">
          <BrandMark size="md" />
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-title-lg text-primary">
              Account &amp; Workspace Settings
            </h2>
            <p className="font-body text-body-md text-on-surface-muted">
              Customize your profile display and default workspace preferences.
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
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl bg-surface border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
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
              <option value="document-intelligence">Document Intelligence</option>
              <option value="ai-summarizer">AI Summarizer</option>
              <option value="content-analysis">Content Analysis</option>
              <option value="prompt-studio">Prompt Studio</option>
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-outline">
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

      {/* Read-only Backend Environment Configuration Overview */}
      <section className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-1">
          <h3 className="font-headline text-title-lg text-primary">
            Backend Architecture &amp; Integrations
          </h3>
          <p className="font-body text-body-md text-on-surface-muted">
            Secrets are managed exclusively through backend server environment
            variables.
          </p>
        </div>

        <div className="divide-y divide-outline border border-outline rounded-xl overflow-hidden">
          {integrationRows.map((row) => (
            <div
              key={row.name}
              className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex flex-col">
                <span className="font-title text-title-md text-on-surface">
                  {row.name}
                </span>
                <span className="font-body text-body-md text-on-surface-muted">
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

      <div className="bg-surface-card border border-outline rounded-xl shadow-sm p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <h3 className="font-title text-title-md text-primary">
            Reset Demo Workspace Data
          </h3>
          <p className="font-body text-body-md text-on-surface-muted">
            Restore initial sample documents, conversations, and prompt
            templates.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetWorkspace}
          className="px-gutter-md py-2 rounded-xl border border-outline bg-surface-card font-label text-label-md text-error hover:bg-error-container transition-colors duration-150 whitespace-nowrap shrink-0"
        >
          Reset Workspace
        </button>
      </div>
    </div>
  );
};
