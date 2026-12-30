"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

import { cn } from "@/lib/utils";

type CopyCodeButtonProps = {
  code: string;
  label?: string;
  className?: string;
};

export function CopyCodeButton({ code, label = "Copy code", className }: CopyCodeButtonProps) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timeout.current) clearTimeout(timeout.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setFailed(false);
      if (timeout.current) clearTimeout(timeout.current);
      timeout.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setFailed(true);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-line bg-paper-strong px-3 py-1.5 text-xs font-bold text-ink transition hover:border-ink focus-visible:ring-4 focus-visible:ring-acid",
        className,
      )}
      aria-label={copied ? "Class code copied" : `${label} ${code}`}
    >
      {copied ? (
        <>
          <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
          Copied!
        </>
      ) : (
        <>
          <Copy className="size-3.5" aria-hidden="true" />
          {failed ? "Press Ctrl+C to copy" : label}
        </>
      )}
      <span className="sr-only" aria-live="polite">
        {copied ? "Class code copied." : ""}
      </span>
    </button>
  );
}
