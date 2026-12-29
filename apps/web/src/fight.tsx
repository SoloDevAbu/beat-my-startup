import type { PlayReceipt, PlayStats, PublicGame } from '@bms/shared';
import type { GameHandle } from '@bms/shared/game';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type ClipRecording, recordClip } from './clip.ts';
import { FightResult } from './fight-result.tsx';
import { CalmSwitch, SoundButton, useFightSettings } from './fight-settings.tsx';
import { PlaySaver } from './play-saver.ts';
import { Title } from './title.tsx';

type Phase =
  | { at: 'loading' }
  | { at: 'ready' }
  | { at: 'fighting' }
  | { at: 'paused' }
  | { at: 'ended'; stats: PlayStats }
  | { at: 'failed' };

/** The clip goes on for a moment, so that it shows how the fight ended. */
const CLIP_TAIL_MS = 1_000;

/** A slow answer from the server must not keep a player from the fight. */
const MAX_WAIT_MS = 3_000;

interface FightProps {
  game: PublicGame;
  /** Shown on the start screen. */
  children: ReactNode;
  /** A maker tries a draft: nothing is saved or shared. Stands inside another page. */
  practice?: boolean;
}

/** The game with its start, pause and end screens. */
export function Fight({ game: shown, children, practice = false }: FightProps) {
  const { config } = shown;
  const saver = useRef<PlaySaver | null>(null);
  /** Undefined while the last result is being saved, null when that failed. */
  const [receipt, setReceipt] = useState<PlayReceipt | null>();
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
    if (practice) return;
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

  const fights = useRef(0);
  /** True from the tap until the fight begins, which takes a moment while sound comes on. */
  const starting = useRef(false);
  const saveResult = async (stats: PlayStats) => {
    const fight = fights.current;
    setReceipt(undefined);
    const saved = (await saver.current?.finish(stats)) ?? null;
    // The player may already be in the next fight.
    if (fights.current === fight) setReceipt(saved);
  };

  useEffect(() => {
    let left = false;
    starting.current = false;
    saver.current = new PlaySaver(practice ? null : shown);
    const session = Promise.race([
      saver.current.prepare(),
      new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS)),
    ]);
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
            starting.current = false;
            setPhase({ at: 'fighting' });
            startClip();
          }
          if (event.type === 'ended') {
            void finishClip();
            void saveResult(event.stats);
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
      await session;
      if (!left) setPhase({ at: 'ready' });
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
  }, [shown, practice]);

  useEffect(() => {
    const onHide = () => {
      if (!document.hidden) {
        if (starting.current) game.current?.resume();
        return saver.current?.refresh();
      }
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

  const start = () => {
    if (!saver.current || !game.current || starting.current) return;
    if (saver.current.outdated) return location.reload();
    starting.current = true;
    fights.current += 1;
    game.current.start(saver.current.begin());
  };
  const resume = () => {
    game.current?.resume();
    recording.current?.resume();
    setPhase({ at: 'fighting' });
  };

  // A page may have only one main part.
  const Stage = practice ? 'section' : 'main';
  return (
    <Stage className="stage">
      <div className="stage-game" ref={parent} />
      {phase.at !== 'fighting' && (
        <div className={phase.at === 'ended' ? 'stage-screen result' : 'stage-screen'}>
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
          {phase.at === 'ended' && practice && (
            <>
              <Title>{phase.stats.outcome === 'win' ? 'You won!' : 'You lost'}</Title>
              <p>“{phase.stats.outcome === 'win' ? config.defeatLine : config.victoryLine}”</p>
              <button className="button" type="button" onClick={start}>
                Fight again
              </button>
            </>
          )}
          {phase.at === 'ended' && !practice && (
            <FightResult
              game={shown}
              stats={phase.stats}
              receipt={receipt}
              clip={clip}
              onAgain={start}
            />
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
    </Stage>
  );
}
