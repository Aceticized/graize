import Link from "next/link";

import { cn } from "@/lib/utils";

type LogoProps = {
  inverted?: boolean;
  href?: string;
  className?: string;
};

export function Logo({ inverted = false, href = "/", className }: LogoProps) {
  return (
    <Link
      href={href}
      aria-label="Graize home"
      className={cn(
        "inline-flex items-center gap-2 rounded-2xl focus-visible:ring-4 focus-visible:ring-sun",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative grid size-10 place-items-center rounded-[14px] font-display text-[26px] font-bold leading-none",
          inverted ? "bg-sun text-ink" : "bg-sky text-white",
        )}
      >
        <span className="pb-0.5">g</span>
        <span
          className={cn(
            "absolute right-1 top-1 size-2 rounded-full",
            inverted ? "bg-clay" : "bg-sun",
          )}
        />
      </span>
      <span
        className={cn(
          "font-display text-[24px] font-bold leading-none tracking-[-0.02em]",
          inverted ? "text-white" : "text-ink",
        )}
      >
        graize
        <span className={inverted ? "text-sun" : "text-sky"}>!</span>
      </span>
    </Link>
  );
}
