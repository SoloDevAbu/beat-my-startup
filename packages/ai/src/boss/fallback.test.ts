import { bossDraftSchema, TEXT_LIMITS } from '@bms/shared';
import { describe, expect, it } from 'vitest';
import { sampleFacts } from '../testing.ts';
import { draftTexts } from './draft.ts';
import { fallbackDraft, isSensitive } from './fallback.ts';
import { GENERAL_THEMES, GENTLE_THEME, THEMES } from './fallback-content.ts';
import { isSafeText } from './safe-text.ts';

const about = (title: string, key = 'a.example') =>
  fallbackDraft({ ...sampleFacts, key, title, description: '', headings: [], text: '' });

describe('fallback content', () => {
  it.each(
    [...THEMES, ...GENERAL_THEMES, GENTLE_THEME].flatMap((theme) =>
      theme.bosses.map((boss) => ({ name: boss.name, theme, boss })),
    ),
  )('$name follows the same rules as AI answers', ({ theme, boss }) => {
    const longest = 'M'.repeat(TEXT_LIMITS.productName);
    const draft = {
      productName: longest,
      bossName: boss.name,
      bossTitle: boss.title,
      body: boss.body,
      arena: theme.arena,
      prop: theme.prop,
      attacks: theme.attacks.map(([id, label]) => ({ id, label })),
      introLine: boss.intro.replace('{name}', longest),
      taunts: theme.taunts,
      enrageLine: boss.enrage,
      defeatLine: boss.defeat,
      victoryLine: boss.victory,
    };
    expect(bossDraftSchema.parse(draft)).toEqual(draft);
    expect(Object.values(draftTexts(draft)).filter((text) => !isSafeText(text))).toEqual([]);
    expect(theme.attacks).toHaveLength(5);
  });

  it('uses every body, arena and prop', () => {
    const themes = [...THEMES, ...GENERAL_THEMES, GENTLE_THEME];
    const bodies = new Set(themes.flatMap((theme) => theme.bosses.map((boss) => boss.body)));
    expect(bodies.size).toBe(8);
    expect(new Set(themes.map((theme) => theme.arena)).size).toBe(6);
    expect(new Set(themes.map((theme) => theme.prop)).size).toBe(12);
    expect(new Set(themes.flatMap((theme) => theme.attacks.map(([id]) => id))).size).toBe(12);
  });
});

describe('fallbackDraft', () => {
  it.each([
    ['Plan your projects and tasks', 'clock'],
    ['Email newsletters that people open', 'envelope'],
    ['Send an invoice in seconds', 'coin'],
    ['Deploy your code', 'bug'],
    ['Password manager', 'lock'],
    ['AI agents for everyone', 'gear'],
    ['Parcel delivery at the airport', 'box'],
    ['Booking for hair salons', 'cloud'],
  ])('matches "%s" to the topic', (title, prop) => {
    expect(about(title).prop).toBe(prop);
  });

  it.each([
    'Plant care reminders',
    'Private planes',
    'The leading platform for dentists',
    'Learn more about our law firm',
    'Make cartoons online',
    'Triple glazed windows',
    'Eventually consistent',
  ])('does not guess a topic for "%s"', (title) => {
    const general = GENERAL_THEMES.flatMap((theme) => theme.bosses.map((boss) => boss.name));
    expect(general).toContain(about(title, 'bread.ai').bossName);
  });

  it.each([
    'Mental health help and suicide prevention',
    'Health information for cancer patients',
    'Lose weight with nutrition coaching',
    'Eating disorder support team',
    'Domestic violence support',
    'Funeral planner',
    'Living with bipolar',
    'Stop overdose deaths',
  ])('stays gentle for "%s"', (title) => {
    const gentle = GENTLE_THEME.bosses.map((boss) => boss.name);
    for (const key of ['a.example', 'b.example', 'c.example']) {
      expect(gentle).toContain(about(title, key).bossName);
    }
  });

  it.each([
    'Disable ads in one click',
    'Be patient, great emails take time',
    'Reduce code debt',
    'Addictive puzzle games',
  ])('does not treat "%s" as a hard topic', (title) => {
    expect(isSensitive({ ...sampleFacts, title, description: '' })).toBe(false);
  });

  it('also looks at the name and the address', () => {
    const quiet = { ...sampleFacts, title: 'Home', description: '', headings: [], text: '' };
    expect(isSensitive({ ...quiet, productName: 'Cancer Support Community' })).toBe(true);
    expect(isSensitive({ ...quiet, key: 'breastcancer.example' })).toBe(true);
    expect(isSensitive(quiet)).toBe(false);
  });

  it('is the same for one site and differs between sites', () => {
    expect(about('Hello', 'one.example')).toEqual(about('Hello', 'one.example'));
    const keys = Array.from({ length: 40 }, (_, i) => `site${i}.example`);
    expect(new Set(keys.map((key) => about('Hello', key).bossName)).size).toBe(4);
  });

  it('does not repeat a rude or special product name', () => {
    const named = (productName: string) =>
      fallbackDraft({
        ...sampleFacts,
        productName,
        title: '',
        description: '',
        headings: [],
        text: '',
        key: 'x.example',
      });
    expect(named('Evil.com').productName).toBe('This startup');
    expect(named('X.example').productName).toBe('X.example');
    expect(named('Sh1t.com').productName).toBe('This startup');
    expect(JSON.stringify(named('$& $1'))).not.toContain('{name}');
  });
});
