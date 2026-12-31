export interface StepLink {
  label: string;
  href: string;
}

const HTTP_ADDRESS = String.raw`http:\/\/\S+`;
const LEAD = String.raw`[ \t]*:?[ \t]*`;
const LABELLED = String.raw`\[(?<label>[^\]]*)\]\((?<labelled>https:\/\/(?:[^\s()]|\([^\s()]*\))+)\)`;
const BRACKETED = String.raw`\((?<bracketed>https:\/\/[^\s()]+)\)`;
const BARE = String.raw`(?<bare>https:\/\/[^\s"<>]+)`;
const ADDRESS = new RegExp(`${HTTP_ADDRESS}|(?<lead>${LEAD})(?:${LABELLED}|${BRACKETED}|${BARE})`, "g");
const CLOSING_MARK = /[.,:;!?)\]}]$/;
const HAS_WORDS = /[\p{L}\p{N}]/u;

const count = (text: string, char: string) => text.split(char).length - 1;
const closesOwnBracket = (address: string) => address.endsWith(")") && count(address, "(") >= count(address, ")");

function withoutSentenceMarks(address: string): string {
  let end = address;
  while (CLOSING_MARK.test(end) && !closesOwnBracket(end)) end = end.slice(0, -1);
  return end;
}

const pageLabel = (href: string) => `Open page · ${new URL(href).host.replace(/^www\./, "")}`;

export function splitLinks(detail: string, alreadyLinked: string[] = []): { text: string; links: StepLink[] } {
  const links: StepLink[] = [];
  const add = (label: string, href: string) => {
    if (!alreadyLinked.includes(href) && !links.some((l) => l.href === href)) links.push({ label, href });
  };

  const takeLinks = (line: string) =>
    line.replace(ADDRESS, (match: string, ...args: unknown[]) => {
      const { lead, label = "", labelled, bracketed, bare } = args.at(-1) as Record<string, string | undefined>;
      const found = labelled ?? bracketed ?? bare;
      if (!found) return match;
      const href = labelled ?? withoutSentenceMarks(found);
      if (!URL.canParse(href)) return match;
      const words = label.includes("https://") ? "" : label.trim();
      add(words || pageLabel(href), href);
      if (words) return `${lead}${words}`;
      return bare ? bare.slice(href.length) : "";
    });

  const lines = detail.split("\n").flatMap((line) => {
    const rest = takeLinks(line);
    if (rest === line) return [line];
    return HAS_WORDS.test(rest) ? [rest.trim()] : [];
  });
  return { text: lines.join("\n"), links };
}
