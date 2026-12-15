import { ChartPrefsProvider } from "./components/ChartControls";
import { Nav } from "./components/Nav";
import { StillGoingDialog } from "./components/StillGoingDialog";
import { Toast } from "./components/Toast";
import { UpdateBar } from "./components/UpdateBar";
import { GoalDiagram } from "./screens/GoalDiagram";
import { GoalsScreen } from "./screens/Goals";
import { LogScreen } from "./screens/Log";
import { ResultsScreen } from "./screens/Results";
import { RoutinesScreen } from "./screens/Routines";
import { SessionForm } from "./screens/SessionForm";
import { SettingsScreen } from "./screens/Settings";
import { TrackerScreen } from "./screens/Tracker";
import { useStoa } from "./state";
import { useHashRoute, type Route } from "./useHashRoute";

/** The URL hash picks a tab; a running timer shows on its Tracker card, never over other tabs. */
export function App() {
  const { timer, stillGoingOpen } = useStoa();
  const route = useHashRoute();
  return (
    <>
      <div className="shell">
        <main>
          <ChartPrefsProvider>
            <TabScreen route={route} />
          </ChartPrefsProvider>
        </main>
        <Nav active={route.tab} />
      </div>
      {timer && stillGoingOpen && <StillGoingDialog timer={timer} />}
      <Toast />
      <UpdateBar />
    </>
  );
}

function TabScreen({ route }: { route: Route }) {
  switch (route.tab) {
    case "time": // The old Time tab, now Goals.
    case "goals":
      if (route.parts[1]) return <GoalDiagram areaId={route.parts[0]} goalId={route.parts[1]} />;
      return <GoalsScreen areaId={route.parts[0]} />;
    case "routines":
      return <RoutinesScreen />;
    case "results":
      return <ResultsScreen />;
    case "log":
      // Keyed so switching between sessions starts the form afresh.
      return route.sub ? <SessionForm key={`${route.sub}/${route.id}`} id={route.id} /> : <LogScreen />;
    case "settings":
      return <SettingsScreen />;
    default: // The Tracker, also for the old #/today.
      return <TrackerScreen />;
  }
}
