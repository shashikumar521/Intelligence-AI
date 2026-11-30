import React, { useEffect, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import {
  ArrowRight,
  FileText,
  Menu,
  MessageSquare,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { BrandMark, VisualFrame } from "./BrandMark";
import { ABOUT_SCULPTURE_IMG, HERO_SPHERE_IMG } from "../data/seedData";
import type { UserProfile, WorkspaceSection } from "../types";

interface CinematicHomepageProps {
  user: UserProfile;
  onEnterWorkspace: (section?: WorkspaceSection) => void;
  onSignIn: (email: string) => void;
}

const EASE_OUT = [0.2, 0, 0, 1] as const;

export const CinematicHomepage: React.FC<CinematicHomepageProps> = ({
  user,
  onEnterWorkspace,
  onSignIn,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [policyModal, setPolicyModal] = useState<"privacy" | "terms" | null>(
    null
  );
  const [emailInput, setEmailInput] = useState(user.email);
  const [passwordInput, setPasswordInput] = useState("••••••••••••");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [parallaxOffset, setParallaxOffset] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setParallaxOffset(Math.min(window.scrollY * 0.08, 28));
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleSignInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = emailInput.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError("Please enter a valid work email address.");
      return;
    }
    setEmailError(null);
    onSignIn(trimmed);
    setSignInOpen(false);
    onEnterWorkspace("overview");
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        id="home"
        className="min-h-screen flex flex-col bg-surface text-on-surface"
      >
        {/* Slim Sticky Navigation Bar (matches Stitch: Logo left | Home, About, Sign In, Get Started right) */}
        <header className="sticky top-0 z-30 bg-surface-card/95 backdrop-blur-sm border-b border-outline">
          <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl h-16 flex items-center justify-between gap-8">
            {/* Left: Intelligence AI Logo */}
            <a
              href="#home"
              className="flex items-center gap-2.5 shrink-0 whitespace-nowrap"
            >
              <BrandMark size="md" />
              <span className="font-headline text-title-md text-primary tracking-tight whitespace-nowrap shrink-0">
                INTELLIGENCE AI
              </span>
            </a>

            {/* Right: Home, About, Sign In, Get Started */}
            <div className="hidden md:flex items-center gap-gutter-lg shrink-0">
              <nav
                aria-label="Primary navigation"
                className="flex items-center gap-gutter-lg"
              >
                <a
                  href="#home"
                  className="font-label text-label-lg text-on-surface hover:text-brand-indigo transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  Home
                </a>
                <a
                  href="#about"
                  className="font-label text-label-lg text-on-surface-muted hover:text-on-surface transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  About
                </a>
                <button
                  type="button"
                  onClick={() => setSignInOpen(true)}
                  className="font-label text-label-lg text-on-surface-muted hover:text-on-surface transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              </nav>

              <button
                type="button"
                onClick={() => onEnterWorkspace("overview")}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-[10px] bg-primary text-on-primary font-label text-label-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo focus-visible:ring-offset-2 transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <span>Get Started</span>
              </button>
            </div>

            {/* Mobile Menu Toggle */}
            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-surface-card text-on-surface border border-outline hover:bg-surface-hover transition-colors duration-150"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="md:hidden border-t border-outline bg-surface-card px-gutter-md py-gutter-md flex flex-col gap-2">
              <a
                href="#home"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-[10px] font-label text-label-lg text-on-surface hover:bg-surface-hover"
              >
                Home
              </a>
              <a
                href="#about"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-[10px] font-label text-label-lg text-on-surface-muted hover:bg-surface-hover"
              >
                About
              </a>
              <div className="pt-2 mt-1 border-t border-outline flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSignInOpen(true);
                  }}
                  className="w-full px-3 py-2 rounded-[10px] border border-outline bg-surface-card font-label text-label-lg text-on-surface text-center"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onEnterWorkspace("overview");
                  }}
                  className="w-full px-3 py-2.5 rounded-[10px] bg-primary text-on-primary font-label text-label-lg text-center"
                >
                  Get Started
                </button>
              </div>
            </div>
          )}
        </header>

        <main className="flex-1">
          {/* Immersive Editorial Hero Section */}
          <section className="relative overflow-hidden bg-surface-card border-b border-outline">
            <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
              {/* Left: Editorial Quotation Centerpiece with Staggered Reveal */}
              <div className="lg:col-span-7 flex flex-col gap-gutter-lg relative z-10">
                <blockquote className="flex flex-col gap-gutter-md">
                  <h1 className="font-display text-display-md-mobile md:text-display-md text-primary text-balance">
                    <motion.span
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, ease: EASE_OUT }}
                      className="block"
                    >
                      Intelligence is not just about knowing more.
                    </motion.span>
                    <motion.span
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.45,
                        delay: 0.08,
                        ease: EASE_OUT,
                      }}
                      className="block mt-1"
                    >
                      It&apos;s about{" "}
                      <span className="text-brand-indigo">
                        discovering possibilities
                      </span>{" "}
                      that never existed before.
                    </motion.span>
                  </h1>
                </blockquote>

                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.16, ease: EASE_OUT }}
                  className="font-body text-body-lg text-on-surface-muted max-w-prose text-pretty"
                >
                  Discover a smarter way to think, create and work with AI.
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.22, ease: EASE_OUT }}
                  className="flex flex-wrap items-center gap-gutter-sm"
                >
                  <a
                    href="#about"
                    className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-[10px] bg-surface-card text-on-surface border border-outline font-label text-label-lg hover:bg-surface-hover hover:border-outline-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo focus-visible:ring-offset-2 transition-colors duration-150 whitespace-nowrap shrink-0"
                  >
                    Explore Intelligence AI
                  </a>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("overview")}
                    className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-[10px] bg-primary text-on-primary font-label text-label-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo focus-visible:ring-offset-2 transition-colors duration-150 whitespace-nowrap shrink-0"
                  >
                    <span>Get Started</span>
                    <ArrowRight
                      className="w-[18px] h-[18px]"
                      aria-hidden="true"
                    />
                  </button>
                </motion.div>
              </div>

              {/* Right: 3D Intelligence Sphere Visual (fade-in + float + gentle parallax) */}
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.55, delay: 0.12, ease: EASE_OUT }}
                className="lg:col-span-5 relative"
              >
                <div
                  style={{ transform: `translateY(${parallaxOffset}px)` }}
                  className="anim-float rounded-xl overflow-hidden border border-outline shadow-md bg-surface will-change-transform"
                >
                  <VisualFrame
                    src={HERO_SPHERE_IMG}
                    alt="Translucent 3D digital intelligence sphere with interconnected indigo and violet light filaments"
                    fallbackTitle="Intelligence Core"
                    className="w-full h-72 sm:h-80 lg:h-96 object-cover"
                  />
                </div>
              </motion.div>
            </div>
          </section>

          {/* Minimal About Section */}
          <motion.section
            id="about"
            aria-labelledby="about-heading"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-16 lg:py-24"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
              <div className="lg:col-span-6 order-2 lg:order-1">
                <div className="rounded-xl overflow-hidden border border-outline shadow-sm bg-surface-card">
                  <VisualFrame
                    src={ABOUT_SCULPTURE_IMG}
                    alt="Minimalist 3D glass geometric prisms and neural nodes in deep navy and violet"
                    fallbackTitle="Unified Neural Workspace"
                    className="w-full h-64 sm:h-72 object-cover"
                  />
                </div>
              </div>
              <div className="lg:col-span-6 order-1 lg:order-2 flex flex-col gap-gutter-md">
                <span className="font-label text-label-md text-brand-indigo">
                  One Platform. Limitless Intelligence.
                </span>
                <h2
                  id="about-heading"
                  className="font-headline text-headline-lg text-primary text-balance"
                >
                  Beyond Ordinary Intelligence.
                </h2>
                <p className="font-body text-body-lg text-on-surface-muted max-w-prose text-pretty">
                  One intelligent workspace bringing conversations, document
                  understanding, summarization and creative thinking together.
                </p>
              </div>
            </div>
          </motion.section>

          {/* Compact Visual Feature Showcase (4 Items Only) */}
          <motion.section
            id="capabilities"
            aria-label="Core capabilities"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="bg-surface-card border-y border-outline"
          >
            <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-14 lg:py-16">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
                <button
                  type="button"
                  onClick={() => onEnterWorkspace("ai-chat")}
                  className="group text-left flex flex-col gap-3 p-gutter-md rounded-md hover:bg-surface hover:-translate-y-0.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo"
                >
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-primary-container text-brand-indigo group-hover:bg-secondary group-hover:text-on-secondary transition-colors duration-150">
                    <MessageSquare className="w-5 h-5" />
                  </span>
                  <h3 className="font-title text-title-md text-on-surface">
                    AI Conversations
                  </h3>
                  <p className="font-body text-body-md text-on-surface-muted">
                    Context-aware dialogue with clear reasoning.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onEnterWorkspace("document-intelligence")}
                  className="group text-left flex flex-col gap-3 p-gutter-md rounded-md hover:bg-surface hover:-translate-y-0.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo"
                >
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-primary-container text-brand-indigo group-hover:bg-secondary group-hover:text-on-secondary transition-colors duration-150">
                    <FileText className="w-5 h-5" />
                  </span>
                  <h3 className="font-title text-title-md text-on-surface">
                    Document Intelligence
                  </h3>
                  <p className="font-body text-body-md text-on-surface-muted">
                    Source-grounded answers from your files.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onEnterWorkspace("ai-summarizer")}
                  className="group text-left flex flex-col gap-3 p-gutter-md rounded-md hover:bg-surface hover:-translate-y-0.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo"
                >
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-primary-container text-brand-indigo group-hover:bg-secondary group-hover:text-on-secondary transition-colors duration-150">
                    <Sparkles className="w-5 h-5" />
                  </span>
                  <h3 className="font-title text-title-md text-on-surface">
                    Smart Summarization
                  </h3>
                  <p className="font-body text-body-md text-on-surface-muted">
                    Concise takeaways from lengthy content.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onEnterWorkspace("prompt-studio")}
                  className="group text-left flex flex-col gap-3 p-gutter-md rounded-md hover:bg-surface hover:-translate-y-0.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo"
                >
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-primary-container text-brand-indigo group-hover:bg-secondary group-hover:text-on-secondary transition-colors duration-150">
                    <Terminal className="w-5 h-5" />
                  </span>
                  <h3 className="font-title text-title-md text-on-surface">
                    Prompt Engineering
                  </h3>
                  <p className="font-body text-body-md text-on-surface-muted">
                    Structured prompts built for reliable output.
                  </p>
                </button>
              </div>
            </div>
          </motion.section>

          {/* Final Call To Action (Dark Navy) */}
          <motion.section
            aria-labelledby="cta-heading"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="bg-primary text-on-primary relative overflow-hidden"
          >
            <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-20 lg:py-24 flex flex-col items-center text-center gap-gutter-lg relative z-10">
              <h2
                id="cta-heading"
                className="font-display text-display-md-mobile md:text-display-md text-on-primary text-balance max-w-2xl"
              >
                Think Beyond. Create Without Limits.
              </h2>
              <button
                type="button"
                onClick={() => onEnterWorkspace("overview")}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded-[10px] bg-surface-card text-primary font-label text-label-lg hover:bg-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-violet focus-visible:ring-offset-2 transition-colors duration-150 shadow-md whitespace-nowrap"
              >
                <span>Enter Intelligence AI</span>
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            </div>
          </motion.section>
        </main>

        {/* Minimal Footer */}
        <footer className="bg-surface-card border-t border-outline">
          <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <a href="#home" className="flex items-center gap-2 shrink-0">
              <BrandMark size="sm" />
              <span className="font-headline text-title-md text-primary">
                INTELLIGENCE AI
              </span>
            </a>

            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap items-center gap-gutter-md"
            >
              <a
                href="#home"
                className="font-label text-label-md text-on-surface-muted hover:text-on-surface"
              >
                Home
              </a>
              <a
                href="#about"
                className="font-label text-label-md text-on-surface-muted hover:text-on-surface"
              >
                About
              </a>
              <button
                type="button"
                onClick={() => setPolicyModal("privacy")}
                className="font-label text-label-md text-on-surface-muted hover:text-on-surface"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => setPolicyModal("terms")}
                className="font-label text-label-md text-on-surface-muted hover:text-on-surface"
              >
                Terms
              </button>
            </nav>

            <p className="font-label text-label-md text-on-surface-muted">
              © 2026 Intelligence AI.
            </p>
          </div>
        </footer>

        {/* Sign In Modal */}
        {signInOpen && (
          <div
            className="fixed inset-0 z-50 bg-primary/40 flex items-center justify-center p-gutter-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signin-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSignInOpen(false);
            }}
          >
            <div className="bg-surface-card border border-outline rounded-lg shadow-xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-start justify-between gap-gutter-sm">
                <div className="flex flex-col gap-1">
                  <h2
                    id="signin-title"
                    className="font-headline text-headline-md text-primary"
                  >
                    Sign in to Intelligence AI
                  </h2>
                  <p className="font-body text-body-md text-on-surface-muted">
                    Enter your workspace credentials to continue.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close sign in dialog"
                  onClick={() => setSignInOpen(false)}
                  className="inline-flex items-center justify-center w-8 h-8 rounded text-on-surface-muted hover:bg-surface-hover hover:text-on-surface"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                onSubmit={handleSignInSubmit}
                noValidate
                className="flex flex-col gap-gutter-md"
              >
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-on-surface">
                    Work email
                  </span>
                  <input
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => {
                      setEmailInput(e.target.value);
                      if (emailError) setEmailError(null);
                    }}
                    className="w-full rounded-[10px] bg-surface-card border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/20 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-on-surface">
                    Password
                  </span>
                  <input
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full rounded-[10px] bg-surface-card border border-outline px-3 py-2 font-body text-body-md text-on-surface focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/20 focus:outline-none"
                  />
                </label>

                {emailError && (
                  <p className="font-label text-label-md text-error">
                    {emailError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-[10px] bg-primary text-on-primary font-label text-label-lg hover:bg-secondary transition-colors duration-150"
                >
                  Open Workspace
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Privacy / Terms Info Modal */}
        {policyModal && (
          <div
            className="fixed inset-0 z-50 bg-primary/40 flex items-center justify-center p-gutter-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="policy-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPolicyModal(null);
            }}
          >
            <div className="bg-surface-card border border-outline rounded-lg shadow-xl w-full max-w-lg p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-start justify-between gap-2">
                <h2
                  id="policy-title"
                  className="font-headline text-headline-md text-primary"
                >
                  {policyModal === "privacy"
                    ? "Privacy Policy"
                    : "Terms of Service"}
                </h2>
                <button
                  type="button"
                  aria-label="Close dialog"
                  onClick={() => setPolicyModal(null)}
                  className="inline-flex items-center justify-center w-8 h-8 rounded text-on-surface-muted hover:bg-surface-hover hover:text-on-surface"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="font-body text-body-md text-on-surface-muted leading-relaxed">
                {policyModal === "privacy"
                  ? "Intelligence AI keeps API keys strictly on the backend server. Documents uploaded for vector indexing are stored in Private Vercel Blob storage with embeddings managed in Neon PostgreSQL."
                  : "Intelligence AI provides AI-assisted conversation, document intelligence, summarization, and prompt engineering tools. Always verify source excerpts before external publication."}
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setPolicyModal(null)}
                  className="px-gutter-md py-2 rounded-[10px] bg-primary text-on-primary font-label text-label-lg hover:bg-secondary transition-colors duration-150"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
};
