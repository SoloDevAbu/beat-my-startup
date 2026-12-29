import { Link, Route, Switch } from 'wouter';
import { GamePage } from './game-page.tsx';

function Home() {
  return (
    <main className="page">
      <h1>Beat My Startup</h1>
      <p>Paste your website. Get a boss fight about it.</p>
      <Link className="button" href="/g/demo">
        Meet the demo boss
      </Link>
    </main>
  );
}

function NotFound() {
  return (
    <main className="page">
      <h1>Nothing to fight here</h1>
      <Link href="/">Go home</Link>
    </main>
  );
}

export function App() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/g/:slug">{({ slug }) => <GamePage key={slug} slug={slug} />}</Route>
      <Route component={NotFound} />
    </Switch>
  );
}
