/** Timing measured on the attack's own clock, not a second timer that can outrun skipped frames. */
export function swingAt(frame: number, hitFrame: number) {
  if (frame < hitFrame) {
    const p = frame / Math.max(1, hitFrame - 1);
    return -(.32 + .68 * p * p);
  }
  return [1.10, .79, .23][frame - hitFrame] ?? 0;
}

/** One snap, one small rebound. Larger shakes would make the tactical map harder to read. */
export function impactRecoil(t: number, blocked: boolean) {
  const hold = blocked ? .10 : .16;
  const p = Math.max(0, Math.min(1, (t - hold) / (1 - hold)));
  return (1 - p) ** 3 - .16 * Math.sin(Math.PI * p) * p;
}

/** Rotate the visible drawing around its feet without moving the sprite's tile-center property. */
export function pivotForBend(originX: number, originY: number, footX: number, footY: number, scaleX: number,
  scaleY: number, radians: number) {
  const dx = (footX - originX) * scaleX, dy = (footY - originY) * scaleY;
  const c = Math.cos(radians), s = Math.sin(radians);
  return { x: footX - (c * dx + s * dy) / scaleX, y: footY - (c * dy - s * dx) / scaleY };
}

type Point = {x: number; y: number};

/** Stop at the defender's incoming shoulder/breast, not the padded frame's center.
 * A mass impact has a lower focal point; a block sits just in front of the body. */
export function contactPoint(from: Point, target: {x: number; top: number; bottom: number; width: number},
  land: 'slash' | 'arrow' | 'stone' | 'block') {
  const {x, top, bottom, width} = target;
  const h = Math.max(1, bottom - top);
  const y = top + h * (land === 'stone' ? .74 : .51);
  const angle = Math.atan2(y - from.y, x - from.x);
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const inset = Math.min(width / 2 / Math.max(.001, Math.abs(dx)), h * .42 / Math.max(.001, Math.abs(dy)));
  const lead = Math.min(36, inset * (land === 'block' ? .95 : land === 'slash' ? .76 : land === 'stone' ? .35 : .56));
  return {x: Math.round(x - dx * lead), y: Math.round(y - dy * lead), angle, size: Math.min(1.1, Math.max(land === 'arrow' ? .72 : .85, h / 86))};
}
