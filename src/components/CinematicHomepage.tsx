import React, { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  FileText,
  Menu,
  MessageSquare,
  Quote,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { BrandMark, VisualFrame } from "./BrandMark";
import { MarkdownRenderer } from "./MarkdownRenderer";
import {
  EASE_CINEMATIC,
  MaskReveal,
  RevealItem,
  RevealSection,
  RevealStagger,
} from "./MotionPrimitives";
import {
  ABOUT_SCULPTURE_IMG,
  HERO_SPHERE_IMG,
  SEED_CONVERSATIONS,
  SEED_DOCUMENTS,
  SEED_PROMPT_TEMPLATES,
  SEED_SUMMARIES,
} from "../data/seedData";
import type { UserProfile, WorkspaceSection } from "../types";

interface CinematicHomepageProps {
  user: UserProfile;
  onEnterWorkspace: (section?: WorkspaceSection) => void;
  onSignIn: (email: string) => void;
}

type ShowcaseTab =
  | "ai-chat"
  | "document-intelligence"
  | "ai-summarizer"
  | "prompt-studio";

const HERO_PARTICLES = [
  { top: "14%", left: "8%", size: 3, delay: "0s" },
  { top: "28%", left: "18%", size: 2, delay: "1.4s" },
  { top: "68%", left: "12%", size: 3, delay: "2.2s" },
  { top: "20%", left: "54%", size: 2, delay: "0.7s" },
  { top: "76%", left: "46%", size: 3, delay: "3.1s" },
  { top: "18%", left: "86%", size: 3, delay: "1.9s" },
  { top: "52%", left: "92%", size: 2, delay: "2.8s" },
  { top: "82%", left: "78%", size: 3, delay: "0.5s" },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Start with an idea.",
    detail: "Open a conversation, upload source files, or paste raw notes.",
  },
  {
    step: "02",
    title: "Explore with AI.",
    detail: "Stream context-aware responses or run structured prompt templates.",
  },
  {
    step: "03",
    title: "Discover meaningful insights.",
    detail: "Retrieve grounded excerpts, key takeaways, and sentiment signals.",
  },
  {
    step: "04",
    title: "Create something extraordinary.",
    detail: "Turn verified research and structured outputs into final deliverables.",
  },
];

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
  const [scrolled, setScrolled] = useState(false);
  const [activeNav, setActiveNav] = useState<"home" | "about">("home");
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>("ai-chat");

  const aboutRef = useRef<HTMLElement>(null);
  const showcaseRef = useRef<HTMLElement>(null);
  const workflowRef = useRef<HTMLElement>(null);

  // Desktop pointer parallax for hero AI sphere
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 90, damping: 20 });
  const smoothY = useSpring(pointerY, { stiffness: 90, damping: 20 });

  // Scroll-linked subtle parallax for About sculpture & Showcase
  const { scrollYProgress: aboutProgress } = useScroll({
    target: aboutRef,
    offset: ["start end", "end start"],
  });
  const aboutImgY = useTransform(aboutProgress, [0, 1], [-14, 14]);

  const { scrollYProgress: showcaseProgress } = useScroll({
    target: showcaseRef,
    offset: ["start end", "end start"],
  });
  const floatingPreviewY = useTransform(showcaseProgress, [0, 1], [14, -14]);

  const { scrollYProgress: workflowProgress } = useScroll({
    target: workflowRef,
    offset: ["start 85%", "end 72%"],
  });
  const workflowLineProgress = useSpring(workflowProgress, {
    stiffness: 120,
    damping: 26,
    restDelta: 0.001,
  });

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSignInOpen(false);
        setPolicyModal(null);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const homeEl = document.getElementById("home");
    const aboutEl = document.getElementById("about");
    if (!homeEl || !aboutEl || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            if (entry.target.id === "about") {
              setActiveNav("about");
            } else if (entry.target.id === "home") {
              setActiveNav("home");
            }
          }
        }
      },
      { threshold: 0.35 }
    );

    observer.observe(homeEl);
    observer.observe(aboutEl);
    return () => observer.disconnect();
  }, []);

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(nx * 18);
    pointerY.set(ny * 14);
  };

  const handleHeroPointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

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

  const sampleConv = SEED_CONVERSATIONS[0];
  const sampleDoc = SEED_DOCUMENTS[1];
  const sampleSummary = SEED_SUMMARIES[0];
  const sampleTemplate = SEED_PROMPT_TEMPLATES[0];

  return (
    <div className="min-h-screen flex flex-col bg-midnight text-on-surface overflow-x-clip">
        {/* 3.1 Premium Dark Glass Navigation */}
        <header
          className={`fixed top-0 inset-x-0 z-40 transition-all duration-200 ${
            scrolled
              ? "bg-[#0B1020]/90 backdrop-blur-md border-b border-white/12 shadow-[0_10px_30px_rgba(5,8,20,0.45)]"
              : "bg-[#0B1020]/55 backdrop-blur-sm border-b border-white/8"
          }`}
        >
          <div
            className={`max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl flex items-center justify-between gap-8 transition-all duration-200 ${
              scrolled ? "h-14" : "h-16"
            }`}
          >
            {/* Left: Official Intelligence AI Logo */}
            <a
              href="#home"
              aria-label="Intelligence AI Home"
              className="flex items-center shrink-0 transition-opacity duration-150 hover:opacity-90"
            >
              <BrandMark size={scrolled ? "md" : "lg"} />
            </a>

            {/* Center / Right Navigation */}
            <div className="hidden md:flex items-center gap-8 shrink-0">
              <nav
                aria-label="Primary navigation"
                className="flex items-center gap-7"
              >
                <a
                  href="#home"
                  onClick={() => setActiveNav("home")}
                  className={`relative py-1 font-label text-label-lg transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    activeNav === "home"
                      ? "text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Home
                  {activeNav === "home" && (
                    <motion.span
                      layoutId="nav-active-underline"
                      className="absolute left-0 right-0 -bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-electric-violet to-electric-blue"
                    />
                  )}
                </a>
                <a
                  href="#about"
                  onClick={() => setActiveNav("about")}
                  className={`relative py-1 font-label text-label-lg transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    activeNav === "about"
                      ? "text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  About
                  {activeNav === "about" && (
                    <motion.span
                      layoutId="nav-active-underline"
                      className="absolute left-0 right-0 -bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-electric-violet to-electric-blue"
                    />
                  )}
                </a>
                <button
                  type="button"
                  onClick={() => setSignInOpen(true)}
                  className="py-1 font-label text-label-lg text-slate-300 hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              </nav>

              <button
                type="button"
                onClick={() => onEnterWorkspace("overview")}
                className="cta-sheen inline-flex items-center justify-center gap-2 px-5 py-2 rounded-[10px] bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-lg shadow-[0_6px_20px_rgba(121,91,255,0.35)] hover:brightness-110 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender focus-visible:ring-offset-2 focus-visible:ring-offset-midnight transition-all duration-150 whitespace-nowrap shrink-0"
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
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-[10px] bg-white/8 text-white border border-white/15 hover:bg-white/14 transition-colors duration-150"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>

          {/* Animated Mobile Navigation Drawer */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: EASE_CINEMATIC }}
                className="md:hidden border-t border-white/10 bg-[#0B1020]/95 backdrop-blur-lg px-gutter-md py-gutter-md flex flex-col gap-1.5"
              >
                <a
                  href="#home"
                  onClick={() => {
                    setActiveNav("home");
                    setMobileMenuOpen(false);
                  }}
                  className="px-3 py-2.5 rounded-[10px] font-label text-label-lg text-white hover:bg-white/10"
                >
                  Home
                </a>
                <a
                  href="#about"
                  onClick={() => {
                    setActiveNav("about");
                    setMobileMenuOpen(false);
                  }}
                  className="px-3 py-2.5 rounded-[10px] font-label text-label-lg text-slate-200 hover:bg-white/10"
                >
                  About
                </a>
                <div className="pt-2 mt-1 border-t border-white/10 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setSignInOpen(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-[10px] border border-white/15 bg-white/5 font-label text-label-lg text-white text-center hover:bg-white/10"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onEnterWorkspace("overview");
                    }}
                    className="w-full px-3 py-2.5 rounded-[10px] bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-lg text-center shadow-md"
                  >
                    Get Started
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        <main className="flex-1">
          {/* 3.2 Cinematic Hero Section */}
          <section
            id="home"
            onPointerMove={handleHeroPointerMove}
            onPointerLeave={handleHeroPointerLeave}
            className="relative overflow-hidden bg-gradient-to-b from-[#0B1020] via-[#11172E] to-[#0B1020] text-white pt-28 pb-20 lg:pt-36 lg:pb-28"
          >
            {/* Atmospheric Ambient Lighting & Subtle Grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden"
            >
              <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] rounded-full bg-electric-violet/18 blur-[120px] anim-glow-breathe" />
              <div className="absolute bottom-0 right-1/5 w-[460px] h-[460px] rounded-full bg-electric-blue/16 blur-[120px] anim-glow-breathe" />
              <div
                className="absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, rgba(169,154,255,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(77,141,255,0.22) 1px, transparent 1px)",
                  backgroundSize: "64px 64px",
                  maskImage:
                    "radial-gradient(ellipse 70% 60% at 50% 45%, black 35%, transparent 100%)",
                }}
              />
              {HERO_PARTICLES.map((p, idx) => (
                <span
                  key={idx}
                  className="absolute rounded-full bg-subtle-cyan/70 anim-particle"
                  style={{
                    top: p.top,
                    left: p.left,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    animationDelay: p.delay,
                  }}
                />
              ))}
            </div>

            <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center relative z-10">
              {/* Left: Editorial Quotation Centerpiece */}
              <div className="lg:col-span-7 flex flex-col gap-6 sm:gap-7">
                <motion.p
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.42, ease: EASE_CINEMATIC }}
                  className="font-label text-label-md tracking-wider uppercase text-soft-lavender/90"
                >
                  One Platform · Limitless Intelligence
                </motion.p>

                <blockquote className="flex flex-col">
                  <h1 className="font-display text-[clamp(2.05rem,3.6vw,3.35rem)] leading-[1.13] tracking-[-0.028em] font-semibold text-white text-balance">
                    <motion.span
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.52,
                        delay: 0.05,
                        ease: EASE_CINEMATIC,
                      }}
                      className="block"
                    >
                      Intelligence is not just about knowing more.
                    </motion.span>
                    <motion.span
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.52,
                        delay: 0.13,
                        ease: EASE_CINEMATIC,
                      }}
                      className="block mt-2"
                    >
                      It&apos;s about{" "}
                      <span className="bg-gradient-to-r from-[#A99AFF] via-[#795BFF] to-[#56D8E8] bg-clip-text text-transparent">
                        discovering possibilities
                      </span>{" "}
                      that never existed before.
                    </motion.span>
                  </h1>
                </blockquote>

                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.48,
                    delay: 0.21,
                    ease: EASE_CINEMATIC,
                  }}
                  className="font-body text-body-lg text-slate-300 max-w-xl text-pretty"
                >
                  Discover a smarter way to think, create and work with AI.
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.48,
                    delay: 0.28,
                    ease: EASE_CINEMATIC,
                  }}
                  className="flex flex-wrap items-center gap-3.5 pt-1"
                >
                  <a
                    href="#about"
                    className="cta-sheen inline-flex items-center justify-center gap-2 px-6 py-3 rounded-[10px] bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-lg shadow-[0_10px_30px_rgba(121,91,255,0.38)] hover:shadow-[0_14px_36px_rgba(121,91,255,0.48)] hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender transition-all duration-150 whitespace-nowrap shrink-0"
                  >
                    <span>Explore Intelligence AI</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("overview")}
                    className="group inline-flex items-center justify-center gap-2 px-6 py-3 rounded-[10px] bg-white/[0.07] text-white border border-white/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-white/[0.13] hover:border-soft-lavender/45 hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender transition-all duration-150 font-label text-label-lg whitespace-nowrap shrink-0"
                  >
                    <span>Get Started</span>
                    <ArrowRight
                      className="w-[18px] h-[18px] text-soft-lavender transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-white"
                      aria-hidden="true"
                    />
                  </button>
                </motion.div>
              </div>

              {/* Right: Cinematic 3D Neural Sphere + Orbital Rings + Pointer Parallax */}
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  duration: 0.72,
                  delay: 0.12,
                  ease: EASE_CINEMATIC,
                }}
                className="lg:col-span-5 relative flex items-center justify-center"
              >
                <motion.div
                  style={{ x: smoothX, y: smoothY }}
                  className="relative w-full max-w-[440px] aspect-square flex items-center justify-center"
                >
                  {/* Ambient Sphere Halo */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-4 rounded-full bg-gradient-to-tr from-electric-violet/30 via-electric-blue/24 to-subtle-cyan/24 blur-3xl anim-glow-breathe"
                  />

                  {/* Outer Specular Ambient Ring */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[6%] rounded-full border border-white/[0.07]"
                  />

                  {/* Subtle Counter-Rotating Orbital Connections */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 400 400"
                    className="absolute inset-0 w-full h-full anim-orbit pointer-events-none opacity-75"
                  >
                    <circle
                      cx="200"
                      cy="200"
                      r="186"
                      fill="none"
                      stroke="url(#heroOrbitGrad1)"
                      strokeWidth="1"
                      strokeDasharray="4 8"
                    />
                    <circle cx="200" cy="14" r="5" fill="#56D8E8" fillOpacity="0.22" />
                    <circle cx="200" cy="14" r="2.75" fill="#56D8E8" />
                    <circle cx="386" cy="200" r="4.5" fill="#A99AFF" fillOpacity="0.24" />
                    <circle cx="386" cy="200" r="2.5" fill="#A99AFF" />
                    <circle cx="68" cy="332" r="2" fill="#4D8DFF" fillOpacity="0.85" />
                    <defs>
                      <linearGradient
                        id="heroOrbitGrad1"
                        x1="0"
                        y1="0"
                        x2="400"
                        y2="400"
                      >
                        <stop offset="0%" stopColor="#795BFF" stopOpacity="0.65" />
                        <stop offset="50%" stopColor="#4D8DFF" stopOpacity="0.2" />
                        <stop offset="100%" stopColor="#56D8E8" stopOpacity="0.65" />
                      </linearGradient>
                    </defs>
                  </svg>

                  <svg
                    aria-hidden="true"
                    viewBox="0 0 400 400"
                    className="absolute inset-4 w-[calc(100%-2rem)] h-[calc(100%-2rem)] anim-orbit-reverse pointer-events-none opacity-55"
                  >
                    <ellipse
                      cx="200"
                      cy="200"
                      rx="188"
                      ry="140"
                      fill="none"
                      stroke="#A99AFF"
                      strokeWidth="0.75"
                      strokeDasharray="2 10"
                    />
                    <circle cx="12" cy="200" r="2.25" fill="#A99AFF" fillOpacity="0.8" />
                    <circle cx="388" cy="200" r="2.25" fill="#56D8E8" fillOpacity="0.8" />
                  </svg>

                  {/* Floating 3D Neural Sphere Visual */}
                  <div className="anim-float relative w-[85%] h-[85%] rounded-full overflow-hidden border border-white/18 shadow-[0_0_90px_rgba(121,91,255,0.3)] bg-[#0B1020]">
                    <VisualFrame
                      src={HERO_SPHERE_IMG}
                      alt="Futuristic 3D obsidian glass neural intelligence sphere with violet and cyan synaptic filaments"
                      fallbackTitle="Intelligence Core"
                      className="w-full h-full object-cover scale-[1.03]"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-[#0B1020]/30 via-transparent to-soft-lavender/12"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/20"
                    />
                  </div>
                </motion.div>
              </motion.div>
            </div>

            {/* Subtle Atmospheric Section Bridge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-b from-transparent via-[#0B1020]/45 to-[#0B1020]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-electric-violet/45 to-transparent"
            />
          </section>

          {/* 3.3 About Section (Editorial Light Transition) */}
          <section
            id="about"
            ref={aboutRef}
            aria-labelledby="about-heading"
            className="scroll-mt-20 relative bg-surface text-on-surface border-b border-outline overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-electric-violet/[0.045] to-transparent"
            />
            <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-20 lg:py-28 relative">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
                <div className="lg:col-span-6 order-2 lg:order-1 relative">
                  <div
                    aria-hidden="true"
                    className="absolute -inset-6 rounded-3xl bg-gradient-to-br from-electric-violet/12 via-electric-blue/10 to-transparent blur-2xl pointer-events-none"
                  />
                  <MaskReveal>
                    <motion.div
                      style={{ y: aboutImgY }}
                      className="relative rounded-2xl overflow-hidden border border-outline bg-surface-card shadow-[0_20px_50px_rgba(17,23,46,0.08)]"
                    >
                      <VisualFrame
                        src={ABOUT_SCULPTURE_IMG}
                        alt="Interconnected geometric glass prisms and violet neural nodes representing unified intelligence"
                        fallbackTitle="Unified Neural Workspace"
                        className="w-full h-72 sm:h-80 lg:h-[360px] object-cover"
                      />
                    </motion.div>
                  </MaskReveal>
                </div>

                <RevealStagger className="lg:col-span-6 order-1 lg:order-2 flex flex-col gap-5">
                  <RevealItem>
                    <span className="font-label text-label-md text-brand-indigo tracking-wide">
                      About Intelligence AI
                    </span>
                  </RevealItem>
                  <RevealItem>
                    <h2
                      id="about-heading"
                      className="font-headline text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.2] tracking-[-0.02em] font-semibold text-primary text-balance"
                    >
                      Beyond Ordinary Intelligence.
                    </h2>
                  </RevealItem>
                  <RevealItem>
                    <p className="font-body text-body-lg text-on-surface-muted max-w-prose text-pretty">
                      One intelligent workspace bringing conversations, document
                      understanding, summarization and creative thinking
                      together.
                    </p>
                  </RevealItem>
                  <RevealItem>
                    <div className="pt-2 flex items-center gap-6 text-label-md font-label text-on-surface-muted">
                      <span>Real-time Groq Streaming</span>
                      <span aria-hidden="true" className="text-outline-strong">
                        ·
                      </span>
                      <span>BGE-M3 + pgvector Retrieval</span>
                    </div>
                  </RevealItem>
                </RevealStagger>
              </div>
            </div>
          </section>

          {/* 3.4 Product Showcase Section (Real Workspace Composition) */}
          <section
            id="showcase"
            ref={showcaseRef}
            aria-labelledby="showcase-heading"
            className="scroll-mt-20 relative bg-surface-card text-on-surface border-b border-outline overflow-hidden"
          >
            <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-20 lg:py-28 flex flex-col gap-12">
              <RevealSection className="max-w-2xl flex flex-col gap-3">
                <span className="font-label text-label-md text-brand-indigo">
                  Product Showcase
                </span>
                <h2
                  id="showcase-heading"
                  className="font-headline text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.2] tracking-[-0.02em] font-semibold text-primary text-balance"
                >
                  One Workspace. Endless Possibilities.
                </h2>
                <p className="font-body text-body-lg text-on-surface-muted text-pretty">
                  Everything you need to explore ideas, understand information
                  and transform the way you work.
                </p>
              </RevealSection>

              {/* Layered Application Composition */}
              <RevealSection
                delay={0.08}
                className="relative grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
              >
                {/* Main Interactive Workspace Frame (Mirrors Real Midnight Navy Sidebar + Workspace Shell) */}
                <div className="lg:col-span-9 rounded-2xl border border-outline-strong/70 bg-surface shadow-[0_28px_70px_rgba(11,16,32,0.12)] overflow-hidden flex flex-col sm:flex-row">
                  {/* Real Midnight Navy Mini-Sidebar Rail (Desktop / Tablet) */}
                  <aside
                    aria-label="Workspace modules preview"
                    className="hidden sm:flex flex-col justify-between w-48 shrink-0 bg-[#0B1020] text-white border-r border-white/10 p-4"
                  >
                    <div className="flex flex-col gap-5">
                      <div className="px-1 pt-0.5">
                        <BrandMark size="sm" />
                      </div>
                      <div
                        role="tablist"
                        aria-label="Preview workspace module"
                        aria-orientation="vertical"
                        className="flex flex-col gap-1"
                      >
                        {(
                          [
                            {
                              id: "ai-chat",
                              label: "AI Chat",
                              icon: MessageSquare,
                            },
                            {
                              id: "document-intelligence",
                              label: "Document AI",
                              icon: FileSearch,
                            },
                            {
                              id: "ai-summarizer",
                              label: "Summarizer",
                              icon: Sparkles,
                            },
                            {
                              id: "prompt-studio",
                              label: "Prompt Studio",
                              icon: Terminal,
                            },
                          ] as const
                        ).map((tab) => {
                          const Icon = tab.icon;
                          const active = showcaseTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => setShowcaseTab(tab.id)}
                              className={`relative flex items-center gap-2.5 px-3 py-2 rounded-[10px] font-label text-label-md text-left transition-colors duration-150 ${
                                active
                                  ? "text-white"
                                  : "text-slate-300/80 hover:text-white hover:bg-white/[0.06]"
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="showcase-sidebar-active"
                                  transition={{
                                    duration: 0.22,
                                    ease: EASE_CINEMATIC,
                                  }}
                                  className="absolute inset-0 rounded-[10px] bg-gradient-to-r from-electric-violet/90 to-electric-blue/80 shadow-[0_6px_18px_rgba(121,91,255,0.35)]"
                                />
                              )}
                              <Icon
                                className="relative z-10 w-4 h-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="relative z-10 truncate">
                                {tab.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-white/10 px-1 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-gradient-to-br from-electric-violet to-electric-blue text-white flex items-center justify-center font-label text-[10px] shrink-0">
                        {user.initials}
                      </span>
                      <span className="font-label text-label-sm text-slate-300 truncate">
                        {user.name}
                      </span>
                    </div>
                  </aside>

                  {/* Mobile Compact Module Switcher */}
                  <div className="sm:hidden bg-[#0B1020] text-white px-4 py-3 flex flex-col gap-3 border-b border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <BrandMark size="xs" />
                      <span className="font-label text-label-sm text-slate-300">
                        Workspace Preview
                      </span>
                    </div>
                    <div
                      role="tablist"
                      aria-label="Preview workspace module mobile"
                      className="grid grid-cols-2 gap-1.5 bg-white/[0.06] p-1 rounded-[10px]"
                    >
                      {(
                        [
                          { id: "ai-chat", label: "AI Chat" },
                          { id: "document-intelligence", label: "Document AI" },
                          { id: "ai-summarizer", label: "Summarizer" },
                          { id: "prompt-studio", label: "Prompt Studio" },
                        ] as const
                      ).map((tab) => {
                        const active = showcaseTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setShowcaseTab(tab.id)}
                            className={`relative px-2.5 py-1.5 rounded-[7px] font-label text-label-md transition-colors duration-150 text-center ${
                              active
                                ? "bg-electric-violet text-white shadow-sm"
                                : "text-slate-300 hover:text-white"
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Real Project Data Rendered Inside Showcase */}
                  <div className="flex-1 min-w-0 p-5 sm:p-7 bg-surface-card min-h-[360px] flex flex-col justify-between gap-6">
                    <AnimatePresence mode="wait">
                      {showcaseTab === "ai-chat" && (
                        <motion.div
                          key="showcase-chat"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.22, ease: EASE_CINEMATIC }}
                          className="flex flex-col gap-4"
                        >
                          <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline">
                            <span className="font-title text-title-md text-primary">
                              {sampleConv.title}
                            </span>
                            <span className="font-label text-label-md text-on-surface-muted tabular-nums">
                              {sampleConv.messages.length} messages ·{" "}
                              {sampleConv.updatedAt}
                            </span>
                          </div>
                          <div className="flex flex-col gap-3">
                            <div className="self-end max-w-[85%] rounded-xl bg-midnight text-white px-4 py-2.5 font-body text-body-md">
                              {sampleConv.messages[0].text}
                            </div>
                            <div className="rounded-xl bg-surface border border-outline p-4">
                              <MarkdownRenderer
                                content={sampleConv.messages[1].text
                                  .split("\n")
                                  .slice(0, 7)
                                  .join("\n")}
                              />
                            </div>
                          </div>
                        </motion.div>
                      )}

                      {showcaseTab === "document-intelligence" && (
                        <motion.div
                          key="showcase-docs"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.22, ease: EASE_CINEMATIC }}
                          className="flex flex-col gap-4"
                        >
                          <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline">
                            <div className="flex items-center gap-2">
                              <FileText className="w-4 h-4 text-brand-indigo" />
                              <span className="font-title text-title-md text-primary">
                                {sampleDoc.name}
                              </span>
                            </div>
                            <span className="font-label text-label-md text-success tabular-nums">
                              {sampleDoc.chunkCount} chunks ·{" "}
                              {sampleDoc.sizeLabel}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface">
                            Source-grounded retrieval surfaces verbatim excerpts
                            from indexed files before presenting claims.
                          </p>
                          <div className="rounded-xl border border-outline bg-surface p-4 flex flex-col gap-2">
                            <div className="flex items-center gap-2 font-label text-label-md text-brand-indigo">
                              <Quote className="w-4 h-4" />
                              <span>Verified Source Excerpt</span>
                            </div>
                            <p className="font-body text-body-md text-on-surface italic">
                              &ldquo;Analysts refuse to paste AI summaries into
                              board decks unless every factual claim links back
                              to a verbatim excerpt and source document
                              name.&rdquo;
                            </p>
                            <span className="font-label text-label-md text-on-surface-muted">
                              Grounded via Cloudflare BGE-M3 + Neon pgvector
                            </span>
                          </div>
                        </motion.div>
                      )}

                      {showcaseTab === "ai-summarizer" && (
                        <motion.div
                          key="showcase-sum"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.22, ease: EASE_CINEMATIC }}
                          className="flex flex-col gap-4"
                        >
                          <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline">
                            <span className="font-title text-title-md text-primary">
                              {sampleSummary.title}
                            </span>
                            <span className="font-label text-label-md text-on-surface-muted tabular-nums">
                              {sampleSummary.originalWordCount} words →{" "}
                              {sampleSummary.summaryWordCount} words
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface leading-relaxed">
                            {sampleSummary.executiveSummary}
                          </p>
                          <ul className="list-disc pl-5 space-y-1.5 font-body text-body-md text-on-surface-muted">
                            {sampleSummary.keyTakeaways
                              .slice(0, 3)
                              .map((takeaway, i) => (
                                <li key={i}>{takeaway}</li>
                              ))}
                          </ul>
                        </motion.div>
                      )}

                      {showcaseTab === "prompt-studio" && (
                        <motion.div
                          key="showcase-prompt"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.22, ease: EASE_CINEMATIC }}
                          className="flex flex-col gap-4"
                        >
                          <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline">
                            <span className="font-title text-title-md text-primary">
                              {sampleTemplate.name}
                            </span>
                            <span className="font-label text-label-md text-brand-indigo capitalize">
                              {sampleTemplate.promptingMode} ·{" "}
                              {sampleTemplate.outputFormat}
                            </span>
                          </div>
                          <pre className="p-4 rounded-xl bg-midnight text-slate-100 font-mono text-mono-sm overflow-x-auto leading-relaxed">
                            <code>{sampleTemplate.userPrompt}</code>
                          </pre>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="pt-4 border-t border-outline flex flex-wrap items-center justify-between gap-3">
                      <span className="font-label text-label-md text-on-surface-muted">
                        Interactive preview using workspace data
                      </span>
                      <button
                        type="button"
                        onClick={() => onEnterWorkspace(showcaseTab)}
                        className="inline-flex items-center gap-1.5 font-label text-label-lg text-brand-indigo hover:text-secondary transition-colors"
                      >
                        <span>Open in Workspace</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Floating Layered Companion Cards (Desktop Right Column) */}
                <motion.div
                  style={{ y: floatingPreviewY }}
                  className="lg:col-span-3 flex flex-col gap-4"
                >
                  <div className="rounded-xl border border-outline bg-surface-card p-4 shadow-[0_14px_34px_rgba(11,16,32,0.08)] hover:border-electric-blue/45 hover:shadow-[0_18px_40px_rgba(77,141,255,0.12)] transition-all duration-200 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-title text-title-md text-primary">
                        Document Index
                      </span>
                      <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                    </div>
                    <p className="font-body text-body-md text-on-surface-muted truncate">
                      {SEED_DOCUMENTS[0].name}
                    </p>
                    <span className="font-label text-label-md text-on-surface-muted tabular-nums">
                      {SEED_DOCUMENTS[0].chunkCount} chunks ·{" "}
                      {SEED_DOCUMENTS[0].sizeLabel}
                    </span>
                  </div>

                  <div className="rounded-xl border border-white/12 bg-gradient-to-br from-[#11172E] to-[#151B32] text-white p-4 shadow-[0_16px_38px_rgba(11,16,32,0.16)] flex flex-col gap-2.5">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-subtle-cyan shrink-0" />
                      <span className="font-title text-title-md">
                        Executive Brief
                      </span>
                    </div>
                    <p className="font-body text-body-md text-slate-300 line-clamp-3">
                      {sampleSummary.executiveSummary}
                    </p>
                    <button
                      type="button"
                      onClick={() => onEnterWorkspace("ai-summarizer")}
                      className="group mt-0.5 self-start inline-flex items-center gap-1 font-label text-label-md text-soft-lavender hover:text-white transition-colors"
                    >
                      <span>Launch Summarizer</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                    </button>
                  </div>

                  <div className="rounded-xl border border-outline bg-surface p-4 shadow-[0_10px_28px_rgba(11,16,32,0.06)] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-md text-brand-indigo">
                        Prompt Template
                      </span>
                      <Terminal className="w-3.5 h-3.5 text-brand-indigo shrink-0" />
                    </div>
                    <p className="font-title text-title-md text-primary truncate">
                      {sampleTemplate.name}
                    </p>
                    <span className="font-label text-label-sm text-on-surface-muted capitalize">
                      {sampleTemplate.promptingMode} ·{" "}
                      {sampleTemplate.outputFormat}
                    </span>
                  </div>
                </motion.div>
              </RevealSection>
            </div>
          </section>

          {/* 3.5 How Intelligence AI Works Section */}
          <section
            id="workflow"
            ref={workflowRef}
            aria-labelledby="workflow-heading"
            className="scroll-mt-20 bg-navy text-white relative overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-electric-violet/45 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 right-1/4 w-96 h-96 rounded-full bg-electric-violet/14 blur-[110px]"
            />
            <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-20 lg:py-24 relative z-10 flex flex-col gap-12">
              <RevealSection className="flex flex-col gap-3 max-w-xl">
                <span className="font-label text-label-md text-soft-lavender">
                  Workflow
                </span>
                <h2
                  id="workflow-heading"
                  className="font-headline text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.2] tracking-[-0.02em] font-semibold text-white text-balance"
                >
                  From Idea to Intelligence.
                </h2>
              </RevealSection>

              {/* Desktop Horizontal Connected Timeline & Mobile Vertical Timeline */}
              <div className="relative">
                {/* Base Horizontal Track (Desktop) */}
                <div
                  aria-hidden="true"
                  className="hidden lg:block absolute top-[18px] left-4 right-4 h-[1px] bg-white/10"
                />
                {/* Scroll-Linked Progressive Horizontal Track (Desktop) */}
                <motion.div
                  aria-hidden="true"
                  style={{
                    scaleX: workflowLineProgress,
                    transformOrigin: "left",
                  }}
                  className="hidden lg:block absolute top-[18px] left-4 right-4 h-[2px] rounded-full bg-gradient-to-r from-electric-violet via-electric-blue to-subtle-cyan/80 shadow-[0_0_12px_rgba(121,91,255,0.5)]"
                />

                <RevealStagger
                  staggerDelay={0.09}
                  className="grid grid-cols-1 lg:grid-cols-4 gap-8 lg:gap-6 relative"
                >
                  {WORKFLOW_STEPS.map((item, idx) => (
                    <RevealItem
                      key={item.step}
                      className="group relative pl-12 lg:pl-0 flex flex-col gap-3"
                    >
                      {/* Mobile Vertical Base + Scroll-Animated Connector */}
                      {idx < WORKFLOW_STEPS.length - 1 && (
                        <>
                          <span
                            aria-hidden="true"
                            className="lg:hidden absolute left-[17px] top-10 -bottom-6 w-[1px] bg-white/12"
                          />
                          <motion.span
                            aria-hidden="true"
                            style={{
                              scaleY: workflowLineProgress,
                              transformOrigin: "top",
                            }}
                            className="lg:hidden absolute left-[17px] top-10 -bottom-6 w-[1.5px] bg-gradient-to-b from-electric-violet via-electric-blue to-subtle-cyan/70"
                          />
                        </>
                      )}

                      {/* Step Number Node */}
                      <div className="absolute left-0 top-0 lg:static w-9 h-9 rounded-full bg-charcoal-navy border border-electric-violet/65 ring-4 ring-navy flex items-center justify-center font-mono text-mono-sm text-soft-lavender shadow-[0_0_22px_rgba(121,91,255,0.3)] group-hover:border-subtle-cyan/80 group-hover:text-white group-hover:shadow-[0_0_26px_rgba(86,216,232,0.4)] transition-all duration-200">
                        {item.step}
                      </div>

                      <h3 className="font-title text-title-lg text-white pt-1 lg:pt-2 group-hover:text-soft-lavender transition-colors duration-200">
                        {item.title}
                      </h3>
                      <p className="font-body text-body-md text-slate-300 leading-relaxed">
                        {item.detail}
                      </p>
                    </RevealItem>
                  ))}
                </RevealStagger>
              </div>
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-electric-blue/35 to-transparent"
            />
          </section>

          {/* 3.6 Core Features Section */}
          <section
            id="capabilities"
            aria-labelledby="features-heading"
            className="scroll-mt-20 relative bg-surface text-on-surface"
          >
            <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-20 lg:py-28 flex flex-col gap-12">
              <RevealSection className="max-w-2xl flex flex-col gap-3">
                <span className="font-label text-label-md text-brand-indigo">
                  Core Capabilities
                </span>
                <h2
                  id="features-heading"
                  className="font-headline text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.2] tracking-[-0.02em] font-semibold text-primary text-balance"
                >
                  Everything You Need, In One Intelligent Workspace.
                </h2>
                <p className="font-body text-body-lg text-on-surface-muted text-pretty">
                  Powerful AI capabilities, thoughtfully brought together in one
                  place.
                </p>
              </RevealSection>

              {/* Asymmetric Bento-Style Architectural Grid */}
              <RevealStagger
                staggerDelay={0.08}
                className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch"
              >
                <RevealItem className="md:col-span-7">
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("ai-chat")}
                    className="group relative w-full h-full text-left rounded-2xl border border-outline bg-surface-card p-7 flex flex-col justify-between gap-6 shadow-[0_4px_20px_rgba(11,16,32,0.04)] hover:-translate-y-1.5 hover:border-electric-violet/65 hover:shadow-[0_22px_48px_rgba(121,91,255,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-200 overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-electric-violet to-electric-blue opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-12 -top-12 w-44 h-44 rounded-full bg-gradient-to-br from-electric-violet/12 to-electric-blue/5 transition-transform duration-300 group-hover:scale-125"
                    />
                    <div className="flex items-start justify-between gap-4 relative z-10">
                      <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-primary-container text-brand-indigo group-hover:bg-gradient-to-br group-hover:from-electric-violet group-hover:to-electric-blue group-hover:text-white group-hover:shadow-[0_8px_20px_rgba(121,91,255,0.3)] transition-all duration-200 group-hover:scale-105 group-hover:-rotate-3">
                        <MessageSquare className="w-5 h-5" />
                      </span>
                      <ArrowRight className="w-5 h-5 text-on-surface-muted group-hover:text-brand-indigo group-hover:translate-x-1 transition-all duration-200" />
                    </div>
                    <div className="flex flex-col gap-2 relative z-10">
                      <h3 className="font-headline text-title-lg text-primary">
                        AI Conversations
                      </h3>
                      <p className="font-body text-body-md text-on-surface-muted max-w-lg leading-relaxed">
                        Engage in intelligent, context-aware conversations that
                        help you explore ideas and solve problems.
                      </p>
                    </div>
                  </button>
                </RevealItem>

                <RevealItem className="md:col-span-5">
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("document-intelligence")}
                    className="group relative w-full h-full text-left rounded-2xl border border-outline bg-surface-card p-7 flex flex-col justify-between gap-6 shadow-[0_4px_20px_rgba(11,16,32,0.04)] hover:-translate-y-1.5 hover:border-electric-blue/65 hover:shadow-[0_22px_48px_rgba(77,141,255,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-200 overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-electric-blue to-subtle-cyan opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-12 -top-12 w-44 h-44 rounded-full bg-gradient-to-br from-electric-blue/12 to-subtle-cyan/5 transition-transform duration-300 group-hover:scale-125"
                    />
                    <div className="flex items-start justify-between gap-4 relative z-10">
                      <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-primary-container text-brand-indigo group-hover:bg-gradient-to-br group-hover:from-electric-blue group-hover:to-subtle-cyan group-hover:text-white group-hover:shadow-[0_8px_20px_rgba(77,141,255,0.3)] transition-all duration-200 group-hover:scale-105 group-hover:-rotate-3">
                        <FileSearch className="w-5 h-5" />
                      </span>
                      <ArrowRight className="w-5 h-5 text-on-surface-muted group-hover:text-electric-blue group-hover:translate-x-1 transition-all duration-200" />
                    </div>
                    <div className="flex flex-col gap-2 relative z-10">
                      <h3 className="font-headline text-title-lg text-primary">
                        Document Intelligence
                      </h3>
                      <p className="font-body text-body-md text-on-surface-muted leading-relaxed">
                        Upload documents, discover relevant information and get
                        source-grounded answers through intelligent retrieval.
                      </p>
                    </div>
                  </button>
                </RevealItem>

                <RevealItem className="md:col-span-5">
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("ai-summarizer")}
                    className="group relative w-full h-full text-left rounded-2xl border border-outline bg-surface-card p-7 flex flex-col justify-between gap-6 shadow-[0_4px_20px_rgba(11,16,32,0.04)] hover:-translate-y-1.5 hover:border-electric-violet/65 hover:shadow-[0_22px_48px_rgba(121,91,255,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-200 overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-soft-lavender to-electric-violet opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-12 -top-12 w-44 h-44 rounded-full bg-gradient-to-br from-soft-lavender/15 to-electric-violet/5 transition-transform duration-300 group-hover:scale-125"
                    />
                    <div className="flex items-start justify-between gap-4 relative z-10">
                      <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-primary-container text-brand-indigo group-hover:bg-gradient-to-br group-hover:from-electric-violet group-hover:to-electric-blue group-hover:text-white group-hover:shadow-[0_8px_20px_rgba(121,91,255,0.3)] transition-all duration-200 group-hover:scale-105 group-hover:-rotate-3">
                        <Sparkles className="w-5 h-5" />
                      </span>
                      <ArrowRight className="w-5 h-5 text-on-surface-muted group-hover:text-brand-indigo group-hover:translate-x-1 transition-all duration-200" />
                    </div>
                    <div className="flex flex-col gap-2 relative z-10">
                      <h3 className="font-headline text-title-lg text-primary">
                        Smart Summarization
                      </h3>
                      <p className="font-body text-body-md text-on-surface-muted leading-relaxed">
                        Transform lengthy content into concise summaries,
                        important insights and actionable takeaways.
                      </p>
                    </div>
                  </button>
                </RevealItem>

                <RevealItem className="md:col-span-7">
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("prompt-studio")}
                    className="group relative w-full h-full text-left rounded-2xl border border-outline bg-surface-card p-7 flex flex-col justify-between gap-6 shadow-[0_4px_20px_rgba(11,16,32,0.04)] hover:-translate-y-1.5 hover:border-electric-blue/65 hover:shadow-[0_22px_48px_rgba(77,141,255,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-200 overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-electric-blue to-electric-violet opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-12 -top-12 w-44 h-44 rounded-full bg-gradient-to-br from-electric-blue/12 to-electric-violet/5 transition-transform duration-300 group-hover:scale-125"
                    />
                    <div className="flex items-start justify-between gap-4 relative z-10">
                      <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-primary-container text-brand-indigo group-hover:bg-gradient-to-br group-hover:from-electric-violet group-hover:to-electric-blue group-hover:text-white group-hover:shadow-[0_8px_20px_rgba(77,141,255,0.3)] transition-all duration-200 group-hover:scale-105 group-hover:-rotate-3">
                        <Terminal className="w-5 h-5" />
                      </span>
                      <ArrowRight className="w-5 h-5 text-on-surface-muted group-hover:text-brand-indigo group-hover:translate-x-1 transition-all duration-200" />
                    </div>
                    <div className="flex flex-col gap-2 relative z-10">
                      <h3 className="font-headline text-title-lg text-primary">
                        Prompt Engineering
                      </h3>
                      <p className="font-body text-body-md text-on-surface-muted max-w-lg leading-relaxed">
                        Create, experiment with and optimize prompts using
                        structured prompting techniques.
                      </p>
                    </div>
                  </button>
                </RevealItem>
              </RevealStagger>
            </div>
          </section>

          {/* 3.7 Final Call To Action (Midnight Navy + Radial Glow) */}
          <section
            aria-labelledby="cta-heading"
            className="bg-midnight text-white relative overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-electric-violet/50 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="w-[580px] h-[340px] rounded-full bg-gradient-to-r from-electric-violet/26 via-electric-blue/20 to-subtle-cyan/18 blur-[120px] anim-glow-breathe" />
              <div
                className="absolute inset-0 opacity-[0.06]"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, rgba(169,154,255,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(77,141,255,0.22) 1px, transparent 1px)",
                  backgroundSize: "64px 64px",
                  maskImage:
                    "radial-gradient(ellipse 65% 65% at 50% 50%, black 25%, transparent 100%)",
                }}
              />
            </div>

            <RevealSection className="max-w-4xl mx-auto px-gutter-md lg:px-gutter-xl py-24 lg:py-28 flex flex-col items-center text-center gap-6 relative z-10">
              <h2
                id="cta-heading"
                className="font-display text-[clamp(1.85rem,3.4vw,2.85rem)] leading-[1.15] tracking-[-0.025em] font-semibold text-white text-balance"
              >
                Think Beyond. Create Without Limits.
              </h2>
              <p className="font-body text-body-lg text-slate-300 max-w-xl text-pretty">
                Bring your ideas, documents and creativity together with
                Intelligence AI.
              </p>
              <button
                type="button"
                onClick={() => onEnterWorkspace("overview")}
                className="cta-sheen group mt-2 inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-[10px] bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-lg shadow-[0_12px_36px_rgba(121,91,255,0.42)] hover:shadow-[0_16px_44px_rgba(121,91,255,0.52)] hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-lavender transition-all duration-150 whitespace-nowrap"
              >
                <span>Enter Intelligence AI</span>
                <ArrowRight
                  className="w-[18px] h-[18px] transition-transform duration-150 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </button>
            </RevealSection>
          </section>
        </main>

        {/* 3.8 Professional Footer */}
        <footer className="bg-[#070B16] text-slate-300 border-t border-white/10">
          <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-14 flex flex-col gap-10">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
              <div className="md:col-span-5 flex flex-col gap-3">
                <a
                  href="#home"
                  aria-label="Intelligence AI"
                  className="inline-flex items-center self-start transition-opacity duration-150 hover:opacity-90"
                >
                  <BrandMark size="md" />
                </a>
                <p className="font-title text-title-md text-white">
                  One Platform. Limitless Intelligence.
                </p>
                <p className="font-body text-body-md text-slate-400 max-w-sm leading-relaxed">
                  An integrated AI workspace unifying streaming conversations,
                  source-grounded document retrieval, executive summarization,
                  and structured prompt engineering.
                </p>
              </div>

              <div className="md:col-span-3 flex flex-col gap-3">
                <h3 className="font-title text-title-md text-white">
                  Platform
                </h3>
                <nav
                  aria-label="Footer platform navigation"
                  className="flex flex-col gap-2"
                >
                  <a
                    href="#home"
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors self-start"
                  >
                    Home
                  </a>
                  <a
                    href="#about"
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors self-start"
                  >
                    About
                  </a>
                  <button
                    type="button"
                    onClick={() => setSignInOpen(true)}
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors self-start"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("overview")}
                    className="font-body text-body-md text-soft-lavender hover:text-white transition-colors self-start"
                  >
                    Get Started
                  </button>
                </nav>
              </div>

              <div className="md:col-span-4 flex flex-col gap-3">
                <h3 className="font-title text-title-md text-white">
                  Workspace Modules
                </h3>
                <nav
                  aria-label="Footer module navigation"
                  className="grid grid-cols-2 gap-x-4 gap-y-2"
                >
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("ai-chat")}
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors text-left"
                  >
                    AI Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("document-intelligence")}
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors text-left"
                  >
                    Document AI
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("ai-summarizer")}
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors text-left"
                  >
                    AI Summarizer
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("content-analysis")}
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors text-left"
                  >
                    Content Analysis
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("prompt-studio")}
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors text-left"
                  >
                    Prompt Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace("conversation-history")}
                    className="font-body text-body-md text-slate-400 hover:text-white transition-colors text-left"
                  >
                    History
                  </button>
                </nav>
              </div>
            </div>

            <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="font-label text-label-md text-slate-400">
                © 2026 Intelligence AI. All rights reserved.
              </p>
              <div className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => setPolicyModal("privacy")}
                  className="font-label text-label-md text-slate-400 hover:text-white transition-colors"
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => setPolicyModal("terms")}
                  className="font-label text-label-md text-slate-400 hover:text-white transition-colors"
                >
                  Terms
                </button>
              </div>
            </div>
          </div>
        </footer>

        {/* Animated Sign In Modal */}
        <AnimatePresence>
          {signInOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-50 bg-[#0B1020]/70 backdrop-blur-sm flex items-center justify-center p-gutter-md"
              role="dialog"
              aria-modal="true"
              aria-labelledby="signin-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) setSignInOpen(false);
              }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: EASE_CINEMATIC }}
                className="bg-surface-card border border-outline rounded-2xl shadow-2xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex items-center gap-3">
                    <BrandMark size="md" />
                    <div className="flex flex-col gap-0.5">
                      <h2
                        id="signin-title"
                        className="font-headline text-headline-md text-primary"
                      >
                        Sign in
                      </h2>
                      <p className="font-body text-body-md text-on-surface-muted">
                        Enter your workspace credentials to continue.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close sign in dialog"
                    onClick={() => setSignInOpen(false)}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] text-on-surface-muted hover:bg-surface-hover hover:text-on-surface transition-colors"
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
                      autoFocus
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (emailError) setEmailError(null);
                      }}
                      className="w-full rounded-[10px] bg-surface border border-outline px-3 py-2.5 font-body text-body-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/20 focus:outline-none transition-all"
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
                      className="w-full rounded-[10px] bg-surface border border-outline px-3 py-2.5 font-body text-body-md text-on-surface focus:bg-surface-card focus:border-brand-indigo focus:ring-2 focus:ring-brand-indigo/20 focus:outline-none transition-all"
                    />
                  </label>

                  {emailError && (
                    <p className="font-label text-label-md text-error">
                      {emailError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-[10px] bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-lg shadow-md hover:brightness-110 active:scale-[0.99] transition-all duration-150"
                  >
                    Open Workspace
                  </button>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Animated Privacy / Terms Info Modal */}
        <AnimatePresence>
          {policyModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-50 bg-[#0B1020]/70 backdrop-blur-sm flex items-center justify-center p-gutter-md"
              role="dialog"
              aria-modal="true"
              aria-labelledby="policy-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPolicyModal(null);
              }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: EASE_CINEMATIC }}
                className="bg-surface-card border border-outline rounded-2xl shadow-2xl w-full max-w-lg p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <BrandMark size="sm" />
                    <h2
                      id="policy-title"
                      className="font-headline text-headline-md text-primary"
                    >
                      {policyModal === "privacy"
                        ? "Privacy Policy"
                        : "Terms of Service"}
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close dialog"
                    onClick={() => setPolicyModal(null)}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] text-on-surface-muted hover:bg-surface-hover hover:text-on-surface transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <p className="font-body text-body-md text-on-surface-muted leading-relaxed">
                  {policyModal === "privacy"
                    ? "Intelligence AI keeps API keys strictly on the backend server. Documents uploaded for vector indexing are stored securely with embeddings managed in PostgreSQL pgvector."
                    : "Intelligence AI provides AI-assisted conversation, document intelligence, summarization, and prompt engineering tools. Always verify source excerpts before external publication."}
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setPolicyModal(null)}
                    className="px-gutter-md py-2 rounded-[10px] bg-midnight text-white font-label text-label-lg hover:bg-navy transition-colors duration-150"
                  >
                    Close
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
  );
};
