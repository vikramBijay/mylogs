"use client";

import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { Lock } from "lucide-react";

interface OwnerLoginScreenProps {
  onSubmit: (
    email: string,
    password: string
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  error: string | null;
  onClearError: () => void;
}

export function OwnerLoginScreen({
  onSubmit,
  error,
  onClearError,
}: OwnerLoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password || submitting) {
      return;
    }
    setSubmitting(true);
    const result = await onSubmit(email, password);
    setSubmitting(false);
    if (!result.ok) {
      setPassword("");
    }
  };

  return (
    <div
      className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center px-5 py-12"
      style={{
        paddingTop: "max(3rem, env(safe-area-inset-top))",
        paddingBottom: "max(3rem, env(safe-area-inset-bottom))",
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="w-full rounded-2xl border border-white/[0.12] bg-[#04101d]/76 p-7 shadow-[0_28px_80px_rgba(0,0,0,0.68)] backdrop-blur-xl sm:p-8"
      >
        <div className="flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--color-sea-cyan)]/35 bg-[#071a2d]/75">
            <Lock className="h-5 w-5 text-[var(--color-sea-cyan)]" strokeWidth={1.6} />
          </span>
          <h1 className="mt-4 font-serif text-[2rem] font-normal leading-none tracking-[0.12em] text-[#f4f9fd]">
            MYLOG
          </h1>
          <p className="mt-2.5 text-[0.8125rem] leading-relaxed text-[var(--color-mist)]/88">
            Private archive. Sign in as owner to continue.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label
              htmlFor="gate-email"
              className="block text-[0.75rem] font-medium tracking-[0.02em] text-[var(--color-mist)]"
            >
              Owner email
            </label>
            <input
              id="gate-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                if (error) onClearError();
                setEmail(e.target.value);
              }}
              placeholder="name@example.com"
              className="mt-1.5 min-h-[2.875rem] w-full rounded-lg border border-white/[0.14] bg-[#020812]/80 px-3.5 py-2.5 text-base text-[#f4f9fd] placeholder:text-[var(--color-slate-dim)] transition-colors focus:border-[var(--color-sea-cyan)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="gate-password"
              className="block text-[0.75rem] font-medium tracking-[0.02em] text-[var(--color-mist)]"
            >
              Password
            </label>
            <input
              id="gate-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                if (error) onClearError();
                setPassword(e.target.value);
              }}
              placeholder="Enter password"
              className="mt-1.5 min-h-[2.875rem] w-full rounded-lg border border-white/[0.14] bg-[#020812]/80 px-3.5 py-2.5 text-base text-[#f4f9fd] placeholder:text-[var(--color-slate-dim)] transition-colors focus:border-[var(--color-sea-cyan)] focus:outline-none"
            />
          </div>

          {error && (
            <motion.p
              key={error}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
              role="alert"
              className="rounded-lg border border-rose-300/20 bg-rose-950/30 px-3.5 py-2.5 text-center font-serif text-[1.08rem] italic tracking-[0.02em] text-rose-100/92"
            >
              {error}
            </motion.p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex min-h-[3rem] w-full items-center justify-center gap-2 rounded-full border border-[var(--color-sea-cyan)]/50 bg-[var(--color-sea-cyan-soft)] px-4 text-[0.9375rem] font-medium text-[#f4f9fd] shadow-[0_12px_32px_rgba(0,0,0,0.45)] transition-colors active:scale-[0.98] hover:border-[var(--color-sea-cyan)]/85 hover:bg-[rgba(126,217,240,0.22)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <Lock className="h-4 w-4 text-[var(--color-sea-cyan)]" strokeWidth={1.7} />
            {submitting ? "Checking…" : "Sign in"}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
