import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoSaveBackups } from '../src/auto-save-backups';
import { decryptSaveText, encryptSaveText, EncryptedSaveStorage, isEncryptedSaveText } from '../src/save-crypto';

const key = 'yjz.autosave.backups.v1';
const current = 'yjz.autosave.v1';
const data = new Map<string, string>();
const save = (round: number) => ({ at: round * 1000, story: { script: 'main' }, battle: { round, level: '汜水關' } });
type Entry = ReturnType<typeof save>;
const read = (raw: Record<string, unknown>) => {
  const entry = raw as Entry;
  return entry.story.script === 'main' && entry.battle ? entry : null;
};

beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, value: string) => { data.set(k, value); },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  data.clear();
});

describe('自动档滚动备份', () => {
  it('连续写入按次序保留最近三份旧档，重新打开只读取本剧本的密文', async () => {
    const backups = new AutoSaveBackups<Entry>(key);
    await backups.initialize(read);
    expect(backups.entries).toEqual([]);
    const other = new AutoSaveBackups<Entry>(`${key}@side`);
    await Promise.all([backups.push(save(1)), backups.push(save(2)), backups.push(save(3)), backups.push(save(4)), other.push(save(8))]);
    const text = data.get(key)!;
    expect(isEncryptedSaveText(text)).toBe(true);
    expect(text).not.toContain('汜水關');
    expect(JSON.parse(await decryptSaveText(text))).toEqual([save(4), save(3), save(2)]);
    const nextPage = new AutoSaveBackups<Entry>(key);
    await nextPage.initialize(read);
    expect(nextPage.entries).toEqual(backups.entries);
    expect(JSON.parse(await decryptSaveText(data.get(`${key}@side`)!))).toEqual([save(8)]);
    expect([...data.keys()].sort()).toEqual([key, `${key}@side`]);
  });

  it('单份坏档或错剧本不影响其他备份', async () => {
    data.set(key, await encryptSaveText(JSON.stringify([{}, { ...save(3), story: { script: 'side' } }, save(2)])));
    const backups = new AutoSaveBackups<Entry>(key);
    await backups.initialize(read);
    expect(backups.entries).toEqual([save(2)]);
  });

  it('备份密文损坏时仍可从下次成功写入恢复', async () => {
    data.set(key, 'YJZENC1:bad');
    const backups = new AutoSaveBackups<Entry>(key);
    await backups.initialize(read);
    expect(backups.entries).toEqual([]);
    await backups.push(save(4));
    expect(JSON.parse(await decryptSaveText(data.get(key)!))).toEqual([save(4)]);
  });

  it('备份写入失败保留原历史，不影响当前自动档落盘或下一次滚动', async () => {
    const backups = new AutoSaveBackups<Entry>(key);
    const storage = new EncryptedSaveStorage();
    await storage.initialize([current]);
    await backups.push(save(1));
    const before = data.get(key);
    const fail = vi.spyOn(localStorage, 'setItem').mockImplementation((k, v) => {
      if (k === key) throw new Error('quota');
      data.set(k, v);
    });
    storage.setItem(current, JSON.stringify(save(3)));
    await expect(backups.push(save(2))).resolves.toBe(false);
    await storage.flush();
    expect(JSON.parse(await decryptSaveText(data.get(current)!))).toEqual(save(3));
    expect(data.get(key)).toBe(before);
    expect(backups.entries).toEqual([save(1)]);
    fail.mockRestore();
    await expect(backups.push(save(3))).resolves.toBe(true);
    expect(backups.entries).toEqual([save(3), save(1)]);
  });
});
