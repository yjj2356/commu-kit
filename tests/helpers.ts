import { expect } from 'vitest';
import { createDemoAdapter, MemoryStorage, type DemoBackend } from '../src/api/demoAdapter';
import { CommuError, type ErrorCode } from '../src/api/errors';
import { DEMO_PASSWORD } from '../src/data/seed';

export interface Harness {
  api: DemoBackend;
  clock: { now: Date };
  storage: MemoryStorage;
  as(username: string, password?: string): Promise<void>;
  advance(minutes: number): void;
}

export function setup(seed: 'blueHour' | 'empty' = 'blueHour', start = new Date('2026-12-22T09:58:00.000Z')): Harness {
  const clock = { now: new Date(start) };
  const storage = new MemoryStorage();
  const api = createDemoAdapter({ storage, now: () => new Date(clock.now), seed, fetcher: undefined });
  return {
    api,
    clock,
    storage,
    async as(username, password = DEMO_PASSWORD) {
      await api.logout();
      await api.login(username, password);
    },
    advance(minutes) {
      clock.now = new Date(clock.now.getTime() + minutes * 60_000);
    },
  };
}

export async function expectCode(p: Promise<unknown>, code: ErrorCode): Promise<void> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(CommuError);
    expect((e as CommuError).code).toBe(code);
    return;
  }
  throw new Error(`expected CommuError ${code}, but resolved`);
}
