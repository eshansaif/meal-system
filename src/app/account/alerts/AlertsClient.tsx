"use client";

import { useEffect, useState, useCallback } from "react";
import Shell from "@/components/Shell";
import { CardSkeleton } from "@/components/Skeleton";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet, apiPost, apiPatch } from "@/lib/apiClient";
import { useToast } from "@/components/Toast";

const FIRST_OPTIONS = [60, 45, 30, 20, 15];
const SECOND_OPTIONS = [15, 10, 5, 3];
const CONTINUOUS_OPTIONS = [0, 3, 5, 10];

/** Turns the server's public key into the binary form the browser's push API wants. */
function urlBase64ToArrayBuffer(base64: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return buffer;
}

function toMinutes(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

function clock(minutes: number): string {
  const total = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

export default function AlertsClient({ session }: { session: ServerSession }) {
  const toast = useToast();
  const [config, setConfig] = useState<any>(null);
  const [supported, setSupported] = useState(true);
  const [needsInstall, setNeedsInstall] = useState(false);
  const [permission, setPermission] = useState<string>("default");
  const [thisDevice, setThisDevice] = useState(false);
  const [workerReady, setWorkerReady] = useState(true);
  const [busy, setBusy] = useState(false);

  const refreshConfig = useCallback(async () => {
    const res = await apiGet("/api/push/config");
    if (res.success) setConfig(res.data);
    else toast(res.message, "error");
  }, [toast]);

  const refreshDevice = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    setPermission(Notification.permission);
    const registration = await withTimeout(navigator.serviceWorker.ready, 3000);
    if (!registration) {
      setWorkerReady(false); // e.g. a development build: the service worker only runs in production
      return;
    }
    const sub = await registration.pushManager.getSubscription();
    setThisDevice(!!sub);
  }, []);

  useEffect(() => {
    const ua = navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    const hasApis = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(hasApis || isIos);
    setNeedsInstall(isIos && !standalone);
    refreshConfig();
    refreshDevice();
  }, [refreshConfig, refreshDevice]);

  async function enable() {
    if (!config || !config.publicKey) return;
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        toast("Notifications are blocked for this app. Allow them in your phone settings, then try again.", "error");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      let sub = await registration.pushManager.getSubscription();
      if (!sub) {
        sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToArrayBuffer(config.publicKey) });
      }
      const json = sub.toJSON();
      const res = await apiPost("/api/push/subscribe", { endpoint: json.endpoint, keys: json.keys, userAgent: navigator.userAgent.slice(0, 250) });
      if (!res.success) {
        toast(res.message, "error");
        return;
      }
      toast("Meal alarms are on for this phone");
      setThisDevice(true);
      await refreshConfig();
    } catch {
      toast("Could not turn on alarms on this phone", "error");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await apiPost("/api/push/unsubscribe", { endpoint });
      }
      setThisDevice(false);
      toast("Meal alarms are off for this phone");
      await refreshConfig();
    } catch {
      toast("Could not turn off alarms", "error");
    } finally {
      setBusy(false);
    }
  }

  async function savePrefs(patch: Record<string, unknown>) {
    const res = await apiPatch("/api/push/preferences", patch);
    if (!res.success) {
      toast(res.message, "error");
      return;
    }
    toast("Saved");
    setConfig((c: any) => ({ ...c, preferences: res.data }));
  }

  async function sendTest() {
    setBusy(true);
    const res = await apiPost("/api/push/test");
    setBusy(false);
    if (!res.success) toast(res.message, "error");
    else toast(res.message);
  }

  const prefs = config ? config.preferences : null;
  const secondOptions = prefs ? SECOND_OPTIONS.filter((m) => m < prefs.alarm1Minutes || m === prefs.alarm2Minutes) : SECOND_OPTIONS;
  const continuousOptions = prefs ? CONTINUOUS_OPTIONS.filter((m) => m <= prefs.alarm2Minutes || m === prefs.continuousMinutes) : CONTINUOUS_OPTIONS;

  return (
    <Shell role={session.role} name={session.name}>
      <h1 className="text-xl font-semibold text-ink-900 mb-1">Meal Alarms</h1>
      <p className="text-sm text-ink-500 mb-5">
        Never miss the cutoff: get two alarms before it, and — if you still have not decided — an alert every minute at the end. Answer Yes or No right from the notification.
      </p>

      {!config ? (
        <CardSkeleton lines={4} />
      ) : (
        <div className="space-y-4 max-w-2xl">
          {!config.configured && (
            <div className="rounded-lg bg-amber-50 text-amber-700 text-sm px-4 py-3">
              Meal alarms are not set up on the server yet. Please ask IT to add the alarm keys (see the README), then come back.
            </div>
          )}

          {needsInstall && (
            <div className="rounded-lg bg-brand-50 text-brand-800 text-sm px-4 py-3">
              On iPhone / iPad, first install the app: tap <strong>Share → Add to Home Screen</strong>, then open <strong>Smile Meals</strong> from your home screen and come back here (needs iOS 16.4 or newer).
            </div>
          )}

          {!supported && !needsInstall && (
            <div className="rounded-lg bg-red-50 text-red-700 text-sm px-4 py-3">This browser does not support notifications. Please use Chrome on Android, or install the app.</div>
          )}

          {/* ---- switch on / off ---- */}
          <div className="card p-5">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="font-semibold text-ink-900">This phone</div>
                <p className="text-sm text-ink-500 mt-0.5">
                  {thisDevice ? "Alarms are ON for this phone." : permission === "denied" ? "Notifications are blocked. Allow them in your phone settings first." : "Alarms are OFF for this phone."}
                </p>
                {!workerReady && <p className="text-xs text-amber-600 mt-1">The alarm service is only available in the live (production) site.</p>}
                {config.devices > 1 && <p className="text-xs text-ink-400 mt-1">{config.devices} phones are registered on your account.</p>}
              </div>
              {thisDevice ? (
                <button className="btn btn-outline-danger" disabled={busy} onClick={disable}>Turn off</button>
              ) : (
                <button className="btn btn-success" disabled={busy || !config.configured || !supported || needsInstall || !workerReady || permission === "denied"} onClick={enable}>
                  🔔 Turn on meal alarms
                </button>
              )}
            </div>
            {thisDevice && (
              <div className="mt-4">
                <button className="btn btn-secondary" disabled={busy} onClick={sendTest}>Send me a test alert</button>
                <span className="text-xs text-ink-400 ml-3">Hear and see exactly what your alarm will be like.</span>
              </div>
            )}
          </div>

          {/* ---- schedule ---- */}
          {config.devices > 0 && prefs && (
            <div className="card p-5">
              <div className="font-semibold text-ink-900 mb-3">When should it alarm?</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="label">First alarm</label>
                  <select className="input" value={prefs.alarm1Minutes} onChange={(ev) => savePrefs({ alarm1Minutes: Number(ev.target.value) })}>
                    {FIRST_OPTIONS.map((m) => <option key={m} value={m}>{m} min before</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Second alarm</label>
                  <select className="input" value={prefs.alarm2Minutes} onChange={(ev) => savePrefs({ alarm2Minutes: Number(ev.target.value) })}>
                    {secondOptions.map((m) => <option key={m} value={m}>{m} min before</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Then every minute</label>
                  <select className="input" value={prefs.continuousMinutes} onChange={(ev) => savePrefs({ continuousMinutes: Number(ev.target.value) })}>
                    {continuousOptions.map((m) => <option key={m} value={m}>{m === 0 ? "Off" : `for the last ${m} min`}</option>)}
                  </select>
                </div>
              </div>

              <div className="mt-4 space-y-2">
                {config.mealTypes.map((mt: any) => {
                  const cutoff = toMinutes(mt.cutoffTime);
                  return (
                    <div key={mt.id} className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">
                      <span className="font-medium">{mt.name}</span> (cutoff {clock(cutoff)}): alarm at <strong>{clock(cutoff - prefs.alarm1Minutes)}</strong>, <strong>{clock(cutoff - prefs.alarm2Minutes)}</strong>
                      {prefs.continuousMinutes > 0 && (
                        <span>, then every minute from <strong>{clock(cutoff - prefs.continuousMinutes)}</strong></span>
                      )}
                      . <span className="text-ink-500">They stop as soon as you answer.</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ---- sound ---- */}
          <div className="card p-5">
            <div className="font-semibold text-ink-900 mb-1">Use your own alarm sound</div>
            <p className="text-sm text-ink-500 mb-3">The alert rings with your phone&apos;s notification sound for this app, so you can pick any tone you like — even your alarm ringtone.</p>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm text-ink-700">
              <li>On your phone open <strong>Settings → Apps → Smile Meals → Notifications</strong> (or long-press the app icon → App info).</li>
              <li>Open the notification category, set <strong>Importance</strong> to <strong>Urgent / Make sound and pop on screen</strong>.</li>
              <li>Tap <strong>Sound</strong> and choose your alarm ringtone.</li>
              <li>Come back here and press <strong>Send me a test alert</strong> to hear it.</li>
            </ol>
            <p className="text-xs text-ink-400 mt-3">
              Note: this is a notification, not the phone&apos;s clock alarm — it will not ring if the phone is switched off or on silent / Do Not Disturb unless you allow this app to override it. On iPhone the sound is the standard notification sound.
            </p>
          </div>
        </div>
      )}
    </Shell>
  );
}
