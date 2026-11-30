import React from "react";
import { motion } from "motion/react";
import { BrandMark } from "./BrandMark";
import { EASE_CINEMATIC } from "./MotionPrimitives";

interface EmptyStateProps {
  icon?: React.FC<{ className?: string }>;
  title: string;
  description: string;
  primaryAction?: {
    label: string;
    onClick: () => void;
    icon?: React.FC<{ className?: string }>;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  compact?: boolean;
  children?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  compact = false,
  children,
}) => {
  const PrimaryIcon = primaryAction?.icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_CINEMATIC }}
      className={`flex flex-col items-center text-center justify-center ${
        compact ? "py-7 px-4 gap-3" : "py-10 px-6 gap-4"
      }`}
    >
      <div className="relative inline-flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute -inset-2 rounded-2xl bg-gradient-to-tr from-electric-violet/15 via-electric-blue/12 to-subtle-cyan/15 blur-md"
        />
        {Icon ? (
          <span
            className={`relative inline-flex items-center justify-center rounded-2xl bg-[#0B1020] text-soft-lavender border border-white/15 shadow-sm ${
              compact ? "w-11 h-11" : "w-14 h-14"
            }`}
          >
            <Icon className={compact ? "w-5 h-5" : "w-6 h-6"} aria-hidden="true" />
          </span>
        ) : (
          <BrandMark
            variant="emblem"
            surface="light"
            size={compact ? "md" : "lg"}
            className="relative"
          />
        )}
      </div>

      <div className="max-w-md flex flex-col gap-1.5">
        <h3
          className={`font-headline text-primary ${
            compact ? "text-title-md" : "text-headline-md"
          }`}
        >
          {title}
        </h3>
        <p className="font-body text-body-md text-on-surface-muted leading-relaxed text-pretty">
          {description}
        </p>
      </div>

      {(primaryAction || secondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-md shadow-sm hover:brightness-105 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-all duration-150"
            >
              {PrimaryIcon && (
                <PrimaryIcon className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{primaryAction.label}</span>
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-outline bg-surface-card text-on-surface font-label text-label-md hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo transition-colors duration-150"
            >
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}

      {children}
    </motion.div>
  );
};
