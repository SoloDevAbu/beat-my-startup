import type { Weekly } from '@bms/shared';
import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { fetchHardest, fetchWeekly, messageOf } from './api.ts';
import { useLoad } from './use-load.ts';

type Boss = Weekly['bosses'][number];

function WeeklyPage(props: {
  title: string;
  wide?: boolean;
  intro: string;
  load: typeof fetchWeekly;
  list: (bosses: Boss[]) => ReactNode;
}) {
  const state = useLoad(props.title, props.load);
  return (
    <main className={props.wide ? 'page wide' : 'page'}>
      <h1>{props.title}</h1>
      <p>{props.intro}</p>
      {!state && <p>Counting the bruises…</p>}
      {state && 'error' in state && <p role="alert">{messageOf(state.error)}</p>}
      {state &&
        'data' in state &&
        (state.data.bosses.length > 0 ? props.list(state.data.bosses) : <p>Nobody is here yet.</p>)}
      <p>
        <Link href="/">Make a boss for your startup</Link>
      </p>
    </main>
  );
}

/** The bosses that people fight the most, with sponsored ones first and labelled. */
export function FeaturedPage() {
  return (
    <WeeklyPage
      title="Bosses of the week"
      wide
      intro="The most fought startup bosses of the last 7 days."
      load={fetchWeekly}
      list={(bosses) => (
        <ul className="posters">
          {bosses.map((boss) => (
            <li key={boss.slug}>
              <Link href={`/g/${boss.slug}`}>
                <img
                  src={`/api/games/${boss.slug}/card.png?v=${boss.revision}${boss.sponsored ? '&sponsored=1' : ''}`}
                  alt=""
                  width="1200"
                  height="630"
                  loading="lazy"
                />
                <strong>{boss.bossName}</strong>
              </Link>
              <p>
                {boss.sponsored && <span className="tag">Sponsored</span>} by {boss.productName}
              </p>
            </li>
          ))}
        </ul>
      )}
    />
  );
}

/** This week's bosses that beat the most players, the hardest first. */
export function LeaderboardPage() {
  return (
    <WeeklyPage
      title="Hardest bosses"
      intro="Who beats the most players this week, and who is the best against them?"
      load={fetchHardest}
      list={(bosses) => (
        <ol className="ranking">
          {bosses.map((boss) => (
            <li key={boss.slug}>
              <Link href={`/g/${boss.slug}`}>{boss.bossName}</Link>{' '}
              {boss.sponsored && <span className="tag">Sponsored</span>}
              <br />
              Beaten in {Math.round((boss.wins / boss.plays) * 100)}% of {boss.plays} fights.
              {boss.champion &&
                ` Best player: ${boss.champion.name}, ${boss.champion.score.toLocaleString('en-US')} points.`}
            </li>
          ))}
        </ol>
      )}
    />
  );
}
