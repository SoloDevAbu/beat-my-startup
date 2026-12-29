import { DT, WORLD } from '../sim/constants.ts';
import type { MergeInput } from './sim.ts';

const KEY_SPEED = 330;
/** Page elements that use the keyboard themselves. */
const OWN_KEYS = 'input, textarea, select, button, a, [contenteditable]';
const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const DROP = ['Space', 'ArrowDown', 'KeyS', 'Enter'];

/**
 * Touch: put the thumb anywhere, slide to aim and let go to drop. Mouse: move and click. Keyboard:
 * arrows or A and D to aim, space or down to drop.
 */
export class MergeControls {
  /** Off outside a game and during a pause, so the page keeps its own clicks and keys. */
  private enabled = false;
  private readonly toWorldX: (clientX: number) => number;
  private readonly held = new Set<string>();
  private readonly cleanup = new AbortController();
  private aim: number | null = null;
  /** A drop that waits for the hand. Without `x`, the hand decides in the next step. */
  private queued: { x: number | null } | null = null;
  private finger: number | null = null;

  constructor(canvas: HTMLCanvasElement, toWorldX: (clientX: number) => number) {
    this.toWorldX = toWorldX;
    const { signal } = this.cleanup;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onDown, { signal });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    window.addEventListener('pointermove', this.onMove, { signal });
    window.addEventListener('pointerup', this.onUp, { signal });
    window.addEventListener('pointercancel', this.onUp, { signal });
    window.addEventListener('keydown', this.onKeyDown, { signal });
    window.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    window.addEventListener('blur', () => this.held.clear(), { signal });
  }

  destroy(): void {
    this.cleanup.abort();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.held.clear();
    this.aim = null;
    this.queued = null;
    this.finger = null;
  }

  /** The input for one step. A drop waits until the hand is `ready`, so quick taps are not lost. */
  read(handX: number, ready: boolean): MergeInput {
    const way = this.isHeld(RIGHT) - this.isHeld(LEFT);
    if (way !== 0) {
      const from = this.aim ?? handX;
      this.aim = Math.min(WORLD.width, Math.max(0, from + way * KEY_SPEED * DT));
    }
    const { aim, queued } = this;
    // With keys, the next step goes on from where the box stopped the hand.
    if (way !== 0) this.aim = null;
    if (!queued) return { aim, drop: false };
    // It falls where the player let go, also when they already aim the next one.
    queued.x ??= aim ?? handX;
    if (!ready) return { aim, drop: false };
    this.queued = null;
    return { aim: queued.x, drop: true };
  }

  private isHeld(codes: readonly string[]): 0 | 1 {
    return codes.some((code) => this.held.has(code)) ? 1 : 0;
  }

  private readonly onDown = (e: PointerEvent) => {
    if (!this.enabled || this.finger !== null || e.button !== 0) return;
    this.finger = e.pointerId;
    this.aim = this.toWorldX(e.clientX);
  };

  private readonly onMove = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse' || e.pointerId === this.finger)
      this.aim = this.toWorldX(e.clientX);
  };

  private readonly onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.finger) return;
    this.finger = null;
    if (!this.enabled || e.type !== 'pointerup') return;
    this.aim = this.toWorldX(e.clientX);
    this.queued = { x: this.aim };
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const known = [LEFT, RIGHT, DROP].some((codes) => codes.includes(e.code));
    if (!this.enabled || !known || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest(OWN_KEYS)) return;
    e.preventDefault();
    if (!DROP.includes(e.code)) this.held.add(e.code);
    else if (!e.repeat) this.queued = { x: null };
  };
}
