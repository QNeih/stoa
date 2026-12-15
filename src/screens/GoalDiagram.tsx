import { useMemo, useState } from "react";
import { GoalStepsChart } from "../components/GoalStepsChart";
import { OutcomeIcon } from "../components/Icons";
import { Header } from "../components/Header";
import { goalHref, goalStyle } from "../format";
import { diagramModel, type DiagramNode } from "../goalDiagram";
import { repeatProgress, withReachedMilestones } from "../goalModel";
import { useStoa } from "../state";
import { localDate } from "../time";
import type { Milestone, Step } from "../types";

const STATE: Record<Step["kind"], string> = { done: "Done", current: "Now", repeat: "Repeat", next: "Next", decision: "Decision", fog: "Fog" };

/**
 * One goal's step diagram (`#/goals/<area id>/<goal id>`), read-only: the Next card in the accent colour,
 * a line for the nearest dated step, then the path of steps grouped by milestone. A node shows only its
 * label, state and counter; a tap opens its details in a bottom sheet. The area's colour tints the path.
 */
export function GoalDiagram({ areaId, goalId }: { areaId: string; goalId: string }) {
  const { config, checks } = useStoa();
  const area = config.goals.find((g) => g.id === areaId);
  const goal = config.subGoals.find((h) => h.id === goalId);
  const [open, setOpen] = useState<Step | null>(null);
  const today = localDate(new Date());
  const reached = useMemo(() => withReachedMilestones(config, checks), [config, checks]);
  const model = useMemo(() => diagramModel(reached, checks, goalId, today), [reached, checks, goalId, today]);

  if (!area || !goal || goal.goal !== area.id) {
    return (
      <div>
        <Header title="Goals" />
        <p className="muted">This goal does not exist.</p>
        <a href="#/goals">Back to goals</a>
      </div>
    );
  }

  const milestoneOf = (s: Step) => reached.milestones.find((m) => m.id === s.milestone) ?? null;

  return (
    <div style={goalStyle(area)}>
      <Header title="Goals">
        <a className="link back" href={goalHref(area.id)}>
          ‹ {area.name}
        </a>
      </Header>
      <h2 className="diagram-title">{goal.name}</h2>
      <GoalStepsChart area={area} goal={goal} />

      {model.next ? (
        <button className="next-card" onClick={() => setOpen(model.next)}>
          <span className="next-tag">Next</span>
          <span className="next-label">{model.next.label}</span>
        </button>
      ) : (
        <p className="muted">No next step yet.</p>
      )}
      {model.upcoming && (
        <p className="upcoming muted">
          {model.upcoming.step.label} · {model.upcoming.when}
        </p>
      )}

      {model.groups.map((g) => (
        <section key={g.milestone?.id ?? "loose"} className="path">
          {g.milestone && <MilestoneHead milestone={g.milestone} />}
          <ol>
            {g.steps.map((n) => (
              <Node key={n.step.id} node={n} onOpen={() => setOpen(n.step)} />
            ))}
          </ol>
        </section>
      ))}

      {open && <StepSheet step={open} milestone={milestoneOf(open)} onClose={() => setOpen(null)} />}
    </div>
  );
}

function MilestoneHead({ milestone }: { milestone: Milestone }) {
  const late = milestone.forecast && milestone.forecast > milestone.planned;
  return (
    <h3 className="milestone">
      <span>{milestone.done ? `${milestone.name} ✓` : milestone.name}</span>
      <span className="muted">
        {milestone.planned}
        {late && ` → ${milestone.forecast}`}
      </span>
    </h3>
  );
}

function Node({ node, onOpen }: { node: DiagramNode; onOpen: () => void }) {
  const { step, count, target, when } = node;
  const tally = target ? `${count} / ${target}` : String(count);
  const counter = step.kind === "repeat" ? (when ? `${tally} · ${when}` : tally) : step.kind === "done" ? step.done : when;
  return (
    <li>
      <button className={`node ${step.kind}`} onClick={onOpen}>
        <span className="node-label">{step.label}</span>
        <span className="node-state">{STATE[step.kind]}</span>
        {counter && <span className="node-count">{counter}</span>}
        {step.kind === "repeat" && target ? (
          <span className="bar" role="presentation">
            <span style={{ width: `${Math.min(100, (count / target) * 100)}%` }} />
          </span>
        ) : null}
      </button>
    </li>
  );
}

function StepSheet({ step, milestone, onClose }: { step: Step; milestone: Milestone | null; onClose: () => void }) {
  const { config, checks } = useStoa();
  const items = step.kind === "repeat" ? repeatProgress(step, config.results, checks, config.stepItems).items : [];
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={step.label} onClick={(e) => e.stopPropagation()}>
        <h2>{step.label}</h2>
        {step.kind === "decision" && milestone?.gate && <p>{milestone.gate}</p>}
        {step.kind === "done" && step.done && <p className="muted">Done {step.done}</p>}
        {step.date && !step.done && <p className="muted">{step.date}</p>}
        {step.detail && <p>{step.detail}</p>}
        {step.branches.length > 0 && (
          <ul className="branches">
            {step.branches.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
        {step.kind === "repeat" && (
          <ul className="list">
            {items.map((i) => (
              <li key={i.id} className="row">
                <span>
                  {i.label || "Done"}
                  <span className="muted"> · {i.day}</span>
                </span>
                <OutcomeIcon outcome={i.outcome} />
              </li>
            ))}
          </ul>
        )}
        <button className="link" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
