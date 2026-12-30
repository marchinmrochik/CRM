/**
 * Finds questions that ask for the same thing in other words, without AI.
 *
 * 1. A wording becomes the set of its words. Letter case, punctuation, the name of the topic and
 *    the words in `common`, which appear in every kind of question, do not count. "When" and
 *    "why" do count, because they ask for something else than "what".
 * 2. Two words are the same when only their endings differ: at least 4 common letters at the
 *    beginning and at most 3 other letters after them in each word. It covers plurals and cases.
 * 3. Two wordings are the same when the words they share are at least `sameShare` of all their
 *    words together. With 3 words of 4 in common they are the same, with 2 of 3 they are not.
 * 4. Two questions are the same when any wording of one is the same as any wording of the other.
 */
export const sameShare = 0.75;
const commonStart = 4;
const longestEnding = 3;

const common = new Set(
  `a an and are as at be between by can could describe did difference differences differ do does
  explain for from give how i in is it its let main mean means name of on or our purpose tell than
  that the their them there these they this to us use used uses using was we what where which who
  will with work works would you your
  а без бы в вы где главное для до его ее если есть же за и из или их к как какая какие какой каково
  кто ли между может можно на назначение назовите нужен нужна нужно нужны о об объясните опишите от
  отличается отличаются отличие отличия по при про работает работают разница расскажите с себя со
  состоит способ такая такие такое такой то у чего чем что чтобы это
  або бути в ви від відмінність відмінності відрізняється відрізняються де для до є з за й його її їх
  і із між можна на назвіть опишіть поясніть потрібен потрібна потрібне потрібні працює працюють при
  про різниця розкажіть та так така таке такий такі у хто це чи чим що щоб як яка яке який які`
    .split(/\s+/)
    .map(plain),
);
function plain(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}
/** Signs that are a part of a name, such as C# and C++, stay with it. */
const split = (text: string) => plain(text).match(/[\p{L}\p{N}]+[+#]*/gu) ?? [];

function sameWord(one: string, other: string) {
  if (one === other) return true;
  let start = 0;
  while (start < one.length && one[start] === other[start]) start++;
  return (
    start >= commonStart &&
    [one, other].every((word) =>
      new RegExp(`^\\p{L}{0,${longestEnding}}$`, 'u').test(word.slice(start)),
    )
  );
}
type Words = readonly string[];
/** The words that tell what a wording asks. All its words when none of them would be left. */
function meaning(wording: string, topicWords: ReadonlySet<string>): Words {
  const words = [...new Set(split(wording))];
  const own = words.filter((word) => !common.has(word) && !topicWords.has(word));
  return own.length ? own : words;
}
/** The share of common words in all the words of two wordings, from 0 to 1. */
function share(one: Words, other: Words) {
  const left = [...other];
  let same = 0;
  for (const word of one) {
    const index = left.findIndex((item) => sameWord(word, item));
    if (index < 0) continue;
    left.splice(index, 1);
    same++;
  }
  return same / (one.length + left.length);
}

interface KnownQuestion {
  id: string;
  wordings: readonly string[];
  topicNames: readonly string[];
}
/** Finds the saved question that asks the same as a text, or nothing. */
export function questionFinder<T extends KnownQuestion>(known: readonly T[]) {
  const saved = known.map((question) => {
    const topicWords = new Set(question.topicNames.flatMap(split));
    return {
      question,
      topicWords,
      wordings: question.wordings.map((wording) => meaning(wording, topicWords)),
    };
  });
  return (text: string) =>
    saved.find(({ topicWords, wordings }) => {
      const own = meaning(text, topicWords);
      return wordings.some((words) => share(own, words) >= sameShare);
    })?.question;
}

/**
 * Divides new questions into those to keep and the number of repeats. `known` holds all wordings
 * of the topic, `topicNames` its names. A new question is also compared with the ones before it.
 */
export function withoutRepeats<T extends { wordings: string[] }>(
  questions: readonly T[],
  known: readonly string[],
  topicNames: readonly string[],
) {
  const topicWords = new Set(topicNames.flatMap(split));
  const seen = known.map((wording) => meaning(wording, topicWords));
  const fresh = questions.filter(({ wordings }) => {
    const own = wordings.map((wording) => meaning(wording, topicWords));
    if (own.some((words) => seen.some((other) => share(words, other) >= sameShare))) return false;
    seen.push(...own);
    return true;
  });
  return { fresh, repeated: questions.length - fresh.length };
}
