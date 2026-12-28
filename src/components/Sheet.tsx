import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type TouchEvent, type WheelEvent } from "react";

export const SWIPE_CLOSE_PX = 80;
export const SCROLL_CLOSE_PX = 8;
const SHEET_STATE = "stoaSheet";

const ownsHistoryEntry = () => (history.state as Record<string, unknown> | null)?.[SHEET_STATE] === true;

export function dropLeftoverSheetEntry(): void {
  if (ownsHistoryEntry()) history.back();
}

function pushSheetEntry(): void {
  if (ownsHistoryEntry()) return;
  history.scrollRestoration = "manual";
  history.pushState({ ...(history.state as object | null), [SHEET_STATE]: true }, "");
}

const restoreScrollAgainAfterPop = () => setTimeout(() => (history.scrollRestoration = "auto"));

const isPinch = (e: globalThis.TouchEvent | globalThis.WheelEvent) => ("touches" in e ? e.touches.length > 1 : e.ctrlKey);

function keepScrollInside(sheet: HTMLElement): () => void {
  const onMove = (e: globalThis.TouchEvent | globalThis.WheelEvent) => {
    const scrolls = sheet.scrollHeight > sheet.clientHeight;
    if (!scrolls && !isPinch(e) && e.cancelable) e.preventDefault();
  };
  sheet.addEventListener("touchmove", onMove, { passive: false });
  sheet.addEventListener("wheel", onMove, { passive: false });
  return () => {
    sheet.removeEventListener("touchmove", onMove);
    sheet.removeEventListener("wheel", onMove);
  };
}

type SheetBody = ReactNode | ((close: () => void) => ReactNode);

export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: SheetBody }) {
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const outsideStart = useRef<number | null>(null);
  const closing = useRef(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeNow = useEffectEvent(onClose);

  useEffect(() => {
    pushSheetEntry();
    const onPop = () => {
      restoreScrollAgainAfterPop();
      closeNow();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => keepScrollInside(sheetRef.current!), []);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (ownsHistoryEntry()) history.back();
    else onClose();
  };

  const isOutside = (e: TouchEvent | WheelEvent) => e.target === e.currentTarget;
  const onOutsideTouchStart = (e: TouchEvent) => {
    outsideStart.current = isOutside(e) && e.touches.length === 1 ? e.touches[0].clientY : null;
  };
  const onOutsideTouchMove = (e: TouchEvent) => {
    if (outsideStart.current !== null && Math.abs(e.touches[0].clientY - outsideStart.current) > SCROLL_CLOSE_PX) close();
  };
  const onOutsideWheel = (e: WheelEvent) => {
    if (isOutside(e) && e.deltaY !== 0 && !e.ctrlKey) close();
  };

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
    <div className="sheet-backdrop" onClick={close} onTouchStart={onOutsideTouchStart} onTouchMove={onOutsideTouchMove} onWheel={onOutsideWheel}>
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
