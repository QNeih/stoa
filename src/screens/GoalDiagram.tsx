import { useLayoutEffect, useMemo, useState } from "react";
import { Header } from "../components/Header";
import { OutcomeIcon } from "../components/Icons";
import { Sheet } from "../components/Sheet";
import { goalStyle, shortDate } from "../format";
import { delay, diagramModel, type DiagramNode } from "../goalDiagram";
import { repeatProgress, withReachedMilestones } from "../goalModel";
import { useStoa } from "../state";
import { localDate } from "../time";
import type { Milestone, Step } from "../types";

const STATE: Record<Step["kind"], string> = { done: "Done", current: "Open", repeat: "Repeat", next: "Next", decision: "Decision", fog: "Fog" };
export const PEEK_PX = 36;

export function GoalDiagram({ goalId }: { goalId: string }) {
  const { config, checks } = useStoa();
  const goal = config.subGoals.find((h) => h.id === goalId);
  const area = config.goals.find((g) => g.id === goal?.goal);
  const [open, setOpen] = useState<Step | null>(null);
  const today = localDate(new Date());
  const reached = useMemo(() => withReachedMilestones(config, checks), [config, checks]);
  const model = useMemo(() => diagramModel(reached, checks, goalId, today), [reached, checks, goalId, today]);
  const nowId = model.now?.step.id;

  useLayoutEffect(() => {
    const node = nowId ? document.querySelector<HTMLElement>(".node.now") : null;
    if (!node) {
      document.documentElement.scrollTop = 0;
      return;
    }
    const header = document.querySelector<HTMLElement>("header.top");
    node.style.scrollMarginTop = `${(header?.offsetHeight ?? 0) + PEEK_PX}px`;
    node.scrollIntoView({ block: "start" });
  }, [goalId, !!nowId]);

  if (!area || !goal) {
    return (
      <div>
        <Header title="Goals" />
        <p className="muted">This goal does not exist. Open the Goals tab to see your goals.</p>
      </div>
    );
  }

  const milestoneOf = (s: Step) => reached.milestones.find((m) => m.id === s.milestone) ?? null;

  return (
    <div style={goalStyle(area)} className="goal-screen">
      <Header title={goal.name} />
      {!model.now && <p className="muted">No next step yet.</p>}
      {model.groups.map((g) => (
        <section key={g.milestone?.id ?? "loose"} className="path">
          {g.milestone && <MilestoneHead milestone={g.milestone} />}
          <ol>
            {g.steps.map((n) => (
              <Node key={n.step.id} node={n} now={n.step.id === nowId} onOpen={() => setOpen(n.step)} />
            ))}
          </ol>
        </section>
      ))}
      {open && <StepSheet step={open} milestone={milestoneOf(open)} onClose={() => setOpen(null)} />}
    </div>
  );
}

function MilestoneHead({ milestone }: { milestone: Milestone }) {
  const late = !milestone.done && delay(milestone) > 0;
  return (
    <h3 className="milestone">
      <span>{milestone.done ? `${milestone.name} ✓` : milestone.name}</span>
      {milestone.planned && (
        <span className={late ? "late" : "muted"}>
          {shortDate(milestone.planned)}
          {late && ` → ${shortDate(milestone.forecast)}`}
        </span>
      )}
    </h3>
  );
}

function Node({ node, now, onOpen }: { node: DiagramNode; now: boolean; onOpen: () => void }) {
  const { step, count, target, when } = node;
  const tally = target ? `${count} / ${target}` : String(count);
  const counter = step.kind === "repeat" ? (when ? `${tally} · ${when}` : tally) : step.kind === "done" ? step.done : when;
  return (
    <li>
      <button className={now ? `node ${step.kind} now` : `node ${step.kind}`} onClick={onOpen} aria-current={now ? "step" : undefined}>
        <span className="node-label">{step.label}</span>
        <span className="node-state">{now ? "Now" : STATE[step.kind]}</span>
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
    <Sheet label={step.label} onClose={onClose}>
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
    </Sheet>
  );
}
