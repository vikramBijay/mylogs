"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { Timer, User } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Profile", icon: User },
  { href: "/timer", label: "Timer", icon: Timer },
] as const;

export function TopNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/[0.12] bg-[#04101d]/62 p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.58)] backdrop-blur-xl">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);

          return (
            <Link
              key={href}
              href={href}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={`relative flex h-12 w-16 items-center justify-center rounded-full transition-colors ${
                active
                  ? "text-[var(--color-sea-cyan)]"
                  : "text-[var(--color-mist)]/80 hover:text-[var(--color-foam)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="bottom-capsule-active"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-full border border-[var(--color-sea-cyan)]/30 bg-[var(--color-sea-cyan-soft)]"
                />
              )}
              <Icon className="relative z-10 h-[1.35rem] w-[1.35rem]" strokeWidth={1.75} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
