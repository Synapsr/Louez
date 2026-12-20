"use client";

import { type ReactNode, useEffect, useEffectEvent, useRef } from "react";

import { log } from "evlog/next/client";

import { cn } from "@louez/utils";

import type { MatiereHandle, MatiereSettings } from "@/lib/matiere-lite.min.js";

interface MatiereProps {
  /** A matter exported by the studio (lib/matieres/*.matiere.json). */
  settings: MatiereSettings;
  /** Off draws one still frame. Either way it stays still under reduced motion (the runtime's rule). */
  animated?: boolean;
  /**
   * The longest side, in pixels, the runtime draws the matter at before scaling it to the
   * element (the runtime's default: 1280). Raise it for a large hero on a retina screen.
   */
  workMax?: number;
  className?: string;
  children?: ReactNode;
}

/** Points of a frame read to tell a drawn sky from an empty one: the centre and four inner corners. */
const PROBES = [
  [0.5, 0.5],
  [0.2, 0.2],
  [0.8, 0.2],
  [0.2, 0.8],
  [0.8, 0.8],
] as const;

/**
 * Whether a frame came out empty. The runtime copies each frame from its WebGL context into an
 * opaque 2D canvas, so a frame lost on the way (the GPU gave up, too many contexts on a page,
 * a headless browser) lands as pure black. No matter has a black that pure in five places.
 */
const isBlankFrame = (canvas: HTMLCanvasElement) => {
  // The runtime's own context: asking again for the same kind returns it.
  const context = canvas.getContext("2d");
  if (!context || canvas.width < 2 || canvas.height < 2) return false;
  try {
    return PROBES.every(([x, y]) => {
      const [r = 0, g = 0, b = 0] = context.getImageData(
        Math.floor(canvas.width * x),
        Math.floor(canvas.height * y),
        1,
        1,
      ).data;
      return r + g + b <= 6;
    });
  } catch {
    return false;
  }
};

/**
 * Watches the runtime's canvas and calls `fallBack` when it cannot be trusted: its first frame
 * came out blank, or the browser dropped its context later. Until its first frame the runtime
 * keeps the canvas transparent, so the poster under it is what shows. Returns the cleanup.
 */
const guardCanvas = (host: HTMLElement, fallBack: () => void): (() => void) => {
  const canvas = host.querySelector<HTMLCanvasElement>(":scope > canvas");
  // No canvas: the runtime found no WebGL and left the poster as it is.
  if (!canvas) return () => {};
  let frame = 0;
  const check = () => {
    // The runtime turns the canvas opaque once it holds its first frame.
    if (canvas.style.opacity !== "1") return;
    painted.disconnect();
    // Read on the next frame, once the copy has landed.
    frame = requestAnimationFrame(() => {
      if (isBlankFrame(canvas)) fallBack();
    });
  };
  const painted = new MutationObserver(check);
  painted.observe(canvas, { attributes: true, attributeFilter: ["style"] });
  canvas.addEventListener("contextlost", fallBack);
  check();
  return () => {
    painted.disconnect();
    cancelAnimationFrame(frame);
    canvas.removeEventListener("contextlost", fallBack);
  };
};

/**
 * A Matière drawn live as the background of its children. The server sends the matter's poster
 * (a tiny WebP); in the browser the runtime loads on its own, then fades its canvas in over the
 * poster at the first frame, under the children. Without WebGL, when the first frame comes out
 * blank or when the browser drops the canvas's context, the poster stays. A Matière the page
 * hides (display: none, as the login panel below lg) loads nothing until it gets a size.
 */
export const Matiere = ({
  settings,
  animated = true,
  workMax,
  className,
  children,
}: MatiereProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<MatiereHandle | null>(null);
  const isAnimated = useEffectEvent(() => animated);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let matiere: MatiereHandle | null = null;
    let stopGuard: (() => void) | null = null;
    let cancelled = false;
    const mount = () => {
      // Its own chunk, fetched after the page is up: the poster holds the place meanwhile, and
      // stays if the chunk fails to load or the runtime throws.
      import("@/lib/matiere-lite.min.js")
        .then(({ mountMatiere }) => {
          if (cancelled) return;
          matiere = mountMatiere(el, settings, {
            animated: isAnimated(),
            ...(workMax ? { workMax } : {}),
          });
          handle.current = matiere;
          stopGuard = guardCanvas(el, () => {
            // The poster is this element's own background: dropping the runtime leaves it alone.
            stopGuard?.();
            matiere?.destroy();
            matiere = null;
            handle.current = null;
          });
        })
        .catch((error: unknown) => {
          log.warn({ action: "matiere_mount_failed", error: String(error) });
        });
    };
    // Mount once the host has a size: hidden by CSS, it costs neither the chunk nor a GPU context.
    const sized = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === 0 || entry.contentRect.height === 0) return;
      sized.disconnect();
      mount();
    });
    sized.observe(el);
    return () => {
      cancelled = true;
      sized.disconnect();
      stopGuard?.();
      matiere?.destroy();
      handle.current = null;
    };
  }, [settings, workMax]);

  useEffect(() => {
    handle.current?.setAnimated(animated);
  }, [animated]);

  return (
    <div
      ref={ref}
      className={cn("relative isolate bg-cover bg-center", className)}
      // The poster is data, one per matter: no class can name it.
      style={settings.poster ? { backgroundImage: `url(${settings.poster})` } : undefined}
    >
      {children}
    </div>
  );
};
