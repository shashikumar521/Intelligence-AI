import React, { useEffect, useState } from "react";
import { ArrowRight, LogIn, LogOut, ShieldCheck } from "lucide-react";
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
  integrationStatus?: IntegrationStatus | null;
  onUpdateUser: (next: UserProfile) => void;
  onResetWorkspace: () => void;
  onOpenSecurity: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  isGuestSession,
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

  return (
    <div className="max-w-3xl flex flex-col gap-5 sm:gap-6">
      {/* Account Session Card */}
      <section className="bg-surface-card border border-outline rounded-2xl shadow-xs p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#795BFF] to-[#4D8DFF] text-white flex items-center justify-center ws-card-title shrink-0">
            {user.initials}
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="ws-section-title text-primary truncate">
                {user.name}
              </h2>
              <span className="ws-meta text-brand-indigo">
                {isGuestSession ? "Guest Session" : "Signed-In Account"}
              </span>
            </div>
            <p className="ws-description truncate">
              {isGuestSession
                ? "Temporary workspace session. Sign in to sync records across devices."
                : user.email}
            </p>
          </div>
        </div>

        {isGuestSession ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text hover:brightness-105 whitespace-nowrap shrink-0 transition-all"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In / Register</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl border border-outline text-error hover:bg-error-container/60 ws-btn-text whitespace-nowrap shrink-0 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        )}
      </section>

      {/* Profile & Workspace Preferences */}
      <form
        onSubmit={handleSave}
        className="bg-surface-card border border-outline rounded-2xl shadow-xs p-5 sm:p-6 flex flex-col gap-5"
      >
        <div className="flex items-center gap-3.5">
          <BrandMark size="md" />
          <div className="flex flex-col gap-0.5">
            <h2 className="ws-section-title text-primary">
              Profile &amp; Workspace Preferences
            </h2>
            <p className="ws-description">
              Customize your display profile and default workspace behavior.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="ws-label text-on-surface">Full name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-10 rounded-xl bg-surface border border-outline px-3.5 ws-body-sm text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="ws-label text-on-surface">Work email</span>
            <input
              type="email"
              value={email}
              disabled={!isGuestSession}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 rounded-xl bg-surface border border-outline px-3.5 ws-body-sm text-on-surface disabled:opacity-65 focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="ws-label text-on-surface">
              Default reasoning depth
            </span>
            <select
              value={defaultThinking}
              onChange={(e) =>
                setDefaultThinking(e.target.value as ThinkingDepth)
              }
              className="h-10 rounded-xl bg-surface border border-outline px-3.5 ws-body-sm font-medium text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
            >
              <option value="LOW">Low (Fast responses)</option>
              <option value="MEDIUM">Medium (Balanced)</option>
              <option value="HIGH">High (Deep analysis)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="ws-label text-on-surface">
              Preferred landing module
            </span>
            <select
              value={defaultModule}
              onChange={(e) =>
                setDefaultModule(e.target.value as WorkspaceSection)
              }
              className="h-10 rounded-xl bg-surface border border-outline px-3.5 ws-body-sm font-medium text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/15 focus:outline-none transition-all"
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-outline">
          <span
            className={`ws-label ${errorMsg ? "text-error" : "text-success"}`}
          >
            {errorMsg || savedMsg || ""}
          </span>
          <button
            type="submit"
            className="inline-flex items-center justify-center h-10 px-5 rounded-xl bg-gradient-to-r from-[#795BFF] to-[#4D8DFF] text-white ws-btn-text font-semibold hover:brightness-105 transition-all duration-150 whitespace-nowrap"
          >
            Save Preferences
          </button>
        </div>
      </form>

      {/* Privacy, Security & Trust Center Card */}
      <section className="bg-[#0B1020] text-white border border-white/12 rounded-2xl shadow-xs p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white/10 border border-white/15 text-subtle-cyan shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="ws-card-title text-white">
              Privacy, Security &amp; Trust Center
            </h3>
            <p className="ws-description text-slate-300">
              Review how your documents, conversation history, session access,
              and data controls are handled.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenSecurity}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-white/10 border border-white/15 text-white ws-btn-text hover:bg-white/18 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open Trust Center</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>

      {/* Local Cache Reset */}
      <section className="bg-surface-card border border-outline rounded-2xl shadow-xs p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="ws-card-title text-primary">
            Clear Local Workspace Cache
          </h3>
          <p className="ws-description">
            Reset browser-cached workspace views and re-sync cleanly with your
            current session.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetWorkspace}
          className="inline-flex items-center justify-center h-10 px-4 rounded-xl border border-outline bg-surface-card ws-btn-text text-error hover:bg-error-container/60 transition-colors duration-150 whitespace-nowrap shrink-0"
        >
          Clear Local Cache
        </button>
      </section>
    </div>
  );
};
