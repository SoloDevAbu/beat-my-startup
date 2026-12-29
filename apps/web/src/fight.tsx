import type { BossConfig, PlayStats } from '@bms/shared';
import type { GameHandle } from '@bms/shared/game';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { type ClipRecording, recordClip } from './clip.ts';
import { CalmSwitch, SoundButton, useFightSettings } from './fight-settings.tsx';
import { ShareButtons } from './share-buttons.tsx';

type Phase =
  | { at: 'loading' }
  | { at: 'ready' }
  | { at: 'fighting' }
  | { at: 'paused' }
  | { at: 'ended'; stats: PlayStats }
  | { at: 'failed' };

/** The clip goes on for a moment, so that it shows how the fight ended. */
const CLIP_TAIL_MS = 1_000;

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;

/** The game with its start, pause and end screens. `children` is shown on the start screen. */
export function Fight({ config, children }: { config: BossConfig; children: ReactNode }) {
  const parent = useRef<HTMLDivElement>(null);
  const game = useRef<GameHandle | null>(null);
  const recording = useRef<ClipRecording | null>(null);
  const [phase, setPhase] = useState<Phase>({ at: 'loading' });
  const settings = useFightSettings();
  const { muted, calm } = settings;
  /** The game loads for a while, and a setting may change until it is there. */
  const latest = useRef(settings);
  latest.current = settings;
  /** The clip of the last fight, once it is ready and only if the browser could make one. */
  const [clip, setClip] = useState<Blob | null>(null);

  const startClip = () => {
    recording.current?.cancel();
    recording.current = recordClip(() => game.current?.captureStream() ?? null);
    setClip(null);
  };
  const finishClip = async () => {
    const mine = recording.current;
    await new Promise((resolve) => setTimeout(resolve, CLIP_TAIL_MS));
    // The player may have started the next fight or left.
    if (!mine || recording.current !== mine) return;
    const video = await mine.finish();
    if (recording.current === mine) setClip(video);
  };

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
          if (event.type === 'started') {
            setPhase({ at: 'fighting' });
            startClip();
          }
          if (event.type === 'ended') {
            void finishClip();
            setPhase({ at: 'ended', stats: event.stats });
          }
          if (event.type === 'failed') {
            recording.current?.cancel();
            setPhase({ at: 'failed' });
          }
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
      recording.current?.cancel();
      recording.current = null;
      game.current?.destroy();
      game.current = null;
    };
  }, [config]);

  useEffect(() => {
    const onHide = () => {
      if (!document.hidden) return;
      game.current?.pause();
      recording.current?.pause();
      setPhase((now) => (now.at === 'fighting' ? { at: 'paused' } : now));
    };
    // A video cannot change its size halfway: the file would break without any error.
    const onResize = () => recording.current?.cancel();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => game.current?.setMuted(muted), [muted]);
  useEffect(() => game.current?.setReducedMotion(calm), [calm]);

  const start = () => game.current?.start(newSeed());
  const resume = () => {
    game.current?.resume();
    recording.current?.resume();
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
            </>
          )}
          {phase.at === 'paused' && (
            <>
              <Title>Paused</Title>
              <button className="button" type="button" onClick={resume}>
                Back to the fight
              </button>
            </>
          )}
          {phase.at === 'ended' && (
            <Result config={config} stats={phase.stats} clip={clip} onAgain={start} />
          )}
          {phase.at === 'failed' && (
            <>
              <Title>The boss tripped</Title>
              <p>The game could not run. Please try again.</p>
              <button className="button" type="button" onClick={() => location.reload()}>
                Try again
              </button>
            </>
          )}
          {phase.at !== 'failed' && <CalmSwitch calm={calm} onChange={settings.setCalm} />}
        </div>
      )}
      <SoundButton muted={muted} fighting={phase.at === 'fighting'} onChange={settings.setMuted} />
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

function Result(props: {
  config: BossConfig;
  stats: PlayStats;
  clip: Blob | null;
  onAgain: () => void;
}) {
  const { config, stats, clip, onAgain } = props;
  const [shownAt] = useState(() => performance.now());
  const won = stats.outcome === 'win';
  const seconds = (stats.durationMs / 1_000).toFixed(1);
  const left = Math.max(1, Math.round((1_000 - stats.bossDamagePermille) / 10));
  return (
    <>
      <Title>{won ? 'You won!' : 'You lost'}</Title>
      <p>“{won ? config.defeatLine : config.victoryLine}”</p>
      <p>
        {won
          ? `${config.bossName} is beaten in ${seconds} seconds.`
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
      <ShareButtons
        text={
          won
            ? `I beat ${config.bossName} in ${seconds} seconds. Can you?`
            : `${config.bossName} beat me with ${left}% health left. Can you do better?`
        }
        clip={clip}
      />
      <Link href="/">Make a boss for your startup</Link>
    </>
  );
}
