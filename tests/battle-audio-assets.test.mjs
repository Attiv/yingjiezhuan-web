import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CONTACT_KINDS } from '../src/contact-sound';

it('四个可离线播放的单声道 WAV 保持短瞬态、无削顶、头尾平滑', () => {
  const lengths = new Set();
  for (const kind of CONTACT_KINDS) {
    const wav = readFileSync(new URL(`../public/assets/sfx/contact/${kind}.wav`, import.meta.url));
    expect(wav.toString('ascii',0,4)).toBe('RIFF');
    expect(wav.toString('ascii',8,12)).toBe('WAVE');
    expect(wav.readUInt16LE(20)).toBe(1); // PCM
    expect(wav.readUInt16LE(22)).toBe(1); // 单声道
    const rate = wav.readUInt32LE(24);
    expect(rate).toBe(22050);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.toString('ascii',36,40)).toBe('data');
    const pcm = Array.from({length:(wav.length - 44) / 2}, (_,i) => wav.readInt16LE(44 + i * 2) / 32768);
    lengths.add(pcm.length);
    expect(pcm.length / rate).toBeGreaterThan(.10);
    expect(pcm.length / rate).toBeLessThan(.19);
    expect(Math.abs(pcm[0]) + Math.abs(pcm.at(-1))).toBe(0);
    expect(Math.max(...pcm.map(Math.abs))).toBeGreaterThan(.50);
    expect(Math.max(...pcm.map(Math.abs))).toBeLessThan(.75);
    const power = (startMs,endMs) => {
      const region = pcm.slice(Math.floor(rate * startMs / 1000), Math.floor(rate * endMs / 1000));
      return region.reduce((sum,s)=>sum + s*s,0) / region.length;
    };
    expect(power(0,45)).toBeGreaterThan(power(80,105) * 20);
  }
  expect(lengths.size).toBe(4);
});
