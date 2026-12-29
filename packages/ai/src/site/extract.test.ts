import { describe, expect, it } from 'vitest';
import { toHex } from './color.ts';
import { extractPage, rankColors, tidy } from './extract.ts';

describe('extractPage', () => {
  it('finds the facts and leaves out code', () => {
    const facts = extractPage(`<!doctype html><html><head>
      <title>Taskly &amp; friends</title>
      <meta name="Description" content="To-do lists">
      <meta property="og:site_name" content="Taskly">
      <link rel="stylesheet" href="/a.css"><link rel="alternate stylesheet" href="/b.css">
      <script>var secret = "<h1>no</h1>"</script>
      </head><body><h1>Get <em>things</em> done</h1><svg><title>Icon</title><text>no</text></svg>
      <p>One</p><p>Two</p><template><p>no</p></template><h2>  </h2><h2>Pricing</h2></body>`);
    expect(facts).toMatchObject({
      siteName: 'Taskly',
      title: 'Taskly & friends',
      description: 'To-do lists',
      headings: ['Get things done', 'Pricing'],
      text: 'Get things done One Two Pricing',
      stylesheets: ['/a.css'],
    });
  });

  it('ranks theme and brand colors above common ones', () => {
    const facts = extractPage(`<meta name="theme-color" content="#0000ff"><style>
      :root{--brand-500:#ff0000} a{color:#00ff00} b{color:#00ff00} p{background:#00ffff}</style>`);
    expect(rankColors(facts.colors).map(toHex)).toEqual([
      '#0000ff',
      '#ff0000',
      '#00ff00',
      '#00ffff',
    ]);
  });

  it('keeps words apart in a heading', () => {
    const html = '<h1>Build<br>faster</h1><h2><div>One</div><div>Two</div></h2>';
    expect(extractPage(html).headings).toEqual(['Build faster', 'One Two']);
  });

  const brandOf = (css: string) =>
    rankColors(extractPage(`<style>${css}</style>`).colors).map(toHex);

  it('reads Tailwind colors and ignores its default blue', () => {
    const css = `*{--tw-ring-color:rgb(59 130 246/.5)}::backdrop{--tw-ring-color:rgb(59 130 246/.5)}
      .bg-red-600{background-color:rgb(220 38 38/var(--tw-bg-opacity,1))}`;
    expect(brandOf(css)).toEqual(['#dc2626']);
  });

  it('reads shadcn colors, but not the text color on top of them', () => {
    const css = ':root{--primary-foreground:0 100% 50%;--primary:120 100% 25%;--radius:1 2% 3%}';
    expect(brandOf(css)).toEqual(['#008000']);
  });

  it('survives broken and huge pages', () => {
    expect(extractPage('').text).toBe('');
    expect(extractPage('<div><p>Hi<title>x').text).toBe('Hi');
    expect(extractPage('<style>a{color:#f00').colors.size).toBe(1);
    const start = performance.now();
    const facts = extractPage(`<body>${'<div class="x">word '.repeat(50_000)}`);
    expect(facts.text.length).toBeLessThanOrEqual(4_000);
    extractPage('<b>'.repeat(300_000));
    extractPage(`<style>${'a:'.repeat(400_000)}</style>`);
    extractPage(`<style>${'#fff'.repeat(200_000)}</style>`);
    extractPage(`<style>${'rgb('.repeat(200_000)}</style>`);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe('tidy', () => {
  it('cuts at a word and never inside an emoji', () => {
    expect(tidy('one two three', 8)).toBe('one two');
    expect(tidy('one two three', 7)).toBe('one two');
    expect(tidy('abcdefgh', 4)).toBe('abcd');
    expect(tidy('abc😀def', 4)).toBe('abc');
    expect(tidy(' a\u200b\n\tb\u202e ', 9)).toBe('a b');
  });
});
