import { useMemo } from "react";
import { Header } from "../components/Header";
import { PlanChart } from "../components/PlanChart";
import { colorStyle, goalColors, goalHref, listedGoals } from "../format";
import { daysLeft, diagramModel, delayText, nowText } from "../goalDiagram";
import { withReachedMilestones } from "../goalModel";
import { planChart } from "../planChart";
import { useStoa } from "../state";
import { localDate } from "../time";

export function GoalsScreen() {
  const { config, checks } = useStoa();
  const today = localDate(new Date());
  const reached = useMemo(() => withReachedMilestones(config, checks), [config, checks]);
  const goals = listedGoals(config);
  const colors = goalColors(config);
  const chart = useMemo(() => planChart(reached, today), [reached, today]);

  return (
    <div>
      <Header title="Goals" />
      {goals.length === 0 ? (
        <p className="muted">No goals yet. The daily check-in creates them.</p>
      ) : (
        <>
          {chart && <PlanChart chart={chart} />}
          <ul className="goal-cards">
            {goals.map((h) => {
              const model = diagramModel(reached, checks, h.id, today);
              return (
                <li key={h.id}>
                  <a className="goal-card" href={goalHref(h.id)} style={colorStyle(colors.get(h.id)!)}>
                    <span className="dot" aria-hidden="true" />
                    <span className="goal-card-body">
                      <span className="goal-card-name">{h.name}</span>
                      <span className="goal-card-now">{model.now ? nowText(model.now) : "No next step yet"}</span>
                    </span>
                  <span className={model.lateDays > 0 ? "goal-card-side late" : "goal-card-side"}>
                    {model.lateDays > 0 ? (
                      <>
                        <strong>{delayText(model.lateDays)}</strong> <span>late</span>
                      </>
                    ) : model.upcoming ? (
                      <>
                        <strong>{daysLeft(model.upcoming.days)}</strong>
                        <span className="muted">{model.upcoming.step.label}</span>
                      </>
                    ) : null}
                  </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
