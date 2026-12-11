import { useSettings } from '../../app/SettingsContext';
import CharacterPreview from './CharacterPreview';
import {
  ACCESSORY_COLORS, BODIES, BOTTOM_STYLES, CLOTH_COLORS, HAIR_COLORS, HAIR_STYLES, HAT_STYLES, SHOE_STYLES, SKIN_TONES, TOP_STYLES,
  type Look,
} from './look';

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: number; onPick: (i: number) => void }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c, i) => (
        <button key={c + i} type="button" role="radio" aria-checked={value === i} aria-label={`${label} ${i + 1} of ${colors.length}`} title={`${label} ${i + 1}`}
          className={`swatch${value === i ? ' on' : ''}`} style={{ background: c }} onClick={() => onPick(i)} />
      ))}
    </div>
  );
}

function Choice({ label, options, value, onPick }: { label: string; options: readonly string[]; value: number; onPick: (i: number) => void }) {
  return (
    <div className="field">
      <label>{label}
        <select value={value} onChange={(e) => onPick(+e.target.value)}>
          {options.map((o, i) => <option key={o} value={i}>{o}</option>)}
        </select>
      </label>
    </div>
  );
}

/** The character maker: a live preview next to the choices. Used for first-time setup and on the Customization page. */
export default function CharacterEditor({ look, onChange, onSave, saveLabel, saving, error, dirty = true }: {
  look: Look; onChange: (l: Look) => void; onSave: () => void; saveLabel: string; saving: boolean; error: string | null; dirty?: boolean;
}) {
  const { reducedMotion } = useSettings();
  const set = <K extends keyof Look>(k: K, v: number) => onChange({ ...look, [k]: v });
  const dress = look.topStyle === 4;
  return (
    <div className="character-editor">
      <div className="character-stage"><CharacterPreview look={look} reducedMotion={reducedMotion} /></div>
      <div className="character-controls">
        <fieldset>
          <legend>Body</legend>
          <div role="radiogroup" aria-label="Body" className="seg">
            {BODIES.map((b, i) => <button key={b} type="button" role="radio" aria-checked={look.body === i} className={`btn btn-secondary${look.body === i ? ' on' : ''}`} onClick={() => set('body', i)}>{b}</button>)}
          </div>
          <p className="muted small">Skin tone</p>
          <Swatches label="Skin tone" colors={SKIN_TONES} value={look.skin} onPick={(i) => set('skin', i)} />
        </fieldset>
        <fieldset>
          <legend>Hair</legend>
          <Choice label="Hair style" options={HAIR_STYLES} value={look.hairStyle} onPick={(i) => set('hairStyle', i)} />
          {look.hairStyle !== 7 && <Swatches label="Hair colour" colors={HAIR_COLORS} value={look.hairColor} onPick={(i) => set('hairColor', i)} />}
        </fieldset>
        <fieldset>
          <legend>Clothes</legend>
          <Choice label="Top" options={TOP_STYLES} value={look.topStyle} onPick={(i) => set('topStyle', i)} />
          <Swatches label="Top colour" colors={CLOTH_COLORS} value={look.topColor} onPick={(i) => set('topColor', i)} />
          {dress
            ? <p className="muted small">A dress covers the bottoms.</p>
            : (
              <>
                <Choice label="Bottoms" options={BOTTOM_STYLES} value={look.bottomStyle} onPick={(i) => set('bottomStyle', i)} />
                <Swatches label="Bottoms colour" colors={CLOTH_COLORS} value={look.bottomColor} onPick={(i) => set('bottomColor', i)} />
              </>
            )}
        </fieldset>
        <fieldset>
          <legend>Shoes</legend>
          <Choice label="Shoe style" options={SHOE_STYLES} value={look.shoeStyle} onPick={(i) => set('shoeStyle', i)} />
          <Swatches label="Shoe colour" colors={ACCESSORY_COLORS} value={look.shoeColor} onPick={(i) => set('shoeColor', i)} />
        </fieldset>
        <fieldset>
          <legend>Hat or head decoration</legend>
          <Choice label="Hat" options={HAT_STYLES} value={look.hatStyle} onPick={(i) => set('hatStyle', i)} />
          {look.hatStyle !== 0 && <Swatches label="Hat colour" colors={ACCESSORY_COLORS} value={look.hatColor} onPick={(i) => set('hatColor', i)} />}
        </fieldset>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="button" className="btn btn-primary" disabled={saving || !dirty} onClick={onSave}>{saving ? 'Saving…' : saveLabel}</button>
      </div>
    </div>
  );
}
