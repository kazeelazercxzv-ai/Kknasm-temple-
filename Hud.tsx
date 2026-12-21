import { useEffect, useRef } from 'react';
import { game } from '../game/game';
import { BUILD, HOTBAR, ITEMS, MAX_PIECES } from '../game/items';
import { sites, HALF } from '../game/terrain';
import { Bar, ItemTile, useGame } from './common';

function MiniMap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const v = useGame();
  useEffect(() => {
    const cv = ref.current;
    const map = game.world.minimap;
    if (!cv || !map) return;
    const g = cv.getContext('2d')!;
    const S = cv.width;
    const view = 170; // world units visible across
    const scale = S / view;
    const yaw = game.driving ? game.driving.heading + Math.PI : game.yaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const theta = -Math.PI / 2 - Math.atan2(fz, fx);
    const px = game.pos.x, pz = game.pos.z;
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#14405c';
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.rotate(theta);
    const w2 = HALF * 2;
    g.imageSmoothingEnabled = true;
    g.drawImage(map, (-px - HALF) * scale, (-pz - HALF) * scale, w2 * scale, w2 * scale);
    // towns
    for (const s of sites) {
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc((s.x - px) * scale, (s.z - pz) * scale, 4, 0, 7);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.beginPath();
      g.arc((s.x - px) * scale, (s.z - pz) * scale, 8, 0, 7);
      g.stroke();
    }
    for (const c of game.world.cars) {
      g.fillStyle = c.drivable() ? '#7dff7d' : '#ffb347';
      g.fillRect((c.x - px) * scale - 2, (c.z - pz) * scale - 2, 4, 4);
    }
    for (const p of game.pieces) {
      g.fillStyle = '#7ad0ff';
      g.fillRect((p.x - px) * scale - 1.5, (p.z - pz) * scale - 1.5, 3, 3);
    }
    g.restore();
    g.fillStyle = '#fff';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(S / 2, S / 2 - 7);
    g.lineTo(S / 2 + 5, S / 2 + 6);
    g.lineTo(S / 2, S / 2 + 3);
    g.lineTo(S / 2 - 5, S / 2 + 6);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
    g.stroke();
  }, [v]);
  return (
    <div className="relative">
      <canvas ref={ref} width={168} height={168} className="rounded-full shadow-lg shadow-black/50" />
    </div>
  );
}

const OBJECTIVES = [
  { done: (f: Record<string, boolean>) => f.collected, text: 'Gather wood, stone and fiber lying near the old road (press E).' },
  { done: (f: Record<string, boolean>) => f.chopped, text: 'Hold LMB with your axe to chop a tree. Pickups are drawn to you.' },
  { done: (f: Record<string, boolean>) => f.crafted, text: 'Press C to craft a Stone Pickaxe and a Hammer.' },
  { done: (f: Record<string, boolean>) => f.looted, text: 'Loot the abandoned houses — cabinets, crates, toolboxes (E).' },
  { done: (f: Record<string, boolean>) => f.mined, text: 'Mine a boulder with your pickaxe for stone and iron ore.' },
  { done: (f: Record<string, boolean>) => f.built, text: 'Equip the Hammer and build: foundation → walls → roof.' },
  { done: (f: Record<string, boolean>) => f.carRepaired, text: 'Find an engine, battery, radiator, wheels & gasoline — repair a car!' },
];

export function Hud() {
  useGame();
  const g = game;
  const hour = g.tod * 24;
  const hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60);
  if (g.inv.some((s) => s)) g.flags.collected = g.flags.collected || g.count('wood') + g.count('stone') + g.count('fiber') > 0;
  const obj = OBJECTIVES.find((o) => !o.done(g.flags));
  const building = g.isBuilding();
  const bdef = BUILD[g.buildIdx];
  const nPieces = g.pieces.filter((p) => !p.fixed).length;
  const armor = Math.round(g.armor() * 100);
  const driving = g.driving;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none text-white">
      {/* hurt vignette */}
      <div className="absolute inset-0" style={{ opacity: Math.min(1, g.hurt * 1.8), background: 'radial-gradient(ellipse at center, transparent 40%, rgba(200,0,0,0.65) 100%)' }} />
      {g.hp < 30 && <div className="absolute inset-0 animate-pulse" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(120,0,0,0.5) 100%)' }} />}

      {/* crosshair */}
      {!driving && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className={`h-1.5 w-1.5 rounded-full ${g.target ? 'bg-amber-300 shadow-[0_0_8px_#fcd34d]' : 'bg-white/80'}`} />
        </div>
      )}

      {/* target prompt */}
      {(g.prompt || g.promptSub) && !building && (
        <div className="absolute left-1/2 top-[56%] -translate-x-1/2 text-center">
          <div className="text-lg font-extrabold tracking-wide text-white [text-shadow:0_2px_6px_#000]">{g.prompt}</div>
          {g.targetPct >= 0 && (
            <div className="mx-auto mt-1 h-2 w-40 overflow-hidden rounded bg-black/60 ring-1 ring-black/50">
              <div className="h-full bg-gradient-to-r from-lime-400 to-emerald-500" style={{ width: `${g.targetPct * 100}%` }} />
            </div>
          )}
          <div className="mt-1 text-sm font-semibold text-amber-200 [text-shadow:0_2px_6px_#000]">{g.promptSub}</div>
        </div>
      )}

      {/* top-left: time + objective */}
      <div className="absolute left-4 top-4 max-w-sm space-y-2">
        <div className="inline-flex items-center gap-2 rounded-lg bg-black/45 px-3 py-1.5 text-sm font-bold backdrop-blur-sm">
          <span>{hour > 5.5 && hour < 18.5 ? '☀️' : '🌙'}</span>
          <span>Day {g.day}</span>
          <span className="text-white/70">{String(hh).padStart(2, '0')}:{String(mm).padStart(2, '0')}</span>
        </div>
        {obj && (
          <div className="rounded-lg border-l-4 border-amber-400 bg-black/45 px-3 py-2 text-[13px] leading-snug backdrop-blur-sm">
            <div className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">Objective</div>
            {obj.text}
          </div>
        )}
      </div>

      {/* top-right: minimap */}
      <div className="absolute right-4 top-4 flex flex-col items-end gap-2">
        <MiniMap />
        <div className="rounded-lg bg-black/45 px-2.5 py-1 text-xs font-semibold backdrop-blur-sm">🏠 Structures {nPieces}/{MAX_PIECES}</div>
      </div>

      {/* toasts */}
      <div className="absolute right-4 top-[250px] flex w-72 flex-col items-end gap-1.5">
        {g.toasts.map((t) => (
          <div key={t.id} className={`toast-in rounded-md px-3 py-1.5 text-sm font-semibold shadow-lg backdrop-blur-sm ${t.kind === 'good' ? 'bg-emerald-700/80' : t.kind === 'bad' ? 'bg-rose-700/80' : 'bg-slate-800/80'}`}>
            {t.text}
          </div>
        ))}
      </div>

      {/* bottom-left: vitals */}
      <div className="absolute bottom-4 left-4 space-y-1.5 rounded-xl bg-black/40 p-3 backdrop-blur-sm">
        <Bar icon="❤️" value={g.hp} color="linear-gradient(#ff6b6b,#d63031)" label={`${Math.ceil(g.hp)}`} />
        <Bar icon="🍖" value={g.hunger} color="linear-gradient(#ffb454,#e17f12)" />
        <Bar icon="💧" value={g.thirst} color="linear-gradient(#5ec8ff,#1b7fd1)" />
        <Bar icon="⚡" value={g.stamina} color="linear-gradient(#d4f56b,#7fb800)" />
        {armor > 0 && <div className="pl-7 text-[11px] font-bold text-sky-200">🛡 Armor {armor}%</div>}
      </div>

      {/* hotbar */}
      {!driving && (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
          {g.heldDef() && <div className="rounded bg-black/45 px-2 py-0.5 text-xs font-bold text-amber-100">{g.heldDef()!.name}</div>}
          <div className="flex gap-1.5 rounded-xl bg-black/40 p-1.5 backdrop-blur-sm">
            {Array.from({ length: HOTBAR }).map((_, i) => (
              <ItemTile key={i} stack={g.inv[i] ?? null} size={54} selected={g.sel === i} hot={String(i + 1)} />
            ))}
          </div>
          <div className="text-[11px] text-white/60">Tab inventory · C craft · E interact · G drop · scroll to switch</div>
        </div>
      )}

      {/* build palette */}
      {building && (
        <div className="absolute bottom-36 left-1/2 w-[640px] -translate-x-1/2 rounded-xl border border-amber-300/30 bg-black/60 p-3 backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-black uppercase tracking-widest text-amber-300">🔨 Build mode</span>
            <span className="text-white/60">Scroll / Z·X: piece · R: rotate · LMB: place · RMB: demolish</span>
          </div>
          <div className="grid grid-cols-8 gap-1.5">
            {BUILD.map((b, i) => (
              <div key={b.id} className={`flex flex-col items-center rounded-md border p-1.5 text-center ${i === g.buildIdx ? 'border-amber-300 bg-amber-300/15' : 'border-white/10 bg-white/5'}`}>
                <span className="text-xl">{b.icon}</span>
                <span className="text-[10px] font-bold leading-tight">{b.name}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-white/70">{bdef.desc}</span>
            <span className="flex gap-2">
              {Object.entries(bdef.cost).map(([id, n]) => (
                <span key={id} className={g.count(id) >= n ? 'text-emerald-300' : 'text-rose-300'}>{ITEMS[id].icon} {g.count(id)}/{n}</span>
              ))}
            </span>
          </div>
          {!g.placeOk && g.placeWhy && <div className="mt-1 text-center text-xs font-bold text-rose-300">⚠ {g.placeWhy}</div>}
        </div>
      )}

      {/* driving HUD */}
      {driving && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-2xl border border-white/15 bg-black/55 px-6 py-3 backdrop-blur-md">
          <div className="flex items-end gap-6">
            <div className="text-center">
              <div className="text-4xl font-black tabular-nums">{Math.round(g.speedKmh)}</div>
              <div className="text-[10px] font-bold tracking-widest text-white/60">KM/H</div>
            </div>
            <div className="space-y-1">
              <Bar icon="⛽" value={(driving.fuel / driving.maxFuel) * 100} color="linear-gradient(#ffb454,#e17f12)" label={`${driving.fuel.toFixed(0)}L`} />
              <Bar icon="🔧" value={driving.health} color="linear-gradient(#7dff7d,#2fb344)" label={`${Math.ceil(driving.health)}%`} />
            </div>
          </div>
          <div className="mt-1 text-center text-[11px] text-white/60">W/S throttle · A/D steer · Space brake · Mouse look · E exit</div>
        </div>
      )}
    </div>
  );
}
