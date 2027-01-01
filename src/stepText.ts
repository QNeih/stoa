export interface StepLink {
  label: string;
  href: string;
}

const HTTP_ADDRESS = String.raw`http:\/\/\S+`;
const LEAD = String.raw`(?<![ \t])(?:[ \t]*:)?[ \t]*`;
const LABELLED = String.raw`\[(?<label>[^\]]*)\]\((?<labelled>https:\/\/(?:[^\s()]|\([^\s()]*\))+)\)`;
const ADDRESS_CHAR = String.raw`(?!,https:\/\/)[^\s"<>“”„«»…\x60]`;
const BRACKETED = String.raw`\((?<bracketed>https:\/\/(?:(?![()])${ADDRESS_CHAR})+)\)`;
const BARE = String.raw`(?<bare>https:\/\/(?:${ADDRESS_CHAR})+)`;
const ADDRESS = new RegExp(`${HTTP_ADDRESS}|(?<lead>${LEAD})(?:${LABELLED}|${BRACKETED}|${BARE})`, "g");
const FIRST_ADDRESS = new RegExp(BARE);
const CLOSING_MARK = /[.,:;!?)\]}*]$/;
const OPENING_BRACKET: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
const ONLY_MARKS = /^[\s\p{P}]*$/u;
const LEFTOVER_MARK = /^[.,:;!?]\s+/;

const count = (text: string, char: string) => text.split(char).length - 1;

function closesOwnBracket(address: string): boolean {
  const closing = address.slice(-1);
  const opening = OPENING_BRACKET[closing];
  return !!opening && count(address, opening) >= count(address, closing);
}

function withoutSentenceMarks(address: string): string {
  let end = address;
  while (CLOSING_MARK.test(end) && !closesOwnBracket(end)) end = end.slice(0, -1);
  return end;
}

export const firstAddress = (text: string): string => withoutSentenceMarks(text.match(FIRST_ADDRESS)?.[0] ?? "");

const isSamePage = (a: string, b: string) => a === b || (URL.canParse(a) && URL.canParse(b) && new URL(a).href === new URL(b).href);
const pageLabel = (href: string) => `Open page · ${new URL(href).host.replace(/^www\./, "")}`;

export function splitLinks(detail: string, alreadyLinked: string[] = []): { text: string; links: StepLink[] } {
  const links: StepLink[] = [];
  const add = (label: string, href: string) => {
    if (![...alreadyLinked, ...links.map((l) => l.href)].some((known) => isSamePage(known, href))) links.push({ label, href });
  };

  const takeLinks = (line: string) =>
    line.replace(ADDRESS, (match: string, ...args: unknown[]) => {
      const { lead, label = "", labelled, bracketed, bare } = args.at(-1) as Record<string, string | undefined>;
      const found = labelled ?? bracketed ?? bare;
      if (!found) return match;
      const href = labelled ?? withoutSentenceMarks(found);
      if (!URL.canParse(href)) return match;
      const words = label.replace(/https?:\/\/\S+/g, "").trim();
      add(words || pageLabel(href), href);
      if (words) return `${lead}${words}`;
      return bare ? bare.slice(href.length) : "";
    });

  const lines = detail.split("\n").flatMap((line) => {
    const rest = takeLinks(line);
    if (rest === line) return [line];
    if (ONLY_MARKS.test(rest)) return [];
    const startedWithLink = line.trimStart().startsWith("https://");
    return [startedWithLink ? rest.trim().replace(LEFTOVER_MARK, "") : rest.trim()];
  });
  const text = lines.join("\n");
  return { text: text === detail ? text : text.trim(), links };
}
