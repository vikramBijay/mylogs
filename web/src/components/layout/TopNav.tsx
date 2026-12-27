"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { LogIn, LogOut, Menu, X } from "lucide-react";
import { useNavDrawerContext } from "./NavDrawerContext";

const NAV_ITEMS = [
  { href: "/", label: "Memories" },
  { href: "/timer", label: "Deep Work" },
] as const;

export function TopNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { cloudControls } = useNavDrawerContext();

  const currentLabel = pathname.startsWith("/timer") ? "Deep Work" : "MYLOG";

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <header
        className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#030a14]/38 backdrop-blur-md"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:h-16 sm:px-8">
          <Link
            href="/"
            className="font-serif text-[1.25rem] tracking-[0.14em] text-[var(--color-foam)]/92 transition-opacity hover:opacity-75"
          >
            {currentLabel}
          </Link>

          {/* Desktop subtle two-link nav */}
          <nav aria-label="Primary desktop" className="hidden items-center gap-7 sm:flex">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative py-1 text-[0.8125rem] tracking-[0.04em] transition-colors ${
                    active
                      ? "text-[var(--color-foam)]"
                      : "text-[var(--color-mist)]/80 hover:text-[var(--color-foam)]"
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-underline"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-x-0 -bottom-1 mx-auto h-px bg-[var(--color-sea-cyan)]"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Hamburger menu trigger (always visible on mobile, also hosts cloud controls on desktop) */}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="mylog-drawer"
            className="relative -mr-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-foam)]/90 transition-colors active:bg-white/10 hover:text-[var(--color-sea-cyan)]"
          >
            <Menu className="h-[1.35rem] w-[1.35rem]" strokeWidth={1.6} />
            {cloudControls?.showAlertDot && (
              <span
                aria-hidden="true"
                className="absolute right-2.5 top-2.5 h-1.5 w-1.5 rounded-full bg-rose-400"
              />
            )}
          </button>
        </div>
      </header>

      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-50"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-[#02060d]/72 backdrop-blur-sm"
            />

            <motion.aside
              id="mylog-drawer"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              style={{
                paddingTop: "env(safe-area-inset-top)",
                paddingBottom: "env(safe-area-inset-bottom)",
              }}
              className="absolute inset-y-0 right-0 flex w-[min(82vw,20.5rem)] flex-col justify-between border-l border-[var(--color-line-strong)] bg-[#040d19]/92 shadow-[-24px_0_72px_rgba(0,0,0,0.68)] backdrop-blur-xl"
            >
              <div>
                <div className="flex h-14 items-center justify-between border-b border-[var(--color-line)] px-6 sm:h-16">
                  <span className="font-serif text-[1.2rem] tracking-[0.16em] text-[var(--color-foam)]/88">
                    MYLOG
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close menu"
                    className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-mist)] transition-colors active:bg-white/10 hover:text-[var(--color-foam)]"
                  >
                    <X className="h-5 w-5" strokeWidth={1.6} />
                  </button>
                </div>

                <nav aria-label="Primary drawer" className="flex flex-col px-4 py-7">
                  {NAV_ITEMS.map((item) => {
                    const active =
                      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={`flex min-h-[3.5rem] items-center justify-between rounded-md px-3.5 font-serif text-[1.55rem] tracking-[0.02em] transition-colors active:bg-white/[0.06] ${
                          active
                            ? "text-[var(--color-foam)]"
                            : "text-[var(--color-mist)]/85 hover:text-[var(--color-foam)]"
                        }`}
                      >
                        <span>{item.label}</span>
                        {active && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-[var(--color-sea-cyan)] shadow-[0_0_8px_rgba(126,217,240,0.8)]"
                          />
                        )}
                      </Link>
                    );
                  })}
                </nav>
              </div>

              {cloudControls && (
                <div className="border-t border-[var(--color-line)] px-6 py-5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[0.8125rem] text-[var(--color-mist)]">
                      <span
                        className={`h-2 w-2 rounded-full ${cloudControls.dotClass}`}
                      />
                      {cloudControls.statusText}
                    </span>

                    {cloudControls.authenticated ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          cloudControls.onSignOut();
                        }}
                        className="inline-flex min-h-[2.75rem] items-center gap-1.5 px-2 text-[0.875rem] text-[var(--color-foam)]/88 transition-colors active:opacity-70 hover:text-[var(--color-foam)]"
                      >
                        <LogOut className="h-4 w-4" strokeWidth={1.6} />
                        Sign out
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          cloudControls.onOpenSignIn();
                        }}
                        className="inline-flex min-h-[2.75rem] items-center gap-1.5 px-2 text-[0.875rem] text-[var(--color-sea-cyan)] transition-opacity active:opacity-70 hover:opacity-80"
                      >
                        <LogIn className="h-4 w-4" strokeWidth={1.6} />
                        Sign in
                      </button>
                    )}
                  </div>
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
