import { Link, Route, Switch } from 'wouter';
import { AdminPage } from './admin-page.tsx';
import { CreateForm } from './create-form.tsx';
import { DashboardPage } from './dashboard-page.tsx';
import { EditPage } from './edit-page.tsx';
import { GamePage } from './game-page.tsx';
import { ConfirmLoginPage, LoginPage } from './login-page.tsx';
import { PricingPage } from './pricing-page.tsx';
import { PrizePage } from './prize-page.tsx';
import { RemovePage } from './remove-page.tsx';
import { ThanksPage } from './thanks-page.tsx';

function Home() {
  return (
    <main className="page">
      <h1>Beat My Startup</h1>
      <p>Paste your website. Get a boss fight about it.</p>
      <CreateForm />
      <p>
        <Link href="/g/demo">Meet the demo boss</Link>
      </p>
      <p>
        <Link href="/dashboard">Your bosses</Link> · <Link href="/pricing">Pricing</Link> ·{' '}
        <Link href="/remove">Remove my site</Link>
      </p>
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
      {/* The same page, inside a frame on the maker's own site. The server checks the plan. */}
      <Route path="/embed/:slug">{({ slug }) => <GamePage key={slug} slug={slug} />}</Route>
      <Route path="/edit/:slug">{({ slug }) => <EditPage key={slug} slug={slug} />}</Route>
      <Route path="/login" component={LoginPage} />
      <Route path="/login/confirm" component={ConfirmLoginPage} />
      <Route path="/remove" component={RemovePage} />
      <Route path="/admin" component={AdminPage} />
      <Route path="/dashboard" component={DashboardPage} />
      <Route path="/pricing" component={PricingPage} />
      <Route path="/prize" component={PrizePage} />
      <Route path="/thanks" component={ThanksPage} />
      <Route component={NotFound} />
    </Switch>
  );
}
