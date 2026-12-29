import { LIMITS } from '@bms/core';
import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { Contact } from './contact.tsx';

/** A lawyer has not read these texts. docs/DEPLOY.md says what the owner must fill in and check. */
function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="page legal">
      <h1>{title}</h1>
      <p className="tag">Draft of 29 December 2026</p>
      {children}
    </main>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage title="Privacy">
      <p>
        We save what the game needs and nothing for advertising. We do not sell personal data, and
        we use no tracking cookies. Questions and requests go to <Contact />.
      </p>

      <h2>When you play</h2>
      <p>
        You need no account. Each time you play, we save the result: win or loss, score, time and
        when it happened. We keep it until the game you played is deleted from our site. If you
        enter a name for the leaderboard, everyone can see it, so do not use one that you want to
        keep private.
      </p>
      <p>
        To stop abuse we count requests per network address, and some per email address. We save
        those counters under a scrambled form of the address, not the address itself, and delete
        them within a day after their time limit is over.
      </p>

      <p>
        Your browser remembers the name you entered and your choices for sound and motion. We use
        cookies only to know which drafts are yours and to keep you signed in.
      </p>

      <h2>When you win a prize</h2>
      <p>
        We ask for your email address to send you a link, so that each address gets one prize. If
        you never open the link, we delete the address within two days. If you do, we keep it with
        the prize you won until you delete it, or until the maker deletes the game.
      </p>
      <p>
        After you open your prize, we ask if the maker may send you news. The maker gets your
        address only if you say yes. Your prize does not depend on the answer. From then on the
        maker is responsible for their copy of it. The page you reach from our email with your prize
        lets you stop the news and delete your data. Deleting it with us cannot remove it from a
        list that a maker already downloaded, so ask the maker for that.
      </p>

      <h2>When you make a game</h2>
      <p>
        We open the web page you enter and read its public text and colors. We send the text to an
        AI service, Claude by Anthropic, which writes the game. We save the address of the page, the
        game and what you change. A cookie remembers for 30 days which drafts are yours before you
        sign in. Without an account, a draft is deleted when you do not change it for 30 days.
      </p>
      <p>
        If you sign in, we save your email address. If you use Google, we also save your name, the
        address of your picture and the keys that Google gives us for the sign-in. To protect your
        account we also keep your network address and browser type with each sign-in, until you sign
        out or it expires. You can delete your account and your games on{' '}
        <Link href="/dashboard">your dashboard</Link>, after you cancel a plan that still renews. If
        we took a game down, we keep it without your name on it, so that it cannot simply come back.
      </p>

      <h2>When you pay</h2>
      <p>
        Dodo Payments sells our plans and handles your card. We never see your card number. We keep
        a record of payments, refunds and plan dates, also after you delete your account, because
        the law asks businesses to keep them.
      </p>

      <h2>Who works for us</h2>
      <ul>
        <li>Cloudflare runs the site and stores its data.</li>
        <li>Anthropic writes game texts from public web pages.</li>
        <li>Resend sends our emails.</li>
        <li>Dodo Payments handles payments.</li>
        <li>Google, only if you sign in with it.</li>
      </ul>
      <p>
        These services may handle data outside your country. We keep safety copies of the database
        for up to 30 days, so deleted data can stay in a copy for that long.
      </p>

      <h2>Your rights</h2>
      <p>
        Depending on where you live, you can ask for a copy of your data, correct it, delete it, or
        object to how we use it. You can also complain to your data protection authority. Write to{' '}
        <Contact /> from the address it is about.
      </p>

      <h2>Your website is here and you did not ask for it</h2>
      <p>
        Anyone can make a game about a public website. Until its owner proves the site is theirs,
        the game is marked “Unofficial” and search engines are told not to list it. You can{' '}
        <Link href="/remove">ask us to remove it</Link>. We delete your request, with your email
        address, when we have dealt with it.
      </p>
    </LegalPage>
  );
}

export function TermsPage() {
  return (
    <LegalPage title="Terms">
      <p>
        These are the rules for using Beat My Startup. By making, publishing or buying something
        here you agree to them. If you do not, please do not use the site.
      </p>

      <h2>Making a game</h2>
      <ul>
        <li>
          Tease the product’s problem, not people. No hate, no sexual content, no threats, no
          politics, and nothing that breaks the law.
        </li>
        <li>Do not pretend to be another company, or claim a website that is not yours.</li>
        <li>
          You keep your brand, your texts and your prize code. You let us show them as part of the
          game and its previews for as long as the game exists.
        </li>
        <li>
          An AI writes the first version, and it can get things wrong. Read your game before you
          publish it. You are responsible for what you publish.
        </li>
        <li>We may hide a game or close an account that breaks these rules.</li>
      </ul>

      <h2>Games about someone else’s website</h2>
      <p>
        Games marked “Unofficial” are jokes by visitors. The owner of the website did not make or
        approve them. Owners can <Link href="/remove">ask us to remove one</Link> at any time.
      </p>

      <h2>Prizes</h2>
      <p>
        The maker of a game offers its prize and must honor it. They decide how long a code works
        and what it is worth, and they follow the rules for promotions where they and their players
        live. We only deliver the code. If one does not work, ask the maker.
      </p>
      <p>
        Makers may send news only to players who said yes, and must stop as soon as a player asks.
      </p>

      <h2>Playing</h2>
      <p>
        Please play fair and do not attack the site. We check scores, but we cannot catch
        everything, so we may remove a score that does not look real.
      </p>

      <h2>Paid plans</h2>
      <p>
        Prices are on the <Link href="/pricing">pricing page</Link>. Dodo Payments is the seller,
        and its terms apply to the payment. Launch is paid once and belongs to one game. Pro renews
        every month until you cancel, and a canceled plan works until its last paid day. If a
        payment fails, Pro stays on for {LIMITS.proGraceDays} more days. When Pro ends, your
        published games stay online with our branding and without the paid features. For a refund,
        write to <Contact />.
      </p>

      <h2>No promises</h2>
      <p>
        We work to keep the site running, but we offer it as it is. It can be down, change or end.
        As far as the law allows, we are not responsible for lost sales, lost data or other indirect
        damage, and our total responsibility is limited to what you paid us in the last twelve
        months. Nothing here limits rights that the law does not let us limit.
      </p>

      <h2>Changes and law</h2>
      <p>
        If we change these terms in a way that matters, we tell account holders by email first.
        These terms follow the law of <strong>[country to fill in]</strong>. The site is run by{' '}
        <strong>[name and address to fill in]</strong>. You can reach us at <Contact />.
      </p>
    </LegalPage>
  );
}
