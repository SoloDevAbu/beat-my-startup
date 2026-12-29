// Our own pixel letters, 5 wide and 7 high, with one empty column between them.
const SHEET: readonly (readonly [string, string])[] = [
  [
    'ABCDEFGHIJ',
    `
.###. ####. .#### ####. ##### ##### .#### #...# ##### ..###
#...# #...# #.... #...# #.... #.... #.... #...# ..#.. ...#.
#...# #...# #.... #...# #.... #.... #.... #...# ..#.. ...#.
##### ####. #.... #...# ####. ####. #.### ##### ..#.. ...#.
#...# #...# #.... #...# #.... #.... #...# #...# ..#.. ...#.
#...# #...# #.... #...# #.... #.... #...# #...# ..#.. #..#.
#...# ####. .#### ####. ##### #.... .#### #...# ##### .##..`,
  ],
  [
    'KLMNOPQRST',
    `
#...# #.... #...# #...# .###. ####. .###. ####. .#### #####
#..#. #.... ##.## ##..# #...# #...# #...# #...# #.... ..#..
#.#.. #.... #.#.# #.#.# #...# #...# #...# #...# #.... ..#..
##... #.... #.#.# #.#.# #...# ####. #...# ####. .###. ..#..
#.#.. #.... #...# #..## #...# #.... #.#.# #.#.. ....# ..#..
#..#. #.... #...# #...# #...# #.... #..#. #..#. ....# ..#..
#...# ##### #...# #...# .###. #.... .##.# #...# ####. ..#..`,
  ],
  [
    'UVWXYZ0123',
    `
#...# #...# #...# #...# #...# ##### .###. ..#.. .###. ####.
#...# #...# #...# #...# #...# ....# #...# .##.. #...# ....#
#...# #...# #...# .#.#. .#.#. ...#. #..## ..#.. ....# ....#
#...# #...# #.#.# ..#.. ..#.. ..#.. #.#.# ..#.. ..##. .###.
#...# #...# #.#.# .#.#. ..#.. .#... ##..# ..#.. .#... ....#
#...# .#.#. ##.## #...# ..#.. #.... #...# ..#.. #.... ....#
.###. ..#.. #...# #...# ..#.. ##### .###. .###. ##### ####.`,
  ],
  [
    '456789.,!?',
    `
#..#. ##### .###. ##### .###. .###. ..... ..... ..#.. .###.
#..#. #.... #.... ....# #...# #...# ..... ..... ..#.. #...#
#..#. #.... #.... ...#. #...# #...# ..... ..... ..#.. ....#
##### ####. ####. ..#.. .###. .#### ..... ..... ..#.. ..##.
...#. ....# #...# ..#.. #...# ....# ..... ..... ..#.. ..#..
...#. ....# #...# ..#.. #...# ....# .##.. ..#.. ..... .....
...#. ####. .###. ..#.. .###. .###. .##.. .#... ..#.. ..#..`,
  ],
  [
    `'"-:;/()&+`,
    `
..#.. .#.#. ..... ..... ..... ....# ...#. .#... .##.. .....
..#.. .#.#. ..... .##.. .##.. ....# ..#.. ..#.. #..#. ..#..
..... ..... ..... .##.. .##.. ...#. .#... ...#. #.#.. ..#..
..... ..... ##### ..... ..... ..#.. .#... ...#. .#... #####
..... ..... ..... .##.. .##.. .#... .#... ...#. #.#.# ..#..
..... ..... ..... .##.. ..#.. #.... ..#.. ..#.. #..#. ..#..
..... ..... ..... ..... .#... #.... ...#. .#... .##.# .....`,
  ],
  [
    '%#@$*=_ <>',
    `
##..# .#.#. .###. ..#.. ..... ..... ..... ..... ...#. .#...
##..# .#.#. #...# .#### #.#.# ..... ..... ..... ..#.. ..#..
...#. ##### #.### #.#.. .###. ##### ..... ..... .#... ...#.
..#.. .#.#. #.#.# .###. ##### ..... ..... ..... #.... ....#
.#... ##### #.### ..#.# .###. ##### ..... ..... .#... ...#.
#..## .#.#. #.... ####. #.#.# ..... ..... ..... ..#.. ..#..
#..## .#.#. .###. ..#.. ..... ..... ##### ..... ...#. .#...`,
  ],
];

export const GLYPH = { width: 5, height: 7, advance: 6 } as const;

/** Seven rows of five characters for each letter. `#` is a filled pixel. */
export const GLYPHS: ReadonlyMap<string, readonly string[]> = new Map(
  SHEET.flatMap(([letters, art]) => {
    const rows = art.trim().split('\n');
    return [...letters].map((letter, i) => {
      const from = i * GLYPH.advance;
      return [letter, rows.map((row) => row.slice(from, from + GLYPH.width))] as const;
    });
  }),
);

/** Letters that do not split into a plain letter and an accent. */
const SPELLED: Readonly<Record<string, string>> = {
  ß: 'SS',
  æ: 'AE',
  œ: 'OE',
  ø: 'O',
  đ: 'D',
  ł: 'L',
  ı: 'I',
  þ: 'TH',
  ð: 'D',
  '€': 'EUR ',
  '[': '(',
  ']': ')',
  '~': '-',
  '’': "'",
  '‘': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '·': '-',
  '|': '/',
  '•': '-',
  '«': '"',
  '»': '"',
  '…': '...',
  // Spanish opening marks. The closing ones say the same.
  '¡': '',
  '¿': '',
};

/**
 * The text in letters that the font has, or null when it has none for a part of it, for example
 * Japanese. Accents and emoji are dropped.
 */
export function toPixelText(text: string): string | null {
  const plain = [...text.toLowerCase().replace(/[™®©]/g, '')]
    .map((letter) => SPELLED[letter] ?? letter)
    .join('')
    .normalize('NFKD')
    .replace(/[\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]/gu, '')
    .toUpperCase()
    // Other symbols can go, but a missing letter would change the word.
    .replace(/\p{S}/gu, (symbol) => (GLYPHS.has(symbol) ? symbol : ''))
    .replace(/\s+/g, ' ')
    .trim();
  return plain && [...plain].every((letter) => GLYPHS.has(letter)) ? plain : null;
}

/** Breaks text from `toPixelText` into lines, at spaces when it can. */
export function wrapPixelText(text: string, letters: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of text.split(' ')) {
    if (line && line.length + 1 + word.length <= letters) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    while (word.length > letters) {
      lines.push(word.slice(0, letters));
      word = word.slice(letters);
    }
    line = word;
  }
  return [...lines, line];
}
