// Records docs/demo.gif: the README's demo of the app's core loop.
// Starts the dev server, opens the app in the installed Chrome at phone size with demo data
// and a frozen date, taps through it, and encodes the frames as a GIF.
// Rerun after a visible UI change: `npm run demo-gif`.
import { createServer } from "vite";
import { chromium } from "playwright-core";
import gifenc from "gifenc";
const { GIFEncoder, quantize, applyPalette } = gifenc;
import { PNG } from "pngjs";
import { writeFileSync, mkdirSync } from "node:fs";

const NOW = new Date("2026-11-25T10:30:00+01:00");
const FRAME_MS = 120;

const goals = [
  { id: "g-career", name: "Career", rank: 1, archived: false, color: "", weekly_cap_h: null },
  { id: "g-build", name: "Build", rank: 2, archived: false, color: "", weekly_cap_h: 5 },
  { id: "g-health", name: "Health", rank: 3, archived: false, color: "", weekly_cap_h: null },
];
const subGoals = [
  ["s-apply", "g-career", "Job applications"],
  ["s-learn", "g-career", "Learn TypeScript"],
  ["s-app", "g-build", "Side project"],
  ["s-gym", "g-health", "Gym"],
  ["s-run", "g-health", "Running"],
].map(([id, goal, name]) => ({ id, goal, name, archived: false, created: "" }));
const results = [
  { id: "r-apps", subGoal: "s-apply", name: "Send applications", type: "manual", every_days: 30, archived: false, target: 12, due: "2026-12-31" },
  { id: "r-gym", subGoal: "s-gym", name: "Gym twice a week", type: "routine", every_days: 3, archived: false, target: null, due: "" },
];

/** Demo sessions for the 30 days before NOW, the same every run. */
function demoSessions() {
  const out = [];
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let d = 30; d >= 1; d--) {
    const day = new Date(NOW.getTime() - d * 86400000);
    for (const [sub, chance, hours] of [["s-apply", 0.7, 1.5], ["s-learn", 0.5, 1], ["s-app", 0.6, 1.2], ["s-gym", 0.4, 1], ["s-run", 0.3, 0.6]]) {
      if (rand() > (d <= 7 ? chance + 0.2 : chance)) continue;
      const start = new Date(day);
      start.setHours(8 + Math.floor(rand() * 10), 0, 0, 0);
      const end = new Date(start.getTime() + (0.5 + rand()) * hours * 3600000);
      out.push({ type: "session", subGoal: sub, task: "", start: iso(start), end: iso(end), note: "" });
    }
  }
  return out;
}

/** ISO time with the +01:00 offset the app stores. */
function iso(d) {
  const local = new Date(d.getTime() + 3600000).toISOString().slice(0, 19);
  return `${local}+01:00`;
}

const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: "error" });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({ viewport: { width: 360, height: 720 }, deviceScaleFactor: 1, timezoneId: "Europe/Berlin", locale: "en-GB", colorScheme: "dark", serviceWorkers: "block" });
const page = await context.newPage();
await page.clock.install({ time: NOW });
await page.goto(url);
await page.evaluate(async ({ config, sessions, plan, checkDays }) => {
  const { Store } = await import("/src/db.ts");
  const store = await Store.open();
  await store.setConfig(config, false);
  await store.setPlan(plan, false);
  for (const s of sessions) await store.addEntry(s);
  for (const day of checkDays) await store.addCheck({ result: "r-apps", day, checked_at: `${day}T18:00:00+01:00`, note: "", minutes_since_last: 0, removed_at: "" });
}, { config: { goals, subGoals, results }, sessions: demoSessions(), checkDays: ["2026-11-03", "2026-11-07", "2026-11-12", "2026-11-18", "2026-11-21", "2026-11-24"], plan: { date: "2026-11-25", items: ["s-apply", "s-app", "s-gym", "s-learn"].map((subGoal) => ({ subGoal, task: "" })) } });
await page.reload();
await page.getByRole("button", { name: "Start Job applications" }).waitFor();

const frames = [];
async function hold(ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    frames.push(PNG.sync.read(await page.screenshot()));
    await new Promise((r) => setTimeout(r, FRAME_MS));
  }
}

await hold(1200);
await page.getByRole("button", { name: "Start Job applications" }).click();
await page.clock.fastForward(45000);
await hold(1800);
await page.getByRole("link", { name: "Goals" }).or(page.getByRole("button", { name: "Goals" })).first().click();
await hold(1500);
await page.getByRole("button", { name: "Month" }).click();
await hold(1500);
await page.getByRole("button", { name: /stacked/i }).click();
await hold(1800);
await page.getByRole("link", { name: "Results" }).or(page.getByRole("button", { name: "Results" })).first().click();
await hold(2000);

await browser.close();
await server.close();

const { width, height } = frames[0];
const gif = GIFEncoder();
for (const f of frames) {
  const palette = quantize(f.data, 128);
  gif.writeFrame(applyPalette(f.data, palette), width, height, { palette, delay: FRAME_MS });
}
gif.finish();
mkdirSync("docs", { recursive: true });
// DEMO_FRAMES=1 also writes every 10th frame to docs/frames/ to check the recording.
if (process.env.DEMO_FRAMES) {
  mkdirSync("docs/frames", { recursive: true });
  frames.forEach((f, i) => i % 10 === 0 && writeFileSync(`docs/frames/${i}.png`, PNG.sync.write(f)));
}
writeFileSync("docs/demo.gif", gif.bytes());
console.log(`docs/demo.gif: ${frames.length} frames, ${(gif.bytes().length / 1024).toFixed(0)} KB`);
