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

/** The half-opaque source silhouette, measured before zoom/tint and excluding soft shadows. */
export function opaqueColumnSpan(pixels: Uint8ClampedArray, width: number, height: number) {
  let left = width, right = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y * width + x) * 4 + 3] < 128) continue;
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  return right < left ? null : { left, right: right + 1 };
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
