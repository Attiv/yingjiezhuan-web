import idleHeights from './data/caocao-idle-heights.json';

/** 本机战场外观偏好，不属于战斗状态或跨设备存档。 */
export const BATTLE_UNIT_SCALE_KEY = 'yjz.special-unit-scale';
export const BATTLE_UNIT_SIZES = [1, 1.2, 1.35] as const;
export type BattleUnitSize = (typeof BATTLE_UNIT_SIZES)[number];
export const DEFAULT_BATTLE_UNIT_SIZE: BattleUnitSize = 1.2;
export function battleUnitSize(value: unknown): BattleUnitSize {
  return BATTLE_UNIT_SIZES.find((size) => value === String(size) || value === size) ?? DEFAULT_BATTLE_UNIT_SIZE;
}

export const BATTLE_ATTACK_RATE_KEY = 'yjz.special-attack-rate';
export const BATTLE_ATTACK_RATES = [1, 1.5, 2] as const;
export type BattleAttackRate = (typeof BATTLE_ATTACK_RATES)[number];
export const DEFAULT_BATTLE_ATTACK_RATE: BattleAttackRate = 1;
export function battleAttackRate(value: unknown): BattleAttackRate {
  return BATTLE_ATTACK_RATES.find(rate => value === rate || value === String(rate)) ?? DEFAULT_BATTLE_ATTACK_RATE;
}

export const BATTLE_HP_PLACEMENT_KEY = 'yjz.special-hp-placement';
export type BattleHpPlacement = 'above' | 'below';
export const DEFAULT_BATTLE_HP_PLACEMENT: BattleHpPlacement = 'below';
export const battleHpPlacement = (value: unknown): BattleHpPlacement => value === 'above' ? 'above' : DEFAULT_BATTLE_HP_PLACEMENT;

/** The board keeps the same footing for all sizes and uses measured (not padded) atlas height. */
export function battleHpOffset(placement: BattleHpPlacement, size: BattleUnitSize, cell: number, texture?: string) {
  const measured = texture?.startsWith(CAOCAO_PREFIX) ? measuredIdle[texture.slice(CAOCAO_PREFIX.length)] : undefined;
  const height = (measured ?? BATTLE_REFERENCE_HEIGHT) / 96 * cell * size * battleUnitCalibration(texture);
  const foot = (texture?.startsWith('actor:') ? 0.36 : 0.42) * cell;
  return Math.round(placement === 'below' ? foot + 5 : foot - height - 8);
}

export interface OpaqueBounds {
  left: number; right: number; top: number; bottom: number;
}
export const HP_HEIGHT = 7;
export const HP_GAP = 3;

/** Use half-opaque pixels rather than transparent atlas padding or faint shadows. */
export function opaqueFrameBounds(pixels: Uint8ClampedArray, width: number, height: number): OpaqueBounds | null {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y * width + x) * 4 + 3] < 128) continue;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return right < left ? null : { left, right: right + 1, top, bottom: bottom + 1 };
}

export function opaqueColumnSpan(pixels: Uint8ClampedArray, width: number, height: number) {
  const box = opaqueFrameBounds(pixels, width, height);
  return box && { left: box.left, right: box.right };
}

export type Neighbours = { across: boolean; stacked: boolean; insetX?: number; insetY?: number };

/** 棋盘仅在站位变化时重算；对角相接的两支部队按横向留白即可。 */
export function formationNeighbours(cells: { slot: number; x: number; y: number }[],
  board?: { w: number; h: number; rim: number }) {
  // 地图边缘的金框会挡住一部分格子；只在真正的边界留白，不能随滚屏缩放。
  const inset = Math.max(0, (board?.rim ?? 0) - 3);
  const occupied = new Set(cells.map(c => c.x + ':' + c.y));
  const neighbours = new Map<number, Neighbours>();
  for (const { slot, x, y } of cells) {
    const stacked = occupied.has(x + ':' + (y - 1)) || occupied.has(x + ':' + (y + 1));
    const across = [y - 1, y, y + 1].some(row =>
      occupied.has((x - 1) + ':' + row) || occupied.has((x + 1) + ':' + row));
    const insetX = !board ? 0 : x === 0 ? inset : x === board.w - 1 ? -inset : 0;
    const insetY = !board ? 0 : y === 0 ? inset : y === board.h - 1 ? -inset : 0;
    if (stacked || across || insetX || insetY) neighbours.set(slot, { stacked, across, insetX, insetY });
  }
  return neighbours;
}

/** 只在相邻方向约束待机轮廓，给上下血条留出专属行。图心可调，棋盘坐标和点选不动。 */
export function fitFormation(box: OpaqueBounds, cell: number, size: BattleUnitSize, scale: number,
  placement: BattleHpPlacement, neighbours: Neighbours, rotation = 0) {
  const { across, stacked, insetX = 0, insetY = 0 } = neighbours;
  const w = box.right - box.left, h = box.bottom - box.top;
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  const width = Math.abs(cos) * w + Math.abs(sin) * h;
  const height = Math.abs(sin) * w + Math.abs(cos) * h;
  // 三档偏好在密集队列中也有差别。两格间至少 8px，血条和头脚另隔 3px。
  const proportion = .9 + (size - 1) / .35 * .1;
  const band = HP_HEIGHT + HP_GAP;
  if (across) scale = Math.min(scale, (cell - 8) * proportion / Math.max(width, height));
  if (insetX) scale = Math.min(scale, (cell - 8 - Math.abs(insetX)) * proportion / width);
  if (stacked || insetY) scale = Math.min(scale, (cell - 8 - band - Math.abs(insetY)) * proportion / height);
  const cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
  const x = across || insetX ? insetX / 2 : (cx - cell / 2) * scale;
  const y = stacked || insetY ? (insetY + (placement === 'above' ? band : -band)) / 2
    : cell * .36 + (cy - cell * .86) * scale;
  return { scale, originX: (cx - (cos * x + sin * y) / scale) / cell,
    originY: (cy - (cos * y - sin * x) / scale) / cell };
}

const CAOCAO_PREFIX = 'actor:caocao/';
/** Original DOS ordinary idle figures: measured 94 visible pixels at 96 pixels per cell. */
export const BATTLE_REFERENCE_HEIGHT = 94;
export const MAX_ATLAS_CALIBRATION = 1.45;
const measuredIdle: Readonly<Record<string, number>> = idleHeights;

/** One stable correction per atlas; individual poses/shadows should not make the unit pulse in size. */
export function battleUnitCalibration(texture?: string): number {
  if (!texture?.startsWith(CAOCAO_PREFIX)) return 1;
  const height = measuredIdle[texture.slice(CAOCAO_PREFIX.length)];
  return Number.isFinite(height) && height > 0
    ? Math.max(1, Math.min(MAX_ATLAS_CALIBRATION, BATTLE_REFERENCE_HEIGHT / height))
    : 1;
}

/** Atlas rows are aligned around a common foot-line. Keep it on the same tile,
 * rather than growing below the unit and covering the next row's team marker. */
export function battleUnitTransform(mode: 'normal' | 'special', preferred: BattleUnitSize, texture?: string) {
  const scale = mode === 'special' ? preferred * battleUnitCalibration(texture) : 1;
  const footY = .86;
  return { scale, originY: footY - (footY - .5) / scale };
}
