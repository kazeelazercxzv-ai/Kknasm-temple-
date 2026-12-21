import { useEffect, useRef } from 'react';
import { game } from './game/game';
import { useGame } from './ui/common';
import { Hud } from './ui/Hud';
import { InventoryPanel, CraftPanel, ContainerPanel, CarPanel } from './ui/Panels';
import { LoadingScreen, MenuScreen, PauseScreen, DeathScreen } from './ui/Screens';

let started = false;

export default function App() {
  const ref = useRef<HTMLCanvasElement>(null);
  useGame();
  useEffect(() => {
    if (started || !ref.current) return;
    started = true;
    const params = new URLSearchParams(window.location.search);
    const q = params.get('quality') || game.detectQuality();
    game.init(ref.current, q);
  }, []);
  const m = game.mode;
  const inGame = m === 'play' || m === 'inventory' || m === 'crafting' || m === 'container' || m === 'car' || m === 'paused';
  return (
    <div className="fixed inset-0 overflow-hidden bg-[#10130d] font-sans">
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      {inGame && <Hud />}
      {m === 'loading' && <LoadingScreen />}
      {m === 'menu' && <MenuScreen />}
      {m === 'paused' && <PauseScreen />}
      {m === 'dead' && <DeathScreen />}
      {m === 'inventory' && <InventoryPanel />}
      {m === 'crafting' && <CraftPanel />}
      {m === 'container' && <ContainerPanel />}
      {m === 'car' && <CarPanel />}
      {game.error && m !== 'loading' && <div className="absolute inset-0 z-50 flex items-center justify-center bg-black text-white">{game.error}</div>}
    </div>
  );
}
