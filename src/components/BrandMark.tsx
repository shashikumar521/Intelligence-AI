import React, { useState } from "react";

export const OFFICIAL_LOGO_PATH = "/intelligence-ai-logo.png";
export const OFFICIAL_LOCKUP_PATH = "/intelligence-ai-lockup.png";
export const OFFICIAL_EMBLEM_PATH = "/intelligence-ai-emblem.png";

export type BrandMarkVariant = "emblem" | "lockup";
export type BrandMarkSurface = "light" | "dark";
export type BrandMarkSize = "xs" | "sm" | "md" | "lg" | "xl";

interface BrandMarkProps {
  variant?: BrandMarkVariant;
  surface?: BrandMarkSurface;
  size?: BrandMarkSize;
  className?: string;
}

const EMBLEM_SIZE_CLASSES: Record<BrandMarkSize, string> = {
  xs: "w-7 h-7 rounded-[8px] p-[3px]",
  sm: "w-8 h-8 rounded-[9px] p-[3px]",
  md: "w-10 h-10 rounded-[11px] p-1",
  lg: "w-12 h-12 rounded-xl p-1",
  xl: "w-14 h-14 rounded-2xl p-1.5",
};

const LOCKUP_SIZE_CLASSES: Record<BrandMarkSize, string> = {
  xs: "h-9 aspect-[732/551] rounded-[9px] px-1.5 py-1",
  sm: "h-10 aspect-[732/551] rounded-[10px] px-2 py-1",
  md: "h-12 aspect-[732/551] rounded-xl px-2.5 py-1.5",
  lg: "h-14 sm:h-[60px] aspect-[732/551] rounded-xl px-3 py-1.5",
  xl: "h-20 aspect-[732/551] rounded-2xl px-3.5 py-2",
};

export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = "emblem",
  surface = "light",
  size = "md",
  className = "",
}) => {
  const isLockup = variant === "lockup";
  const src = isLockup ? OFFICIAL_LOCKUP_PATH : OFFICIAL_EMBLEM_PATH;
  const sizeClass = isLockup
    ? LOCKUP_SIZE_CLASSES[size]
    : EMBLEM_SIZE_CLASSES[size];

  const surfaceClass =
    surface === "dark"
      ? "bg-[#FDFBFC] border border-white/25 shadow-[0_6px_22px_-6px_rgba(121,91,255,0.45)]"
      : "bg-[#FDFBFC] border border-outline/75 shadow-xs";

  return (
    <span
      className={`inline-flex items-center justify-center ${sizeClass} ${surfaceClass} overflow-hidden shrink-0 select-none ${className}`}
    >
      <img
        src={src}
        alt="Intelligence AI"
        width={isLockup ? 732 : 440}
        height={isLockup ? 551 : 440}
        decoding="async"
        className="w-full h-full object-contain"
      />
    </span>
  );
};

export const BrandLogo = BrandMark;

interface VisualFrameProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
  loading?: "eager" | "lazy";
  decoding?: "async" | "sync" | "auto";
}

export const VisualFrame: React.FC<VisualFrameProps> = ({
  src,
  alt,
  className = "",
  fallbackTitle,
  loading = "eager",
  decoding = "async",
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-primary-container via-surface to-secondary-container text-primary p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <BrandMark variant="lockup" size="lg" surface="light" />
        <span className="mt-3 font-headline text-title-md text-primary text-center">
          {fallbackTitle}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding={decoding}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
