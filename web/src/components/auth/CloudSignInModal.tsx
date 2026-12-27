"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Lock, X } from "lucide-react";

interface CloudSignInModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (
    email: string,
    password: string
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  error: string | null;
  onClearError: () => void;
}

export function CloudSignInModal({
  open,
  onClose,
  onSubmit,
  error,
  onClearError,
}: CloudSignInModalProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleClose = () => {
    setPassword("");
    onClearError();
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      return;
    }
    setSubmitting(true);
    const result = await onSubmit(email, password);
    setSubmitting(false);
    if (result.ok) {
      setPassword("");
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-signin-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={handleClose}
            className="absolute inset-0 bg-[#03050a]/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.985 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-sm border border-[var(--color-line-strong)] bg-[#09101a]/95 p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="cloud-signin-title"
                  className="font-serif text-[1.75rem] leading-tight text-[var(--color-foam)]"
                >
                  Cloud Sync Sign-In
                </h2>
                <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[var(--color-mist)]">
                  Connect your private owner session to enable cloud sync when it launches. Local access stays open either way.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close sign-in dialog"
                className="p-1 text-[var(--color-mist)] transition-colors hover:text-[var(--color-foam)]"
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="owner-email"
                  className="block text-[0.75rem] font-medium text-[var(--color-mist)]"
                >
                  Owner email
                </label>
                <input
                  id="owner-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 min-h-[2.875rem] w-full border border-[var(--color-line-strong)] bg-[#060b13] px-3.5 py-2.5 text-base text-[var(--color-foam)] placeholder:text-[var(--color-slate-dim)] transition-colors focus:border-[var(--color-sea-cyan)] focus:outline-none"
                  placeholder="name@example.com"
                />
              </div>

              <div>
                <label
                  htmlFor="owner-password"
                  className="block text-[0.75rem] font-medium text-[var(--color-mist)]"
                >
                  Password
                </label>
                <input
                  id="owner-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 min-h-[2.875rem] w-full border border-[var(--color-line-strong)] bg-[#060b13] px-3.5 py-2.5 text-base text-[var(--color-foam)] placeholder:text-[var(--color-slate-dim)] transition-colors focus:border-[var(--color-sea-cyan)] focus:outline-none"
                  placeholder="Enter owner password"
                />
              </div>

              {error && (
                <motion.p
                  key={error}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  role="alert"
                  className="border border-rose-300/20 bg-rose-950/25 px-3.5 py-2.5 text-center font-serif text-[1.05rem] italic tracking-[0.02em] text-rose-100/90"
                >
                  {error}
                </motion.p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[3rem] w-full items-center justify-center gap-2 border border-[var(--color-sea-cyan)]/45 bg-[var(--color-sea-cyan-soft)] px-4 py-2.5 text-[0.9375rem] font-medium text-[var(--color-foam)] transition-colors active:opacity-80 hover:border-[var(--color-sea-cyan)]/75 hover:bg-[rgba(127,212,230,0.2)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Lock className="h-3.5 w-3.5" strokeWidth={1.7} />
                {submitting ? "Signing in..." : "Sign in"}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
