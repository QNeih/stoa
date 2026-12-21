import { PALETTE, PALETTE_KEYS, type PaletteKey } from "../palette";
import { Sheet } from "./Sheet";

export function ColorSheet({ title, color, onColor, onClose }: { title: string; color: PaletteKey; onColor: (key: PaletteKey) => void; onClose: () => void }) {
  return (
    <Sheet label={title} onClose={onClose}>
      {(close) => (
        <>
          <h2>{title}</h2>
          <div className="swatches">
            {PALETTE_KEYS.map((key) => (
              <button
                key={key}
                className="pick"
                aria-pressed={key === color}
                onClick={() => {
                  onColor(key);
                  close();
                }}
              >
                <span className="swatch" style={{ background: PALETTE[key] }} />
                {key[0].toUpperCase() + key.slice(1)}
              </button>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
