import { useEffect, useRef } from 'react';
import { SimEngine } from '../sim/SimEngine';

export function CanvasView() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const engine = new SimEngine(el);
    engine.start();

    return () => {
      engine.dispose();
    };
  }, []);

  return <div ref={containerRef} className="fixed inset-0 w-full h-full" />;
}
