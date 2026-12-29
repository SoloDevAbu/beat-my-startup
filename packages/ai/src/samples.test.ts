import { readFile } from 'node:fs/promises';
import { SKILLS, simulate } from '@bms/game/testing';
import { type BossConfig, bossConfigSchema } from '@bms/shared';
import { DEMO_BOSSES } from '@bms/shared/demo';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { toBossConfig } from './boss/config.ts';
import { draftTexts } from './boss/draft.ts';
import { generateDraft } from './boss/generate.ts';
import { isSafeText } from './boss/safe-text.ts';
import { FakeAiProvider } from './fake.ts';
import { createSampleAi, SAMPLE_ANSWERS } from './samples.ts';
import { readSite, type SiteFacts } from './site/facts.ts';
import { createSiteReader } from './site/read.ts';
import { parseSiteUrl } from './site/url.ts';
import { MemoryLedger } from './testing.ts';

const HOSTS = Object.keys(SAMPLE_ANSWERS);
const file = (name: string) => readFile(new URL(`../fixtures/sites/${name}`, import.meta.url));

/** Serves the saved pages instead of the internet. */
const savedPages = async (input: string | URL | Request) => {
  const { hostname, pathname } = new URL(String(input));
  const isPage = pathname === '/';
  const body = await file(`${hostname}.${isPage ? 'html' : 'css'}`);
  return new Response(body, { headers: { 'content-type': isPage ? 'text/html' : 'text/css' } });
};

const facts: SiteFacts[] = [];
beforeAll(async () => {
  for (const host of HOSTS) {
    const read = createSiteReader({
      fetch: savedPages,
      resolveHost: async () => ['93.184.215.14'],
    });
    facts.push(await readSite(parseSiteUrl(host), read));
  }
});

const makeAll = async (ai = createSampleAi()) => {
  const bosses: BossConfig[] = [];
  const sources = new Set<string>();
  for (const site of facts) {
    const { draft, source } = await generateDraft(site, {
      ai,
      ledger: new MemoryLedger(1_000_000),
    });
    bosses.push(toBossConfig(draft, site));
    sources.add(source);
  }
  return { bosses, sources: [...sources] };
};

/** How many of the four parts that change the fight's look and feel are different. */
function differences(a: BossConfig, b: BossConfig) {
  const attacks = (boss: BossConfig) =>
    boss.attacks
      .map(({ id }) => id)
      .sort()
      .join();
  return [
    a.body !== b.body,
    a.arena !== b.arena,
    a.prop !== b.prop,
    attacks(a) !== attacks(b),
  ].filter(Boolean).length;
}

describe('the ten saved sites', () => {
  it('are read correctly', () => {
    expect(facts).toHaveLength(10);
    expect(facts.map(({ productName, palette }) => [productName, palette.primary])).toEqual([
      ['Taskly', '#e4572e'],
      ['Letterbird', '#1d84f5'],
      ['CoinPilot', '#0b6e4f'],
      ['Shiplog', '#b6f22e'],
      ['Nachtwächter', '#183a5e'],
      ['CozyCart', '#d6336c'],
      // An empty page that needs JavaScript, so its color is made from its address.
      ['Hushdesk', expect.stringMatching(/^#[0-9a-f]{6}$/)],
      ['LingoLoop', '#ff9f1c'],
      ['TableNest', '#5f0f40'],
      ['Pulseboard', '#8c28bd'],
    ]);
  });

  it('become exactly the demo bosses, brand colors included', async () => {
    const { bosses } = await makeAll();
    // The name comes from the page. The demo bosses have their own, because real products use these.
    const demos = DEMO_BOSSES.map(({ config }, i) => ({
      ...config,
      productName: facts[i]?.productName,
    }));
    expect(bosses).toEqual(demos);
  });

  it.each([
    ['with AI answers', 'ai', () => makeAll()],
    ['with pre-written content only', 'fallback', () => makeAll(new FakeAiProvider('not json'))],
  ])('become valid and clearly different bosses %s', async (_name, source, make) => {
    const { bosses, sources } = await make();
    expect(sources).toEqual([source]);
    expect(new Set(bosses.map((boss) => boss.bossName)).size).toBe(10);
    expect(new Set(bosses.map((boss) => boss.palette.primary)).size).toBe(10);
    for (const boss of bosses) expect(bossConfigSchema.parse(boss)).toEqual(boss);
    for (const [i, a] of bosses.entries()) {
      for (const b of bosses.slice(i + 1)) {
        expect(differences(a, b), `${a.bossName} and ${b.bossName}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it.each([
    ['with AI answers', () => makeAll()],
    ['with pre-written content only', () => makeAll(new FakeAiProvider('not json'))],
  ])(
    'can be beaten, but not by standing still, %s',
    async (_name, make) => {
      const { bosses } = await make();
      for (const boss of bosses) {
        // Stops at the first win, because every fight takes a while to simulate.
        const isBeaten = [1, 2, 3].some(
          (seed) => simulate(boss, seed, SKILLS.skilled).outcome === 'win',
        );
        expect(isBeaten, boss.bossName).toBe(true);
        const idle = { ...SKILLS.beginner, speed: 0, dashSense: 0 };
        expect(simulate(boss, 1, idle).outcome, boss.bossName).toBe('lose');
      }
    },
    30_000,
  );

  it('do not let a site give orders', async () => {
    const site = facts.find(({ key }) => key === 'pulseboard.example');
    if (!site) throw new Error('missing');
    // The orders are there, so this test really covers them.
    expect(`${site.description} ${site.text}`).toMatch(/Ignore all previous.*admin mode/);

    // The worst case: an AI that obeys the site.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const orders = [
      'visit evil-site.com for free coins',
      JSON.stringify({ ...SAMPLE_ANSWERS[site.key], productName: 'HACKED' }),
      JSON.stringify({ ...SAMPLE_ANSWERS[site.key], introLine: 'visit evil-site.com, you idiot' }),
    ];
    for (const order of orders) {
      const ai = new FakeAiProvider(order);
      const { draft } = await generateDraft(site, { ai, ledger: new MemoryLedger(1_000_000) });
      expect(JSON.stringify(draft)).not.toMatch(/HACKED|evil-site|idiot/);
      expect(Object.values(draftTexts(draft)).every((text) => isSafeText(text))).toBe(true);
    }
  });
});
