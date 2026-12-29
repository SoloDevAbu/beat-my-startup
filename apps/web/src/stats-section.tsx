import type { GameStats } from '@bms/shared';
import { Link } from 'wouter';
import { fetchStats, messageOf } from './api.ts';
import { useLoad } from './use-load.ts';

/** How often a boss was fought. Numbers per day are part of Pro. */
export function StatsSection({ slug }: { slug: string }) {
  const stats = useLoad(`stats-${slug}`, (signal) => fetchStats(slug, signal));
  if (!stats) return null;
  return (
    <section>
      <h2>Numbers</h2>
      {'error' in stats ? (
        <p role="alert">{messageOf(stats.error)}</p>
      ) : (
        <Numbers {...stats.data} />
      )}
    </section>
  );
}

function Numbers({ total, days }: GameStats) {
  if (total.plays === 0 && total.shares === 0) return <p>Nobody has fought this boss yet.</p>;
  return (
    <>
      <table className="numbers">
        <caption>
          {days ? 'The last 30 days with a play or a share, in UTC' : 'All plays and shares'}
        </caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Plays</th>
            <th scope="col">Wins</th>
            <th scope="col">Shares</th>
          </tr>
        </thead>
        <tbody>
          {days?.map((day) => (
            <Row key={day.day} name={day.day} {...day} />
          ))}
          <Row name="Since the start" {...total} />
        </tbody>
      </table>
      {!days && (
        <p>
          <Link href="/pricing">See the numbers per day with Pro</Link>
        </p>
      )}
    </>
  );
}

function Row({ name, plays, wins, shares }: GameStats['total'] & { name: string }) {
  return (
    <tr>
      <th scope="row">{name}</th>
      {Object.entries({ plays, wins, shares }).map(([key, count]) => (
        <td key={key}>{count.toLocaleString()}</td>
      ))}
    </tr>
  );
}
