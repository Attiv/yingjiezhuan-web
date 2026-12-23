import { itemShelf, resalePrice, type Shelf } from './camp-shop';
import { classUse, itemEffect, priceOf, specOf } from './data/items';
import { itemName } from './rules/core';

interface ShopView {
  shelf: Shelf;
  available: Shelf[];
  stock: number[];
  cities: string[];
  bag: number[];
  gold: number;
  selling: number | null;
  officer?: { cls: number; level: number };
  notice: string;
  skillBooks: string;
}

const help: Record<Shelf,string> = {
  補給:'購買後放入包袱。選將後點道具即可攜帶。',
  攻擊:'每件使用一次，不耗策略值。山、水、火攻受地形限制。',
  輔助:'每件使用一次，不耗策略值。混亂作用於敵軍，恢復作用於我軍。',
  晉升:'選將後點包袱中的道具，再點隨身道具旁的「晉升」。',
  出售:'僅出售包袱中的普通商品。售價按原價七五折，捨去個位數。',
};

export function renderShop(v: ShopView, esc: (s: string) => string) {
  const sale = v.shelf === '出售';
  const counts = new Map<number,number>();
  for (const id of v.bag) counts.set(id, (counts.get(id) ?? 0) + 1);
  const ids = sale ? [...counts.keys()].filter(id => resalePrice(id) !== null)
    : v.stock.filter(id => priceOf(id) !== null && itemShelf(id) === v.shelf);
  const offer = (id: number) => {
    const price = priceOf(id)!;
    const name = itemName(id), spec = specOf(id)!;
    const alias = spec.promote && spec.name !== name ? `（${spec.name.replace('敎','教')}）` : '';
    const usable = spec.promote && v.officer && classUse(v.officer.cls,v.officer.level,id) !== null;
    const count = counts.get(id) ?? 0;
    const info = `<span>${esc(name + alias)}<em>${esc(itemEffect(id))}</em></span>`;
    if (sale) {
      const value = resalePrice(id)!;
      const actions = v.selling === id
        ? `<button class="btn" data-go="cancel-sale">取消</button><button class="btn" data-confirm-sale="${id}">確認售出 1 件</button>`
        : `<button class="btn" data-sell="${id}">賣 ${value} 金</button>`;
      return `<div class="buy promotion">${info}<div>${actions}<small>包袱 ×${count} · 每件 ${value} 金</small></div></div>`;
    }
    return `<div class="buy promotion${usable ? ' ready' : ''}">${info}` +
      `<div><button class="btn" data-buy="${id}" aria-label="購買${esc(name)}，${price} 金"${v.gold < price ? ' disabled' : ''}>${price} 金</button>` +
      `<small>包袱 ×${count}${usable ? ' · 可晉升' : ''}</small></div></div>`;
  };
  const tabs = v.available.map(name => `<button class="btn" data-shelf="${name}" aria-pressed="${name === v.shelf}">${name}</button>`).join('');
  return `<h2 id="camp-shop" tabindex="-1">商店 · 餘 ${v.gold} 金 <button class="btn camp-jump" data-go="camp-bag">回包袱</button></h2>` +
    (v.cities.length ? `<p class="note">隨軍補給 · ${esc(v.cities.join('、'))}</p>` : '') +
    v.skillBooks + `<div class="shop-tabs">${tabs}</div><p class="note">${help[v.shelf]}</p>` +
    `<div class="shop-notice" role="status">${esc(v.notice)}</div>` +
    (ids.length ? ids.map(offer).join('') : '<p class="note">包袱中沒有可出售的道具。</p>');
}
