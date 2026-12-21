import { Nav } from "./components/Nav";
import { Toast } from "./components/Toast";
import { UpdateBar } from "./components/UpdateBar";
import { BuildsScreen } from "./screens/Builds";
import { GoalDiagram } from "./screens/GoalDiagram";
import { GoalsScreen } from "./screens/Goals";
import { RoutinesScreen } from "./screens/Routines";
import { SettingsScreen } from "./screens/Settings";
import { useStoa } from "./state";
import { useHashRoute, type Route } from "./useHashRoute";

export function App() {
  const route = useHashRoute();
  return (
    <>
      <div className="shell">
        <main>
          <TabScreen route={route} />
        </main>
        <Nav active={route.tab} />
      </div>
      <Toast />
      <UpdateBar />
    </>
  );
}

function TabScreen({ route }: { route: Route }) {
  const { config } = useStoa();
  switch (route.tab) {
    case "routines":
      return <RoutinesScreen />;
    case "builds":
      return <BuildsScreen />;
    case "settings":
      return <SettingsScreen />;
    default: {
      const [first, second] = route.parts;
      const goalId = second ?? (config.subGoals.some((h) => h.id === first) ? first : undefined);
      return goalId ? <GoalDiagram key={goalId} goalId={goalId} /> : <GoalsScreen />;
    }
  }
}
