"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Undo2, X } from "lucide-react";

type Undo = { id: number; text: string; run: () => void };

/** Holds the last change for a few seconds so it can be taken back. */
export function useUndo(seconds = 8) {
  const [undo, setUndo] = useState<Undo | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const count = useRef(0);
  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setUndo(null);
  }, []);
  const offer = useCallback((text: string, run: () => void) => {
    clearTimeout(timer.current);
    count.current += 1;
    setUndo({ id: count.current, text, run });
    timer.current = setTimeout(() => setUndo(null), seconds * 1000);
  }, [seconds]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { undo, offer, clear };
}

/** Large, and in thumb reach above the bottom bar. */
export function UndoBar({ undo, onClose }: { undo: Undo | null; onClose: () => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md lg:bottom-6">
      {undo && (
        <div key={undo.id} className="spring-in pointer-events-auto flex items-center gap-1 rounded-2xl bg-foreground py-1.5 pr-1.5 pl-4 text-background shadow-xl">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{undo.text}</span>
          <button type="button" onClick={() => { undo.run(); onClose(); }} className="press flex h-12 cursor-pointer items-center gap-2 rounded-xl bg-background/15 px-5 font-semibold"><Undo2 className="size-4" />Undo</button>
          <button type="button" onClick={onClose} aria-label="Close" className="press grid size-12 cursor-pointer place-items-center rounded-xl opacity-70"><X className="size-4" /></button>
        </div>
      )}
    </div>
  );
}
