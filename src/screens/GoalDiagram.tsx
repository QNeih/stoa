import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { AGENT_LABEL, agentLook, agentQuestion, agentResult, type AgentLook } from "../agent";
import { Header } from "../components/Header";
import { CheckIcon, ForkIcon, HandIcon, HourglassIcon, LoopIcon, NextIcon, OutcomeIcon, QuestionIcon, ResultIcon } from "../components/Icons";
import { Sheet } from "../components/Sheet";
import { calendarPage, goalStyle, shortDate } from "../format";
import { delay, diagramModel, type DiagramNode } from "../goalDiagram";
import { isOpen, repeatProgress, withReachedMilestones } from "../goalModel";
import { useStoa } from "../state";
import { splitLinks } from "../stepText";
import { localDate } from "../time";
import type { Milestone, Step } from "../types";
import { waiting } from "../waiting";

const STATE: Record<Step["kind"], string> = { done: "Done", current: "Open", repeat: "Repeat", next: "Next", decision: "Decision", fog: "Fog" };
const DOT_ICON_PX = 14;
const DOT_ICON: Record<Step["kind"], ReactNode> = {
  done: <CheckIcon size={DOT_ICON_PX} />,
  next: <NextIcon size={DOT_ICON_PX} />,
  repeat: <LoopIcon size={DOT_ICON_PX} />,
  decision: <ForkIcon size={DOT_ICON_PX} />,
  current: null,
  fog: null,
};
const AGENT_ICON: Record<AgentLook, ReactNode> = { "can take": <HandIcon />, prepared: <ResultIcon />, stuck: <QuestionIcon /> };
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

const lookOf = (step: Step): Step["kind"] => (isOpen(step) ? step.kind : "done");

function StepDot({ look, waits }: { look: Step["kind"]; waits: boolean }) {
  return (
    <span className="step-dot" aria-hidden="true">
      {waits ? <HourglassIcon size={DOT_ICON_PX} /> : DOT_ICON[look]}
    </span>
  );
}

function CalendarPage({ date }: { date: string }) {
  const page = calendarPage(date);
  return page ? (
    <span className="calendar-page">
      <span className="calendar-month">{page.month}</span>
      <span className="calendar-day">{page.day}</span>
    </span>
  ) : null;
}

function secondLine({ step, count, target, when }: DiagramNode, look: Step["kind"]): string {
  if (look === "done") return shortDate(step.done);
  const tally = look !== "repeat" ? "" : target ? `${count} / ${target}` : String(count);
  return [tally, waiting(step)?.text, when].filter(Boolean).join(" · ");
}

function Node({ node, now, onOpen }: { node: DiagramNode; now: boolean; onOpen: () => void }) {
  const { step, count, target, timeLeft } = node;
  const look = lookOf(step);
  const line = secondLine(node, look);
  const dated = look !== "done" && step.date;
  const agent = agentLook(step);
  const name = [step.label, now && "Now", STATE[look], line, dated && shortDate(step.date), agent && AGENT_LABEL[agent]].filter(Boolean).join(", ");
  return (
    <li className={["step", look, now && "now"].filter(Boolean).join(" ")}>
      <StepDot look={look} waits={!!waiting(step)} />
      <button className={now ? `node ${look} now` : `node ${look}`} onClick={onOpen} aria-label={name} aria-current={now ? "step" : undefined}>
        <span className="node-text">
          <span className="node-label">{step.label}</span>
          {line && (
            <span className="node-line">
              <span className="node-count">{line}</span>
              {look === "repeat" && target ? (
                <span className="bar">
                  <span style={{ width: `${Math.min(100, (count / target) * 100)}%` }} />
                </span>
              ) : null}
            </span>
          )}
        </span>
        {agent && (
          <span className={agent === "can take" ? "agent" : "agent waiting"} aria-hidden="true">
            {AGENT_ICON[agent]}
          </span>
        )}
        {dated && <CalendarPage date={step.date} />}
        {timeLeft !== null && (
          <span className="time-bar">
            <span style={{ width: `${timeLeft * 100}%` }} />
          </span>
        )}
      </button>
    </li>
  );
}

function SheetLink({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <a className="agent-link" href={href} target="_blank" rel="noopener noreferrer">
      {icon}
      <span>{children}</span>
    </a>
  );
}

function StepSheet({ step, milestone, onClose }: { step: Step; milestone: Milestone | null; onClose: () => void }) {
  const { config, checks } = useStoa();
  const look = lookOf(step);
  const items = step.kind === "repeat" ? repeatProgress(step, config.results, checks, config.stepItems).items : [];
  const result = agentResult(step);
  const question = agentQuestion(step);
  const wait = waiting(step);
  const { text, links } = splitLinks(step.detail, [result, question?.link ?? ""]);
  return (
    <Sheet label={step.label} onClose={onClose}>
      <h2>{step.label}</h2>
      {wait && <p className="muted">{wait.sinceText}</p>}
      {result && (
        <SheetLink href={result} icon={<ResultIcon />}>
          Open result
        </SheetLink>
      )}
      {question?.text && <p>{question.text}</p>}
      {question?.link && (
        <SheetLink href={question.link} icon={<QuestionIcon />}>
          Answer
        </SheetLink>
      )}
      {links.map((l) => (
        <SheetLink key={l.href} href={l.href} icon={<ResultIcon />}>
          {l.label}
        </SheetLink>
      ))}
      {look === "decision" && milestone?.gate && <p>{milestone.gate}</p>}
      {look === "done" && step.done && <p className="muted">Done {step.done}</p>}
      {step.date && look !== "done" && <p className="muted">{step.date}</p>}
      {text.trim() && <p className="step-text">{text}</p>}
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
