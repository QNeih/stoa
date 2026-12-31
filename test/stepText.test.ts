import { describe, expect, it } from "vitest";
import { splitLinks } from "../src/stepText";

const A = "https://example.com/a";
const B = "https://www.example.org/b";
const button = (label: string, href: string) => ({ label, href });

describe("splitting a step's text into links and words", () => {
  it("leaves the label of a labelled link as plain words", () => {
    expect(splitLinks(`Read the [Tech overview](${A}) first.`)).toEqual({ text: "Read the Tech overview first.", links: [button("Tech overview", A)] });
  });

  it("takes a bare link out with the space before it and names its button by the host", () => {
    expect(splitLinks(`See ${B} for more`)).toEqual({ text: "See for more", links: [button("Open page · example.org", B)] });
  });

  it("gives the punctuation right after a bare link to the sentence", () => {
    for (const mark of [".", ",", ":", ";", "!", "?", ")", "]"]) {
      expect(splitLinks(`Look here ${A}${mark} Then go`)).toEqual({ text: `Look here${mark} Then go`, links: [button("Open page · example.com", A)] });
    }
  });

  it("takes out the colon before a bare link", () => {
    expect(splitLinks(`Page written (five questions): ${A}. Left: check it.`)).toEqual({
      text: "Page written (five questions). Left: check it.",
      links: [button("Open page · example.com", A)],
    });
  });

  it("keeps two links in the order of the text", () => {
    expect(splitLinks(`First ${B} then [the plan](${A})`)).toEqual({ text: "First then the plan", links: [button("Open page · example.org", B), button("the plan", A)] });
  });

  it("gives one button for the same address twice, and none for one that is already open to tap", () => {
    expect(splitLinks(`[Plan](${A}) and ${A}`).links).toEqual([button("Plan", A)]);
    expect(splitLinks(`Plan: ${A}`, [A])).toEqual({ text: "Plan", links: [] });
  });

  it("leaves http: and javascript: as text", () => {
    for (const text of ["Old http://example.com/a page", "[x](http://example.com)", "[x](javascript:alert(1))", "http://example.com/?to=https://example.org"]) {
      expect(splitLinks(text)).toEqual({ text, links: [] });
    }
  });

  it("leaves a text without a link unchanged, line breaks and spaces included", () => {
    for (const text of ["", "Call  them: now.\n\n- ask()  ", "Only https:// here"]) expect(splitLinks(text)).toEqual({ text, links: [] });
  });

  it("keeps the line breaks and drops a line that held only a link", () => {
    expect(splitLinks(`Read:\n${A}\n- ${B}.\n\nThen write`).text).toBe("Read:\n\nThen write");
    expect(splitLinks(`  ${A}  `).text).toBe("");
  });

  it("keeps brackets that belong to the address and drops brackets that held only a link", () => {
    const wiki = "https://en.wikipedia.org/wiki/Stoa_(disambiguation)";
    expect(splitLinks(`See ${wiki}.`).links[0].href).toBe(wiki);
    expect(splitLinks(`[Wiki](${wiki})`)).toEqual({ text: "Wiki", links: [button("Wiki", wiki)] });
    expect(splitLinks(`The page (${A}) is up`).text).toBe("The page is up");
  });

  it("shows no address when it is the label itself", () => {
    expect(splitLinks(`See [${A}](${A}) now`)).toEqual({ text: "See now", links: [button("Open page · example.com", A)] });
  });
});
