"use client";

import { useEffect, useState } from "react";
import {
  CircleAlert,
  CircleCheck,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  X,
} from "lucide-react";

import { removeDeepSeekKey, saveDeepSeekKey } from "@/actions/ai";
import type { AiKeyStatus } from "@/lib/form-state";

type AiKeyDialogProps = {
  open: boolean;
  status: AiKeyStatus;
  onClose: () => void;
  onSaved: (status: AiKeyStatus) => void;
};

export function AiKeyDialog({ open, status, onClose, onSaved }: AiKeyDialogProps) {
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const busy = saving || removing;

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setSaving(true);
    try {
      const result = await saveDeepSeekKey(apiKey);
      if (!result.ok || !result.status) {
        setError(result.error ?? "The key couldn't be saved. Please try again.");
        return;
      }
      onSaved(result.status);
      onClose();
    } catch {
      setError("The key couldn't be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    if (busy) return;
    if (
      !window.confirm(
        "Remove your saved DeepSeek key? Agents and automatic triggers will stop working until you add a key again.",
      )
    ) {
      return;
    }
    setError(null);
    setRemoving(true);
    try {
      const result = await removeDeepSeekKey();
      if (!result.ok || !result.status) {
        setError(result.error ?? "The key couldn't be removed. Please try again.");
        return;
      }
      onSaved(result.status);
      onClose();
    } catch {
      setError("The key couldn't be removed. Please try again.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-key-dialog-title"
        className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] border-2 border-line bg-white p-5 shadow-[0_30px_80px_-30px_rgba(43,42,76,0.6)] sm:rounded-[28px] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sun-soft text-ink">
              <KeyRound className="size-6" aria-hidden="true" />
            </span>
            <div>
              <h2 id="ai-key-dialog-title" className="text-2xl font-bold leading-tight text-ink">
                DeepSeek AI key
              </h2>
              <p className="text-sm font-bold text-muted">
                Powers real {status.modelLabel} agents
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-2 border-line text-muted transition hover:border-ink hover:text-ink focus-visible:ring-4 focus-visible:ring-sun"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div
          className={
            status.configured
              ? "mt-4 flex items-start gap-2.5 rounded-2xl border-2 border-mint/40 bg-mint-soft px-3.5 py-3 text-sm font-bold leading-snug text-ink"
              : "mt-4 flex items-start gap-2.5 rounded-2xl border-2 border-dashed border-line-strong bg-sun-soft/60 px-3.5 py-3 text-sm font-bold leading-snug text-ink"
          }
        >
          {status.configured ? (
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-mint" aria-hidden="true" />
          ) : (
            <KeyRound className="mt-0.5 size-5 shrink-0 text-clay" aria-hidden="true" />
          )}
          <div>
            {status.configured ? (
              <>
                <span className="block font-extrabold">
                  {status.source === "account"
                    ? `Your key is saved (${status.keyHint}).`
                    : "A server API key is active."}
                </span>
                <span className="font-semibold text-muted">
                  {status.source === "account"
                    ? "Paste a new key below to replace it. We never show the full key again."
                    : "You can save your own key below to use it instead of the server key."}
                </span>
              </>
            ) : (
              <>
                <span className="block font-extrabold">No key saved yet.</span>
                <span className="font-semibold text-muted">
                  Agents need this key to think, use tools, and understand Start when
                  triggers. Each run uses your own DeepSeek account.
                </span>
              </>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-5" noValidate>
          <label htmlFor="deepseek-api-key" className="mb-2 block text-sm font-extrabold text-ink">
            {status.source === "account" ? "Replace DeepSeek API key" : "DeepSeek API key"}
          </label>
          <input
            id="deepseek-api-key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="sk-..."
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={busy}
            className="field font-mono text-sm"
          />
          <p className="mt-2 text-xs font-semibold leading-relaxed text-muted">
            Get a key from{" "}
            <a
              href="https://platform.deepseek.com/api_keys"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-extrabold text-sky underline decoration-acid decoration-4 underline-offset-2"
            >
              platform.deepseek.com/api_keys
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
            . It is stored privately on your account and never sent back to the browser.
            Agents use the <span className="font-extrabold text-ink">deepseek-flash</span>{" "}
            model (DeepSeek V4.1 Flash).
          </p>

          {error && (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-2xl border-2 border-danger/30 bg-danger-soft px-3.5 py-3 text-sm font-bold leading-snug text-danger"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            {status.source === "account" && (
              <button
                type="button"
                onClick={() => void handleRemove()}
                disabled={busy}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-extrabold text-danger transition hover:bg-danger-soft focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-55"
              >
                {removing ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                {removing ? "Removing…" : "Remove key"}
              </button>
            )}
            <button type="button" onClick={onClose} disabled={busy} className="btn-outline px-4 py-2.5">
              Cancel
            </button>
            <button type="submit" disabled={busy || !apiKey.trim()} className="btn-primary px-4 py-2.5">
              {saving ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  Checking key…
                </>
              ) : (
                <>
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  Save key
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
