import { PALETTE, PALETTE_KEYS, type PaletteKey } from "../palette";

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

/** A bottom sheet with the colour picks, for the colour dot on an area's page. */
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
