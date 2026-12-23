"use client";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";
import { Eraser } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  SIGNATURE_INK,
  SIGNATURE_PAD_ASPECT_CLASS,
  drawStrokes,
  exportStrokes,
  hasInk,
  normalizePoint,
  type SignaturePoint,
} from "./util.signature-strokes";

interface SignaturePadProps {
  /** The signature as a PNG data URL once a stroke ends, null once cleared. */
  onChange: (signature: string | null) => void;
  /** What the empty pad shows, and its accessible name. */
  placeholder: string;
  /** The clear button's accessible name. */
  clearLabel: string;
  disabled?: boolean;
  className?: string;
}

/**
 * A pad to sign on with a finger, a pen or a mouse. It keeps the strokes, not
 * pixels: the canvas follows the pad's size and the screen's density, and a
 * resize or a rotation redraws the strokes at the same proportions. The value
 * goes out (`onChange`) and never comes back in: drawing never reloads the
 * canvas.
 */
export const SignaturePad = ({
  onChange,
  placeholder,
  clearLabel,
  disabled = false,
  className,
}: SignaturePadProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<SignaturePoint[][]>([]);
  const drawingRef = useRef<number | null>(null);
  const [inked, setInked] = useState(false);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const ratio = window.devicePixelRatio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawStrokes(
      context,
      strokesRef.current,
      { width: canvas.width / ratio, height: canvas.height / ratio },
      SIGNATURE_INK,
    );
  }, []);

  // The canvas follows the pad's size and the screen's density.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const resize = () => {
      const { width, height } = container.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      redraw();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [redraw]);

  const pointOf = (event: React.PointerEvent<HTMLCanvasElement>) =>
    normalizePoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || drawingRef.current !== null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = event.pointerId;
    strokesRef.current.push([pointOf(event)]);
    redraw();
    setInked(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawingRef.current !== event.pointerId) return;
    const stroke = strokesRef.current.at(-1);
    if (!stroke) return;
    // A fast pen sends coalesced points between two events: each is kept.
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    const rect = event.currentTarget.getBoundingClientRect();
    for (const moved of events) stroke.push(normalizePoint(moved.clientX, moved.clientY, rect));
    redraw();
  };

  const endStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawingRef.current !== event.pointerId) return;
    drawingRef.current = null;
    onChange(hasInk(strokesRef.current) ? exportStrokes(strokesRef.current) : null);
  };

  const clear = () => {
    strokesRef.current = [];
    drawingRef.current = null;
    redraw();
    setInked(false);
    onChange(null);
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative w-full overflow-hidden corner-l edge-m bg-white",
        SIGNATURE_PAD_ASPECT_CLASS,
        disabled ? "cursor-not-allowed opacity-50" : "cursor-crosshair",
        inked ? "border-primary" : "border-dashed border-muted-foreground/30",
        className,
      )}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={placeholder}
        className="absolute inset-0 size-full touch-none select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
      />
      {!inked && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-muted-foreground/85">
          <span className="text-body-m">{placeholder}</span>
        </div>
      )}
      {inked && !disabled && (
        <Button
          type="button"
          variant="ghost"
          onClick={clear}
          className="absolute right-2 top-2 h-8 w-8 p-zero"
        >
          <Eraser className="h-4 w-4" />
          <span className="sr-only">{clearLabel}</span>
        </Button>
      )}
    </div>
  );
};
