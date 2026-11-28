"use client";

import { createContext, useCallback, useContext, useState } from "react";

interface ToastMsg { id: number; text: string; kind: "success" | "error" }
const ToastCtx = createContext<(text: string, kind?: "success" | "error") => void>(() => {});

export function useToast() {
  return useContext(ToastCtx);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const push = useCallback((text: string, kind: "success" | "error" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed inset-x-3 bottom-[5.5rem] md:inset-x-auto md:bottom-4 md:right-4 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl px-4 py-3 text-sm shadow-popover text-white animate-sheet-up pointer-events-auto ${t.kind === "success" ? "bg-ink-900" : "bg-red-600"}`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
