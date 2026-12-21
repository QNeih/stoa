import { useEffect, useState } from "react";
import { ColorSheet } from "../components/ColorSheet";
import { Header } from "../components/Header";
import { activeGoals, goalHref, goalStyle } from "../format";
import { loadGis } from "../googleAuth";
import { goalColor } from "../palette";
import { useStoa } from "../state";
import type { Goal } from "../types";

export function SettingsScreen() {
  const stoa = useStoa();
  const { account, signInNeeded, syncStatus: s, pending, signIn, signOut, sync, exportAll, config } = stoa;
  const [coloring, setColoring] = useState<Goal | null>(null);

  useEffect(() => {
    if (!account || signInNeeded) loadGis().catch(() => undefined);
  }, [account, signInNeeded]);

  const areas = activeGoals(config);
  const areaName = (id: string) => config.goals.find((g) => g.id === id)?.name ?? "";
  const parked = config.subGoals.filter((h) => !h.archived && h.status === "parked");
  const archivedAreas = config.goals.filter((g) => g.archived);
  const archivedGoals = config.subGoals.filter((h) => h.archived);

  return (
    <div>
      <Header title="Settings" />
      <section className="card stack">
        <h2>Google account</h2>
        {account ? (
          <>
            <p>
              Signed in as <strong>{account.email}</strong>
            </p>
            {signInNeeded && (
              <button className="primary" onClick={() => void signIn()}>
                Sign in again
              </button>
            )}
            <button onClick={() => void signOut()}>Sign out</button>
          </>
        ) : (
          <>
            <p className="muted small">
              Stoa keeps your goals and routines in a sheet named "Stoa" in your own Google Drive. It can see only the files it created.
            </p>
            <button className="primary" onClick={() => void signIn()}>
              Sign in with Google
            </button>
          </>
        )}
      </section>
      <section className="card stack">
        <h2>Sync</h2>
        <p>{s ? `${s.ok ? "Last sync" : "Last try"} ${new Date(s.at).toLocaleString()}: ${s.message}` : "Not synced yet."}</p>
        <p className="muted small">{pending ? `${pending} change(s) waiting to be written.` : "Nothing waiting."}</p>
        <button disabled={!account} onClick={() => void sync()}>
          Sync now
        </button>
      </section>
      <section className="card stack">
        <h2>Backup</h2>
        <p className="muted small">Downloads everything on this phone as one JSON file.</p>
        <button onClick={exportAll}>Export</button>
      </section>

      {areas.length > 0 && (
        <section>
          <h2>Area colours</h2>
          <ul className="list">
            {areas.map((g) => (
              <li key={g.id}>
                <button type="button" className="area-color" style={goalStyle(g)} onClick={() => setColoring(g)}>
                  <span className="dot" aria-hidden="true" />
                  {g.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {parked.length > 0 && (
        <section>
          <h2>Parked goals</h2>
          <ul className="list">
            {parked.map((h) => (
              <li key={h.id} className="row">
                <a href={goalHref(h.id)}>{h.name}</a>
                <span className="muted small">{areaName(h.goal)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(archivedAreas.length > 0 || archivedGoals.length > 0) && (
        <section>
          <h2>Archived</h2>
          <ul className="list">
            {archivedAreas.map((g) => (
              <li key={g.id} className="row">
                <span>
                  {g.name} <span className="muted small">Area</span>
                </span>
                <button className="link" onClick={() => void stoa.setGoalArchived(g.id, false)}>
                  Restore
                </button>
              </li>
            ))}
            {archivedGoals.map((h) => (
              <li key={h.id} className="row">
                <span>
                  {h.name} <span className="muted small">{areaName(h.goal)}</span>
                </span>
                <button className="link" onClick={() => void stoa.setSubGoalArchived(h.id, false)}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <GithubToken />

      {coloring && (
        <ColorSheet
          title={`Colour of ${coloring.name}`}
          color={goalColor(coloring)}
          onColor={(key) => void stoa.setGoalColor(coloring.id, key)}
          onClose={() => setColoring(null)}
        />
      )}
    </div>
  );
}

function GithubToken() {
  const { githubToken, setGithubToken } = useStoa();
  const [draft, setDraft] = useState("");
  return (
    <section className="card stack">
      <h2>GitHub token</h2>
      <p className="muted small">For the Builds tab: a fine-grained token with read-only access. It stays on this phone and is never synced or exported.</p>
      {githubToken ? (
        <div className="row">
          <span>Token saved</span>
          <button onClick={() => void setGithubToken("")}>Remove</button>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            void setGithubToken(draft);
            setDraft("");
          }}
        >
          <input type="password" aria-label="GitHub token" autoComplete="off" placeholder="github_pat_…" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button type="submit" className="primary" disabled={!draft.trim()}>
            Save token
          </button>
        </form>
      )}
    </section>
  );
}
