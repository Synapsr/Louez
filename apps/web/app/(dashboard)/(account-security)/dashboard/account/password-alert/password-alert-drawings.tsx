import type { CSSProperties, ReactNode } from "react";

// The "Wasn't you?" page's drawings, in the language of the design system's
// EmptyIllustration — a sheet on the card's ground, a 1px ink edge, grey bars, the
// piece put forward with a soft halo — at 176 × 104: the sign-in sheet whose
// password field just changed, then the same sheet secured.

const ink = (percent: number) => `color-mix(in oklab, var(--foreground) ${percent}%, transparent)`;

const S = {
  chosen: { fill: "var(--card)", stroke: ink(78), strokeWidth: 1 },
  halo: { fill: ink(5) },
  bar: { fill: ink(9) },
  barSoft: { fill: ink(6) },
  field: { fill: "var(--card)", stroke: ink(16), strokeWidth: 1 },
} satisfies Record<string, CSSProperties>;

const Drawing = ({ children }: { children: ReactNode }) => (
  <svg
    aria-hidden
    viewBox="0 0 176 104"
    width={176}
    height={104}
    className="mx-auto max-w-full [&_*]:[vector-effect:non-scaling-stroke]"
  >
    {children}
  </svg>
);

/** The sign-in sheet: its title, the e-mail, the password field and a mark on its corner. */
const Sheet = ({ mark }: { mark: ReactNode }) => (
  <>
    <rect x={21} y={9} width={134} height={86} rx={15} style={S.halo} />
    <rect x={24.5} y={12.5} width={127} height={79} rx={11.5} style={S.chosen} />
    <rect x={38} y={25} width={46} height={6} rx={3} style={S.bar} />
    <rect x={38.5} y={39.5} width={99} height={17} rx={8.5} style={S.field} />
    <rect x={46} y={45} width={52} height={6} rx={3} style={S.barSoft} />
    <rect x={38.5} y={62.5} width={99} height={17} rx={8.5} style={S.field} />
    {[0, 1, 2, 3, 4, 5].map((index) => (
      <circle key={index} cx={49 + index * 9} cy={71} r={2.5} style={{ fill: ink(45) }} />
    ))}
    {mark}
  </>
);

/** The password just changed: a red « ! » on the sheet's corner. */
export const PasswordChangedDrawing = () => (
  <Drawing>
    <Sheet
      mark={
        <g>
          <circle cx={150} cy={15} r={12.5} style={{ fill: "var(--card)" }} />
          <circle cx={150} cy={15} r={10.5} style={{ fill: "var(--destructive)" }} />
          <text
            x={150}
            y={15}
            dy="0.35em"
            textAnchor="middle"
            style={{ fill: "white", fontSize: 13, fontWeight: 700 }}
          >
            !
          </text>
        </g>
      }
    />
  </Drawing>
);

/** The account secured: a green check on the sheet's corner. */
export const AccountSecuredDrawing = () => (
  <Drawing>
    <Sheet
      mark={
        <g>
          <circle cx={150} cy={15} r={12.5} style={{ fill: "var(--card)" }} />
          <circle cx={150} cy={15} r={10.5} style={{ fill: "var(--success)" }} />
          <path
            d="M145 15.5 l3.5 3.5 l6.5 -7"
            style={{
              stroke: "white",
              strokeWidth: 2,
              strokeLinecap: "round",
              strokeLinejoin: "round",
              fill: "none",
            }}
          />
        </g>
      }
    />
  </Drawing>
);
