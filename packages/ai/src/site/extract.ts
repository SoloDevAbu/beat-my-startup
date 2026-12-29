import { Parser } from 'htmlparser2';
import { COLOR_PATTERN, parseColor, type Rgb, toHex } from './color.ts';

const LIMITS = { name: 60, title: 200, description: 400, heading: 120, headings: 12, text: 4_000 };

/** What we learned from one page. All text here is untrusted: a stranger wrote it. */
export interface PageFacts {
  siteName: string;
  title: string;
  description: string;
  headings: string[];
  /** The visible words, from the top of the page. */
  text: string;
  /** From the page's own code, best guess at the brand color first. */
  colors: ColorCounts;
  stylesheets: string[];
  /** From <base href>, which changes where relative links point. */
  baseHref: string;
}

/** Hex color to weight. A higher weight is more likely to be a brand color. */
export type ColorCounts = Map<string, number>;

/** Real pages nest about 30 tags deep. Very deep ones make the parser extremely slow. */
const MAX_DEPTH = 500;
const PARSE_STEP = 16_384;
const MAX_CSS = 300_000;

/** Their content is code or drawing data, not words for people. */
const SKIPPED = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'textarea']);
const BLOCKS = new Set([
  'p',
  'div',
  'section',
  'li',
  'br',
  'td',
  'h1',
  'h2',
  'h3',
  'h4',
  'a',
  'button',
]);

export function extractPage(html: string): PageFacts {
  const meta = new Map<string, string>();
  const headings: string[] = [];
  const stylesheets: string[] = [];
  const colors: ColorCounts = new Map();
  let depth = 0;
  let baseHref = '';
  let title = '';
  let text = '';
  let css = '';
  let heading: string | null = null;
  let inTitle = false;
  let inStyle = false;
  /** The outermost skipped tag we are inside, and how many of the same tag are open. */
  let skipping: { tag: string; depth: number } | null = null;

  /** Keeps words apart that only the layout separates. */
  const addSpace = () => {
    text += ' ';
    if (heading !== null) heading += ' ';
  };

  const parser = new Parser({
    onopentag(tag, attributes) {
      depth++;
      if (skipping) {
        if (tag === skipping.tag) skipping.depth++;
        return;
      }
      if (attributes.style && css.length < MAX_CSS) css += `${attributes.style};`;
      if (tag === 'meta') {
        const name = (attributes.property ?? attributes.name)?.toLowerCase();
        const content = attributes.content;
        if (name && content && !meta.has(name)) meta.set(name, content);
      } else if (tag === 'link') {
        const rel = attributes.rel?.toLowerCase().split(/\s+/) ?? [];
        if (rel.includes('stylesheet') && !rel.includes('alternate') && attributes.href) {
          if (attributes.media?.trim() !== 'print') stylesheets.push(attributes.href);
        }
      } else if (tag === 'base') {
        baseHref ||= attributes.href ?? '';
      } else if (tag === 'title') {
        inTitle = true;
      } else if (SKIPPED.has(tag)) {
        inStyle = tag === 'style';
        skipping = { tag, depth: 1 };
      } else {
        if (BLOCKS.has(tag)) addSpace();
        if (tag === 'h1' || tag === 'h2') heading = '';
      }
    },
    ontext(data) {
      if (inStyle && css.length < MAX_CSS) css += data;
      if (skipping) return;
      if (inTitle) {
        title += data;
        return;
      }
      if (heading !== null) heading += data;
      // Pages indent with spaces, so collect more than we keep.
      if (text.length < LIMITS.text * 3) text += data;
    },
    onclosetag(tag) {
      depth--;
      if (skipping) {
        if (tag === skipping.tag && --skipping.depth === 0) {
          skipping = null;
          inStyle = false;
        }
        return;
      }
      if (tag === 'title') inTitle = false;
      if ((tag === 'h1' || tag === 'h2') && heading !== null) {
        const words = tidy(heading, LIMITS.heading);
        if (words && headings.length < LIMITS.headings) headings.push(words);
        heading = null;
      }
      if (BLOCKS.has(tag)) addSpace();
    },
  });
  for (let i = 0; i < html.length && depth < MAX_DEPTH; i += PARSE_STEP) {
    parser.write(html.slice(i, i + PARSE_STEP));
  }
  parser.end();

  const theme = parseColor(meta.get('theme-color') ?? '');
  if (theme) addColor(colors, theme, 40);
  countCssColors(css, colors);

  return {
    siteName: tidy(meta.get('og:site_name') ?? meta.get('application-name') ?? '', LIMITS.name),
    title: tidy(title || (meta.get('og:title') ?? ''), LIMITS.title),
    description: tidy(
      meta.get('description') ?? meta.get('og:description') ?? '',
      LIMITS.description,
    ),
    headings,
    text: tidy(text, LIMITS.text),
    colors,
    stylesheets,
    baseHref,
  };
}

const BRAND_WEIGHT = 20;
/** The text on top of a brand color ("--primary-foreground") is not the brand color. */
const BRAND_VARIABLE = /^--(?!.*(?:foreground|text|contrast)).*(?:primary|brand|accent|main)/i;
/** shadcn/ui writes "--primary: 262.1 83.3% 57.8%" and adds hsl() somewhere else. */
const BARE_HSL = /(--[\w-]{1,60})\s*:\s*([\d.]{1,8}\s+[\d.]{1,8}%\s+[\d.]{1,8}%)/g;

/** Adds the colors in some CSS. Variables named like a brand color count for much more. */
export function countCssColors(css: string, colors: ColorCounts): void {
  for (const match of css.matchAll(COLOR_PATTERN)) {
    const color = parseColor(match[0]);
    if (!color) continue;
    const before = css.slice(Math.max(0, match.index - 60), match.index);
    // The property this color belongs to, for example "--brand-500" or "background".
    const property = /([\w-]+)\s*:[^:;{}]*$/.exec(before)?.[1] ?? '';
    let weight = 1;
    if (BRAND_VARIABLE.test(property)) weight = BRAND_WEIGHT;
    else if (/^background/i.test(property)) weight = 2;
    addColor(colors, color, weight);
  }
  for (const [, name = '', value] of css.matchAll(BARE_HSL)) {
    const color = parseColor(`hsl(${value})`);
    if (color && BRAND_VARIABLE.test(name)) addColor(colors, color, BRAND_WEIGHT);
  }
}

export function rankColors(colors: ColorCounts): Rgb[] {
  return [...colors].sort((a, b) => b[1] - a[1]).flatMap(([hex]) => parseColor(hex) ?? []);
}

function addColor(colors: ColorCounts, color: Rgb, weight: number) {
  const hex = toHex(color);
  colors.set(hex, (colors.get(hex) ?? 0) + weight);
}

/** One line, without invisible characters, cut at a word when possible. */
export function tidy(value: string, max: number): string {
  const clean = value
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ')
    .replace(/\p{C}/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
  if (clean.length <= max) return clean;
  // One more character shows whether the cut falls between two words.
  const cut = clean.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  const end = space > max / 2 ? space : max;
  // Never leave half of a two-part character, such as an emoji.
  return cut
    .slice(0, end)
    .replace(/[\ud800-\udbff]$/, '')
    .trim();
}
