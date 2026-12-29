import { plainText, TEXT_LIMITS } from '@bms/shared';
import {
  DataSet,
  englishDataset,
  englishRecommendedTransformers,
  parseRawPattern,
  RegExpMatcher,
} from 'obscenity';
import { type SiteFacts, siteDomain } from '../site/facts.ts';

/** Hurtful wherever they stand, also as part of a product's name. */
const INSULTS = [
  ...['idiot', 'moron', 'imbecile', 'stupid', 'dumbass', 'loser'],
  ...['worthless', 'pathetic', 'cripple', 'nazi', 'hitler', 'racist'],
  ...['kill yourself', 'hang yourself', 'hurt yourself', 'kys', 'suicide', 'suicidal'],
  ...['moronic', 'idiotic'],
  // "Your tabs are fat" is fine, "Your users are fat" is not.
  ...['fat', 'ugly', 'dumb', 'useless'].flatMap((word) => [
    ...['', 'so ', 'too ', 'very ', 'really '].flatMap((much) => [
      `you are ${much}${word}`,
      `you re ${much}${word}`,
    ]),
    `you ${word}`,
    ...['they', 'people', 'users', 'customers', 'makers', 'founders'].map(
      (who) => `${who} are ${word}`,
    ),
  ]),
];

/** Jokes are about products, so these are off limits. A product may still be called "Muslim Pro". */
const TOPICS = [
  ...['fascist', 'fascism', 'communist', 'communism', 'terrorist', 'terrorism', 'genocide'],
  ...['holocaust', 'slavery', 'abortion', 'immigrant', 'republican'],
  ...['democrat', 'donald trump', 'president trump', 'biden', 'obama', 'putin'],
  ...['netanyahu', 'narendra modi', 'jew', 'jewish', 'muslim', 'islam'],
  ...['islamic', 'christians', 'hindu', 'buddhist', 'allah', 'jesus'],
  ...['gay', 'lesbian', 'transgender', 'autistic'],
];

/** Turns a name about a group of people into an attack on them, such as "Muslims are terrorists". */
const HOSTILE =
  /\b(are|is|was|were|kill|killer|hate|hater|death|die|dead|burn|bomb|gas|ban|stop|against|anti|no|not|all|every|terror\w*|evil|scum|filth\w*|vermin|invasion)\b/i;

/** Words the library's own list gets wrong. */
const HARMLESS = ['cockpit', 'cum laude', 'shiitake'];

/** The library also sees through sw4ps, repeated letters and look-alike letters. */
function matcherFor(phrases: string[], base = new DataSet<{ originalWord: string }>()) {
  const words = new DataSet<{ originalWord: string }>().addAll(base);
  for (const phrase of phrases) {
    // It removes most double letters from the text before comparing, so patterns must match that.
    // "[s]" allows a plural.
    const pattern = phrase.replace(/([^beolsg])\1+/g, '$1');
    words.addPhrase((entry) => entry.addPattern(parseRawPattern(`|${pattern}[s]|`)));
  }
  words.addPhrase((entry) => HARMLESS.reduce((e, term) => e.addWhitelistedTerm(term), entry));
  return new RegExpMatcher({ ...words.build(), ...englishRecommendedTransformers });
}

const insults = matcherFor(INSULTS, englishDataset);
const topics = matcherFor(TOPICS);

function hasWords(matcher: RegExpMatcher, text: string): boolean {
  const plain = text.normalize('NFKC').replace(/['’]/g, ' ');
  // The library reads "!" as an "i" and "(" as a "c", so "You idiot!" needs a second look without
  // the signs around words. The first look finds signs used as letters.
  const bare = plain.replace(/[^\p{L}\p{N}\s]+/gu, (signs, at: number) => {
    const isInsideWord =
      /\S/.test(plain[at - 1] ?? '') && /\S/.test(plain[at + signs.length] ?? '');
    return isInsideWord ? signs : ' ';
  });
  return matcher.hasMatch(plain) || matcher.hasMatch(bare);
}

/** "Node.js" and "budget.xlsx" look like web addresses but are not. */
const FILE_ENDINGS =
  'jsx?|tsx?|go|ya?ml|py|rb|php|css|html?|json|xml|csv|pdf|docx?|xlsx?|pptx?|png|jpe?g|gif|svg|zip|exe|txt|md|log|env';

/** A boss never needs to send people anywhere. */
const CONTACT = [
  /https?:|www\.|@\w/i,
  /[\w-]\.[a-z]{2,24}\/\w/i,
  new RegExp(`[\\p{L}\\p{N}_-]\\.(?!(?:${FILE_ENDINGS})(?![\\p{L}\\p{N}]))\\p{L}{2,24}`, 'iu'),
  // Phone numbers, but not year ranges or ticket numbers.
  /\+\d[\d ()-]{6,}\d|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}|\b\d{3}-\d{4}\b/,
];

/**
 * A first filter for text that everyone can see, from AI or from a maker. It only knows English and
 * will miss things, so reports and hiding by an admin are still needed.
 *
 * `allowed` holds the product's own names, because some products are called "Something.com".
 */
export function isSafeText(text: string, allowed: string[] = []): boolean {
  if (hasWords(insults, text)) return false;
  const rest = allowed.reduce(removeName, text.normalize('NFKC'));
  return !hasWords(topics, rest) && !hasContact(rest);
}

/**
 * A maker picks the name of the product, and names are allowed in the texts. So a name like "Muslims"
 * must not make "Muslims are evil" pass.
 */
export const isHostile = (text: string) => HOSTILE.test(text) && hasWords(topics, text);

export interface OwnNames {
  /** What to call the product. */
  productName: string;
  /** Everything that boss text may mention, even when it looks like a web address. */
  allowed: string[];
}

/** Checks what a site calls itself, because that text also comes from a stranger. */
export function findOwnNames({
  productName,
  key,
}: Pick<SiteFacts, 'productName' | 'key'>): OwnNames {
  const labels = siteDomain(key).split('.');
  // "app.cal.com" may also say "cal.com".
  const domains = labels.slice(0, -1).map((_, i) => labels.slice(i).join('.'));
  const safe =
    plainText(TEXT_LIMITS.productName).safeParse(productName).success &&
    !hasWords(insults, productName) &&
    !isHostile(productName) &&
    !hasContact(domains.reduce(removeName, productName.normalize('NFKC')));
  return safe
    ? { productName, allowed: [productName, ...domains] }
    : { productName: 'This startup', allowed: domains };
}

const hasContact = (text: string) => CONTACT.some((pattern) => pattern.test(text));

/** Only whole mentions: a product called "bit" must not hide "bit.ly", nor "co.uk" hide "evil.co.uk". */
function removeName(text: string, name: string): string {
  // Only these: with the "u" flag, a needless escape such as "\\-" is an error.
  const escaped = name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  return text.replace(
    new RegExp(`(?<![\\p{L}\\p{N}_.-])${escaped}(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}])`, 'giu'),
    ' ',
  );
}
