import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type TouchEvent } from "react";

export const SWIPE_CLOSE_PX = 80;
const SHEET_STATE = "stoaSheet";

const ownsHistoryEntry = () => (history.state as Record<string, unknown> | null)?.[SHEET_STATE] === true;

type SheetBody = ReactNode | ((close: () => void) => ReactNode);

export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: SheetBody }) {
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeNow = useEffectEvent(onClose);

  useEffect(() => {
    if (!ownsHistoryEntry()) history.pushState({ ...(history.state as object | null), [SHEET_STATE]: true }, "");
    const onPop = () => closeNow();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const close = () => (ownsHistoryEntry() ? history.back() : onClose());

  const onTouchStart = (e: TouchEvent) => {
    start.current = (sheetRef.current?.scrollTop ?? 0) <= 0 ? e.touches[0].clientY : null;
  };
  const onTouchMove = (e: TouchEvent) => {
    if (start.current !== null) setDrag(Math.max(0, e.touches[0].clientY - start.current));
  };
  const onTouchEnd = () => {
    const pulled = drag;
    start.current = null;
    setDrag(0);
    if (pulled > SWIPE_CLOSE_PX) close();
  };

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div
        ref={sheetRef}
        className={drag ? "sheet dragging" : "sheet"}
        role="dialog"
        aria-label={label}
        style={drag ? { transform: `translateY(${drag}px)` } : undefined}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div className="grab" aria-hidden="true" />
        {typeof children === "function" ? children(close) : children}
      </div>
    </div>
  );
}
