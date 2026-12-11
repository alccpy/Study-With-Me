import { useState } from 'react';
import { ApiError } from '../../services/http';
import { useCharacter } from './CharacterProvider';
import CharacterEditor from './CharacterEditor';
import { DEFAULT_LOOK, sameLook, type Look } from './look';

const problem = (x: unknown) => (x instanceof ApiError ? x.message : 'Could not save your character. Please try again.');

/** Shown instead of the game the first time someone logs in without a character. It cannot be skipped. */
export function CharacterSetup() {
  const { save } = useCharacter();
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => { setBusy(true); setErr(null); try { await save(look); } catch (x) { setErr(problem(x)); setBusy(false); } };
  return (
    <main className="character-setup">
      <h1>Create your character</h1>
      <p className="muted">Choose how you look in the study room. You can change this any time on the Customization page.</p>
      <CharacterEditor look={look} onChange={setLook} onSave={() => void submit()} saveLabel="Start studying" saving={busy} error={err} />
    </main>
  );
}

/** The Character tab on the Customization page. */
export function CharacterTab() {
  const { look: saved, save } = useCharacter();
  const [draft, setDraft] = useState<Look | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const look = draft ?? saved ?? DEFAULT_LOOK;
  const submit = async () => { setBusy(true); setErr(null); setDone(false); try { await save(look); setDraft(null); setDone(true); } catch (x) { setErr(problem(x)); } finally { setBusy(false); } };
  return (
    <section aria-label="Character">
      <CharacterEditor look={look} onChange={(l) => { setDraft(l); setDone(false); }} onSave={() => void submit()} saveLabel="Save character" saving={busy} error={err} dirty={!sameLook(draft, saved) && draft !== null} />
      {done && <p role="status">Your character was saved. Everyone in your rooms sees the new look.</p>}
    </section>
  );
}
