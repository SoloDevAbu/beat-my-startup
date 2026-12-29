import type { BossConfig, PlayStats } from '@bms/shared';
import type { GameHandle } from '@bms/shared/game';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { CalmSwitch, SoundButton, useFightSettings } from './fight-settings.tsx';

type Phase =
  | { at: 'loading' }
  | { at: 'ready' }
  | { at: 'fighting' }
  | { at: 'paused' }
  | { at: 'ended'; stats: PlayStats }
  | { at: 'failed' };

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;

/** The game with its start, pause and end screens. `children` is shown on the start screen. */
export function Fight({ config, children }: { config: BossConfig; children: ReactNode }) {
  const parent = useRef<HTMLDivElement>(null);
  const game = useRef<GameHandle | null>(null);
  const [phase, setPhase] = useState<Phase>({ at: 'loading' });
  const settings = useFightSettings();
  const { muted, calm } = settings;
  /** The game loads for a while, and a setting may change until it is there. */
  const latest = useRef(settings);
  latest.current = settings;

  useEffect(() => {
    let left = false;
    const mount = async () => {
      if (!parent.current) return;
      const { mountGame } = await import('@bms/game');
      if (left || !parent.current) return;
      const handle = await mountGame({
        parent: parent.current,
        config,
        onEvent: (event) => {
          if (left) return;
          if (event.type === 'started') setPhase({ at: 'fighting' });
          if (event.type === 'ended') setPhase({ at: 'ended', stats: event.stats });
          if (event.type === 'failed') setPhase({ at: 'failed' });
        },
      });
      if (left) return handle.destroy();
      game.current = handle;
      handle.setMuted(latest.current.muted);
      handle.setReducedMotion(latest.current.calm);
      setPhase({ at: 'ready' });
    };
    setPhase({ at: 'loading' });
    mount().catch(() => {
      if (!left) setPhase({ at: 'failed' });
    });
    return () => {
      left = true;
      game.current?.destroy();
      game.current = null;
    };
  }, [config]);

  useEffect(() => {
    const onHide = () => {
      if (!document.hidden) return;
      game.current?.pause();
      setPhase((now) => (now.at === 'fighting' ? { at: 'paused' } : now));
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  useEffect(() => game.current?.setMuted(muted), [muted]);
  useEffect(() => game.current?.setReducedMotion(calm), [calm]);

  const start = () => game.current?.start(newSeed());
  const resume = () => {
    game.current?.resume();
    setPhase({ at: 'fighting' });
  };

  return (
    <main className="stage">
      <div className="stage-game" ref={parent} />
      {phase.at !== 'fighting' && (
        <div className="stage-screen">
          {(phase.at === 'loading' || phase.at === 'ready') && (
            <>
              {children}
              <button
                className="button"
                type="button"
                disabled={phase.at === 'loading'}
                onClick={start}
              >
                {phase.at === 'loading' ? 'Waking the boss…' : 'Fight!'}
              </button>
              <CalmSwitch calm={calm} onChange={settings.setCalm} />
            </>
          )}
          {phase.at === 'paused' && (
            <>
              <Title>Paused</Title>
              <button className="button" type="button" onClick={resume}>
                Back to the fight
              </button>
              <CalmSwitch calm={calm} onChange={settings.setCalm} />
            </>
          )}
          {phase.at === 'ended' && <Result config={config} stats={phase.stats} onAgain={start} />}
          {phase.at === 'failed' && (
            <>
              <Title>The boss tripped</Title>
              <p>The game could not run. Please try again.</p>
              <button className="button" type="button" onClick={() => location.reload()}>
                Try again
              </button>
            </>
          )}
        </div>
      )}
      <SoundButton muted={muted} onChange={settings.setMuted} />
    </main>
  );
}

/** Takes the focus, because the button that had it is gone and a screen reader must hear the news. */
function Title({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  );
}

/** Someone who is still tapping to dash must not skip the result by accident. */
const IGNORE_TAPS_MS = 400;

function Result(props: { config: BossConfig; stats: PlayStats; onAgain: () => void }) {
  const { config, stats, onAgain } = props;
  const [shownAt] = useState(() => performance.now());
  const won = stats.outcome === 'win';
  const left = Math.max(1, Math.round((1_000 - stats.bossDamagePermille) / 10));
  return (
    <>
      <Title>{won ? 'You won!' : 'You lost'}</Title>
      <p>“{won ? config.defeatLine : config.victoryLine}”</p>
      <p>
        {won
          ? `${config.bossName} is beaten in ${(stats.durationMs / 1_000).toFixed(1)} seconds.`
          : `${config.bossName} had ${left}% health left.`}
      </p>
      <button
        className="button"
        type="button"
        onClick={() => {
          if (performance.now() - shownAt > IGNORE_TAPS_MS) onAgain();
        }}
      >
        {won ? 'Play again' : 'One more try'}
      </button>
    </>
  );
}
