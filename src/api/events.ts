import type { CommuEvent } from '../types';

export type Listener = (event: CommuEvent) => void;

/** 데모 어댑터의 실시간 대체: 같은 탭 안의 이벤트 버스 (+ 다른 탭은 storage 이벤트로) */
export class EventBus {
  private listeners = new Set<Listener>();

  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: CommuEvent): void {
    for (const l of [...this.listeners]) {
      try {
        l(event);
      } catch (e) {
        console.error('[commu] event listener failed', e);
      }
    }
  }

  get size(): number {
    return this.listeners.size;
  }
}
