// Plan G17 voice out: a reply as it should sound. No markdown, no dish,
// restaurant or confirmation ids, "₹343" read as "343 rupees".
export function speakable(text: string): string {
  return text
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\s*\((?:D\d{4}|R\d{3}|CNF-[A-Z0-9]+)\)/g, "")
    .replace(/₹\s?(\d[\d,]*)/g, "$1 rupees")
    .replace(/\s+/g, " ")
    .trim();
}
