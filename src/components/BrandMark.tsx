import React, { useState } from "react";

interface BrandMarkProps {
  size?: "sm" | "md" | "lg";
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = "md" }) => {
  const boxClass =
    size === "sm"
      ? "w-7 h-7"
      : size === "lg"
      ? "w-9 h-9"
      : "w-8 h-8";
  const iconSize = size === "sm" ? 15 : size === "lg" ? 20 : 18;

  return (
    <span
      className={`inline-flex items-center justify-center ${boxClass} rounded bg-gradient-to-br from-brand-indigo to-brand-violet text-on-primary shadow-sm shrink-0`}
      aria-hidden="true"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M12 2.5L20.5 7.5V16.5L12 21.5L3.5 16.5V7.5L12 2.5Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M12 7L16.5 12L12 17L7.5 12L12 7Z"
          fill="currentColor"
        />
        <circle cx="12" cy="12" r="1.5" fill="#151B35" />
      </svg>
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
        <BrandMark size="lg" />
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
