"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Pause, Play, Square } from "lucide-react";
import { TopNav } from "@/components/layout/TopNav";
import { useDeepWorkTimer } from "@/hooks/useDeepWorkTimer";

const RING_RADIUS = 136;
const TICK_COUNT = 60;

export default function DeepWorkPage() {
  const timer = useDeepWorkTimer();
  const isRunning = timer.status === "running";
  const isPaused = timer.status === "paused";
  const isStopped = timer.status === "stopped";

  const [hh, mm, ss] = (timer.hydrated ? timer.formattedTime : "00:00:00").split(":");
  const activeSecond = timer.hydrated ? Math.floor(timer.elapsedMs / 1000) % 60 : 0;

  const statusLabel = isRunning
    ? "FOCUSING"
    : isPaused
      ? "PAUSED"
      : isStopped
        ? "STOPPED"
        : "READY";

  const ticks = useMemo(
    () =>
      Array.from({ length: TICK_COUNT }, (_, i) => {
        const angleRad = ((i * 6 - 90) * Math.PI) / 180;
        const isMajor = i % 5 === 0;
        const rInner = isMajor ? RING_RADIUS - 12 : RING_RADIUS - 7;
        const rOuter = RING_RADIUS - 2;
        return {
          index: i,
          isMajor,
          x1: (160 + Math.cos(angleRad) * rInner).toFixed(2),
          y1: (160 + Math.sin(angleRad) * rInner).toFixed(2),
          x2: (160 + Math.cos(angleRad) * rOuter).toFixed(2),
          y2: (160 + Math.sin(angleRad) * rOuter).toFixed(2),
        };
      }),
    []
  );

  return (
    <div
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 pt-10 text-center sm:px-8"
      style={{ paddingBottom: "calc(6.5rem + env(safe-area-inset-bottom))" }}
    >
      <h1 className="sr-only">Deep Work Timer</h1>

      {/* Centered ambient circular chronometer */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex h-[18.5rem] w-[18.5rem] items-center justify-center sm:h-[22rem] sm:w-[22rem]"
      >
        {/* Diffused underwater cyan light behind ring */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-10 rounded-full transition-opacity duration-700 ${
            isRunning ? "timer-aura opacity-100" : isPaused ? "opacity-45" : "opacity-30"
          }`}
          style={{
            background:
              "radial-gradient(circle, rgba(126, 217, 240, 0.22) 0%, rgba(34, 118, 168, 0.12) 44%, transparent 72%)",
          }}
        />

        {/* Subtle frosted deep-glass core disk */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 rounded-full border border-white/[0.08] bg-[#04101f]/42 shadow-[inset_0_1px_0_rgba(180,232,255,0.12),0_24px_70px_rgba(0,0,0,0.48)] backdrop-blur-md"
        />

        {/* Precision SVG chronometer ring */}
        <svg
          viewBox="0 0 320 320"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <linearGradient id="timerArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#7ed9f0" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#46a6d1" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#7ed9f0" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Outer hairline ring */}
          <circle
            cx="160"
            cy="160"
            r="150"
            fill="none"
            stroke="rgba(168, 216, 240, 0.14)"
            strokeWidth="1"
          />

          {/* 60 graduated dial ticks */}
          {ticks.map((tick) => {
            const passed =
              (isRunning || isPaused || isStopped) &&
              timer.elapsedMs > 0 &&
              tick.index <= activeSecond;
            return (
              <line
                key={tick.index}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={
                  passed
                    ? "rgba(126, 217, 240, 0.85)"
                    : tick.isMajor
                      ? "rgba(220, 240, 252, 0.34)"
                      : "rgba(168, 216, 240, 0.14)"
                }
                strokeWidth={tick.isMajor ? "1.6" : "1"}
                strokeLinecap="round"
              />
            );
          })}

          {/* Orbiting light-sweep arc when running */}
          <g
            className={isRunning ? "timer-orbit" : undefined}
            style={{ transformOrigin: "160px 160px" }}
          >
            <circle
              cx="160"
              cy="160"
              r="150"
              fill="none"
              stroke="url(#timerArcGrad)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeDasharray="190 760"
              opacity={isRunning ? 1 : isPaused ? 0.35 : isStopped ? 0.55 : 0.22}
            />
          </g>

          {/* Counter-drifting delicate inner arc */}
          <g
            className={isRunning ? "timer-orbit-slow" : undefined}
            style={{ transformOrigin: "160px 160px" }}
          >
            <circle
              cx="160"
              cy="160"
              r="116"
              fill="none"
              stroke="rgba(126, 217, 240, 0.22)"
              strokeWidth="1"
              strokeDasharray="48 195"
              opacity={isRunning ? 0.85 : 0.2}
            />
          </g>
        </svg>

        {/* Central readout — compact, evenly spaced, perfectly centered clear of dial ticks */}
        <div className="relative z-10 flex flex-col items-center justify-center">
          <div
            role="timer"
            aria-live="off"
            aria-label="Elapsed deep work time"
            className="flex items-center justify-center gap-1 font-mono text-[clamp(1.75rem,6.2vw,2.35rem)] font-light leading-none tracking-[0.04em] tabular-nums"
          >
            <span
              className={
                isStopped ? "text-[var(--color-sea-cyan)]" : "text-[var(--color-foam)]"
              }
            >
              {hh}
            </span>
            <span className="text-[var(--color-mist)]/55">:</span>
            <span
              className={
                isStopped ? "text-[var(--color-sea-cyan)]" : "text-[var(--color-foam)]"
              }
            >
              {mm}
            </span>
            <span className="text-[var(--color-mist)]/55">:</span>
            <span
              className={`transition-colors duration-300 ${
                isRunning
                  ? "text-[var(--color-sea-cyan)]"
                  : isStopped
                    ? "text-[var(--color-sea-cyan)]/90"
                    : "text-[var(--color-foam)]/85"
              }`}
            >
              {ss}
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.span
              key={statusLabel}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.22 }}
              className={`mt-3 text-[0.65rem] font-medium tracking-[0.26em] ${
                isRunning
                  ? "text-[var(--color-sea-cyan)]"
                  : isStopped
                    ? "text-[var(--color-foam)]/80"
                    : "text-[var(--color-mist)]/75"
              }`}
            >
              {statusLabel}
            </motion.span>
          </AnimatePresence>
        </div>
      </motion.div>

      {/* State-aware tactile controls */}
      <div className="mt-12 flex items-center justify-center gap-3.5 sm:gap-4">
        {(timer.status === "idle" || timer.status === "stopped") && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={timer.start}
            disabled={!timer.hydrated}
            className="inline-flex min-h-[3.1rem] min-w-[9.5rem] items-center justify-center gap-2.5 rounded-full border border-[var(--color-sea-cyan)]/55 bg-[#0b2a44]/68 px-8 text-[0.9375rem] font-medium tracking-[0.03em] text-[var(--color-foam)] shadow-[0_14px_40px_rgba(0,0,0,0.45)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/85 hover:bg-[#103859]/75 disabled:opacity-45"
          >
            <Play className="h-4 w-4 text-[var(--color-sea-cyan)]" strokeWidth={1.9} />
            Start
          </motion.button>
        )}

        {isRunning && (
          <>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={timer.pause}
              className="inline-flex min-h-[3.1rem] min-w-[8rem] items-center justify-center gap-2 rounded-full border border-[var(--color-line-strong)] bg-[#061829]/70 px-6 text-[0.9375rem] font-medium tracking-[0.03em] text-[var(--color-foam)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/60"
            >
              <Pause className="h-4 w-4 text-[var(--color-sea-cyan)]" strokeWidth={1.9} />
              Pause
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={timer.stop}
              className="inline-flex min-h-[3.1rem] min-w-[7rem] items-center justify-center gap-2 rounded-full border border-white/[0.14] bg-[#040f1c]/55 px-6 text-[0.9375rem] font-medium tracking-[0.03em] text-[var(--color-mist)] backdrop-blur-md transition-colors hover:border-white/30 hover:text-[var(--color-foam)]"
            >
              <Square className="h-3.5 w-3.5" strokeWidth={1.9} />
              Stop
            </motion.button>
          </>
        )}

        {isPaused && (
          <>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={timer.resume}
              className="inline-flex min-h-[3.1rem] min-w-[8.5rem] items-center justify-center gap-2 rounded-full border border-[var(--color-sea-cyan)]/55 bg-[#0b2a44]/68 px-6 text-[0.9375rem] font-medium tracking-[0.03em] text-[var(--color-foam)] shadow-[0_14px_40px_rgba(0,0,0,0.45)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/85"
            >
              <Play className="h-4 w-4 text-[var(--color-sea-cyan)]" strokeWidth={1.9} />
              Resume
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={timer.stop}
              className="inline-flex min-h-[3.1rem] min-w-[7rem] items-center justify-center gap-2 rounded-full border border-white/[0.14] bg-[#040f1c]/55 px-6 text-[0.9375rem] font-medium tracking-[0.03em] text-[var(--color-mist)] backdrop-blur-md transition-colors hover:border-white/30 hover:text-[var(--color-foam)]"
            >
              <Square className="h-3.5 w-3.5" strokeWidth={1.9} />
              Stop
            </motion.button>
          </>
        )}
      </div>

      <p className="mt-6 h-5 text-[0.8125rem] text-[var(--color-mist)]/72">
        {isStopped ? "Final time held · press Start for a fresh session" : ""}
      </p>

      <TopNav />
    </div>
  );
}
