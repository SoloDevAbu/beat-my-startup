import type { BossConfig, MyGame, PublicGame } from '@bms/shared';
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Fight } from './fight.tsx';
import { Portrait } from './portrait.tsx';

export interface TryBossHandle {
  start: () => void;
}

interface TryBossProps {
  ref: Ref<TryBossHandle>;
  game: MyGame;
  /** With changes that are not saved yet. */
  config: BossConfig;
  /** Says what is wrong with the boss, and returns false, when it cannot fight. */
  isReady: () => boolean;
}

/** The boss as it is now, and a fight against it that nobody else sees. */
export function TryBoss({ ref, game, config, isReady }: TryBossProps) {
  /** Made once per try, because the fight starts over with every new object. */
  const [trying, setTrying] = useState<PublicGame | null>(null);
  const box = useRef<HTMLElement>(null);
  const tryButton = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const wasTrying = useRef(false);

  const start = () => {
    if (!isReady()) return;
    setTrying({
      slug: game.slug,
      revision: game.revision,
      config,
      siteUrl: game.siteUrl,
      official: game.official,
      sponsored: false,
      showBranding: false,
      hasPrize: false,
      prizeLabel: null,
      collectsEmail: false,
    });
  };
  useImperativeHandle(ref, () => ({ start }));

  // The pressed button disappears, so the keyboard focus needs a new place.
  useEffect(() => {
    if (trying) {
      box.current?.scrollIntoView();
      stopButton.current?.focus({ preventScroll: true });
    } else if (wasTrying.current) tryButton.current?.focus();
    wasTrying.current = trying !== null;
  }, [trying]);

  if (trying) {
    return (
      <section className="cabinet" aria-label="Test fight" ref={box}>
        <div className="cabinet-screen">
          <Fight game={trying} practice>
            <h2>{trying.config.bossName}</h2>
            <p>{trying.config.bossTitle}</p>
            <p>Only you can see this fight.</p>
          </Fight>
        </div>
        <button
          type="button"
          className="link cabinet-stop"
          ref={stopButton}
          onClick={() => setTrying(null)}
        >
          Back to training
        </button>
      </section>
    );
  }
  return (
    <section className="boss-preview" aria-label="Your boss now">
      <Portrait config={config} className="bob" />
      <div>
        <h2>{config.bossName}</h2>
        <p>“{config.introLine}”</p>
        <button type="button" className="button mint" ref={tryButton} onClick={start}>
          Try the fight
        </button>
      </div>
    </section>
  );
}
