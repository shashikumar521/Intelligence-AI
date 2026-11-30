import React from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { BrandMark } from "./BrandMark";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message:
        error?.message ||
        "An unexpected rendering error occurred inside the workspace.",
    };
  }

  override componentDidCatch(error: Error): void {
    console.error("[ErrorBoundary] Caught rendering error:", error.message);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-midnight text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-charcoal-navy border border-white/15 p-7 shadow-2xl flex flex-col gap-5 text-center items-center">
            <BrandMark variant="lockup" size="lg" surface="dark" />
            <span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-error/15 text-rose-300 border border-rose-400/25">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-2">
              <h1 className="font-headline text-headline-md text-white">
                Something went wrong
              </h1>
              <p className="font-body text-body-md text-slate-300 leading-relaxed">
                {this.state.message}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-electric-violet to-electric-blue text-white font-label text-label-lg hover:brightness-110 transition-all"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Reload Workspace</span>
              </button>
              <a
                href="/"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/8 border border-white/15 text-white font-label text-label-lg hover:bg-white/14 transition-all"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
                <span>Return Home</span>
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
