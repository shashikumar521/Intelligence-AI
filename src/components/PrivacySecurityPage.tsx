import React from "react";
import {
  ArrowLeft,
  ArrowRight,
  Database,
  FileSearch,
  KeyRound,
  Lock,
  MessageSquare,
  ShieldCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
import { BrandMark } from "./BrandMark";
import { RevealItem, RevealSection, RevealStagger } from "./MotionPrimitives";
import type { IntegrationStatus, WorkspaceSection } from "../types";

interface PrivacySecurityPageProps {
  integrationStatus: IntegrationStatus | null;
  onReturnHome: () => void;
  onEnterWorkspace: (section?: WorkspaceSection) => void;
}

const TRUST_PILLARS = [
  {
    icon: FileSearch,
    title: "How User Documents Are Processed",
    summary:
      "Uploaded PDF (.pdf) and UTF-8 text files (.txt, .md, .csv, .json, .log, .yaml, .xml, .html) are validated on extension, MIME type, magic bytes (%PDF-), and size (up to 4 MB), parsed per page, split into overlapping 900-character segments, and embedded with Cloudflare Workers AI (@cf/baai/bge-m3, 1024 dimensions).",
    details: [
      "Corrupted, encrypted, binary-spoofed, oversized, and image-only scanned PDFs (no OCR text layer) are rejected with clear error messages before indexing.",
      "Document chunks, page numbers, and embeddings are stored in PostgreSQL (pgvector) scoped strictly to your account's owner ID.",
      "When BLOB_READ_WRITE_TOKEN is configured, uploaded originals are stored using private Vercel Blob storage and deleted when you remove a document.",
    ],
  },
  {
    icon: MessageSquare,
    title: "How Conversations & History Are Stored",
    summary:
      "AI Chat messages stream over Server-Sent Events (SSE) through the Express backend to Groq, then persist in PostgreSQL conversations and conversation_messages tables tagged with your owner ID.",
    details: [
      "Your browser caches non-secret workspace views in localStorage for fast switching between modules.",
      "Authentication tokens are never written to localStorage or sessionStorage.",
      "Other workspace users cannot list, query, or delete your conversations, summaries, analyses, or documents.",
    ],
  },
  {
    icon: UserCheck,
    title: "How Authentication & Access Control Work",
    summary:
      "Registered workspace accounts hash passwords on the server with crypto.scryptSync and unique per-user salts, verified using constant-time crypto.timingSafeEqual comparisons.",
    details: [
      "Authenticated and guest sessions receive an HMAC-SHA256 signed HttpOnly session cookie (for seamless page-refresh persistence) paired with an in-memory Bearer token.",
      "Cookie-authenticated state-changing requests enforce same-origin and X-Requested-With CSRF checks.",
      "Every protected /api/* route enforces server-side session verification before reading or mutating records.",
    ],
  },
  {
    icon: Database,
    title: "How Database Access Is Protected",
    summary:
      "All PostgreSQL and pgvector operations execute through parameterized SQL queries ($1, $2, ...) with explicit WHERE owner_id = $n ownership filters.",
    details: [
      "No raw string interpolation is used in SQL queries.",
      "Database URLs and connection errors are sanitized before any status is returned or logged.",
      "If external PostgreSQL is unavailable in a sandboxed environment, an isolated in-memory fallback activates without exposing credentials.",
    ],
  },
  {
    icon: KeyRound,
    title: "How API Credentials Are Handled",
    summary:
      "External provider keys (GROQ_API_KEY, CLOUDFLARE_API_TOKEN, DATABASE_URL, BLOB_READ_WRITE_TOKEN) reside exclusively in backend server environment variables.",
    details: [
      "No third-party AI or database credentials are bundled into frontend JavaScript or returned in /api/status responses.",
      "Public status endpoints report only boolean readiness and active model identifiers.",
      "Server logs redact bearer tokens, database URIs, and provider keys automatically.",
    ],
  },
  {
    icon: FileSearch,
    title: "How Document Retrieval Works",
    summary:
      "Document Intelligence embeds your question with the identical BGE-M3 model and runs cosine vector similarity search filtered strictly to document IDs owned by your session.",
    details: [
      "Only top-matching source chunks belonging to your account are passed to Groq for answer synthesis.",
      "Answers return verbatim excerpts and document titles so claims can be audited against source text.",
    ],
  },
  {
    icon: Trash2,
    title: "Managing Your Account & Data",
    summary:
      "You can delete individual conversations, remove uploaded documents, clear notification history, or reset local browser workspace cache directly inside Settings.",
    details: [
      "Deleting a document executes an owner-scoped DELETE FROM documents query that cascades to its vector chunks and deletes any associated blob reference.",
      "Deleting a conversation removes both the conversation thread and its child message rows for your owner ID.",
      "Note: Intelligence AI does not claim third-party compliance certifications (such as SOC 2 or HIPAA) unless deployed and audited within your own certified infrastructure.",
    ],
  },
];

export const PrivacySecurityPage: React.FC<PrivacySecurityPageProps> = ({
  integrationStatus,
  onReturnHome,
  onEnterWorkspace,
}) => {
  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      {/* Top Dark Glass Header */}
      <header className="sticky top-0 z-30 bg-[#0B1020]/95 backdrop-blur-md border-b border-white/10 text-white">
        <div className="max-w-5xl mx-auto px-gutter-md lg:px-gutter-xl h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onReturnHome}
              aria-label="Return to Intelligence AI homepage"
              className="flex items-center gap-2 hover:opacity-90 transition-opacity"
            >
              <BrandMark variant="lockup" surface="dark" size="md" />
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onReturnHome}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/8 font-label text-label-md transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={() => onEnterWorkspace("overview")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-md shadow-sm hover:brightness-110 transition-all whitespace-nowrap"
            >
              <span>Open Workspace</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Banner */}
        <section className="bg-gradient-to-b from-[#0B1020] via-[#11172E] to-[#151B32] text-white py-16 lg:py-20 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/3 w-96 h-96 rounded-full bg-electric-violet/20 blur-[110px]"
          />
          <div className="max-w-5xl mx-auto px-gutter-md lg:px-gutter-xl relative z-10 flex flex-col gap-5">
            <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-white/8 border border-white/15 text-soft-lavender font-label text-label-md">
              <ShieldCheck className="w-4 h-4 text-subtle-cyan" aria-hidden="true" />
              <span>Privacy, Security &amp; Trust Center</span>
            </div>
            <h1 className="font-display text-[clamp(1.85rem,3.4vw,2.75rem)] leading-[1.15] tracking-[-0.025em] font-semibold text-white max-w-3xl text-balance">
              Transparent Architecture for Documents, Conversations &amp; Credentials
            </h1>
            <p className="font-body text-body-lg text-slate-300 max-w-2xl leading-relaxed text-pretty">
              Every security statement below reflects the actual backend code
              running in Intelligence AI—how files are chunked and embedded, how
              user ownership is enforced, and where credentials live.
            </p>
          </div>
        </section>

        {/* Live Runtime Posture Summary */}
        <section className="max-w-5xl mx-auto px-gutter-md lg:px-gutter-xl -mt-7 relative z-20">
          <div className="bg-surface-card border border-outline rounded-2xl shadow-md p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-muted uppercase tracking-wider">
                Session Security
              </span>
              <span className="font-title text-title-md text-primary flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-brand-indigo shrink-0" />
                <span>HttpOnly + HMAC + scrypt</span>
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-muted uppercase tracking-wider">
                Query Isolation
              </span>
              <span className="font-title text-title-md text-primary">
                Owner-scoped SQL
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-muted uppercase tracking-wider">
                API Secrets
              </span>
              <span className="font-title text-title-md text-primary">
                Server env only
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-muted uppercase tracking-wider">
                Vector Engine
              </span>
              <span className="font-title text-title-md text-primary truncate">
                {integrationStatus?.database.engine || "PostgreSQL + pgvector"}
              </span>
            </div>
          </div>
        </section>

        {/* Detailed Architecture & Safeguard Cards */}
        <section className="max-w-5xl mx-auto px-gutter-md lg:px-gutter-xl py-14 flex flex-col gap-8">
          <RevealStagger className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {TRUST_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <RevealItem key={pillar.title}>
                  <article className="h-full rounded-2xl bg-surface-card border border-outline p-6 shadow-sm flex flex-col gap-4">
                    <div className="flex items-start gap-3">
                      <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-primary-container text-brand-indigo shrink-0">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </span>
                      <h2 className="font-headline text-title-lg text-primary pt-1">
                        {pillar.title}
                      </h2>
                    </div>
                    <p className="font-body text-body-md text-on-surface leading-relaxed">
                      {pillar.summary}
                    </p>
                    <ul className="space-y-2 pt-2 border-t border-outline">
                      {pillar.details.map((item) => (
                        <li
                          key={item}
                          className="flex items-start gap-2 font-body text-body-md text-on-surface-muted"
                        >
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-brand-indigo mt-2 shrink-0"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                </RevealItem>
              );
            })}
          </RevealStagger>

          <RevealSection className="rounded-2xl bg-[#0B1020] text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border border-white/10">
            <div className="flex flex-col gap-1.5 max-w-xl">
              <h2 className="font-headline text-headline-md text-white">
                Manage your workspace data directly
              </h2>
              <p className="font-body text-body-md text-slate-300">
                Review active backend integrations, update your profile, or
                clear local workspace state anytime inside Account Settings.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterWorkspace("settings")}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-lg hover:brightness-110 transition-all whitespace-nowrap shrink-0"
            >
              <span>Open Settings</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </RevealSection>
        </section>
      </main>
    </div>
  );
};
