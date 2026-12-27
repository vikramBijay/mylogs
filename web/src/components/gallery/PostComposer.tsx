"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ImagePlus, RefreshCw } from "lucide-react";

interface PostComposerProps {
  open: boolean;
  onClose: () => void;
  onCreate: (files: File[], caption: string) => Promise<unknown>;
}

export function PostComposer({ open, onClose, onCreate }: PostComposerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);

  const previewUrl = useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : null),
    [selectedFile]
  );

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const setFirstImage = (incoming: FileList | null) => {
    if (!incoming) {
      return;
    }
    const image = Array.from(incoming).find((file) => file.type.startsWith("image/"));
    if (image) {
      setSelectedFile(image);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    setFirstImage(event.dataTransfer.files);
  };

  const handleClose = () => {
    if (saving) {
      return;
    }
    setSelectedFile(null);
    setCaption("");
    setDragging(false);
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFile || saving) {
      return;
    }
    setSaving(true);
    try {
      // Each post remains a single untouched photo.
      await onCreate([selectedFile], caption);
      setSelectedFile(null);
      setCaption("");
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          role="dialog"
          aria-modal="true"
          aria-label="New memory"
          className="fixed inset-0 z-50 flex flex-col bg-[#020812]/90 backdrop-blur-xl"
        >
          {/* Full-screen minimal top bar */}
          <div
            className="flex min-h-14 shrink-0 items-center justify-between border-b border-[var(--color-line)] px-3 sm:px-8"
            style={{ paddingTop: "env(safe-area-inset-top)" }}
          >
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex min-h-[2.75rem] items-center px-2 text-[0.9375rem] text-[var(--color-mist)] transition-colors active:opacity-70 hover:text-[var(--color-foam)]"
            >
              Cancel
            </button>

            <span className="font-serif text-[1.25rem] tracking-[0.03em] text-[var(--color-foam)]">
              New Memory
            </span>

            <button
              type="submit"
              disabled={!selectedFile || saving}
              className="inline-flex min-h-[2.75rem] items-center px-2 text-[0.9375rem] font-medium text-[var(--color-sea-cyan)] transition-opacity active:opacity-70 hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              setFirstImage(e.target.files);
              e.target.value = "";
            }}
            className="hidden"
          />

          {/* Full-viewport single-photo stage */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden p-4 transition-colors sm:p-8 ${
              dragging ? "bg-[var(--color-sea-cyan-soft)]" : ""
            }`}
          >
            {previewUrl && selectedFile ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="relative flex h-full w-full flex-col items-center justify-center"
              >
                <img
                  src={previewUrl}
                  alt={selectedFile.name}
                  className="max-h-full max-w-full rounded-[6px] object-contain shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
                />
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="mt-4 inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-full border border-[var(--color-line-strong)] bg-[#061322]/85 px-4 text-[0.8125rem] text-[var(--color-foam)]/88 backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/60"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Replace photo
                </button>
              </motion.div>
            ) : (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex flex-col items-center gap-4 text-center text-[var(--color-mist)] transition-opacity active:opacity-75 hover:text-[var(--color-foam)]"
              >
                <span className="relative flex h-24 w-24 items-center justify-center rounded-full border border-[var(--color-sea-cyan)]/35 bg-[#07192c]/60 shadow-[0_0_50px_rgba(126,217,240,0.12)] backdrop-blur-md">
                  <ImagePlus
                    className="h-8 w-8 text-[var(--color-sea-cyan)]/90"
                    strokeWidth={1.3}
                  />
                </span>
                <span className="font-serif text-[1.55rem] text-[var(--color-foam)]">
                  Choose a photo
                </span>
                <span className="max-w-xs text-[0.8125rem] leading-relaxed text-[var(--color-mist)]/80">
                  Saved locally immediately. Original quality is preserved for download.
                </span>
              </button>
            )}
          </div>

          {/* Bottom caption bar */}
          <div
            className="shrink-0 border-t border-[var(--color-line)] bg-[#030a14]/75 px-4 pt-4 backdrop-blur-md sm:px-8 sm:py-5"
            style={{ paddingBottom: "max(1.1rem, env(safe-area-inset-bottom))" }}
          >
            <div className="mx-auto w-full max-w-2xl">
              <textarea
                rows={2}
                maxLength={2000}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                aria-label="Description"
                placeholder="Write a short note about this photo…"
                className="w-full resize-none bg-transparent text-base leading-relaxed text-[var(--color-foam)] placeholder:text-[var(--color-slate-dim)] focus:outline-none"
              />
            </div>
          </div>
        </motion.form>
      )}
    </AnimatePresence>
  );
}
