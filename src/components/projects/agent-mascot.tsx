import type { MascotId } from "@/lib/projects/blocks";
import { cn } from "@/lib/utils";

export type AgentMood = "happy" | "cheer";

type AgentMascotProps = {
  mascot: MascotId;
  mood?: AgentMood;
  className?: string;
  title?: string;
};

const INK = "#2B2A4C";

/**
 * The six original Graize agent characters. Each agent picks one look and
 * keeps it everywhere: the office, the agent list, project cards, and the
 * published-project showcase.
 */
export function AgentMascot({
  mascot,
  mood = "happy",
  className,
  title,
}: AgentMascotProps) {
  const labelled = Boolean(title);
  const cheer = mood === "cheer";

  return (
    <svg
      viewBox="0 0 120 120"
      className={cn("h-auto w-full", className)}
      role={labelled ? "img" : undefined}
      aria-label={title}
      aria-hidden={labelled ? undefined : true}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <ellipse cx="60" cy="110" rx="31" ry="6" fill={INK} opacity="0.14" />
      {mascot === "pip" && (
        <g>
          <path
            d="M60 14L75.3 43L107.6 48.5L84.7 72L89.4 104.4L60 90L30.6 104.4L35.3 72L12.4 48.5L44.7 43L60 14Z"
            fill="#FFD447"
            stroke={INK}
            strokeWidth="5.5"
            strokeLinejoin="round"
          />
          <path
            d="M43 40L51 30"
            stroke="#FFF1BE"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle cx="39" cy="72" r="5" fill="#FF9A7E" opacity="0.8" />
          <circle cx="81" cy="72" r="5" fill="#FF9A7E" opacity="0.8" />
          {cheer ? (
            <>
              <path d="M42 62q5-6 10 0M68 62q5-6 10 0" stroke={INK} strokeWidth="4" strokeLinecap="round" />
              <path d="M50 71q10 13 20 0q-2 12-10 12t-10-12z" fill={INK} />
            </>
          ) : (
            <>
              <circle cx="47" cy="61" r="4.5" fill={INK} />
              <circle cx="73" cy="61" r="4.5" fill={INK} />
              <circle cx="48.5" cy="59.5" r="1.5" fill="#fff" />
              <circle cx="74.5" cy="59.5" r="1.5" fill="#fff" />
              <path d="M51 71q9 9 18 0" stroke={INK} strokeWidth="4" strokeLinecap="round" />
            </>
          )}
          <path d="M99 22l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6z" fill="#4C6FFF" />
        </g>
      )}

      {mascot === "kitty" && (
        <g>
          <ellipse cx="44" cy="102" rx="12" ry="7" fill="#FF9B7B" stroke={INK} strokeWidth="5" />
          <ellipse cx="76" cy="102" rx="12" ry="7" fill="#FF9B7B" stroke={INK} strokeWidth="5" />
          <path d="M27 49L31 16L54 34Z" fill="#FF9B7B" stroke={INK} strokeWidth="5.5" strokeLinejoin="round" />
          <path d="M93 49L89 16L66 34Z" fill="#FF9B7B" stroke={INK} strokeWidth="5.5" strokeLinejoin="round" />
          <path d="M34 40L36 26L46 34Z" fill="#FFD1C2" />
          <path d="M86 40L84 26L74 34Z" fill="#FFD1C2" />
          <circle cx="60" cy="64" r="37" fill="#FF9B7B" stroke={INK} strokeWidth="5.5" />
          <path d="M37 46q5-6 10 0M73 46q5-6 10 0" stroke="#E17055" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="60" cy="77" rx="19" ry="12" fill="#FFF6EC" />
          <path d="M22 67h15M22 76h15M98 67H83M98 76H83" stroke={INK} strokeWidth="3" strokeLinecap="round" />
          <circle cx="36" cy="73" r="4.5" fill="#FF7A59" opacity="0.65" />
          <circle cx="84" cy="73" r="4.5" fill="#FF7A59" opacity="0.65" />
          {cheer ? (
            <>
              <path d="M41 61q5-6 10 0M69 61q5-6 10 0" stroke={INK} strokeWidth="4" strokeLinecap="round" />
              <path d="M53 72q7 8 14 0q-1 10-7 10t-7-10z" fill={INK} />
            </>
          ) : (
            <>
              <circle cx="46" cy="60" r="4.5" fill={INK} />
              <circle cx="74" cy="60" r="4.5" fill={INK} />
              <circle cx="47.5" cy="58.5" r="1.5" fill="#fff" />
              <circle cx="75.5" cy="58.5" r="1.5" fill="#fff" />
              <path d="M54 72q6 6 12 0" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            </>
          )}
          <path d="M56 68h8l-4 5z" fill="#FF7A59" />
          <path d="M60 73v4M60 77q-4 4-8 1M60 77q4 4 8 1" stroke={INK} strokeWidth="3" strokeLinecap="round" />
        </g>
      )}

      {mascot === "froggy" && (
        <g>
          <ellipse cx="41" cy="37" rx="14" ry="14" fill="#5BD69B" stroke={INK} strokeWidth="5.5" />
          <ellipse cx="79" cy="37" rx="14" ry="14" fill="#5BD69B" stroke={INK} strokeWidth="5.5" />
          <ellipse cx="60" cy="71" rx="39" ry="34" fill="#5BD69B" stroke={INK} strokeWidth="5.5" />
          <ellipse cx="60" cy="88" rx="24" ry="14" fill="#DDF9EE" />
          <circle cx="41" cy="35" r="8" fill="#fff" />
          <circle cx="79" cy="35" r="8" fill="#fff" />
          {cheer ? (
            <>
              <path d="M36 37q5-6 10 0M74 37q5-6 10 0" stroke={INK} strokeWidth="4" strokeLinecap="round" />
              <path d="M41 75q19 20 38 0q-13 10-19 10t-19-10z" fill={INK} />
            </>
          ) : (
            <>
              <circle cx="42" cy="36" r="4" fill={INK} />
              <circle cx="78" cy="36" r="4" fill={INK} />
              <circle cx="43.5" cy="34.5" r="1.4" fill="#fff" />
              <circle cx="79.5" cy="34.5" r="1.4" fill="#fff" />
              <path d="M38 73q22 16 44 0" stroke={INK} strokeWidth="4" strokeLinecap="round" />
            </>
          )}
          <circle cx="28" cy="74" r="5" fill="#FF9A7E" opacity="0.7" />
          <circle cx="92" cy="74" r="5" fill="#FF9A7E" opacity="0.7" />
          <circle cx="53" cy="61" r="2" fill={INK} />
          <circle cx="67" cy="61" r="2" fill={INK} />
          <path d="M99 26l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5z" fill="#FFD447" />
        </g>
      )}

      {mascot === "bot" && (
        <g>
          <path d="M60 25V12" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <circle cx="60" cy="9" r="6" fill="#FFD447" stroke={INK} strokeWidth="4" />
          <rect x="9" y="49" width="12" height="24" rx="5" fill="#FFD447" stroke={INK} strokeWidth="5" />
          <rect x="99" y="49" width="12" height="24" rx="5" fill="#FFD447" stroke={INK} strokeWidth="5" />
          <rect x="34" y="93" width="16" height="12" rx="5" fill="#4C6FFF" stroke={INK} strokeWidth="5" />
          <rect x="70" y="93" width="16" height="12" rx="5" fill="#4C6FFF" stroke={INK} strokeWidth="5" />
          <rect x="18" y="25" width="84" height="68" rx="24" fill="#6EA8FF" stroke={INK} strokeWidth="5.5" />
          <path d="M31 39q8-7 16-8" stroke="#BBD5FF" strokeWidth="5" strokeLinecap="round" />
          <rect x="30" y="43" width="60" height="34" rx="15" fill={INK} />
          {cheer ? (
            <>
              <path d="M42 59q6-8 12 0M66 59q6-8 12 0" stroke="#FFD447" strokeWidth="4.5" strokeLinecap="round" />
              <path d="M50 66q10 10 20 0q-2 9-10 9t-10-9z" fill="#FFD447" />
            </>
          ) : (
            <>
              <circle cx="47" cy="58" r="5.5" fill="#FFD447" />
              <circle cx="73" cy="58" r="5.5" fill="#FFD447" />
              <circle cx="48.5" cy="56.5" r="1.6" fill="#fff" />
              <circle cx="74.5" cy="56.5" r="1.6" fill="#fff" />
              <path d="M50 66q10 8 20 0" stroke="#FFD447" strokeWidth="4" strokeLinecap="round" />
            </>
          )}
          <circle cx="26" cy="36" r="3" fill="#FFD447" />
          <circle cx="94" cy="36" r="3" fill="#FFD447" />
        </g>
      )}

      {mascot === "bear" && (
        <g>
          <ellipse cx="43" cy="101" rx="13" ry="8" fill="#A78BFA" stroke={INK} strokeWidth="5" />
          <ellipse cx="77" cy="101" rx="13" ry="8" fill="#A78BFA" stroke={INK} strokeWidth="5" />
          <circle cx="31" cy="33" r="15" fill="#A78BFA" stroke={INK} strokeWidth="5.5" />
          <circle cx="89" cy="33" r="15" fill="#A78BFA" stroke={INK} strokeWidth="5.5" />
          <circle cx="31" cy="33" r="7" fill="#D9CCFF" />
          <circle cx="89" cy="33" r="7" fill="#D9CCFF" />
          <circle cx="60" cy="64" r="37" fill="#A78BFA" stroke={INK} strokeWidth="5.5" />
          <ellipse cx="60" cy="77" rx="20" ry="14" fill="#F3EDFF" />
          <circle cx="35" cy="72" r="5" fill="#FF9A7E" opacity="0.6" />
          <circle cx="85" cy="72" r="5" fill="#FF9A7E" opacity="0.6" />
          {cheer ? (
            <>
              <path d="M41 61q5-6 10 0M69 61q5-6 10 0" stroke={INK} strokeWidth="4" strokeLinecap="round" />
              <path d="M53 76q7 8 14 0q-1 9-7 9t-7-9z" fill={INK} />
            </>
          ) : (
            <>
              <circle cx="46" cy="60" r="4.5" fill={INK} />
              <circle cx="74" cy="60" r="4.5" fill={INK} />
              <circle cx="47.5" cy="58.5" r="1.5" fill="#fff" />
              <circle cx="75.5" cy="58.5" r="1.5" fill="#fff" />
              <path d="M53 78q7 7 14 0" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            </>
          )}
          <ellipse cx="60" cy="71" rx="6.5" ry="4.5" fill={INK} />
          <path d="M60 75v4M60 79q-4 4-8 1M60 79q4 4 8 1" stroke={INK} strokeWidth="3" strokeLinecap="round" />
        </g>
      )}

      {mascot === "fox" && (
        <g>
          <path d="M22 53L30 13L55 33Z" fill="#FFA63D" stroke={INK} strokeWidth="5.5" strokeLinejoin="round" />
          <path d="M98 53L90 13L65 33Z" fill="#FFA63D" stroke={INK} strokeWidth="5.5" strokeLinejoin="round" />
          <path d="M29 42L33 23L46 34Z" fill="#5B3B2E" />
          <path d="M91 42L87 23L74 34Z" fill="#5B3B2E" />
          <circle cx="60" cy="64" r="36" fill="#FFA63D" stroke={INK} strokeWidth="5.5" />
          <path
            d="M26 67q6 27 34 31q28-4 34-31q-16 11-34 5q-18 6-34-5z"
            fill="#FFF6EC"
          />
          <circle cx="35" cy="72" r="4.5" fill="#FF7A59" opacity="0.6" />
          <circle cx="85" cy="72" r="4.5" fill="#FF7A59" opacity="0.6" />
          {cheer ? (
            <>
              <path d="M41 59q5-6 10 0M69 59q5-6 10 0" stroke={INK} strokeWidth="4" strokeLinecap="round" />
              <path d="M53 74q7 9 14 0q-1 10-7 10t-7-10z" fill={INK} />
            </>
          ) : (
            <>
              <circle cx="46" cy="58" r="4.5" fill={INK} />
              <circle cx="74" cy="58" r="4.5" fill={INK} />
              <circle cx="47.5" cy="56.5" r="1.5" fill="#fff" />
              <circle cx="75.5" cy="56.5" r="1.5" fill="#fff" />
              <path d="M53 73q7 6 14 0" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            </>
          )}
          <ellipse cx="60" cy="68" rx="6" ry="4.5" fill={INK} />
          <path d="M60 72v4" stroke={INK} strokeWidth="3" strokeLinecap="round" />
          <path d="M100 28l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5z" fill="#FFD447" />
        </g>
      )}
    </svg>
  );
}
