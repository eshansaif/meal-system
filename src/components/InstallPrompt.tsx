"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "smile-install-dismissed-at";
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000; // ask again after a week

function readDismissedAt(): number {
  try {
    return Number(localStorage.getItem(DISMISS_KEY) || 0);
  } catch {
    return 0;
  }
}

function rememberDismissal(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // private mode — ignore
  }
}

/**
 * "Install this app?" banner.
 *  - Android / desktop Chrome: uses the browser's install event and shows the real install dialog on tap.
 *  - iPhone / iPad Safari (no install event exists): shows the "Share → Add to Home Screen" steps.
 *  - Hidden when the app is already installed, or was dismissed in the last 7 days.
 */
export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const snoozed = Date.now() - readDismissedAt() < SNOOZE_MS;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      if (!snoozed) setVisible(true);
    };
    const onInstalled = () => {
      setVisible(false);
      setDeferred(null);
    };

    // The browser may have fired the event before this component mounted — pick up the early copy.
    const early = (window as unknown as { __smileInstallEvent?: BeforeInstallPromptEvent }).__smileInstallEvent;
    if (early) onBeforeInstall(early);

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    const ua = navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
    if (isIos && !snoozed) {
      setIos(true);
      setVisible(true);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome !== "accepted") rememberDismissal();
    setDeferred(null);
    setVisible(false);
  }

  function dismiss() {
    rememberDismissal();
    setVisible(false);
  }

  if (!visible || (!deferred && !ios)) return null;

  return (
    <div
      className="fixed inset-x-3 bottom-[5.25rem] md:bottom-4 md:left-auto md:right-4 md:w-96 z-[90] rounded-2xl bg-white border border-ink-100 shadow-popover p-4 animate-sheet-up"
      role="dialog"
      aria-label="Install the app"
    >
      <div className="flex items-start gap-3">
        <img src="/icons/icon-192.png" alt="" className="w-12 h-12 rounded-xl shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-ink-900">Install Smile Meals</div>
          {ios && !deferred ? (
            <p className="text-sm text-ink-500 mt-0.5">
              Tap the <strong>Share</strong> button in Safari, then choose <strong>Add to Home Screen</strong>.
            </p>
          ) : (
            <p className="text-sm text-ink-500 mt-0.5">Add it to your home screen for one-tap access and a faster, full-screen app.</p>
          )}
        </div>
      </div>
      <div className="flex gap-2 mt-3 justify-end">
        <button className="btn btn-ghost" onClick={dismiss}>
          Not now
        </button>
        {deferred && (
          <button className="btn btn-primary" onClick={install}>
            Install
          </button>
        )}
      </div>
    </div>
  );
}
