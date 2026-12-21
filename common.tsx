import { useSyncExternalStore } from 'react';
import { game } from '../game/game';
import { ITEMS, type Stack } from '../game/items';

export function useGame() {
  return useSyncExternalStore(game.subscribe, game.getVersion);
}

export function ItemTile({
  stack, size = 56, selected, hot, onClick, onContextMenu, draggable, onDragStart, onDrop, title,
}: {
  stack: Stack | null;
  size?: number;
  selected?: boolean;
  hot?: string;
  onClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  title?: string;
}) {
  const def = stack ? ITEMS[stack.id] : null;
  const dur = stack && def?.tool && stack.dur !== undefined ? stack.dur / def.tool.dur : null;
  return (
    <div
      title={title ?? (def ? def.name : '')}
      onClick={onClick}
      onContextMenu={onContextMenu}
      draggable={draggable && !!stack}
      onDragStart={onDragStart}
      onDragOver={(e) => onDrop && e.preventDefault()}
      onDrop={onDrop}
      style={{ width: size, height: size, background: def ? `linear-gradient(145deg, ${def.color}38, #0000002a)` : undefined }}
      className={`relative flex shrink-0 select-none items-center justify-center rounded-md border text-center transition ${
        selected ? 'border-amber-300 bg-amber-200/20 shadow-[0_0_0_2px_rgba(252,211,77,0.55)]' : 'border-white/15 bg-black/35 hover:border-white/50'
      } ${onClick ? 'cursor-pointer' : ''}`}
    >
      {hot && <span className="absolute left-1 top-0.5 text-[10px] font-bold text-white/60">{hot}</span>}
      {def && <span style={{ fontSize: size * 0.5 }} className="leading-none drop-shadow">{def.icon}</span>}
      {stack && stack.n > 1 && <span className="absolute bottom-0.5 right-1 text-[11px] font-bold text-white [text-shadow:0_1px_2px_#000]">{stack.n}</span>}
      {dur !== null && (
        <span className="absolute bottom-0.5 left-1 right-1 h-[3px] overflow-hidden rounded bg-black/60">
          <span className="block h-full" style={{ width: `${Math.max(0, Math.min(1, dur)) * 100}%`, background: dur > 0.5 ? '#9be15d' : dur > 0.2 ? '#ffd24d' : '#ff5a4d' }} />
        </span>
      )}
    </div>
  );
}

export function Bar({ value, color, label, icon }: { value: number; color: string; label?: string; icon: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="flex items-center gap-2">
      <span className="w-5 text-center text-base drop-shadow">{icon}</span>
      <div className="relative h-3.5 w-44 overflow-hidden rounded-sm border border-black/50 bg-black/50">
        <div className="h-full transition-[width] duration-200" style={{ width: `${v}%`, background: color, boxShadow: 'inset 0 -4px 6px rgba(0,0,0,0.25), inset 0 2px 3px rgba(255,255,255,0.25)' }} />
        {label && <span className="absolute inset-0 text-center text-[10px] font-bold leading-[14px] text-white [text-shadow:0_1px_2px_#000]">{label}</span>}
      </div>
    </div>
  );
}

export const PanelFrame = ({ title, icon, children, onClose, wide }: { title: string; icon?: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) => (
  <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
    <div className={`max-h-[92vh] ${wide ? 'w-[1020px]' : 'w-[760px]'} max-w-full overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-b from-[#2b2f25]/95 to-[#171a14]/95 shadow-2xl shadow-black/60`}>
      <div className="flex items-center justify-between border-b border-white/10 bg-black/25 px-5 py-3">
        <h2 className="flex items-center gap-2 text-lg font-extrabold uppercase tracking-[0.18em] text-amber-100">
          {icon && <span>{icon}</span>} {title}
        </h2>
        <button onClick={onClose} className="rounded-md border border-white/20 px-3 py-1 text-xs font-bold text-white/80 hover:bg-white/10">
          Close · Esc
        </button>
      </div>
      <div className="max-h-[calc(92vh-56px)] overflow-y-auto p-5">{children}</div>
    </div>
  </div>
);
