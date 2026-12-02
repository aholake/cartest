import { CanvasView } from './components/CanvasView';
import { HudOverlay } from './components/HudOverlay';

export function App() {
  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <CanvasView />
      <HudOverlay />
    </main>
  );
}

export default App;
