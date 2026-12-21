import { useRef, useState } from 'react';
import { game, CONT_NAMES } from '../game/game';
import { HOTBAR, ITEMS, RECIPES, BAG_BASE, type Slot } from '../game/items';
import { ItemTile, PanelFrame, useGame } from './common';

const SLOT_LABEL: Record<Slot, { icon: string; label: string }> = {
  head: { icon: '⛑️', label: 'Head' },
  body: { icon: '🧥', label: 'Body' },
  feet: { icon: '🥾', label: 'Feet' },
  back: { icon: '🎒', label: 'Backpack' },
};

export function InventoryPanel() {
  useGame();
  const g = game;
  const [sel, setSel] = useState<number | null>(null);
  const drag = useRef<number | null>(null);
  const stack = sel !== null ? g.inv[sel] : null;
  const def = stack ? ITEMS[stack.id] : null;
  const cap = g.capacity();
  return (
    <PanelFrame title="Inventory" icon="🎒" onClose={() => g.closePanel()} wide>
      <div className="grid gap-5 md:grid-cols-[170px_1fr_250px]">
        {/* equipment */}
        <div>
          <div className="mb-2 text-[11px] font-black uppercase tracking-widest text-white/50">Equipment</div>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(SLOT_LABEL) as Slot[]).map((s) => {
              const st = g.equip[s];
              return (
                <div key={s} className="flex flex-col items-center gap-1">
                  <div className="relative">
                    <ItemTile stack={st} size={64} onClick={() => st && g.unequip(s)} title={st ? `${ITEMS[st.id].name} (click to unequip)` : SLOT_LABEL[s].label} />
                    {!st && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-2xl opacity-20">{SLOT_LABEL[s].icon}</span>}
                  </div>
                  <span className="text-[10px] font-bold uppercase text-white/50">{SLOT_LABEL[s].label}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-4 space-y-1 rounded-lg bg-black/30 p-3 text-xs text-white/80">
            <div>🛡 Armor: <b>{Math.round(g.armor() * 100)}%</b></div>
            <div>🎒 Slots: <b>{cap}</b> {cap > BAG_BASE && <span className="text-emerald-300">(+{cap - BAG_BASE})</span>}</div>
            <div>❤️ Health: <b>{Math.ceil(g.hp)}</b></div>
          </div>
          <div className="mt-3 text-[11px] leading-snug text-white/45">Drag items to rearrange. The first 8 slots form your hotbar (keys 1–8). Click a backpack to equip more space.</div>
        </div>

        {/* grid */}
        <div>
          <div className="mb-2 text-[11px] font-black uppercase tracking-widest text-white/50">Hotbar</div>
          <div className="mb-3 grid grid-cols-8 gap-1.5">
            {g.inv.slice(0, HOTBAR).map((s, i) => (
              <ItemTile key={i} stack={s} size={56} hot={String(i + 1)} selected={sel === i || g.sel === i && sel === null}
                onClick={() => setSel(i)} onContextMenu={(e) => { e.preventDefault(); g.useSlot(i); }}
                draggable onDragStart={() => (drag.current = i)} onDrop={() => { if (drag.current !== null) g.swapSlots(drag.current, i); drag.current = null; }} />
            ))}
          </div>
          <div className="mb-2 text-[11px] font-black uppercase tracking-widest text-white/50">Bag</div>
          <div className="grid grid-cols-8 gap-1.5">
            {g.inv.slice(HOTBAR).map((s, k) => {
              const i = k + HOTBAR;
              return (
                <ItemTile key={i} stack={s} size={56} selected={sel === i}
                  onClick={() => setSel(i)} onContextMenu={(e) => { e.preventDefault(); g.useSlot(i); }}
                  draggable onDragStart={() => (drag.current = i)} onDrop={() => { if (drag.current !== null) g.swapSlots(drag.current, i); drag.current = null; }} />
              );
            })}
          </div>
        </div>

        {/* detail */}
        <div className="rounded-xl border border-white/10 bg-black/25 p-4">
          {def && stack ? (
            <>
              <div className="flex items-center gap-3">
                <ItemTile stack={stack} size={64} />
                <div>
                  <div className="text-base font-extrabold text-amber-100">{def.name}</div>
                  <div className="text-[11px] uppercase tracking-wider text-white/45">{def.cat}</div>
                </div>
              </div>
              <p className="mt-3 text-sm text-white/75">{def.desc}</p>
              <ul className="mt-2 space-y-0.5 text-xs text-white/70">
                {def.food ? <li>🍖 Hunger +{def.food}</li> : null}
                {def.water ? <li>💧 Thirst +{def.water}</li> : null}
                {def.heal ? <li>❤️ Heals {def.heal}</li> : null}
                {def.energy ? <li>⚡ Stamina +{def.energy}</li> : null}
                {def.armor ? <li>🛡 Armor {Math.round(def.armor * 100)}%</li> : null}
                {def.bag ? <li>🎒 +{def.bag} slots</li> : null}
                {def.tool && def.tool.power > 0 ? <li>💥 Power {def.tool.power}</li> : null}
                {def.tool && stack.dur !== undefined ? <li>🔧 Durability {Math.ceil(stack.dur)}/{def.tool.dur}</li> : null}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                {(def.slot || def.food || def.water || def.heal || def.energy || def.tool || def.light) && (
                  <button onClick={() => g.useSlot(sel!)} className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-bold hover:bg-emerald-500">
                    {def.slot ? 'Equip' : def.tool || def.light ? 'Hold' : 'Use'}
                  </button>
                )}
                <button onClick={() => { g.dropSlot(sel!); setSel(null); }} className="rounded-md bg-rose-700 px-3 py-1.5 text-sm font-bold hover:bg-rose-600">Drop</button>
              </div>
            </>
          ) : (
            <div className="flex h-full min-h-40 items-center justify-center text-center text-sm text-white/40">Select an item to see details.<br />Right-click to quickly use / equip.</div>
          )}
        </div>
      </div>
    </PanelFrame>
  );
}

export function CraftPanel() {
  useGame();
  const g = game;
  const bench = g.nearStation('workbench');
  const fire = g.nearStation('campfire');
  return (
    <PanelFrame title={g.craftStation === 'workbench' ? 'Workbench' : g.craftStation === 'campfire' ? 'Campfire' : 'Crafting'} icon="🛠️" onClose={() => g.closePanel()}>
      <div className="mb-3 flex gap-2 text-xs font-bold">
        <span className={`rounded-full px-3 py-1 ${bench ? 'bg-emerald-700/70' : 'bg-white/10 text-white/50'}`}>🛠 Workbench {bench ? 'nearby' : 'not nearby'}</span>
        <span className={`rounded-full px-3 py-1 ${fire ? 'bg-emerald-700/70' : 'bg-white/10 text-white/50'}`}>🔥 Campfire {fire ? 'nearby' : 'not nearby'}</span>
      </div>
      <div className="grid gap-2">
        {RECIPES.map((r, i) => {
          const def = ITEMS[r.id];
          const can = g.canCraft(r);
          const stationOk = !r.station || g.nearStation(r.station);
          return (
            <div key={i} className={`flex items-center gap-3 rounded-lg border p-2.5 ${can ? 'border-emerald-400/40 bg-emerald-900/20' : 'border-white/10 bg-black/20'}`}>
              <ItemTile stack={{ id: r.id, n: r.n }} size={52} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-bold text-amber-100">
                  {def.name}
                  {r.station && <span className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${stationOk ? 'bg-emerald-700/70' : 'bg-rose-800/70'}`}>{r.station}</span>}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
                  {Object.entries(r.needs).map(([id, n]) => (
                    <span key={id} className={g.count(id) >= n ? 'text-emerald-300' : 'text-rose-300'}>{ITEMS[id].icon} {ITEMS[id].name} {g.count(id)}/{n}</span>
                  ))}
                </div>
              </div>
              <button disabled={!can} onClick={() => g.craft(r)} className="rounded-md bg-amber-600 px-4 py-2 text-sm font-extrabold text-black enabled:hover:bg-amber-500 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/30">
                Craft
              </button>
            </div>
          );
        })}
      </div>
    </PanelFrame>
  );
}

export function ContainerPanel() {
  useGame();
  const g = game;
  const c = g.openContainer;
  if (!c) return null;
  const isChest = c.player;
  return (
    <PanelFrame title={CONT_NAMES[c.type] ?? 'Container'} icon="📦" onClose={() => g.closePanel()}>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-widest text-white/50">Contents</span>
            {c.items.length > 0 && <button onClick={() => g.takeAll()} className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-bold hover:bg-emerald-500">Take all</button>}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {Array.from({ length: isChest ? c.cap : Math.max(8, c.items.length) }).map((_, i) => (
              <ItemTile key={i} stack={c.items[i] ?? null} size={62} onClick={() => c.items[i] && g.take(i)} />
            ))}
          </div>
          {c.items.length === 0 && !isChest && <div className="mt-3 text-sm text-white/45">Nothing but dust and spiderwebs…</div>}
          <div className="mt-3 text-[11px] text-white/40">Click an item to take it.</div>
        </div>
        <div>
          <div className="mb-2 text-[11px] font-black uppercase tracking-widest text-white/50">Your bag {isChest && '— click to store'}</div>
          <div className="grid grid-cols-6 gap-1.5">
            {g.inv.map((s, i) => (
              <ItemTile key={i} stack={s} size={48} onClick={() => isChest && g.store(i)} hot={i < HOTBAR ? String(i + 1) : undefined} />
            ))}
          </div>
        </div>
      </div>
    </PanelFrame>
  );
}

const PARTS: { id: string; label: string; item: string }[] = [
  { id: 'engine', label: 'Engine', item: 'engine' },
  { id: 'battery', label: 'Battery', item: 'battery' },
  { id: 'radiator', label: 'Radiator', item: 'radiator' },
  { id: 'wheel0', label: 'Front-left wheel', item: 'wheel' },
  { id: 'wheel1', label: 'Front-right wheel', item: 'wheel' },
  { id: 'wheel2', label: 'Rear-left wheel', item: 'wheel' },
  { id: 'wheel3', label: 'Rear-right wheel', item: 'wheel' },
];

export function CarPanel() {
  useGame();
  const g = game;
  const car = g.openCar;
  if (!car) return null;
  const hasWrench = g.count('wrench') > 0;
  const ready = car.drivable();
  const hpColor = car.health > 60 ? '#4ade80' : car.health > 30 ? '#facc15' : '#f87171';
  return (
    <PanelFrame title={`Abandoned ${car.kind}`} icon="🚗" onClose={() => g.closePanel()}>
      <div className="grid gap-5 md:grid-cols-[1.4fr_1fr]">
        <div>
          <div className="mb-2 flex items-center justify-between text-[11px] font-black uppercase tracking-widest text-white/50">
            <span>Parts</span>
            <span className={hasWrench ? 'text-emerald-300' : 'text-rose-300'}>🔧 Wrench {hasWrench ? 'ready' : 'missing — keep one in your bag'}</span>
          </div>
          <div className="space-y-1.5">
            {PARTS.map((p) => {
              const has = g.carHasPart(car, p.id);
              const inBag = g.count(p.item) > 0;
              return (
                <div key={p.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${has ? 'border-emerald-500/30 bg-emerald-900/15' : 'border-rose-500/30 bg-rose-900/15'}`}>
                  <span className="text-xl">{ITEMS[p.item].icon}</span>
                  <div className="flex-1">
                    <div className="text-sm font-bold">{p.label}</div>
                    <div className={`text-[11px] font-semibold ${has ? 'text-emerald-300' : 'text-rose-300'}`}>{has ? 'Installed' : 'Missing'}</div>
                  </div>
                  {has ? (
                    <button onClick={() => g.carRemove(car, p.id)} className="rounded bg-white/10 px-3 py-1 text-xs font-bold hover:bg-white/20">Remove</button>
                  ) : (
                    <button disabled={!inBag} onClick={() => g.carInstall(car, p.id)} className="rounded bg-amber-600 px-3 py-1 text-xs font-extrabold text-black enabled:hover:bg-amber-500 disabled:bg-white/10 disabled:text-white/30">
                      {inBag ? `Install (${g.count(p.item)})` : 'None in bag'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-black/25 p-4">
            <div className="mb-1 flex justify-between text-xs font-bold"><span>🔧 Condition</span><span>{Math.ceil(car.health)}%</span></div>
            <div className="h-3 overflow-hidden rounded bg-black/50"><div className="h-full transition-all" style={{ width: `${car.health}%`, background: hpColor }} /></div>
            <button onClick={() => g.carRepair(car)} className="mt-2 w-full rounded-md bg-sky-700 py-1.5 text-sm font-bold hover:bg-sky-600">
              Repair · {g.count('repair_kit')} kit(s) / {g.count('scrap_metal')} scrap
            </button>
            <div className="mt-1 text-[11px] text-white/45">Kit: +40 · 4 scrap: +15</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-4">
            <div className="mb-1 flex justify-between text-xs font-bold"><span>⛽ Fuel</span><span>{car.fuel.toFixed(0)} / {car.maxFuel} L</span></div>
            <div className="h-3 overflow-hidden rounded bg-black/50"><div className="h-full bg-orange-400 transition-all" style={{ width: `${(car.fuel / car.maxFuel) * 100}%` }} /></div>
            <button onClick={() => g.carRefuel(car)} className="mt-2 w-full rounded-md bg-orange-700 py-1.5 text-sm font-bold hover:bg-orange-600">
              Add Gasoline Can ({g.count('gas_can')})
            </button>
          </div>
          <button
            onClick={() => g.carDrive(car)}
            disabled={!ready || car.fuel <= 0}
            className="w-full rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-700 py-3 text-lg font-black uppercase tracking-widest shadow-lg enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:from-white/10 disabled:to-white/10 disabled:text-white/30"
          >
            {ready ? (car.fuel > 0 ? '🚗 Drive' : 'Needs fuel') : 'Not drivable'}
          </button>
          {!ready && <div className="text-xs text-rose-300">Missing: {car.missing().join(', ') || 'repairs needed'}</div>}
        </div>
      </div>
    </PanelFrame>
  );
}
