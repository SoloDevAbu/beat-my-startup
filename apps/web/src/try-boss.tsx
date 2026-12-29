import { type GameConfig, gameWords, isMerge, type MyGame, type PublicGame } from '@bms/shared';
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Fight } from './fight.tsx';
import { Portrait } from './portrait.tsx';
import { Tokens } from './tokens.tsx';

export interface TryBossHandle {
  start: () => void;
}

interface TryBossProps {
  ref: Ref<TryBossHandle>;
  game: MyGame;
  /** With changes that are not saved yet. */
  config: GameConfig;
  /** Says what is wrong with the game, and returns false, when it cannot be played. */
  isReady: () => boolean;
}

/** The game as it is now, and a try that nobody else sees. */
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

  const words = gameWords(trying?.config ?? config);
  const merge = isMerge(config);
  if (trying) {
    return (
      <section className="cabinet" aria-label={merge ? 'Test game' : 'Test fight'} ref={box}>
        <div className="cabinet-screen">
          <Fight game={trying} practice>
            <h2>{words.name}</h2>
            <p>{words.subtitle}</p>
            <p>Only you can see this {merge ? 'game' : 'fight'}.</p>
          </Fight>
        </div>
        <button
          type="button"
          className="link cabinet-stop"
          ref={stopButton}
          onClick={() => setTrying(null)}
        >
          {merge ? 'Back to the setup' : 'Back to training'}
        </button>
      </section>
    );
  }
  return (
    <section className="boss-preview" aria-label={merge ? 'Your game now' : 'Your boss now'}>
      {isMerge(config) ? (
        <Tokens set={config.set} palette={config.palette} />
      ) : (
        <Portrait config={config} className="bob" />
      )}
      <div>
        <h2>{words.name}</h2>
        <p>“{config.introLine}”</p>
        <button type="button" className="button mint" ref={tryButton} onClick={start}>
          {merge ? 'Try the game' : 'Try the fight'}
        </button>
      </div>
    </section>
  );
}
