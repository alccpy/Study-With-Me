import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '../../components/ui';
import { notifyProgress } from '../rewards/rewardsApi';
import { useRewards } from '../rewards/RewardsProvider';
import { COLLIDERS, ROOM } from '../room/layout';
import { CharacterTab } from '../character/CharacterPanels';
import { THEMES, themeName } from '../room/themes';
import { boxOf, firstFreeSpot, problemWith, PROBLEM_TEXT, snap, turn, type PlacedLike } from './furnitureLayout';
import {
  buyFurniture, equipCatItems, explainFurniture, getInventory, getLayout, getRoomTheme, getShop, placeItem, removeItem, setRoomTheme,
  type OwnedItem, type PlacedItem, type ShopItem, type Where,
} from './furnitureApi';
import { previewFor } from './furniturePreview';
import { getRooms, type Room } from '../social/socialApi';

const effectText = (i: { kind: string; effect: number }) =>
  i.kind === 'food' || i.kind === 'water' ? `Cheers your cat up by ${i.effect} when the bowl is refilled.` : i.kind === 'toy' ? `Your cat gains ${i.effect} playfulness a second while playing.` : '';
const GLYPH: Record<string, string> = { 'cat food': '🥫', 'cat water': '💧', 'cat toy': '🧶', furniture: '🛋️', seating: '🪑', tables: '🪵', storage: '📚', lighting: '💡', plants: '🪴', rugs: '🧶', pet: '🐾' };

function Picture({ item }: { item: { assetPath: string; width: number; depth: number; category: string; name: string } }) {
  const url = useMemo(() => previewFor(item.assetPath, item), [item]);
  return url ? <img className="furn-pic" src={url} alt="" width={80} height={80} /> : <span className="furn-pic glyph" aria-hidden="true">{GLYPH[item.category] ?? '🪑'}</span>;
}

function ShopList({ items, label, coins, busy, buy }: { items: ShopItem[]; label: string; coins?: number; busy: boolean; buy: (i: ShopItem) => Promise<void> }) {
  return (
    <ul className="plain-list furn-grid" aria-label={label}>
      {items.map((i) => (
        <li key={i.id} className="furn-card">
          <Picture item={i} />
          <b>{i.name}</b>
          <span className="small muted">{i.description}</span>
          {i.kind !== 'furniture' && <span className="small">{effectText(i)}</span>}
          <span className="small">{i.price} coins</span>
          {i.owned ? <span className="quest-done">Owned</span>
            : <button className="btn btn-primary" disabled={busy || (coins !== undefined && coins < i.price)} aria-label={`Buy ${i.name} for ${i.price} coins`} onClick={() => void buy(i)}>
              {coins !== undefined && coins < i.price ? `Need ${i.price - coins} more` : 'Buy'}</button>}
        </li>
      ))}
    </ul>
  );
}

type Tab = 'shop' | 'inventory' | 'editor' | 'character';

export default function Customization() {
  const [tab, setTab] = useState<Tab>('shop');
  const { summary } = useRewards();
  const [shop, setShop] = useState<ShopItem[] | null>(null);
  const [inv, setInv] = useState<OwnedItem[] | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void getShop().then(setShop).catch((e) => setError(explainFurniture(e)));
    void getInventory().then(setInv).catch((e) => setError(explainFurniture(e)));
  }, []);
  useEffect(load, [load]);

  const buy = async (i: ShopItem) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await buyFurniture(i.id); setNotice(`You bought ${i.name}.`); notifyProgress(); }
    catch (e) { setError(explainFurniture(e)); }
    finally { setBusy(false); load(); }
  };

  const equip = async (i: OwnedItem) => {
    if (busy || i.kind === 'furniture') return;
    setBusy(true); setError(''); setNotice('');
    try { await equipCatItems({ [i.kind]: i.equipped ? null : i.furnitureId }); setNotice(i.equipped ? `${i.name} taken off.` : `Your cat will use ${i.name}.`); }
    catch (e) { setError((e as { status?: number }).status === 404 ? 'Open your study room once so your cat is saved, then try again.' : explainFurniture(e)); }
    finally { setBusy(false); load(); }
  };

  return (
    <>
      <h1>Customization</h1>
      <p className="muted">Coins: <b data-testid="coins">{summary ? summary.coins : '…'}</b>. You can own one of each item; purchases are final.</p>
      <div role="tablist" aria-label="Customization" className="tabs">
        {([['shop', 'Shop'], ['inventory', 'Inventory'], ['editor', 'Room editor'], ['character', 'Character']] as [Tab, string][]).map(([id, label]) =>
          <button key={id} role="tab" type="button" className="btn btn-secondary" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      <p role="alert" className="form-error">{error}</p>
      <p role="status" className="muted">{notice}</p>
      {tab === 'shop' && (
        <>
          <Card title="Furniture shop">
            {!shop ? <p className="muted">Loading…</p> : <ShopList items={shop.filter((i) => i.kind === 'furniture')} label="Shop items" coins={summary?.coins} busy={busy} buy={buy} />}
          </Card>
          <Card title="Cat shop">
            {!shop ? <p className="muted">Loading…</p> : <ShopList items={shop.filter((i) => i.kind !== 'furniture')} label="Cat shop items" coins={summary?.coins} busy={busy} buy={buy} />}
          </Card>
        </>
      )}
      {tab === 'inventory' && (
        <Card title="Your things">
          {!inv ? <p className="muted">Loading…</p> : inv.length === 0 ? <p className="muted">You do not own anything yet. Visit the shop.</p> : (
            <ul className="plain-list furn-grid" aria-label="Owned items">
              {inv.map((i) => (
                <li key={i.inventoryId} className="furn-card">
                  <Picture item={i} />
                  <b>{i.name}</b>
                  {i.kind === 'furniture'
                    ? <span className="small muted">{i.placed ? (i.placedInRoom ? 'Placed in a shared room' : 'Placed in your room') : 'In storage'}</span>
                    : <>
                      <span className="small muted">{effectText(i)}</span>
                      <button className="btn btn-secondary" disabled={busy} aria-pressed={i.equipped} aria-label={`${i.equipped ? 'Take off' : 'Use'} ${i.name}`} onClick={() => void equip(i)}>{i.equipped ? 'In use · take off' : 'Use for my cat'}</button>
                    </>}
                </li>
              ))}
            </ul>
          )}
          {inv && inv.length > 0 && <p className="small muted">Furniture is placed in the Room editor. Food, water and a toy are used on your cat; a new one replaces the one before. Without any, your cat has plain kibble and tap water.</p>}
        </Card>
      )}
      {tab === 'character' && <CharacterTab />}
      {tab === 'editor' && <Editor inventory={inv} reload={load} />}
    </>
  );
}

/* ---------- room editor: a top-down plan of the room ---------- */

const PAD = 0.2;
const MOVES: { label: string; dx: number; dz: number }[] = [{ label: 'Left', dx: -1, dz: 0 }, { label: 'Right', dx: 1, dz: 0 }, { label: 'Up', dx: 0, dz: -1 }, { label: 'Down', dx: 0, dz: 1 }];

function Editor({ inventory, reload }: { inventory: OwnedItem[] | null; reload: () => void }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [where, setWhere] = useState<Where>({ kind: 'personal' });
  const [layout, setLayout] = useState<PlacedItem[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; z: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [look, setLook] = useState('study');
  const svg = useRef<SVGSVGElement>(null);
  const key = where.kind === 'personal' ? 'me' : where.roomId;

  useEffect(() => { void getRoomTheme().then((t) => setLook(t.theme)).catch(() => undefined); }, []);
  const pickLook = (theme: string) => { void setRoomTheme(theme).then((t) => { setLook(t.theme); setSel(null); setMsg(''); refresh(); }).catch((e) => setMsg(explainFurniture(e))); };
  useEffect(() => { void getRooms().then((r) => setRooms(r.filter((x) => x.host && x.member))).catch(() => undefined); }, []);
  const refresh = useCallback(() => { setLayout(null); void getLayout(where).then(setLayout).catch((e) => { setLayout([]); setMsg(explainFurniture(e)); }); }, [where]);
  useEffect(() => { setSel(null); setMsg(''); refresh(); }, [key, refresh]);

  const placedIds = new Set((layout ?? []).map((p) => p.inventoryId));
  // items placed somewhere else can be moved here too (an item lives in one place at a time)
  const unplaced = (inventory ?? []).filter((i) => i.kind === 'furniture' && !placedIds.has(i.inventoryId));
  const selected = (layout ?? []).find((p) => p.inventoryId === sel) ?? null;
  const asLike = (l: PlacedItem[]): PlacedLike[] => l;

  const save = async (it: PlacedItem | OwnedItem, spot: { x: number; z: number; rotationY: number }, others: PlacedItem[]) => {
    const id = 'inventoryId' in it ? it.inventoryId : '';
    const bad = problemWith(it, spot, asLike(others), id);
    if (bad) { setMsg(PROBLEM_TEXT[bad]); return false; }
    try {
      const saved = await placeItem(where, id, spot);
      setLayout((l) => [...(l ?? []).filter((p) => p.inventoryId !== id), saved]);
      setSel(id); setMsg(''); reload();
      return true;
    } catch (e) { setMsg(explainFurniture(e)); return false; }
  };

  const add = (i: OwnedItem) => {
    const spot = firstFreeSpot(i, asLike(layout ?? []));
    if (!spot) { setMsg('There is no free space left for this item.'); return; }
    void save(i, spot, layout ?? []);
  };
  const nudge = (dx: number, dz: number) => { if (selected) void save(selected, { x: selected.x + dx * 0.25, z: selected.z + dz * 0.25, rotationY: selected.rotationY }, layout ?? []); };
  const rotate = () => { if (selected) void save(selected, { x: selected.x, z: selected.z, rotationY: turn(selected.rotationY) }, layout ?? []); };
  const take = async () => {
    if (!selected) return;
    try { await removeItem(where, selected.inventoryId); setLayout((l) => (l ?? []).filter((p) => p.inventoryId !== selected.inventoryId)); setSel(null); setMsg(''); reload(); }
    catch (e) { setMsg(explainFurniture(e)); }
  };

  // dragging: the pointer position in room metres, snapped to the grid
  const toRoom = (e: React.PointerEvent) => {
    const el = svg.current, ctm = el?.getScreenCTM(); if (!el || !ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: snap(p.x), z: snap(p.y) };
  };
  const down = (e: React.PointerEvent, it: PlacedItem) => { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); setSel(it.inventoryId); setDrag({ id: it.inventoryId, x: it.x, z: it.z }); setMsg(''); };
  const move = (e: React.PointerEvent) => { if (!drag) return; const p = toRoom(e); if (p) setDrag({ id: drag.id, ...p }); };
  const up = () => {
    if (!drag) return;
    const it = (layout ?? []).find((p) => p.inventoryId === drag.id); const d = drag; setDrag(null);
    if (it && (d.x !== it.x || d.z !== it.z)) void save(it, { x: d.x, z: d.z, rotationY: it.rotationY }, layout ?? []);
  };

  const dragProblem = drag && layout ? (() => { const it = layout.find((p) => p.inventoryId === drag.id); return it ? problemWith(it, { x: drag.x, z: drag.z, rotationY: it.rotationY }, asLike(layout), it.inventoryId) : null; })() : null;
  const w = ROOM.w + PAD * 2, h = ROOM.d + PAD * 2;

  return (
    <Card title="Room editor">
      <label>Room
        <select value={key} onChange={(e) => setWhere(e.target.value === 'me' ? { kind: 'personal' } : { kind: 'room', roomId: e.target.value })}>
          <option value="me">My room</option>
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} (shared room you host, {themeName(r.theme)})</option>)}
        </select>
      </label>
      {where.kind === 'personal' && (
        <>
          <label>Room look
            <select value={look} onChange={(e) => pickLook(e.target.value)}>
              {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <p className="small muted">{THEMES.find((t) => t.id === look)?.blurb} Each look keeps its own furniture. An item can be in one place at a time.</p>
        </>
      )}
      {where.kind === 'room' && <p className="small muted">Everyone in this room sees these items while you are in it. If you leave, they go back to your inventory.</p>}
      <div className="furn-editor">
        <svg ref={svg} viewBox={`${-ROOM.w / 2 - PAD} ${-ROOM.d / 2 - PAD} ${w} ${h}`} className="furn-plan" role="group" aria-label="Top-down plan of the room" onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
          <rect x={-ROOM.w / 2} y={-ROOM.d / 2} width={ROOM.w} height={ROOM.d} className="plan-floor" />
          <text x={0} y={-ROOM.d / 2 + 0.3} textAnchor="middle" className="plan-label">back wall</text>
          {COLLIDERS.map((c, i) => <rect key={i} x={c.minX} y={c.minZ} width={c.maxX - c.minX} height={c.maxZ - c.minZ} className="plan-fixed"><title>Fixed furniture</title></rect>)}
          {(layout ?? []).slice().sort((a, b) => Number(b.walkable) - Number(a.walkable)).map((it) => {
            const at = drag && drag.id === it.inventoryId ? { ...it, x: drag.x, z: drag.z } : it, b = boxOf(it, at);
            return (
              <g key={it.inventoryId} className={`plan-item${it.walkable ? ' walk' : ''}${sel === it.inventoryId ? ' sel' : ''}${drag?.id === it.inventoryId && dragProblem ? ' bad' : ''}`}
                tabIndex={0} role="button" aria-label={`${it.name}${sel === it.inventoryId ? ' (selected)' : ''}`}
                onPointerDown={(e) => down(e, it)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(it.inventoryId); } }}>
                <rect x={b.minX} y={b.minZ} width={b.maxX - b.minX} height={b.maxZ - b.minZ} rx={0.06} />
                <text x={at.x} y={at.z} textAnchor="middle" dominantBaseline="middle" className="plan-text">{it.name.split(' ').pop()}</text>
              </g>
            );
          })}
        </svg>
        <div className="furn-side">
          {layout === null ? <p className="muted">Loading…</p> : (
            <>
              <h3>{selected ? selected.name : 'Select an item'}</h3>
              <div className="furn-actions" role="group" aria-label="Move the selected item">
                {MOVES.map((m) => <button key={m.label} type="button" className="btn btn-secondary" disabled={!selected} onClick={() => nudge(m.dx, m.dz)}>{m.label}</button>)}
                <button type="button" className="btn btn-secondary" disabled={!selected} onClick={rotate}>Rotate</button>
                <button type="button" className="btn btn-secondary" disabled={!selected} onClick={() => void take()}>Put away</button>
              </div>
              <p role="status" className="small form-error">{drag && dragProblem ? PROBLEM_TEXT[dragProblem] : msg}</p>
              <h3>Place from your inventory</h3>
              {unplaced.length === 0 ? <p className="muted small">{(inventory ?? []).filter((i) => i.kind === 'furniture').length === 0 ? 'Buy some furniture in the shop first.' : 'Everything you own is placed here.'}</p> : (
                <ul className="plain-list furn-list" aria-label="Items to place">
                  {unplaced.map((i) => (
                    <li key={i.inventoryId}>
                      <span>{i.name}{i.placed ? <span className="small muted"> (placed elsewhere)</span> : null}</span>
                      <button type="button" className="btn btn-secondary" aria-label={`Place ${i.name}`} onClick={() => add(i)}>Place</button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="small muted">Drag items on the plan, or select one and use the buttons. Grey blocks are the room’s own furniture. Rugs and the cat bed can go under anything.</p>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
