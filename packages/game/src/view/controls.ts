import { DT, FIELD } from '../sim/constants.ts';
import type { Fight, FightInput } from '../sim/types.ts';

const KEY_SPEED = 260;
const TAP_MS = 220;
const TAP_DISTANCE = 12;
/** The ship moves a little further than the thumb, so the whole field is in reach. */
const DRAG_GAIN = 1.25;

/** Page elements that use the keyboard themselves. */
const OWN_KEYS = 'input, textarea, select, button, a, [contenteditable]';

type Action = 'left' | 'right' | 'up' | 'down' | 'dash';

const KEYS: Record<string, Action> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'dash',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
};

interface Point {
  x: number;
  y: number;
}

/**
 * Turns touch, mouse and keyboard into fight input.
 * Touch: drag anywhere to move, tap (or touch with a second finger) to dash.
 * Mouse: the ship follows the pointer, click to dash. Keyboard: arrows or WASD, space to dash.
 */
export class Controls {
  used: 'touch' | 'mouse' | 'keyboard' | null = null;
  /** Off outside a fight and during a pause, so the page keeps its own clicks and keys. */
  private enabled = false;
  private readonly toWorld: (clientX: number, clientY: number) => Point;
  private readonly held = new Set<string>();
  private readonly cleanup = new AbortController();
  /** Where the mouse is, or where the thumb has dragged the ship to. */
  private target: Point | null = null;
  /** Thumb movement since the last step. */
  private dragged: Point = { x: 0, y: 0 };
  private drag: (Point & { id: number; moved: number; at: number }) | null = null;
  private dash = false;

  constructor(canvas: HTMLCanvasElement, toWorld: (clientX: number, clientY: number) => Point) {
    this.toWorld = toWorld;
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

  /** Also forgets old movement. A thumb that is still down keeps working. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.held.clear();
    this.target = null;
    this.dragged = { x: 0, y: 0 };
    this.dash = false;
  }

  /** The input for one step. Call it once for each step. */
  read({ player }: Fight): FightInput {
    const { dash, dragged } = this;
    this.dash = false;
    this.dragged = { x: 0, y: 0 };
    const x = this.isHeld('right') - this.isHeld('left');
    const y = this.isHeld('down') - this.isHeld('up');
    if (x !== 0 || y !== 0) {
      this.target = null;
      const move = (KEY_SPEED * DT) / Math.hypot(x, y);
      return { moveX: x * move, moveY: y * move, dash };
    }
    if (this.used === 'touch') {
      // After a dash the thumb continues from where the ship landed.
      const from = this.target && player.dash === 0 ? this.target : player;
      this.target = clampToField(from.x + dragged.x, from.y + dragged.y);
    }
    if (!this.target) return { moveX: 0, moveY: 0, dash };
    return { moveX: this.target.x - player.x, moveY: this.target.y - player.y, dash };
  }

  private isHeld(action: Action): 0 | 1 {
    for (const code of this.held) if (KEYS[code] === action) return 1;
    return 0;
  }

  private readonly onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') {
      this.used = 'mouse';
      this.dash = true;
      return;
    }
    if (this.used !== 'touch') this.target = null;
    this.used = 'touch';
    if (this.drag) {
      this.dash = true;
      return;
    }
    const { x, y } = this.toWorld(e.clientX, e.clientY);
    this.drag = { id: e.pointerId, x, y, moved: 0, at: e.timeStamp };
  };

  private readonly onMove = (e: PointerEvent) => {
    const { x, y } = this.toWorld(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') {
      if (!this.enabled) return;
      this.used = 'mouse';
      this.target = clampToField(x, y);
      return;
    }
    const { drag } = this;
    if (drag?.id !== e.pointerId) return;
    if (!this.enabled) {
      Object.assign(drag, { x, y });
      return;
    }
    const dx = x - drag.x;
    const dy = y - drag.y;
    drag.x = x;
    drag.y = y;
    drag.moved += Math.hypot(dx, dy);
    this.dragged.x += dx * DRAG_GAIN;
    this.dragged.y += dy * DRAG_GAIN;
  };

  private readonly onUp = (e: PointerEvent) => {
    const { drag } = this;
    if (drag?.id !== e.pointerId) return;
    this.drag = null;
    const tapped = e.timeStamp - drag.at < TAP_MS && drag.moved < TAP_DISTANCE;
    if (this.enabled && tapped && e.type === 'pointerup') this.dash = true;
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const action = KEYS[e.code];
    if (!this.enabled || !action || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest(OWN_KEYS)) return;
    e.preventDefault();
    this.used = 'keyboard';
    if (action === 'dash' && !e.repeat) this.dash = true;
    this.held.add(e.code);
  };
}

function clampToField(x: number, y: number): Point {
  return {
    x: Math.min(FIELD.right, Math.max(FIELD.left, x)),
    y: Math.min(FIELD.bottom, Math.max(FIELD.top, y)),
  };
}
