import { cn } from "@/lib/utils";

type MascotProps = {
  className?: string;
  mood?: "happy" | "cheer";
  title?: string;
};

/**
 * Pip, Graize's friendly learning star. Purely decorative unless a title is
 * provided (then it is exposed as an image with that label).
 */
export function Mascot({ className, mood = "happy", title }: MascotProps) {
  const labelled = Boolean(title);

  return (
    <svg
      viewBox="0 0 220 220"
      className={cn("h-auto w-full", className)}
      role={labelled ? "img" : undefined}
      aria-label={title}
      aria-hidden={labelled ? undefined : true}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* soft shadow */}
      <ellipse cx="110" cy="199" rx="62" ry="12" fill="#2B2A4C" opacity="0.12" />

      {/* little waving arms */}
      <path
        d="M38 112c-12-8-22-8-27-1-3 5 0 11 7 15 8 4 18 3 27-2"
        fill="#FFD447"
        stroke="#2B2A4C"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M182 112c12-8 22-8 27-1 3 5 0 11-7 15-8 4-18 3-27-2"
        fill="#FFD447"
        stroke="#2B2A4C"
        strokeWidth="7"
        strokeLinejoin="round"
      />

      {/* star body */}
      <path
        d="M110 20l23 43c3 6 9 10 16 11l48 7c9 1 13 12 6 19l-35 34c-5 5-7 12-6 19l8 48c2 10-8 17-17 12l-43-22c-6-3-13-3-19 0l-43 22c-9 5-19-2-17-12l8-48c1-7-1-14-6-19L5 100c-7-7-3-18 6-19l48-7c7-1 13-5 16-11l23-43c5-9 7-9 12 0z"
        fill="#FFD447"
        stroke="#2B2A4C"
        strokeWidth="8"
        strokeLinejoin="round"
      />
      {/* highlight */}
      <path
        d="M78 64c7-13 18-23 30-30"
        stroke="#FFF1BE"
        strokeWidth="9"
        strokeLinecap="round"
      />

      {/* cheeks */}
      <circle cx="73" cy="128" r="11" fill="#FF9A7E" opacity="0.75" />
      <circle cx="147" cy="128" r="11" fill="#FF9A7E" opacity="0.75" />

      {/* eyes */}
      <circle cx="87" cy="105" r="9" fill="#2B2A4C" />
      <circle cx="133" cy="105" r="9" fill="#2B2A4C" />
      <circle cx="90" cy="102" r="3" fill="#FFFFFF" />
      <circle cx="136" cy="102" r="3" fill="#FFFFFF" />

      {/* mouth */}
      {mood === "cheer" ? (
        <path
          d="M88 122c5 10 39 10 44 0 1 13-10 23-22 23s-23-10-22-23z"
          fill="#2B2A4C"
        />
      ) : (
        <path
          d="M88 123c7 11 37 11 44 0"
          stroke="#2B2A4C"
          strokeWidth="7"
          strokeLinecap="round"
        />
      )}
      {mood === "cheer" && (
        <path
          d="M98 139c7 5 17 5 24 0"
          stroke="#FF7A59"
          strokeWidth="6"
          strokeLinecap="round"
        />
      )}

      {/* sparkle */}
      <path
        d="M184 42l4 10 10 4-10 4-4 10-4-10-10-4 10-4 4-10z"
        fill="#4C6FFF"
      />
      <circle cx="33" cy="62" r="6" fill="#2FBF8F" />
    </svg>
  );
}
