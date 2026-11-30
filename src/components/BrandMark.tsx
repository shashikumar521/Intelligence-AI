import React, { useState } from "react";

export const OFFICIAL_LOGO_PATH = "/intelligence-ai-logo.png";

interface BrandMarkProps {
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = "md",
  className = "",
}) => {
  const boxClass =
    size === "xs"
      ? "w-7 h-7 rounded-[8px]"
      : size === "sm"
      ? "w-8 h-8 rounded-[8px]"
      : size === "lg"
      ? "w-11 h-11 sm:w-12 sm:h-12 rounded-[10px]"
      : size === "xl"
      ? "w-14 h-14 rounded-xl"
      : "w-10 h-10 rounded-[10px]";

  return (
    <span
      className={`inline-flex items-center justify-center ${boxClass} bg-[#12161E] border border-outline/80 overflow-hidden shadow-sm shrink-0 ${className}`}
    >
      <img
        src={OFFICIAL_LOGO_PATH}
        alt="Intelligence AI"
        className="w-full h-full object-contain"
      />
    </span>
  );
};

interface VisualFrameProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}

export const VisualFrame: React.FC<VisualFrameProps> = ({
  src,
  alt,
  className = "",
  fallbackTitle,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-primary-container via-surface to-secondary-container text-primary p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <BrandMark size="xl" />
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
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
