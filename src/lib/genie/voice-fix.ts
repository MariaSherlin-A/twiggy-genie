// Speech-to-text writes Indian food words the way they sound ("panir
// biryani", "dhosa"). This puts back the menu's own spelling: a word of 4+
// letters that isn't on the menu but sounds like exactly one menu word is
// replaced by it. Ordinary English words are left alone.
import { soundKey } from "@/lib/commerce/rules";

const COMMON = new Set(
  "about after again also amount and any around bring cancel cart change cheap could deliver delivery dinner dish dishes does done each else extra fast food from give have help home hungry instead just less like light little lunch make many minutes more much need nice only order please place price quick rated rupee rupees same show some something spicy still than thank thanks that their them then there these they thing this time today under very want what when where which with without would your".split(
    " ",
  ),
);

/** The menu's words (4+ letters) and a spelling hint for the speech model. */
export function menuWords(names: Iterable<string>): string[] {
  const seen = new Set<string>();
  for (const n of names) for (const w of n.toLowerCase().split(/[^a-z]+/)) if (w.length >= 4) seen.add(w);
  return [...seen].sort();
}

export function fixFoodWords(text: string, vocabulary: string[]): string {
  const vocab = new Set(vocabulary);
  const byKey = new Map<string, Set<string>>();
  for (const w of vocabulary) {
    const k = soundKey(w);
    if (k.length >= 3) (byKey.get(k) ?? byKey.set(k, new Set()).get(k)!).add(w);
  }
  return text.replace(/[A-Za-z]{4,}/g, (word) => {
    const lower = word.toLowerCase();
    if (vocab.has(lower) || COMMON.has(lower)) return word;
    const matches = byKey.get(soundKey(lower));
    if (!matches || matches.size !== 1) return word;
    const fixed = [...matches][0];
    return word[0] === word[0].toUpperCase() ? fixed[0].toUpperCase() + fixed.slice(1) : fixed;
  });
}
