"use client";

import { useId, useRef } from "react";

import { cn } from "@louez/utils";

import styles from "./ai-mascot.module.css";
import { hasIdleLife, isCalmSize, toSvgIdPrefix } from "./util.mascot-motion";
import { useMascotLife } from "./use-mascot-life";

export type AiMascotState =
  | "idle"
  | "listen"
  | "think"
  | "speak"
  | "happy"
  | "tired"
  | "oops"
  | "sleep"
  | "empty";

/** The costume: sparkle (dashboard assistant), chat bubble (web advisor), headset (voice agent). */
export type AiMascotRole = "assistant" | "advisor" | "voice" | "none";

export interface AiMascotProps {
  state?: AiMascotState;
  role?: AiMascotRole;
  /** Rendered width in px (the drawing keeps its ratio). */
  size?: number;
  className?: string;
  /** Accessible name. Without it the mascot is decorative (aria-hidden). */
  label?: string;
}

/**
 * The AI assistant mascot: a glass + ink robot, port of the validated
 * prototype. Moods ease into each other; at icon size (≤ 28 px) it drops the
 * details that would blur and stays still at rest.
 */
export const AiMascot = ({
  state = "idle",
  role = "assistant",
  size = 32,
  className,
  label,
}: AiMascotProps) => {
  const hostRef = useRef<HTMLSpanElement>(null);
  const id = toSvgIdPrefix(useId());
  const calm = isCalmSize(size);
  useMascotLife(hostRef, hasIdleLife(state, calm));

  const ink = `url(#${id}-ink)`;
  const glow = `url(#${id}-glow)`;
  // Drawn twice: crisp, then blurred behind the frosted pane.
  const inkShapes = (
    <>
      <g className={styles.antL}>
        <g className={styles.wigL}>
          <rect x="35" y="9" width="6" height="28" rx="3" />
          <circle cx="38" cy="8" r="6.6" />
        </g>
      </g>
      <g className={styles.antR}>
        <g className={styles.wigR}>
          <rect x="79" y="9" width="6" height="28" rx="3" />
          <circle cx="82" cy="8" r="6.6" />
        </g>
      </g>
      <rect x="4" y="49" width="14" height="27" rx="7" />
      <rect x="102" y="49" width="14" height="27" rx="7" />
      <rect x="22" y="34" width="76" height="58" rx="27" />
      <rect x="34" y="86" width="52" height="21" rx="10.5" />
    </>
  );

  return (
    <span
      ref={hostRef}
      className={cn(styles.root, className)}
      style={{ width: size }}
      data-state={state}
      data-role={role}
      data-calm={calm ? "" : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg viewBox="-14 -14 148 142" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${id}-ink`} gradientUnits="userSpaceOnUse" x1="40" y1="-4" x2="80" y2="110">
            <stop offset="0" className={styles.stopInk1} />
            <stop offset="1" className={styles.stopInk2} />
          </linearGradient>
          <linearGradient id={`${id}-pane`} gradientUnits="userSpaceOnUse" x1="40" y1="26" x2="70" y2="98">
            <stop offset="0" className={styles.stopPane1} />
            <stop offset="1" className={styles.stopPane2} />
          </linearGradient>
          <linearGradient id={`${id}-rim`} gradientUnits="userSpaceOnUse" x1="60" y1="26" x2="60" y2="98">
            <stop offset="0" className={styles.stopRim} stopOpacity="1" />
            <stop offset=".5" className={styles.stopRim} stopOpacity=".25" />
            <stop offset="1" className={styles.stopRim} stopOpacity=".6" />
          </linearGradient>
          <linearGradient id={`${id}-screen`} gradientUnits="userSpaceOnUse" x1="30" y1="40" x2="80" y2="86">
            <stop offset="0" className={styles.stopInk2} />
            <stop offset="1" className={styles.stopDeep} />
          </linearGradient>
          <filter id={`${id}-frost`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4.5" />
          </filter>
          <filter id={`${id}-glow`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="1.8" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id={`${id}-soft`} x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <clipPath id={`${id}-head`}>
            <rect x="12" y="26" width="96" height="72" rx="34" />
          </clipPath>
        </defs>

        <ellipse className={styles.shadow} cx="60" cy="124" rx="30" ry="4.5" />

        <g className={styles.body}>
          <g className={styles.bobSlow}>
            <g className={styles.bob}>
              <g className={styles.bobFast}>
                <g className={styles.shake}>
                  <path
                    className={cn(styles.costume, styles.voice)}
                    d="M11 56 C 11 2, 109 2, 109 56"
                    fill="none"
                    stroke={ink}
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />

                  <g fill={ink}>{inkShapes}</g>
                  <g clipPath={`url(#${id}-head)`}>
                    <g filter={`url(#${id}-frost)`} fill={ink}>
                      {inkShapes}
                    </g>
                  </g>

                  <rect x="12" y="26" width="96" height="72" rx="34" fill={`url(#${id}-pane)`} />
                  <rect
                    x="12.6"
                    y="26.6"
                    width="94.8"
                    height="70.8"
                    rx="33.4"
                    fill="none"
                    stroke={`url(#${id}-rim)`}
                    strokeWidth="1.2"
                  />
                  <rect x="24" y="40" width="72" height="44" rx="22" fill={`url(#${id}-screen)`} />
                  <ellipse className={styles.screenShine} cx="60" cy="45.5" rx="24" ry="2.6" />

                  <g className={styles.antL}>
                    <g className={styles.wigL}>
                      <circle className={styles.tip} cx="38" cy="8" r="6.6" filter={`url(#${id}-soft)`} />
                      <circle className={styles.tipDim} cx="38" cy="8" r="6.8" />
                    </g>
                  </g>
                  <g className={styles.antR}>
                    <g className={styles.wigR}>
                      <circle className={styles.tip} cx="82" cy="8" r="6.6" filter={`url(#${id}-soft)`} />
                      <circle className={styles.tipDim} cx="82" cy="8" r="6.8" />
                    </g>
                  </g>

                  <g className={styles.blush}>
                    <ellipse cx="34.5" cy="73" rx="5" ry="2.6" />
                    <ellipse cx="85.5" cy="73" rx="5" ry="2.6" />
                  </g>

                  <g className={styles.eyes} filter={glow}>
                    <g className={styles.eyeL}>
                      <g className={styles.lid}>
                        <g className={styles.eyeShape}>
                          <rect className={styles.pill} x="-5" y="-7.5" width="10" height="15" rx="5" />
                          <path
                            className={styles.happy}
                            d="M-6 2.5 Q0 -6.5 6 2.5"
                            strokeWidth="3.4"
                            strokeLinecap="round"
                          />
                          <path
                            className={styles.squint}
                            d="M-4.5 -4.5 L4 0 L-4.5 4.5"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </g>
                      </g>
                    </g>
                    <g className={styles.eyeR}>
                      <g className={styles.lid}>
                        <g className={styles.eyeShape}>
                          <rect className={styles.pill} x="-5" y="-7.5" width="10" height="15" rx="5" />
                          <path
                            className={styles.happy}
                            d="M-6 2.5 Q0 -6.5 6 2.5"
                            strokeWidth="3.4"
                            strokeLinecap="round"
                          />
                          <path
                            className={styles.squint}
                            d="M4.5 -4.5 L-4 0 L4.5 4.5"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </g>
                      </g>
                    </g>
                    <g className={styles.eq}>
                      <rect className={styles.eqBar} x="49.7" y="71.5" width="2.6" height="9" rx="1.3" />
                      <rect className={styles.eqBar} x="54.2" y="71.5" width="2.6" height="9" rx="1.3" />
                      <rect className={styles.eqBar} x="58.7" y="71.5" width="2.6" height="9" rx="1.3" />
                      <rect className={styles.eqBar} x="63.2" y="71.5" width="2.6" height="9" rx="1.3" />
                      <rect className={styles.eqBar} x="67.7" y="71.5" width="2.6" height="9" rx="1.3" />
                    </g>
                  </g>

                  <g className={cn(styles.costume, styles.voice)}>
                    <rect x="1" y="45" width="18" height="34" rx="9" fill={ink} />
                    <rect x="101" y="45" width="18" height="34" rx="9" fill={ink} />
                    <rect
                      className={styles.earcupRim}
                      x="1.6"
                      y="45.6"
                      width="16.8"
                      height="32.8"
                      rx="8.4"
                      strokeWidth="1.2"
                    />
                    <rect
                      className={styles.earcupRim}
                      x="101.6"
                      y="45.6"
                      width="16.8"
                      height="32.8"
                      rx="8.4"
                      strokeWidth="1.2"
                    />
                    <path
                      d="M9 79 C 9 98, 24 106, 40 104"
                      fill="none"
                      stroke={ink}
                      strokeWidth="3.6"
                      strokeLinecap="round"
                    />
                    <circle className={styles.micTip} cx="42.5" cy="103.8" r="4.4" filter={glow} />
                  </g>

                  <g className={cn(styles.costume, styles.advisor)}>
                    <path
                      className={styles.bubbleRim}
                      d="M94 -8 h26 a10.5 10.5 0 0 1 0 21 h-16 l-7 6 l1 -6.4 a10.5 10.5 0 0 1 -4 -20.6z"
                      fill={`url(#${id}-pane)`}
                      strokeWidth="1"
                    />
                    <circle className={styles.dot} cx="101" cy="2.5" r="2.2" fill={ink} />
                    <circle className={styles.dot} cx="107.5" cy="2.5" r="2.2" fill={ink} />
                    <circle className={styles.dot} cx="114" cy="2.5" r="2.2" fill={ink} />
                  </g>

                  {/* The validated drawing floats the sparkle by the left antenna. */}
                  <g className={cn(styles.costume, styles.assistant)}>
                    <path
                      className={styles.spark}
                      d="M0 -8 C1 -2.5 2.5 -1 8 0 C2.5 1 1 2.5 0 8 C-1 2.5 -2.5 1 -8 0 C-2.5 -1 -1 -2.5 0 -8Z"
                      filter={glow}
                    />
                  </g>

                  <g strokeWidth="2.6" strokeLinecap="round">
                    <path className={styles.ring} d="M124 52 a14 14 0 0 1 0 20" />
                    <path className={styles.ring} d="M129 46 a22 22 0 0 1 0 32" />
                    <path className={styles.ring} d="M-4 52 a14 14 0 0 0 0 20" />
                  </g>

                  <g className={styles.zzz}>
                    <text className={styles.z} x="98" y="22" fontSize="11">
                      z
                    </text>
                    <text className={styles.z} x="106" y="10" fontSize="14">
                      z
                    </text>
                    <text className={styles.z} x="115" y="-3" fontSize="17">
                      z
                    </text>
                  </g>
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    </span>
  );
};
