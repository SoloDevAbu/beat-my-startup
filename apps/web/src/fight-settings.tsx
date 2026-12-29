import { useEffect, useState } from 'react';

/** Remembers a choice in this browser. An embedded game has no storage, so it starts fresh. */
function useSaved(key: string, initial: () => boolean) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? initial() : saved === 'yes';
    } catch {
      return initial();
    }
  });
  const save = (next: boolean) => {
    setValue(next);
    try {
      localStorage.setItem(key, next ? 'yes' : 'no');
    } catch {
      // The choice still counts until the page closes.
    }
  };
  return [value, save] as const;
}

export function useFightSettings() {
  const [muted, setMuted] = useSaved('muted', () => false);
  const [calm, setCalm] = useSaved(
    'calm',
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  return { muted, setMuted, calm, setCalm };
}

const SPEAKER = 'M1 5h3l4-3v12l-4-3H1z';

/** Stays on the screen during the fight. The M key does the same. */
export function SoundButton(props: { muted: boolean; onChange: (muted: boolean) => void }) {
  const { muted, onChange } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      onChange(!muted);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [muted, onChange]);
  return (
    <button
      className="stage-sound"
      type="button"
      aria-label="Mute"
      aria-pressed={muted}
      onClick={(e) => {
        onChange(!muted);
        // A button that keeps the focus would take the space key from the fight.
        e.currentTarget.blur();
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
        <path d={SPEAKER} />
        {muted ? (
          <path d="M10 5h1v1h1v1h1V6h1V5h1v1h-1v1h-1v2h1v1h1v1h-1v-1h-1V9h-1v1h-1v1h-1v-1h1V9h1V7h-1V6h-1z" />
        ) : (
          <path d="M10 6h1v4h-1zM12 4h1v8h-1zM14 2h1v12h-1z" />
        )}
      </svg>
    </button>
  );
}

export function CalmSwitch(props: { calm: boolean; onChange: (calm: boolean) => void }) {
  return (
    <label className="stage-calm">
      <input
        type="checkbox"
        checked={props.calm}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      Less shaking and flashing
    </label>
  );
}
