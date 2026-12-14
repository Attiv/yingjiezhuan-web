/** 专用特殊模式音轨；部队规则和原版音效映射不变。 */
export const CONTACT_KINDS = ['slash', 'arrow', 'stone', 'block'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];
export const contactOf = (cls: number): ContactKind => cls === 5 ? 'stone' : cls === 3 || cls === 4 ? 'arrow' : 'slash';
