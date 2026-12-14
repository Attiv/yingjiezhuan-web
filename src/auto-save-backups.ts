import { decryptSaveText, encryptSaveText } from './save-crypto';

const KEEP = 3;

/** 只收已被替换的旧自动档。独立排队，写入失败不会进入手动档或当前自动档的 flush。 */
export class AutoSaveBackups<T> {
  private pending = Promise.resolve(true);
  private readonly key: string;
  entries: readonly T[] = [];

  constructor(key: string) { this.key = key; }

  async initialize(validate: (raw: Record<string, unknown>) => T | null) {
    try {
      const text = localStorage.getItem(this.key);
      if (!text) return;
      const rows: unknown = JSON.parse(await decryptSaveText(text));
      if (!Array.isArray(rows)) return;
      const entries: T[] = [];
      for (const row of rows.slice(0, KEEP)) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
        try {
          const entry = validate(row);
          if (entry) entries.push(entry);
        } catch { /* 单条坏档不妨碍读取其余备份。 */ }
      }
      this.entries = entries;
    } catch { /* 本地备份不可用时仍允许正常启动和读档。 */ }
  }

  push(previous: T): Promise<boolean> {
    this.pending = this.pending.then(async () => {
      const next = [previous, ...this.entries].slice(0, KEEP);
      localStorage.setItem(this.key, await encryptSaveText(JSON.stringify(next)));
      this.entries = next;
      return true;
    }).catch(() => false);
    return this.pending;
  }
}
