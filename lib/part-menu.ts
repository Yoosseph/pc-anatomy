import type { Category, Concept } from './concept.ts';
import { categories } from './concept.ts';
import {
  boardOptions,
  brandName,
  fittedParts,
  type DesktopBuild,
} from './desktop-build.ts';
import { levels, systemRoot, type Branch, type LevelId } from './levels.ts';
import { isLevelRoot, manifest } from './manifest.ts';

/**
 * What the parts list says about each part: which products its row holds,
 * which one the machine has in it, and what its eye hides.
 *
 * The rows are the subsystem menus of `levels.ts`, plus one for the case,
 * which is not a scale of its own. Nothing here imports three.js.
 */

/** The row that is open. `case` has no scale; `none` is folded on purpose. */
export type MenuId = LevelId | 'case' | 'none';

/** One product in a row, with every scale inside it, outermost first. */
export interface Product {
  root: LevelId;
  name: string;
  /** Who makes it, or what sets it apart from its neighbours. */
  note: string;
  levels: LevelId[];
}

/** Names cut to fit a row, where the scale's own name is a longer label. */
const rowNames: Partial<Record<LevelId, [name: string, note: string]>> = {
  motherboard: ['X670E', 'ASUS'],
  z890: ['Z890', 'ASUS'],
  b650m: ['B650M', 'ASUS'],
  tomahawk: ['X870 Tomahawk', 'MSI'],
  aorus: ['Z890 AORUS Elite', 'GIGABYTE'],
  b850m: ['B850M Pro RS', 'ASRock'],
  psu650: ['TUF 650W Bronze', 'Fixed cables'],
  psubronze: ['TUF 750W Bronze', 'Fixed cables'],
  psu: ['TUF 850W Gold', 'Modular'],
  psu1000: ['TUF 1000W Gold', 'Modular'],
  psu1200: ['TUF 1200W Gold', 'Modular'],
};

/**
 * The products a row holds. A scale whose parent is outside the menu starts
 * one, and so does a card, a processor or a module with a sub-menu; the
 * scales beneath it are steps further into the same product.
 */
export function products(branch: Branch): Product[] {
  const found: Product[] = [];
  for (const id of branch.levels) {
    const { name, submenu, submenuNote, parent } = levels[id];
    const inside = found.find((p) => parent && p.levels.includes(parent));
    if (inside && !submenu) {
      inside.levels.push(id);
      continue;
    }
    const [rowName, note] = rowNames[id] ?? [
      submenu ?? name,
      submenuNote?.split(' · ')[0] ?? '',
    ];
    found.push({ root: id, name: rowName, note, levels: [id] });
  }
  return found;
}

/** What the outermost scale of a product is called among its own steps. */
const wholes: Record<string, string> = {
  GPU: 'Card',
  Graphics: 'Chip',
  Processor: 'Chip',
  'Apple Silicon': 'Chip',
  Memory: 'Module',
};
export const stepName = (branch: Branch, product: Product, id: LevelId) =>
  id === product.root && id !== 'macmemory'
    ? (wholes[branch.label] ?? 'Overview')
    : levels[id].name;

/** The scales that hold the parts fitted to this build of the desktop. */
export function installedLevels(build: DesktopBuild): Set<LevelId> {
  return new Set<LevelId>([
    build.board,
    build.processor,
    build.memory === 'dimm4' ? 'dimm' : build.memory,
    build.cooler,
    'fan',
    build.graphics,
    build.power,
    'nvme',
    ...(build.storage === 'nvmesata' ? (['ssd'] as const) : []),
  ]);
}

/** The line under a row's name: the part this machine has there. */
export function fittedName(branch: Branch, build: DesktopBuild): string {
  if (systemRoot(branch.root) !== 'pc') return levels[branch.root].name;
  const fitted = fittedParts(build);
  switch (branch.label) {
    case 'Motherboard':
      return `${brandName[boardOptions[build.board].brand]} ${rowNames[build.board]![0]}`;
    case 'Processor':
      return fitted.processor
        ? levels[fitted.processor].submenu!
        : 'Socket empty, wrong board';
    case 'Memory':
      if (!fitted.memory) return 'Slots empty, wrong board';
      return build.memory === 'dimm4'
        ? 'DDR5 · FURY Beast × 4'
        : levels[build.memory].submenu!;
    case 'Power supply':
      return `ASUS ${rowNames[build.power]![0]}`;
    case 'Cooling':
      return build.cooler === 'liquid'
        ? 'Liquid cooler, case fans'
        : 'Air cooler, case fans';
    case 'Storage':
      return build.storage === 'nvme' ? 'NVMe SSD' : 'NVMe and SATA SSD';
    default:
      return levels[build.graphics].submenu!;
  }
}

/**
 * Scale entries that are also a piece on the stage: a supply's housing and
 * the fan's frame are what you see as well as what you opened.
 */
const drawnRoots = new Set([
  'psucase',
  'bronzepsucase',
  'tuf650psucase',
  'tuf1000psucase',
  'tuf1200psucase',
  'fanframe',
]);

/** The components a scale draws, which is what can be hidden there. */
export const componentsIn = (level: LevelId): Concept[] =>
  manifest.filter(
    (c) => c.level === level && (!isLevelRoot(c) || drawnRoots.has(c.id)),
  );

/** The systems with something to hide at a scale, in their usual order. */
export function systemsIn(level: LevelId): Category[] {
  const present = new Set(componentsIn(level).map((c) => c.category));
  return categories.filter((category) => present.has(category));
}

/**
 * The system a row's eye hides on the whole machine: that of the component
 * which opens into the row. A part built into another assembly, as the
 * memory is into the motherboard, has none, and leaves with its board.
 */
export function rowSystem(branch: Branch): Category | null {
  const machine = systemRoot(branch.root);
  return (
    componentsIn(machine).find((c) => c.open && branch.levels.includes(c.open))
      ?.category ?? null
  );
}

/** The system the case row stands for, on every machine. */
export const caseSystem: Category = 'Chassis';
