import { ChartPrefsProvider } from "./components/ChartControls";
import { Nav } from "./components/Nav";
import { Toast } from "./components/Toast";
import { UpdateBar } from "./components/UpdateBar";
import { GoalDiagram } from "./screens/GoalDiagram";
import { GoalsScreen } from "./screens/Goals";
import { RoutinesScreen } from "./screens/Routines";
import { SettingsScreen } from "./screens/Settings";
import { useHashRoute, type Route } from "./useHashRoute";

/** The URL hash picks a tab: Goals (with its zoom levels), Routines, or Settings behind the gear. */
export function App() {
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
      <Toast />
      <UpdateBar />
    </>
  );
}

function TabScreen({ route }: { route: Route }) {
  switch (route.tab) {
    case "routines":
      return <RoutinesScreen />;
    case "settings":
      return <SettingsScreen />;
    default:
      if (route.parts[1]) return <GoalDiagram areaId={route.parts[0]} goalId={route.parts[1]} />;
      return <GoalsScreen areaId={route.parts[0]} />;
  }
}
