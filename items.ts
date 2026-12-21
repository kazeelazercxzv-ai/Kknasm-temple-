export type Slot = 'head' | 'body' | 'feet' | 'back';
export type ToolType = 'axe' | 'pickaxe' | 'hammer' | 'wrench';
export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  cat: 'resource' | 'tool' | 'food' | 'wear' | 'part' | 'misc';
  stack: number;
  color: string;
  desc: string;
  shape?: 'log' | 'rock' | 'box' | 'bottle' | 'can' | 'tuft' | 'ball';
  slot?: Slot;
  armor?: number;
  bag?: number;
  tool?: { type: ToolType; power: number; dur: number };
  light?: boolean;
  food?: number;
  water?: number;
  heal?: number;
  energy?: number;
  returns?: string;
}
export interface Stack {
  id: string;
  n: number;
  dur?: number;
}

const D = (d: ItemDef) => d;
export const ITEMS: Record<string, ItemDef> = Object.fromEntries(
  [
    D({ id: 'wood', name: 'Wood Log', icon: '🪵', cat: 'resource', stack: 30, color: '#8a5a30', shape: 'log', desc: 'Sturdy timber. Used for building and tools.' }),
    D({ id: 'stone', name: 'Stone', icon: '🪨', cat: 'resource', stack: 30, color: '#8c8f93', shape: 'rock', desc: 'Raw rock. Tools and foundations.' }),
    D({ id: 'fiber', name: 'Plant Fiber', icon: '🌿', cat: 'resource', stack: 40, color: '#6aa84f', shape: 'tuft', desc: 'Tough fibers for lashing and cloth.' }),
    D({ id: 'iron_ore', name: 'Iron Ore', icon: '🟤', cat: 'resource', stack: 20, color: '#a0522d', shape: 'rock', desc: 'Smelt in a campfire to get iron.' }),
    D({ id: 'iron_ingot', name: 'Iron Ingot', icon: '🔩', cat: 'resource', stack: 20, color: '#b8bcc4', shape: 'box', desc: 'Refined iron. Needed for strong tools.' }),
    D({ id: 'scrap_metal', name: 'Scrap Metal', icon: '⚙️', cat: 'resource', stack: 30, color: '#7d8590', shape: 'box', desc: 'Rusty scrap salvaged from the old world.' }),

    D({ id: 'stone_axe', name: 'Stone Axe', icon: '🪓', cat: 'tool', stack: 1, color: '#9a8466', tool: { type: 'axe', power: 22, dur: 70 }, desc: 'Chops trees. Better than bare hands.' }),
    D({ id: 'iron_axe', name: 'Iron Axe', icon: '🪓', cat: 'tool', stack: 1, color: '#c0c6d0', tool: { type: 'axe', power: 42, dur: 180 }, desc: 'Fells trees fast.' }),
    D({ id: 'stone_pickaxe', name: 'Stone Pickaxe', icon: '⛏️', cat: 'tool', stack: 1, color: '#9a8466', tool: { type: 'pickaxe', power: 22, dur: 70 }, desc: 'Mines rocks and ore.' }),
    D({ id: 'iron_pickaxe', name: 'Iron Pickaxe', icon: '⛏️', cat: 'tool', stack: 1, color: '#c0c6d0', tool: { type: 'pickaxe', power: 42, dur: 180 }, desc: 'Mines stone quickly.' }),
    D({ id: 'hammer', name: 'Builder Hammer', icon: '🔨', cat: 'tool', stack: 1, color: '#b08850', tool: { type: 'hammer', power: 5, dur: 250 }, desc: 'Equip to build. LMB place, RMB demolish.' }),
    D({ id: 'wrench', name: 'Wrench', icon: '🔧', cat: 'tool', stack: 1, color: '#aab', tool: { type: 'wrench', power: 3, dur: 999 }, desc: 'Keep in your bag to install or remove car parts.' }),
    D({ id: 'torch', name: 'Torch', icon: '🔥', cat: 'tool', stack: 1, color: '#ff9d3c', light: true, desc: 'Equip to light up the night.' }),
    D({ id: 'flashlight', name: 'Flashlight', icon: '🔦', cat: 'tool', stack: 1, color: '#e6e6a0', light: true, shape: 'can', desc: 'A relic that still glows. Equip for light.' }),

    D({ id: 'berries', name: 'Wild Berries', icon: '🫐', cat: 'food', stack: 15, color: '#5a4fcf', shape: 'ball', food: 8, water: 3, desc: 'Sweet and juicy.' }),
    D({ id: 'apple', name: 'Apple', icon: '🍎', cat: 'food', stack: 10, color: '#d33', shape: 'ball', food: 14, water: 4, desc: 'Crisp, from an overgrown orchard.' }),
    D({ id: 'canned_beans', name: 'Canned Beans', icon: '🥫', cat: 'food', stack: 8, color: '#c44', shape: 'can', food: 34, desc: 'Somehow still edible after 3700 years.' }),
    D({ id: 'energy_bar', name: 'Energy Bar', icon: '🍫', cat: 'food', stack: 8, color: '#8b5a2b', shape: 'box', food: 18, energy: 40, desc: 'Food and stamina.' }),
    D({ id: 'water_bottle', name: 'Water Bottle', icon: '💧', cat: 'food', stack: 5, color: '#4aa8e0', shape: 'bottle', water: 45, returns: 'empty_bottle', desc: 'Clean drinking water.' }),
    D({ id: 'empty_bottle', name: 'Empty Bottle', icon: '🫙', cat: 'misc', stack: 5, color: '#9cc', shape: 'bottle', desc: 'Look at water and press E to fill.' }),
    D({ id: 'bandage', name: 'Bandage', icon: '🩹', cat: 'food', stack: 10, color: '#eee', shape: 'box', heal: 22, desc: 'Heals a little.' }),
    D({ id: 'medkit', name: 'Medkit', icon: '🧰', cat: 'food', stack: 3, color: '#e33', shape: 'box', heal: 65, desc: 'Heals a lot.' }),

    D({ id: 'cap', name: 'Old Cap', icon: '🧢', cat: 'wear', stack: 1, color: '#3b6ea5', slot: 'head', armor: 0.05, desc: 'Sun protection. 5% damage reduction.' }),
    D({ id: 'hardhat', name: 'Hard Hat', icon: '⛑️', cat: 'wear', stack: 1, color: '#f2c200', slot: 'head', armor: 0.15, desc: '15% damage reduction.' }),
    D({ id: 'jacket', name: 'Work Jacket', icon: '🧥', cat: 'wear', stack: 1, color: '#7a5a3a', slot: 'body', armor: 0.15, desc: '15% damage reduction.' }),
    D({ id: 'vest', name: 'Safety Vest', icon: '🦺', cat: 'wear', stack: 1, color: '#ff8c1a', slot: 'body', armor: 0.25, desc: '25% damage reduction.' }),
    D({ id: 'boots', name: 'Hiking Boots', icon: '🥾', cat: 'wear', stack: 1, color: '#6b4a2a', slot: 'feet', armor: 0.12, desc: 'Reduces fall damage.' }),
    D({ id: 'backpack_small', name: 'Fiber Backpack', icon: '🎒', cat: 'wear', stack: 1, color: '#8a9a5a', slot: 'back', bag: 8, desc: '+8 inventory slots.' }),
    D({ id: 'backpack_hiker', name: 'Hiker Backpack', icon: '🎒', cat: 'wear', stack: 1, color: '#2f6f5a', slot: 'back', bag: 16, desc: '+16 inventory slots.' }),

    D({ id: 'engine', name: 'Car Engine', icon: '🏎️', cat: 'part', stack: 1, color: '#555', shape: 'box', desc: 'A car part. Install it at a vehicle.' }),
    D({ id: 'battery', name: 'Car Battery', icon: '🔋', cat: 'part', stack: 2, color: '#2a5', shape: 'box', desc: 'A car part. Install it at a vehicle.' }),
    D({ id: 'radiator', name: 'Radiator', icon: '♨️', cat: 'part', stack: 2, color: '#8aa', shape: 'box', desc: 'A car part. Install it at a vehicle.' }),
    D({ id: 'wheel', name: 'Wheel', icon: '🛞', cat: 'part', stack: 4, color: '#222', shape: 'ball', desc: 'A car part. Install it at a vehicle.' }),
    D({ id: 'repair_kit', name: 'Repair Kit', icon: '🛠️', cat: 'part', stack: 3, color: '#d44', shape: 'box', desc: 'Restores 40 car health.' }),
    D({ id: 'gas_can', name: 'Gasoline Can', icon: '⛽', cat: 'part', stack: 4, color: '#d62', shape: 'can', desc: '20 liters of fuel for a vehicle.' }),
  ].map((d) => [d.id, d]),
);

export const BAG_BASE = 16;
export const HOTBAR = 8;

export interface Recipe {
  id: string;
  n: number;
  needs: Record<string, number>;
  station?: 'workbench' | 'campfire';
}
export const RECIPES: Recipe[] = [
  { id: 'stone_axe', n: 1, needs: { wood: 2, stone: 2, fiber: 2 } },
  { id: 'stone_pickaxe', n: 1, needs: { wood: 2, stone: 3, fiber: 2 } },
  { id: 'hammer', n: 1, needs: { wood: 3, stone: 2, fiber: 1 } },
  { id: 'torch', n: 1, needs: { wood: 1, fiber: 1 } },
  { id: 'bandage', n: 2, needs: { fiber: 3 } },
  { id: 'backpack_small', n: 1, needs: { fiber: 14 } },
  { id: 'iron_ingot', n: 1, needs: { iron_ore: 2, wood: 1 }, station: 'campfire' },
  { id: 'iron_axe', n: 1, needs: { wood: 3, iron_ingot: 3, fiber: 2 }, station: 'workbench' },
  { id: 'iron_pickaxe', n: 1, needs: { wood: 3, iron_ingot: 3, fiber: 2 }, station: 'workbench' },
  { id: 'wrench', n: 1, needs: { scrap_metal: 4 }, station: 'workbench' },
  { id: 'hardhat', n: 1, needs: { scrap_metal: 5, fiber: 2 }, station: 'workbench' },
  { id: 'wheel', n: 1, needs: { scrap_metal: 6, wood: 2 }, station: 'workbench' },
  { id: 'repair_kit', n: 1, needs: { scrap_metal: 5, iron_ingot: 1 }, station: 'workbench' },
];

export interface LootEntry { id: string; w: number; min: number; max: number }
export interface LootTable { rolls: [number, number]; items: LootEntry[] }
const L = (id: string, w: number, min = 1, max = 1): LootEntry => ({ id, w, min, max });
export const LOOT: Record<string, LootTable> = {
  cabinet: { rolls: [1, 3], items: [L('canned_beans', 10, 1, 3), L('bandage', 8, 1, 3), L('empty_bottle', 6), L('water_bottle', 8, 1, 2), L('energy_bar', 6, 1, 2), L('fiber', 8, 2, 6), L('medkit', 2), L('flashlight', 2), L('scrap_metal', 5, 1, 4)] },
  wardrobe: { rolls: [1, 2], items: [L('cap', 10), L('jacket', 7), L('boots', 6), L('vest', 3), L('backpack_small', 3), L('backpack_hiker', 1), L('fiber', 8, 3, 8)] },
  toolbox: { rolls: [2, 3], items: [L('wrench', 6), L('scrap_metal', 14, 2, 6), L('hammer', 3), L('iron_ingot', 6, 1, 3), L('repair_kit', 4), L('battery', 3), L('stone_pickaxe', 3), L('hardhat', 3), L('torch', 4)] },
  crate: { rolls: [1, 3], items: [L('wood', 12, 2, 6), L('scrap_metal', 10, 1, 4), L('iron_ore', 6, 1, 3), L('stone', 6, 2, 5), L('fiber', 8, 2, 6), L('canned_beans', 5), L('apple', 4, 1, 3), L('stone_axe', 2)] },
  barrel: { rolls: [1, 2], items: [L('gas_can', 12, 1, 2), L('scrap_metal', 8, 1, 3), L('empty_bottle', 3)] },
  shelf: { rolls: [2, 4], items: [L('engine', 5), L('battery', 8), L('radiator', 8), L('wheel', 10, 1, 2), L('repair_kit', 7), L('gas_can', 8), L('scrap_metal', 10, 2, 5), L('wrench', 4), L('iron_ingot', 4, 1, 2)] },
  fridge: { rolls: [1, 3], items: [L('canned_beans', 10, 1, 3), L('water_bottle', 10, 1, 3), L('energy_bar', 8, 1, 3), L('apple', 6, 1, 2), L('medkit', 2)] },
  chest: { rolls: [0, 0], items: [] },
};

export interface BuildDef {
  id: string;
  name: string;
  icon: string;
  cost: Record<string, number>;
  desc: string;
}
export const BUILD: BuildDef[] = [
  { id: 'foundation', name: 'Foundation', icon: '🟫', cost: { wood: 4, stone: 4 }, desc: 'Stone-and-timber base. Snaps to a 4m grid.' },
  { id: 'wall', name: 'Wall', icon: '🧱', cost: { wood: 5 }, desc: 'Place on foundation edges.' },
  { id: 'doorway', name: 'Doorway', icon: '🚪', cost: { wood: 5 }, desc: 'Wall with an opening.' },
  { id: 'window', name: 'Window Wall', icon: '🪟', cost: { wood: 5, fiber: 1 }, desc: 'Wall with a window.' },
  { id: 'roof', name: 'Roof', icon: '🛖', cost: { wood: 6, fiber: 2 }, desc: 'Covers one foundation cell.' },
  { id: 'campfire', name: 'Campfire', icon: '🔥', cost: { wood: 4, stone: 3 }, desc: 'Light, warmth, and smelting.' },
  { id: 'chest', name: 'Storage Chest', icon: '📦', cost: { wood: 8 }, desc: 'Store items safely.' },
  { id: 'workbench', name: 'Workbench', icon: '🛠️', cost: { wood: 10, stone: 4 }, desc: 'Unlocks advanced crafting.' },
];
export const MAX_PIECES = 220;
