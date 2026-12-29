import { PLANS } from '@bms/core';
import { MERGE_SET_IDS, MERGE_SET_LABELS, type MergeSetId } from '@bms/shared';
import { DEMO_BOSSES, type DemoBoss } from '@bms/shared/demo';
import { demoMerge, demoMergeSlug } from '@bms/shared/demo-merges';
import { type Ref, useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { CreateForm } from './create-form.tsx';
import { SelectField } from './fields.tsx';
import { GamePage } from './game-page.tsx';
import { Portrait } from './portrait.tsx';
import { price } from './price.ts';
import { Token, useLoadedSet } from './tokens.tsx';

const star = DEMO_BOSSES[0] as DemoBoss;

export function HomePage() {
  const [playing, setPlaying] = useState(false);
  const playButton = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const cabinet = useRef<HTMLElement>(null);
  const wasPlaying = useRef(false);

  // The pressed button disappears, so the keyboard focus needs a new place.
  useEffect(() => {
    if (playing) {
      cabinet.current?.scrollIntoView();
      stopButton.current?.focus({ preventScroll: true });
    } else if (wasPlaying.current) playButton.current?.focus();
    wasPlaying.current = playing;
  }, [playing]);

  return (
    // The fight brings its own main part, and a page may have only one.
    <div role={playing ? undefined : 'main'}>
      {playing ? (
        <section className="cabinet" aria-label="Demo fight" ref={cabinet}>
          <div className="cabinet-screen">
            <GamePage slug={star.slug} />
          </div>
          <button
            type="button"
            className="link cabinet-stop"
            ref={stopButton}
            onClick={() => setPlaying(false)}
          >
            Leave the fight
          </button>
        </section>
      ) : (
        <Hero onPlay={() => setPlaying(true)} playButton={playButton} />
      )}
      <Roster />
      <Puzzles />
      <Rounds />
      <Prize />
    </div>
  );
}

/** Laid out like the fight: the boss and its health on top, and you at the bottom. */
function Hero(props: { onPlay: () => void; playButton: Ref<HTMLButtonElement> }) {
  const { config } = star;
  return (
    <section className="hero">
      <div className="hero-hud" aria-hidden="true">
        <span>{config.bossName}</span>
        <span className="health">
          <i />
          <i />
          <i />
        </span>
      </div>
      <div className="hero-boss">
        <Portrait config={config} className="bob" />
        <div>
          <p>“{config.introLine}”</p>
          <button
            type="button"
            className="button mint"
            ref={props.playButton}
            onClick={props.onPlay}
          >
            Fight {config.bossName}
          </button>
        </div>
      </div>
      <div className="hero-you">
        <h1>Turn your startup into a game</h1>
        <p>
          Paste your website. You get a pixel-art boss fight or a merge puzzle, with jokes about the
          problem your product solves. Then dare people to beat it.
        </p>
        <CreateForm />
        <p>Free, and you need no login to start.</p>
      </div>
      <City />
    </section>
  );
}

/** Height and lit windows of each house, from left to right. The middle stays low, behind the text. */
const HOUSES = [
  [22, 5],
  [31, 14],
  [17, 3],
  [26, 9],
  [12, 2],
  [18, 11],
  [8, 0],
  [6, 1],
  [6, 0],
  [9, 4],
  [15, 7],
  [11, 1],
  [28, 13],
  [20, 6],
  [34, 10],
  [24, 12],
] as const;

/** The office arena at night, behind the top of the page. */
function City() {
  return (
    <svg
      className="city"
      viewBox="0 0 160 36"
      preserveAspectRatio="xMidYMax slice"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {HOUSES.map(([height, lit], i) => {
        const x = i * 10;
        const top = 36 - height;
        return (
          <g key={x}>
            <path d={`M${x} ${top}h${i % 3 ? 10 : 9}V36H${x}z`} fill="var(--night)" />
            {Array.from({ length: Math.floor((height - 2) / 4) * 3 }, (_, n) => (
              <path
                key={n}
                d={`M${x + 1 + (n % 3) * 3} ${top + 2 + Math.floor(n / 3) * 4}h1v2h-1z`}
                fill={(n * 7 + lit) % 9 === 0 ? 'var(--yellow)' : 'var(--ink)'}
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function Roster() {
  const [picked, setPicked] = useState(1);
  const boss = DEMO_BOSSES[picked] ?? star;
  const { config } = boss;
  return (
    <section className="band roster">
      <h2>Pick a fight</h2>
      <p>Ten products we made up, and the bosses they deserve.</p>
      <div className="roster-board">
        <fieldset className="roster-grid">
          <legend className="hidden">Choose a boss</legend>
          {DEMO_BOSSES.map(({ slug, config: other }, i) => (
            <label key={slug} style={{ background: other.palette.secondary }}>
              <input
                type="radio"
                name="boss"
                className="hidden"
                checked={i === picked}
                onChange={() => setPicked(i)}
              />
              <span className="hidden">{other.bossName}</span>
              <Portrait config={other} />
            </label>
          ))}
        </fieldset>
        <div className="roster-card">
          <Portrait key={boss.slug} config={config} className="bob" />
          <div aria-live="polite">
            <h3>{config.bossName}</h3>
            <p>{config.bossTitle}</p>
            <p>
              {boss.about} got this boss. It attacks with{' '}
              {config.attacks.map(({ label }) => `“${label}”`).join(', ')}.
            </p>
          </div>
          <Link href={`/g/${boss.slug}`} className="button">
            Fight {config.bossName}
          </Link>
        </div>
      </div>
    </section>
  );
}

/** Every kind of startup has its own seven things, and a puzzle to try them. */
function Puzzles() {
  const [id, setId] = useState<MergeSetId>('music');
  const [isChosen, setIsChosen] = useState(false);
  const state = useLoadedSet(id);
  const set = state && 'data' in state ? state.data : null;
  const config = set && demoMerge(set);
  return (
    <section className="band puzzles">
      <h2>Or start small and merge</h2>
      <p>
        Things fall into a box. Two of a kind become the next better thing, and the seventh wins.
        Each kind of startup has its own story.
      </p>
      <SelectField
        label="What do you make?"
        value={id}
        options={MERGE_SET_IDS}
        labels={MERGE_SET_LABELS}
        onChange={(next) => {
          setId(next);
          setIsChosen(true);
        }}
      />
      <p className="hidden" role="status">
        {isChosen && set && `Showing the puzzle for ${MERGE_SET_LABELS[set.id]}.`}
      </p>
      {/* Safari forgets that it is a list when it has no numbers. */}
      {/* biome-ignore lint/a11y/noRedundantRoles: see above */}
      <ol role="list">
        {state && 'error' in state && <li>The pictures did not load. You can still play.</li>}
        {set &&
          config?.names.map((name, i) => (
            <li key={name}>
              <Token set={set} palette={config.palette} level={i + 1} />
              {name}
            </li>
          ))}
      </ol>
      <p>{config && `“${config.introLine}”`}</p>
      <Link href={`/g/${demoMergeSlug(id)}`} className="button mint">
        Play this puzzle
      </Link>
    </section>
  );
}

function Rounds() {
  return (
    <section className="band rounds">
      <h2>You make it in three rounds</h2>
      <ol>
        <li>
          <h3>Paste</h3>
          <p>
            We read your page and pick the pictures, the place and the jokes that fit it. This takes
            about 20 seconds.
          </p>
        </li>
        <li>
          <h3>Train</h3>
          <p>
            Rewrite the jokes, change the colors, and choose how mean it gets. Sign in when you want
            to publish.
          </p>
        </li>
        <li>
          <h3>Dare</h3>
          <p>
            Share the link. It opens in the browser of a phone and needs no login. A fight takes
            less than a minute, a puzzle about three.
          </p>
        </li>
      </ol>
    </section>
  );
}

function Prize() {
  return (
    <section className="band prize">
      <blockquote>“Beat my startup’s boss and get 30% off.”</blockquote>
      <div>
        <p>
          A code you have to win beats a code in a banner. {PLANS.launch.name} adds a prize code and
          an email list to one game for {price('launch')}, once. {PLANS.pro.name} covers all your
          games for {price('pro')} a month.
        </p>
        <Link href="/pricing" className="button">
          See the plans
        </Link>
      </div>
    </section>
  );
}
