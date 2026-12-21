import { useState } from 'react';
import { game } from '../game/game';
import { useGame } from './common';

const CONTROLS: [string, string][] = [
  ['W A S D', 'Move'],
  ['Shift', 'Sprint'],
  ['Space', 'Jump / Brake'],
  ['Mouse', 'Look'],
  ['LMB (hold)', 'Chop · Mine · Use item'],
  ['RMB', 'Demolish (hammer)'],
  ['E', 'Interact · Loot · Drive'],
  ['Tab / I', 'Inventory'],
  ['C', 'Crafting'],
  ['1–8 / Wheel', 'Hotbar'],
  ['G', 'Drop item'],
  ['R · Z · X', 'Rotate · Switch piece'],
];

function Logo({ size = 'xl' }: { size?: 'xl' | 'md' }) {
  return (
    <div className="select-none">
      <div className={`stone-title font-black uppercase leading-none ${size === 'xl' ? 'text-[84px] max-md:text-6xl' : 'text-5xl'}`}>
        Peak<span className="text-amber-300"> </span>Stone
      </div>
    </div>
  );
}

export function LoadingScreen() {
  useGame();
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,#2f3a24,#10130d)] text-white">
      <Logo />
      <div className="mt-8 w-[420px] max-w-[80vw]">
        <div className="h-2.5 overflow-hidden rounded-full bg-black/50 ring-1 ring-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-lime-500 to-amber-300 transition-all duration-300" style={{ width: `${game.loadPct * 100}%` }} />
        </div>
        <div className="mt-3 text-center text-sm tracking-wider text-white/60">{game.error || game.loadMsg}</div>
      </div>
    </div>
  );
}

export function MenuScreen() {
  useGame();
  const [showHelp, setShowHelp] = useState(false);
  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-gradient-to-r from-black/85 via-black/45 to-transparent text-white">
      <div className="flex min-h-full flex-col justify-center px-10 py-10 md:px-20">
        <div className="mb-2 text-xs font-bold uppercase tracking-[0.45em] text-lime-300/90">A survival sandbox in a world gone green</div>
        <Logo />
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/80">
          The old world turned to stone, and nature took it all back. Houses sag under vines, cars sleep in the grass, and giant trees
          push through the roads. Gather, loot, craft, build — and get an abandoned engine running again.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <button
            onClick={() => game.start()}
            className="group relative overflow-hidden rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-12 py-4 text-xl font-black uppercase tracking-[0.2em] text-stone-900 shadow-xl shadow-amber-900/40 transition hover:scale-[1.03] hover:brightness-110 active:scale-95"
          >
            <span className="relative z-10">▶ Begin Journey</span>
          </button>
          <button onClick={() => setShowHelp(!showHelp)} className="rounded-xl border border-white/30 px-6 py-4 text-sm font-bold uppercase tracking-widest text-white/80 hover:bg-white/10">
            {showHelp ? 'Hide' : 'Show'} Controls
          </button>
          <span className="text-xs text-white/40">Graphics: {game.quality}</span>
        </div>
        {showHelp && (
          <div className="mt-6 grid max-w-2xl grid-cols-2 gap-x-8 gap-y-1.5 rounded-xl border border-white/10 bg-black/50 p-5 text-sm backdrop-blur-sm md:grid-cols-3">
            {CONTROLS.map(([k, d]) => (
              <div key={k} className="flex items-center gap-2">
                <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-200">{k}</kbd>
                <span className="text-white/70">{d}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-10 grid max-w-3xl grid-cols-2 gap-3 text-sm md:grid-cols-4">
          {[
            ['🪓', 'Chop & mine', 'Fell trees, break boulders, gather iron'],
            ['🏚️', 'Loot ruins', 'Cabinets, crates, garages, toolboxes'],
            ['🚗', 'Repair cars', 'Engines, batteries, wheels, gasoline'],
            ['🏠', 'Build', 'Foundations, walls, roofs, campfires'],
          ].map(([i, t, d]) => (
            <div key={t} className="rounded-xl border border-white/10 bg-black/40 p-3 backdrop-blur-sm">
              <div className="text-2xl">{i}</div>
              <div className="font-bold text-amber-100">{t}</div>
              <div className="text-xs text-white/55">{d}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PauseScreen() {
  useGame();
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm text-white">
      <div className="w-[560px] max-w-[92vw] rounded-2xl border border-white/15 bg-[#1b1f16]/95 p-7 shadow-2xl">
        <Logo size="md" />
        <div className="mt-1 text-sm uppercase tracking-[0.3em] text-white/50">Paused</div>
        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
          {CONTROLS.map(([k, d]) => (
            <div key={k} className="flex items-center gap-2">
              <kbd className="min-w-20 rounded bg-white/15 px-1.5 py-0.5 text-center font-mono text-[11px] font-bold text-amber-200">{k}</kbd>
              <span className="text-white/70">{d}</span>
            </div>
          ))}
        </div>
        <button onClick={() => game.resume()} className="mt-6 w-full rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 py-3 text-lg font-black uppercase tracking-widest text-stone-900 hover:brightness-110">
          Resume
        </button>
      </div>
    </div>
  );
}

export function DeathScreen() {
  useGame();
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(90,0,0,0.6),rgba(0,0,0,0.92))] text-white">
      <div className="text-7xl font-black uppercase tracking-[0.2em] text-rose-400 [text-shadow:0_4px_30px_#f00]">You Died</div>
      <p className="mt-3 text-white/60">The wilderness is unforgiving. Eat, drink and mind your step.</p>
      <button onClick={() => game.respawn()} className="mt-8 rounded-xl bg-rose-600 px-10 py-3 text-lg font-black uppercase tracking-widest hover:bg-rose-500">
        Wake up again
      </button>
    </div>
  );
}
