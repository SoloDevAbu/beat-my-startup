import { Link, Route, Router, Switch } from 'wouter';
import { AdminPage } from './admin-page.tsx';
import { DashboardPage } from './dashboard-page.tsx';
import { EditPage } from './edit-page.tsx';
import { GamePage } from './game-page.tsx';
import { HomePage } from './home-page.tsx';
import { guardedNav } from './leave-guard.ts';
import { PrivacyPage, TermsPage } from './legal-pages.tsx';
import { ConfirmLoginPage, LoginPage } from './login-page.tsx';
import { PricingPage } from './pricing-page.tsx';
import { PrizePage } from './prize-page.tsx';
import { RemovePage } from './remove-page.tsx';
import { Shell } from './shell.tsx';
import { ThanksPage } from './thanks-page.tsx';
import { CONTENT_ID, usePageChange } from './use-page-change.ts';
import { FeaturedPage, LeaderboardPage } from './weekly-pages.tsx';

function NotFound() {
  return (
    <main className="page">
      <h1>Nothing to fight here</h1>
      <Link href="/">Go home</Link>
    </main>
  );
}

/** Asks before a link throws away what a maker typed. */
export const App = () => (
  <Router aroundNav={guardedNav}>
    <Pages />
  </Router>
);

function Pages() {
  const reloads = usePageChange();
  return (
    <Switch>
      <Route path="/g/:slug">
        {({ slug }) => (
          <div id={CONTENT_ID} tabIndex={-1}>
            <GamePage key={slug} slug={slug} />
          </div>
        )}
      </Route>
      {/* The same page, inside a frame on the maker's own site. The server checks the plan. */}
      <Route path="/embed/:slug">{({ slug }) => <GamePage key={slug} slug={slug} />}</Route>
      <Route>
        <Shell key={reloads}>
          <Switch>
            <Route path="/" component={HomePage} />
            <Route path="/edit/:slug">{({ slug }) => <EditPage key={slug} slug={slug} />}</Route>
            <Route path="/login" component={LoginPage} />
            <Route path="/login/confirm" component={ConfirmLoginPage} />
            <Route path="/dashboard" component={DashboardPage} />
            <Route path="/featured" component={FeaturedPage} />
            <Route path="/leaderboard" component={LeaderboardPage} />
            <Route path="/pricing" component={PricingPage} />
            <Route path="/privacy" component={PrivacyPage} />
            <Route path="/terms" component={TermsPage} />
            <Route path="/prize" component={PrizePage} />
            <Route path="/remove" component={RemovePage} />
            <Route path="/admin" component={AdminPage} />
            <Route path="/thanks" component={ThanksPage} />
            <Route component={NotFound} />
          </Switch>
        </Shell>
      </Route>
    </Switch>
  );
}
