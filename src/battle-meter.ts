import { HP_HEIGHT } from './battle-display';

type Side = 0 | 1 | 2;
interface MeterGraphics {
  fillStyle(color: number, alpha?: number): MeterGraphics;
  fillRect(x: number, y: number, w: number, h: number): MeterGraphics;
}
type Stroke = readonly [x: number, y: number, width: number, height: number];
export const HP_RIM = 0x0b1525;  // 阴面铁边，压住密集地形
export const HP_WELL = 0x353746;
const HP_BADGE = 0x283142;
const HP_ETCH = 0xffece0;
const HP_CRACK = 0xffcf83;
export const HP_TEAM = [0xff7078, 0x74d99a, 0x79c6ff] as const;
const HIGHLIGHT = [0xffbba8, 0xc6f2cf, 0xbee9ff] as const;

/** 左端刻记在空血时也保留：我军方牌、友军双纹、敌军斜锋。装在原血条内，不加标记高度。 */
const ETCH: ReadonlyArray<ReadonlyArray<Stroke>> = [
  [[2,0,4,1],[1,1,6,3],[2,4,4,1]],
  [[1,0,2,5],[5,0,2,5]],
  [[0,0,3,1],[1,1,4,1],[3,2,4,1],[1,3,4,1],[0,4,3,1]],
];

export const meterInset = (w: number) => w >= 20 ? 11 : 1;
export const meterCapacity = (w: number) => w - meterInset(w) - 1;
export const meterFill = (capacity: number, ratio: number) =>
  Math.round(capacity * Math.max(0, Math.min(1, ratio)));

export function drawBattleMeter(g: MeterGraphics, x: number, y: number, w: number, side: Side,
  ratio: number, alpha: number, loss?: { previous: number; phase: number }) {
  const inset = meterInset(w), length = meterCapacity(w);
  const h = HP_HEIGHT - 2, inkX = x + inset, inkY = y + 1;
  g.fillStyle(HP_RIM, alpha).fillRect(x, y, w, HP_HEIGHT);
  g.fillStyle(HP_WELL, alpha).fillRect(inkX, inkY, length, h);
  if (inset > 1) {
    g.fillStyle(HP_BADGE, alpha).fillRect(x + 1, inkY, 9, h);
    for (const [dx,dy,dw,dh] of ETCH[side]) g.fillStyle(HP_ETCH, alpha).fillRect(x + 2 + dx, inkY + dy, dw, dh);
  }
  const filled = meterFill(length, ratio);
  if (filled) {
    g.fillStyle(HP_TEAM[side], alpha).fillRect(inkX, inkY, filled, h);
    g.fillStyle(HIGHLIGHT[side], alpha).fillRect(inkX, inkY, filled, 1);
  }
  if (loss) {
    const chip = meterFill(length, loss.previous) - filled;
    // 短促停顿，余量从右向左收回，不延迟实际兵力更新。
    const retreat = Math.max(0, (loss.phase - .24) / .76);
    const remnant = Math.round(chip * (1 - retreat * retreat));
    if (remnant > 0) {
      g.fillStyle(HP_CRACK, alpha * (1 - retreat * .8)).fillRect(inkX + filled, inkY + 1, remnant, h - 2);
      g.fillStyle(HP_ETCH, alpha * (1 - retreat)).fillRect(inkX + filled, inkY, 1, h);
    }
  }
}
