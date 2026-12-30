import { AgentMascot } from "@/components/projects/agent-mascot";
import type { MascotId } from "@/lib/projects/blocks";
import { cn } from "@/lib/utils";

const INK = "#2B2A4C";

type StageAgent = {
  id: string;
  name: string;
  mascot: MascotId;
};

type OfficeStageProps = {
  agents: StageAgent[];
  selectedAgentId?: string | null;
  activeAgentId?: string | null;
  bubble?: { agentId: string; text: string } | null;
  onSelectAgent?: (agentId: string) => void;
  className?: string;
};

// Floor is a parallelogram: W + s·U + t·V, where s runs toward the back corner
// and t runs toward the front corner. These constants keep the isometric
// furniture and the agent spots aligned with the same projection.
const FLOOR_W: [number, number] = [26, 256];
const U: [number, number] = [234, -134];
const V: [number, number] = [234, 136];

function floorPoint(s: number, t: number): [number, number] {
  return [FLOOR_W[0] + s * U[0] + t * V[0], FLOOR_W[1] + s * U[1] + t * V[1]];
}

function pts(points: Array<[number, number]>): string {
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

// Small local isometric axes for furniture boxes.
const BX: [number, number] = [1, -0.573];
const BY: [number, number] = [1, 0.58];

type IsoBoxProps = {
  origin: [number, number];
  a: number;
  b: number;
  height: number;
  top: string;
  left: string;
  right: string;
  strokeWidth?: number;
};

/** A toon-shaded isometric box. `origin` is its back corner on the floor. */
function IsoBox({
  origin,
  a,
  b,
  height,
  top,
  left,
  right,
  strokeWidth = 3.5,
}: IsoBoxProps) {
  const [ox, oy] = origin;
  const A: [number, number] = [ox, oy];
  const B: [number, number] = [ox + a * BX[0], oy + a * BX[1]];
  const D: [number, number] = [ox + b * BY[0], oy + b * BY[1]];
  const C: [number, number] = [B[0] + b * BY[0], B[1] + b * BY[1]];
  const up = (p: [number, number], h = height): [number, number] => [p[0], p[1] - h];
  const At = up(A);
  const Bt = up(B);
  const Ct = up(C);
  const Dt = up(D);

  return (
    <g stroke={INK} strokeWidth={strokeWidth} strokeLinejoin="round">
      <polygon points={pts([A, B, C, D])} fill="rgba(43,42,76,0.12)" stroke="none" />
      <polygon points={pts([D, C, Ct, Dt])} fill={left} />
      <polygon points={pts([B, C, Ct, Bt])} fill={right} />
      <polygon points={pts([At, Bt, Ct, Dt])} fill={top} />
    </g>
  );
}

const AGENT_SPOTS: Array<[number, number]> = [
  [20, 70],
  [50, 82],
  [80, 70],
  [30, 54],
  [70, 54],
  [50, 46],
];

function leftWall(t: number, h: number): [number, number] {
  // t runs from W to N; h is height above the floor line (0..1 → 0..88px).
  return [26 + 234 * t, 256 - 134 * t - 88 * h];
}

function rightWall(t: number, h: number): [number, number] {
  // t runs from N to E; h is height above the floor line (0..1 → 0..88px).
  return [260 + 234 * t, 122 + 134 * t - 88 * h];
}

const FLOOR_TILES: Array<{ points: string; fill: string }> = [];
for (let i = 0; i < 6; i += 1) {
  for (let j = 0; j < 6; j += 1) {
    const p1 = floorPoint(i / 6, j / 6);
    const p2 = floorPoint((i + 1) / 6, j / 6);
    const p3 = floorPoint((i + 1) / 6, (j + 1) / 6);
    const p4 = floorPoint(i / 6, (j + 1) / 6);
    FLOOR_TILES.push({
      points: pts([p1, p2, p3, p4]),
      fill: (i + j) % 2 === 0 ? "#FFF1D6" : "#FFE4B8",
    });
  }
}

/**
 * The tiny toon-shaded office where every agent hangs out. The room is drawn
 * as a top-down isometric SVG; agents are crisp SVG overlays so they stay
 * upright and readable at every screen size.
 */
export function OfficeStage({
  agents,
  selectedAgentId,
  activeAgentId,
  bubble,
  onSelectAgent,
  className,
}: OfficeStageProps) {
  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-[24px] border-2 border-line bg-gradient-to-br from-sky-soft via-white to-sun-soft",
        className,
      )}
      style={{ aspectRatio: "520 / 430" }}
    >
      <svg
        viewBox="0 0 520 430"
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid meet"
      >
        {/* soft room shadow */}
        <polygon
          points={pts([
            [34, 270],
            [262, 404],
            [500, 264],
            [500, 276],
            [262, 416],
            [34, 282],
          ])}
          fill="rgba(43,42,76,0.12)"
        />

        {/* walls */}
        <polygon
          points={pts([leftWall(0, 0), leftWall(1, 0), leftWall(1, 1), leftWall(0, 1)])}
          fill="#D8ECFF"
          stroke={INK}
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <polygon
          points={pts([rightWall(0, 0), rightWall(1, 0), rightWall(1, 1), rightWall(0, 1)])}
          fill="#BBDDFF"
          stroke={INK}
          strokeWidth="5"
          strokeLinejoin="round"
        />
        {/* wall top caps */}
        <polyline
          points={pts([leftWall(0, 1), leftWall(1, 1), rightWall(1, 1)])}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.8"
        />

        {/* left wall: little star poster */}
        <g>
          <polygon
            points={pts([
              leftWall(0.17, 0.74),
              leftWall(0.43, 0.74),
              leftWall(0.43, 0.31),
              leftWall(0.17, 0.31),
            ])}
            fill="#FFF6EC"
            stroke={INK}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M92 159l5 11 12 1-9 8 3 12-11-7-10 7 3-12-9-8 12-1 4-11z"
            fill="#FFD447"
            stroke={INK}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <polyline
            points={pts([leftWall(0.2, 0.31), leftWall(0.4, 0.31)])}
            fill="none"
            stroke="#FF9B7B"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </g>

        {/* left wall: small supply shelf */}
        <g>
          <polygon
            points={pts([
              leftWall(0.55, 0.5),
              leftWall(0.83, 0.5),
              leftWall(0.83, 0.2),
              leftWall(0.55, 0.2),
            ])}
            fill="#FFF6EC"
            stroke={INK}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <line
            x1={leftWall(0.55, 0.35)[0]}
            y1={leftWall(0.55, 0.35)[1]}
            x2={leftWall(0.83, 0.35)[0]}
            y2={leftWall(0.83, 0.35)[1]}
            stroke="#DCCDB4"
            strokeWidth="4"
          />
          <circle cx={leftWall(0.62, 0.43)[0]} cy={leftWall(0.62, 0.43)[1] - 4} r="7" fill="#4C6FFF" stroke={INK} strokeWidth="2.5" />
          <circle cx={leftWall(0.72, 0.43)[0]} cy={leftWall(0.72, 0.43)[1] - 4} r="7" fill="#FF9B7B" stroke={INK} strokeWidth="2.5" />
          <rect x={leftWall(0.6, 0.28)[0]} y={leftWall(0.6, 0.28)[1] - 14} width="36" height="11" rx="4" fill="#5BD69B" stroke={INK} strokeWidth="2.5" transform={`rotate(-29 ${leftWall(0.6, 0.28)[0]} ${leftWall(0.6, 0.28)[1]})`} />
        </g>

        {/* right wall: sunny window */}
        <g>
          <polygon
            points={pts([
              rightWall(0.15, 0.86),
              rightWall(0.62, 0.86),
              rightWall(0.62, 0.28),
              rightWall(0.15, 0.28),
            ])}
            fill="#FFFDF7"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <polygon
            points={pts([
              rightWall(0.19, 0.8),
              rightWall(0.58, 0.8),
              rightWall(0.58, 0.34),
              rightWall(0.19, 0.34),
            ])}
            fill="#8ECBFF"
            stroke={INK}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <circle cx="370" cy="104" r="11" fill="#FFD447" stroke={INK} strokeWidth="3" />
          <g fill="#FFFFFF" opacity="0.9">
            <ellipse cx="328" cy="117" rx="14" ry="6" />
            <ellipse cx="340" cy="113" rx="10" ry="7" />
            <ellipse cx="396" cy="140" rx="12" ry="5" />
          </g>
          {/* window mullions */}
          <line
            x1={rightWall(0.38, 0.8)[0]}
            y1={rightWall(0.38, 0.8)[1]}
            x2={rightWall(0.38, 0.34)[0]}
            y2={rightWall(0.38, 0.34)[1]}
            stroke="#FFFDF7"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <line
            x1={rightWall(0.19, 0.57)[0]}
            y1={rightWall(0.19, 0.57)[1]}
            x2={rightWall(0.58, 0.57)[0]}
            y2={rightWall(0.58, 0.57)[1]}
            stroke="#FFFDF7"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </g>

        {/* wall clock */}
        <g>
          <line x1="438" y1="132" x2="438" y2="143" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <circle cx="438" cy="159" r="17" fill="#FFFDF7" stroke={INK} strokeWidth="4" />
          <circle cx="438" cy="159" r="12" fill="#FFF1BE" />
          <path d="M438 150v9l6 4" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="438" cy="159" r="2.5" fill={INK} />
        </g>

        {/* floor tiles */}
        <g>
          {FLOOR_TILES.map((tile, index) => (
            <polygon
              key={index}
              points={tile.points}
              fill={tile.fill}
              stroke="#E6C995"
              strokeWidth="0.8"
            />
          ))}
          <polygon
            points={pts([
              floorPoint(0, 0),
              floorPoint(1, 0),
              floorPoint(1, 1),
              floorPoint(0, 1),
            ])}
            fill="none"
            stroke={INK}
            strokeWidth="5"
            strokeLinejoin="round"
          />
        </g>

        {/* baseboards */}
        <polyline
          points={pts([leftWall(0, 0.12), leftWall(1, 0.12)])}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.75"
        />
        <polyline
          points={pts([rightWall(0, 0.12), rightWall(1, 0.12)])}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.6"
        />

        {/* rug */}
        <g>
          <polygon
            points={pts([
              [260, 252],
              [352, 300],
              [260, 350],
              [168, 300],
            ])}
            fill="#5BD69B"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <polygon
            points={pts([
              [260, 265],
              [329, 300],
              [260, 337],
              [191, 300],
            ])}
            fill="#DDF9EE"
            stroke={INK}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <polygon
            points={pts([
              [260, 280],
              [301, 300],
              [260, 321],
              [219, 300],
            ])}
            fill="#FFD447"
            stroke={INK}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </g>

        {/* bookshelf, back-left */}
        <g>
          <IsoBox
            origin={[58, 212]}
            a={26}
            b={54}
            height={72}
            top="#FFD08A"
            left="#F0B05F"
            right="#E39A4A"
          />
          {/* shelf grooves on the front face */}
          <path d="M115 198l24 15M115 183l24 15M115 168l24 15" stroke={INK} strokeWidth="2.5" opacity="0.35" />
          {/* books peeking out */}
          <path d="M121 199l5 3v-15l-5-3z" fill="#4C6FFF" stroke={INK} strokeWidth="1.6" />
          <path d="M128 203l5 3v-13l-5-3z" fill="#FFD447" stroke={INK} strokeWidth="1.6" />
          <path d="M135 207l4 2v-16l-4-2z" fill="#FF7A59" stroke={INK} strokeWidth="1.6" />
          <path d="M120 170l5 3v-13l-5-3z" fill="#8B6DFF" stroke={INK} strokeWidth="1.6" />
          <path d="M128 175l5 3v-16l-5-3z" fill="#5BD69B" stroke={INK} strokeWidth="1.6" />
        </g>

        {/* desk 1, mid-left */}
        <g>
          <IsoBox
            origin={[64, 210]}
            a={50}
            b={28}
            height={24}
            top="#FFBE8A"
            left="#F2A269"
            right="#E59158"
          />
          {/* drawer handle */}
          <path d="M134 207l10 6" stroke={INK} strokeWidth="3" strokeLinecap="round" />
          {/* monitor */}
          <IsoBox
            origin={[84, 188]}
            a={22}
            b={5}
            height={22}
            top="#2B2A4C"
            left="#3B3A63"
            right="#1F1E3B"
            strokeWidth={2.5}
          />
          <polygon points="109,177 116,181 116,194 109,190" fill="#8ECBFF" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
          <path d="M111 184l3 2-3 1" fill="none" stroke="#FFD447" strokeWidth="2" strokeLinecap="round" />
          {/* mug */}
          <ellipse cx="134" cy="186" rx="6" ry="4" fill="#FFFDF7" stroke={INK} strokeWidth="2.2" />
          <path d="M139 185q5 0 4 4" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
        </g>

        {/* desk 2, mid-right */}
        <g>
          <IsoBox
            origin={[336, 200]}
            a={48}
            b={26}
            height={24}
            top="#FFBE8A"
            left="#F2A269"
            right="#E59158"
          />
          <path d="M398 203l10 6" stroke={INK} strokeWidth="3" strokeLinecap="round" />
          {/* laptop */}
          <IsoBox
            origin={[356, 180]}
            a={20}
            b={14}
            height={4}
            top="#EEF3FF"
            left="#C8D6FF"
            right="#AFC2FF"
            strokeWidth={2.3}
          />
          <polygon points="369,176 376,172 376,187 369,191" fill="#4C6FFF" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="370,180 375,177 375,183 370,186" fill="#8ECBFF" />
          {/* little plant */}
          <path d="M402 182q-8-10-2-18q10 6 6 18z" fill="#2FBF8F" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M404 182q4-12 13-13q0 11-9 16z" fill="#5BD69B" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M397 182h16l-3 10h-10z" fill="#FFF1BE" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
        </g>

        {/* water cooler, right side */}
        <g>
          <IsoBox
            origin={[424, 236]}
            a={22}
            b={22}
            height={34}
            top="#F4F7FF"
            left="#DCE6FF"
            right="#C5D5FB"
            strokeWidth={3}
          />
          <polygon points="444,206 460,215 456,233 440,224" fill="#8ECBFF" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M451 207v19" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
          <circle cx="447" cy="227" r="3" fill="#4C6FFF" stroke={INK} strokeWidth="1.8" />
          <circle cx="452" cy="233" r="3" fill="#FF7A59" stroke={INK} strokeWidth="1.8" />
        </g>

        {/* beanbag, front-left */}
        <g>
          <ellipse cx="78" cy="332" rx="35" ry="20" fill={INK} opacity="0.13" />
          <path d="M44 326q2-22 34-22t34 22q-2 20-34 20t-34-20z" fill="#FF9B7B" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <path d="M60 315q18 11 36 0" fill="none" stroke="#FFD1C2" strokeWidth="4" strokeLinecap="round" />
        </g>

        {/* big leafy plant, front-right */}
        <g>
          <ellipse cx="458" cy="354" rx="26" ry="11" fill={INK} opacity="0.13" />
          <path d="M456 334q-20-16-26-38q19 5 30 30z" fill="#2FBF8F" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M459 332q-7-27 3-47q17 17 9 47z" fill="#5BD69B" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M463 334q10-23 31-29q-3 25-23 37z" fill="#2FBF8F" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M443 334h38l-5 24h-28z" fill="#FFD447" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <path d="M440 334h44" stroke={INK} strokeWidth="5" strokeLinecap="round" />
        </g>

      </svg>

      {/* Agents (HTML overlays keep them upright and crisp) */}
      <div className="absolute inset-0">
        {agents.slice(0, 6).map((agent, index) => {
          const [x, y] = AGENT_SPOTS[index];
          const selected = agent.id === selectedAgentId;
          const active = agent.id === activeAgentId;
          const speech = bubble?.agentId === agent.id ? bubble.text : null;
          // Keep speech bubbles inside the office even for agents near an edge.
          const bubblePosition =
            x < 40
              ? "left-0"
              : x > 60
                ? "right-0"
                : "left-1/2 -translate-x-1/2";
          const commonContent = (
            <>
              {speech && (
                <span
                  className={cn(
                    "pointer-events-none absolute bottom-[94%] z-40 block w-max max-w-[7.75rem]",
                    bubblePosition,
                  )}
                >
                  <span
                    role="status"
                    className="office-bubble block rounded-2xl rounded-bl-md border-2 border-ink bg-white px-2.5 py-1.5 text-center text-[11px] font-extrabold leading-tight text-ink shadow-[0_3px_0_var(--color-line-strong)]"
                  >
                    {speech}
                  </span>
                </span>
              )}
              <span
                className={cn(
                  "block rounded-full p-1.5 transition duration-200",
                  selected
                    ? "scale-110 bg-white/95 shadow-[0_4px_0_rgba(43,42,76,0.25)] ring-[3px] ring-ink"
                    : "group-hover:scale-105 group-hover:bg-white/60",
                  active && "agent-working",
                )}
              >
                <AgentMascot mascot={agent.mascot} mood={active || selected ? "cheer" : "happy"} />
              </span>
              <span
                className={cn(
                  "mx-auto mt-0.5 block w-fit max-w-full truncate rounded-full px-2 py-0.5 text-center text-[10px] font-extrabold leading-tight shadow-[0_2px_0_rgba(43,42,76,0.2)] sm:text-[11px]",
                  selected ? "bg-ink text-white" : "bg-white/95 text-ink",
                )}
              >
                {agent.name}
              </span>
            </>
          );

          const positionStyle: React.CSSProperties = {
            left: `${x}%`,
            top: `${y}%`,
            width: "16%",
          };

          return onSelectAgent ? (
            <button
              key={agent.id}
              type="button"
              onClick={() => onSelectAgent(agent.id)}
              aria-label={`Select ${agent.name}`}
              aria-pressed={selected}
              data-agent-id={agent.id}
              className="group absolute z-20 -translate-x-1/2 -translate-y-[86%] cursor-pointer rounded-full text-center outline-none focus-visible:ring-4 focus-visible:ring-sun"
              style={positionStyle}
            >
              {commonContent}
            </button>
          ) : (
            <div
              key={agent.id}
              className="group absolute z-20 -translate-x-1/2 -translate-y-[86%] text-center"
              style={positionStyle}
            >
              {commonContent}
            </div>
          );
        })}
      </div>
    </div>
  );
}
