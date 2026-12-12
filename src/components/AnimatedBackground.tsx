import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "../hooks/useTheme";

/**
 * Full-page Immunefi-inspired aurora + grid + radial mouse-touch glow.
 * Uses transform-only GPU compositing, pauses when hidden, and falls back
 * to a static soft gradient under prefers-reduced-motion.
 */
export default function AnimatedBackground() {
  const reducedMotion = usePrefersReducedMotion();
  const glowRef = useRef<HTMLDivElement>(null);
  const [hasMovedPointer, setHasMovedPointer] = useState(false);

  useEffect(() => {
    if (reducedMotion) return;
    if (typeof window === "undefined") return;

    const isCoarsePointer = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    if (isCoarsePointer) return;

    const target = {
      x: window.innerWidth * 0.5,
      y: window.innerHeight * 0.35,
    };
    const current = { ...target };
    let rafId = 0;
    let lastTime = performance.now();
    let hidden = document.hidden;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      target.x = e.clientX;
      target.y = e.clientY;
      setHasMovedPointer(true);
    };

    const tick = (now: number) => {
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // ~400ms smooth lag independent of monitor refresh rate
      const alpha = 1 - Math.exp(-dt / 0.13);
      current.x += (target.x - current.x) * alpha;
      current.y += (target.y - current.y) * alpha;

      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${current.x - 150}px, ${current.y - 150}px, 0)`;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      hidden = document.hidden;
      if (!hidden) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      } else {
        window.cancelAnimationFrame(rafId);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Drifting aurora blobs */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{ opacity: "var(--blob-opacity)" }}
      >
        <div
          className="animate-aurora-1 absolute -top-28 -left-24 h-[420px] w-[420px] rounded-full blur-[56px] sm:h-[540px] sm:w-[540px] sm:blur-[96px]"
          style={{ background: "var(--blob-1)" }}
        />
        <div
          className="animate-aurora-2 absolute top-[14%] -right-24 h-[380px] w-[380px] rounded-full blur-[56px] sm:h-[500px] sm:w-[500px] sm:blur-[104px]"
          style={{ background: "var(--blob-2)" }}
        />
        <div
          className="animate-aurora-3 absolute -bottom-32 left-[18%] h-[400px] w-[400px] rounded-full blur-[56px] sm:h-[520px] sm:w-[520px] sm:blur-[110px]"
          style={{ background: "var(--blob-3)" }}
        />
        <div
          className="animate-aurora-4 hidden sm:block absolute bottom-[8%] right-[14%] h-[420px] w-[420px] rounded-full blur-[92px]"
          style={{ background: "var(--blob-4)" }}
        />
      </div>

      {/* Faint structural grid + radial edge vignette */}
      <div className="bg-grid-overlay absolute inset-0" />
      <div className="bg-vignette absolute inset-0" />

      {/* 300px radial mouse-touch glow (drifts centered on touch devices / static if reduced motion) */}
      {!reducedMotion && (
        <div
          ref={glowRef}
          className={
            hasMovedPointer
              ? "fixed top-0 left-0 h-[300px] w-[300px] rounded-full will-change-transform"
              : "animate-touch-idle fixed top-[38%] left-1/2 h-[300px] w-[300px] rounded-full will-change-transform"
          }
          style={{ background: "var(--touch-glow)" }}
        />
      )}
    </div>
  );
}

