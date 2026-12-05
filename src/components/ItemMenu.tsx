import { useState } from "react";
import { PALETTE, PALETTE_KEYS, type PaletteKey } from "../palette";
import { ArchiveIcon, PenIcon } from "./Icons";

/**
 * A bottom sheet of actions for a sub-goal: rename, change colour (when `color` and `onColor` are
 * given) and archive. Nothing is deleted; archived items can be restored from the list.
 */
export function ItemMenu({
  title,
  name,
  color,
  onRename,
  onColor,
  onArchive,
  onClose,
}: {
  title: string;
  name: string;
  color?: PaletteKey;
  onRename: (name: string) => void;
  onColor?: (key: PaletteKey) => void;
  onArchive: () => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<"main" | "rename" | "color">("main");
  const [draft, setDraft] = useState(name);
  const trimmed = draft.trim();

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {view === "main" && (
          <div className="stack">
            <button className="pick" onClick={() => setView("rename")}>
              <PenIcon />
              Rename
            </button>
            {onColor && (
              <button className="pick" onClick={() => setView("color")}>
                <span className="swatch" style={{ background: color ? PALETTE[color] : "var(--line)" }} />
                Change colour
              </button>
            )}
            <button
              className="pick"
              onClick={() => {
                onArchive();
                onClose();
              }}
            >
              <ArchiveIcon />
              Archive
            </button>
          </div>
        )}
        {view === "rename" && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (trimmed) onRename(trimmed);
              onClose();
            }}
          >
            <input aria-label="Name" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
            <button className="primary" type="submit" disabled={!trimmed}>
              Save
            </button>
          </form>
        )}
        {view === "color" && onColor && <Swatches color={color} onColor={onColor} onClose={onClose} />}
        <button className="link" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The eight goal colours as picks; picking one sets it and closes the sheet. */
function Swatches({ color, onColor, onClose }: { color?: PaletteKey; onColor: (key: PaletteKey) => void; onClose: () => void }) {
  return (
    <div className="swatches">
      {PALETTE_KEYS.map((key) => (
        <button
          key={key}
          className="pick"
          aria-pressed={key === color}
          onClick={() => {
            onColor(key);
            onClose();
          }}
        >
          <span className="swatch" style={{ background: PALETTE[key] }} />
          {key[0].toUpperCase() + key.slice(1)}
        </button>
      ))}
    </div>
  );
}

/** A bottom sheet with only the colour picks, for the colour dot on a goal's page. */
export function ColorSheet({ title, color, onColor, onClose }: { title: string; color: PaletteKey; onColor: (key: PaletteKey) => void; onClose: () => void }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <Swatches color={color} onColor={onColor} onClose={onClose} />
        <button className="link" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
