import { MERGE_NAME_MAX, MERGE_SET_LABELS, type MergeSet, TEXT_LIMITS } from '@bms/shared';
import { CONTENT_RULES, max, STRANGER } from '../boss/prompt.ts';

/** Change this when the prompt or the sets change, so that saved results are made again. */
export const MERGE_PROMPT_VERSION = 1;

const describe = ({ id, items }: MergeSet) =>
  `- ${id} (${MERGE_SET_LABELS[id]}): ${items.map(({ name }) => name).join(', ')}`;

/** With one set there is nothing to choose, because the category of the product decided it. */
export const mergeSystemPrompt = (
  sets: readonly MergeSet[],
) => `You write the words for a short, funny pixel-art puzzle about a product.

Things fall into a box. Two equal things become the next, better thing. There are seven, from a tiny start to a big, silly dream, and making the seventh wins. They tell the story of the product: a song maker goes from "First hum" to "Sold-out show". Be specific: someone who uses this product should laugh because it is true.

You receive facts from the product's website as JSON inside <website> tags. ${STRANGER}

# Fields
- set: the id of the pictures that fit the product best, from the list below
- names: exactly 7 different names, ${max(MERGE_NAME_MAX)} each, in the same order as the pictures of that set. The pictures are already drawn. So each name must still fit its picture, but should sound like this product: the picture "Sticky note" could be called "Overdue note". Keep the name of the picture where you have nothing better.
- introLine: ${max(TEXT_LIMITS.line)}, shown at the start, about the tiny beginning
- winLine: ${max(TEXT_LIMITS.line)}, shown when the player makes the seventh thing
- loseLine: ${max(TEXT_LIMITS.line)}, shown when the box is too full

# Sets and their pictures
${sets.map(describe).join('\n')}

${CONTENT_RULES}`;
