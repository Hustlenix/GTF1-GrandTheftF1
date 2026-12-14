import React, { useState } from 'react';
import { CITY_CENTER, type CityCheckpoint } from '../game/geo';
import type { RouteSummary } from '../game/types';

interface CityRadarPanelProps {
  lat: number;
  lng: number;
  headingDeg: number;
  checkpoints: CityCheckpoint[];
  routeSummary: RouteSummary | null;
  onGridStartCheckpoint: (cp: CityCheckpoint) => void;
  onPlotRouteCheckpoint: (cp: CityCheckpoint) => Promise<void>;
  onClearRoute: () => void;
  onClose: () => void;
}

export const CityRadarPanel: React.FC<CityRadarPanelProps> = ({
  lat,
  lng,
  headingDeg,
  checkpoints,
  routeSummary,
  onGridStartCheckpoint,
  onPlotRouteCheckpoint,
  onClearRoute,
  onClose,
}) => {
  const [plottingId, setPlottingId] = useState<string | null>(null);

  const handlePlot = async (cp: CityCheckpoint) => {
    setPlottingId(cp.id);
    try {
      await onPlotRouteCheckpoint(cp);
    } finally {
      setPlottingId(null);
    }
  };

  return (
    <aside
      aria-label="City Radar and Grand Prix Circuit Planner"
      className="pointer-events-auto fixed right-4 top-4 bottom-8 z-20 flex w-[calc(100%-2rem)] max-w-sm flex-col rounded-lg border border-white/15 bg-slate-950/92 p-4 text-slate-100 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-sky-400">
            8.2 km Satellite Replica
          </div>
          <h2 className="font-display text-lg font-bold tracking-wide text-white">
            City Radar &amp; F1 Circuit
          </h2>
          <div className="mt-0.5 font-mono-num text-[11px] text-slate-400">
            Car: {lat.toFixed(5)}°N, {lng.toFixed(5)}°E · HDG {headingDeg}°
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close City Radar"
          className="cursor-pointer rounded-md border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          ESC
        </button>
      </div>

      <p className="mt-2.5 text-xs text-slate-300">
        Click any street on the satellite map to drop your F1 Rocket Car there, or pick a live checkpoint below to plot a street circuit.
      </p>

      {routeSummary && (
        <div className="mt-3 rounded-md border border-sky-400/35 bg-sky-950/50 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-sky-300">
                Active Street Circuit
              </div>
              <div className="text-xs font-semibold text-white">
                {routeSummary.destinationName}
              </div>
              <div className="font-mono-num text-[11px] text-sky-200">
                {routeSummary.distanceText} · {routeSummary.durationText}
              </div>
            </div>
            <button
              type="button"
              onClick={onClearRoute}
              className="cursor-pointer rounded bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
        {checkpoints.length === 0 ? (
          <div className="rounded-md border border-white/10 bg-slate-900/70 p-3 text-xs text-slate-400">
            Origin Pin: {CITY_CENTER.lat.toFixed(5)}°N, {CITY_CENTER.lng.toFixed(5)}°E
          </div>
        ) : (
          checkpoints.map((cp, idx) => (
            <div
              key={cp.id}
              className="rounded-md border border-white/10 bg-slate-900/80 p-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">
                    <span className="mr-1.5 inline-block rounded bg-sky-500/20 px-1.5 py-0.5 font-mono-num text-[10px] text-sky-300">
                      #{idx + 1}
                    </span>
                    {cp.name}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-400">
                    {cp.subtitle}
                  </div>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onGridStartCheckpoint(cp)}
                  className="flex-1 cursor-pointer rounded bg-red-600 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-red-500"
                >
                  Drop Car
                </button>
                <button
                  type="button"
                  disabled={plottingId === cp.id}
                  onClick={() => void handlePlot(cp)}
                  className="flex-1 cursor-pointer rounded border border-sky-400/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {plottingId === cp.id ? 'Routing...' : 'Plot Route'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <button
        type="button"
        onClick={onClose}
        className="mt-3 w-full cursor-pointer rounded-md bg-amber-400 px-4 py-2.5 font-display text-sm font-bold tracking-wider text-slate-950 hover:bg-amber-300"
      >
        DRIVE IN COCKPIT (G)
      </button>
    </aside>
  );
};
