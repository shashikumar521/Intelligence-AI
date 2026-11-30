import React from "react";
import { motion } from "motion/react";
import { BrandMark } from "./BrandMark";

export const EASE_CINEMATIC = [0.16, 1, 0.3, 1] as const;

export const VIEWPORT_ONCE = {
  once: true,
  amount: 0.15,
} as const;

interface RevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}

export const RevealSection: React.FC<RevealSectionProps> = ({
  children,
  className = "",
  delay = 0,
  y = 20,
}) => (
  <motion.div
    initial={{ opacity: 0, y }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={VIEWPORT_ONCE}
    transition={{ duration: 0.55, delay, ease: EASE_CINEMATIC }}
    className={className}
  >
    {children}
  </motion.div>
);

interface RevealStaggerProps {
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
}

export const RevealStagger: React.FC<RevealStaggerProps> = ({
  children,
  className = "",
  staggerDelay = 0.08,
}) => (
  <motion.div
    initial="hidden"
    whileInView="visible"
    viewport={VIEWPORT_ONCE}
    variants={{
      hidden: {},
      visible: {
        transition: {
          staggerChildren: staggerDelay,
        },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const RevealItem: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = "" }) => (
  <motion.div
    variants={{
      hidden: { opacity: 0, y: 18 },
      visible: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.5, ease: EASE_CINEMATIC },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const MaskReveal: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
}> = ({ children, className = "", delay = 0 }) => (
  <motion.div
    initial={{ opacity: 0, clipPath: "inset(8% 0% 8% 0% round 16px)", scale: 0.98 }}
    whileInView={{ opacity: 1, clipPath: "inset(0% 0% 0% 0% round 16px)", scale: 1 }}
    viewport={VIEWPORT_ONCE}
    transition={{ duration: 0.7, delay, ease: EASE_CINEMATIC }}
    className={className}
  >
    {children}
  </motion.div>
);

export const BrandedLoader: React.FC<{
  label?: string;
  compact?: boolean;
  surface?: "light" | "dark";
}> = ({
  label = "Intelligence AI is processing...",
  compact = false,
  surface = "light",
}) => (
  <div
    className={`flex items-center gap-3 ${compact ? "py-1" : "py-4"}`}
    role="status"
    aria-live="polite"
  >
    <div className="relative inline-flex items-center justify-center shrink-0">
      <span
        aria-hidden="true"
        className="absolute -inset-1 rounded-[12px] bg-gradient-to-tr from-electric-violet/45 via-electric-blue/35 to-subtle-cyan/40 blur-[4px] anim-glow-breathe"
      />
      <BrandMark
        variant="emblem"
        surface={surface}
        size={compact ? "xs" : "sm"}
        className="relative"
      />
    </div>
    <span
      className={`font-body text-body-md ${
        surface === "dark" ? "text-slate-200" : "text-on-surface-muted"
      }`}
    >
      {label}
    </span>
  </div>
);
