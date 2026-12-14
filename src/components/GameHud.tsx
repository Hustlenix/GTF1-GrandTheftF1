import React from 'react';
import type { CityCheckpoint } from '../game/geo';
import type { GamePhase, HudSnapshot, InputState } from '../game/types';
import { CityRadarPanel } from './CityRadarPanel';

interface GameHudProps {
  phase: GamePhase;
  hud: HudSnapshot;
  isCityMapOpen: boolean;
  checkpoints: CityCheckpoint[];
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onToggleMapViewMode: () => void;
  onToggleCityMap: (open: boolean) => void;
  onGridStartCheckpoint: (cp: CityCheckpoint) => void;
  onPlotRouteCheckpoint: (cp: CityCheckpoint) => Promise<void>;
  onClearRoute: () => void;
  onPause: () => void;
  onTouchInput: (partial: Partial<InputState>) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  phase,
  hud,
  isCityMapOpen,
  checkpoints,
  onStart,
  onResume,
  onRestart,
  onReturnTitle,
  onToggleMute,
  onCycleCamera,
  onToggleMapViewMode,
  onToggleCityMap,
  onGridStartCheckpoint,
  onPlotRouteCheckpoint,
  onClearRoute,
  onPause,
  onTouchInput,
}) => {
  const nitroPct = Math.max(0, Math.min(100, hud.nitro));

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* TITLE SCREEN */}
      {phase === 'title' && (
        <div className="pointer-events-auto flex h-full w-full flex-col justify-between p-5 pb-10 sm:p-8 sm:pb-10 md:p-12 md:pb-12">
          <div className="max-w-lg rounded-lg bg-slate-950/90 p-5 border border-white/15 shadow-2xl">
            <svg
              viewBox="0 0 400 86"
              className="w-72 md:w-96"
              aria-label="Formula Rocket: City Street Grand Prix"
            >
              <path
                d="M8 46 L46 22 L64 22 L38 46 L56 46 L24 68 L34 46 Z"
                fill="#dc2626"
                stroke="#0f172a"
                strokeWidth="2.5"
              />
              <path d="M2 54 L34 36 L45 36 L22 54 Z" fill="#38bdf8" />
              <text
                x="72"
                y="46"
                fill="#f8fafc"
                stroke="#0f172a"
                strokeWidth="4"
                paintOrder="stroke fill"
                fontFamily="Chakra Petch, sans-serif"
                fontWeight="700"
                fontSize="32"
                letterSpacing="1.5"
              >
                FORMULA ROCKET
              </text>
              <text
                x="74"
                y="70"
                fill="#fbbf24"
                stroke="#0f172a"
                strokeWidth="3"
                paintOrder="stroke fill"
                fontFamily="Chakra Petch, sans-serif"
                fontWeight="700"
                fontSize="14"
                letterSpacing="4"
              >
                CITY STREET GRAND PRIX
              </text>
            </svg>

            <div className="mt-2 font-mono-num text-xs text-sky-300">
              {hud.lat.toFixed(5)}°N, {hud.lng.toFixed(5)}°E · 8.2 KM LIVE CITY REPLICA
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="cursor-pointer rounded-md bg-red-600 px-7 py-3.5 font-display text-lg font-bold tracking-wider text-white shadow-[0_6px_24px_rgba(220,38,38,0.45)] transition-transform duration-150 hover:bg-red-500 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                START GRAND PRIX
              </button>
              <button
                type="button"
                onClick={onToggleMapViewMode}
                className="cursor-pointer rounded-md border border-white/20 bg-slate-900/90 px-4 py-3.5 font-display text-sm font-bold tracking-wider text-slate-100 hover:bg-slate-800"
              >
                {hud.mapViewMode === 'vector3d' ? 'MODE: 3D VECTOR' : 'MODE: SATELLITE'}
              </button>
            </div>
          </div>

          {/* Flat bottom control hint (raised above Google Maps copyright bar) */}
          <div className="inline-block self-start rounded-md bg-slate-950/88 px-3.5 py-2 text-xs md:text-sm font-medium tracking-wide text-slate-100 border border-white/10 shadow-lg">
            W / S Drive · A / D Steer · Space Drift · Shift Rocket Nitro · V 3D/Satellite · G City Radar · C Camera · R Reset
          </div>
        </div>
      )}

      {/* PLAYING HUD */}
      {phase === 'playing' && !isCityMapOpen && (
        <>
          {/* Top Row: Stunt Score & GPS Landmark (Left) + Utility Icons (Right) */}
          <div className="flex items-start justify-between gap-2 p-2.5 sm:p-4 md:p-6">
            <div className="max-w-[46vw] sm:max-w-xs rounded-md bg-slate-950/88 px-2.5 py-1.5 sm:px-4 sm:py-2.5 border border-white/15 shadow-lg">
              <div className="flex items-baseline gap-2.5 sm:gap-4">
                <div>
                  <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-widest text-amber-400">
                    Score
                  </div>
                  <div
                    data-testid="hud-score"
                    className="font-mono-num text-lg sm:text-2xl font-bold leading-tight text-white"
                  >
                    {hud.score}
                  </div>
                </div>
                <div className="h-5 sm:h-7 w-px bg-white/15" />
                <div>
                  <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-widest text-sky-400">
                    Rings
                  </div>
                  <div
                    data-testid="hud-rings"
                    className="font-mono-num text-base sm:text-xl font-bold leading-tight text-white"
                  >
                    {hud.ringsCollected}/{hud.totalRings}
                  </div>
                </div>
              </div>
              <div className="mt-1 flex items-center gap-1 text-[11px] sm:text-xs font-medium text-slate-200">
                <span className="truncate">{hud.districtName}</span>
                <span className="shrink-0 font-mono-num text-sky-300">({hud.nearestDistanceM}m)</span>
              </div>
              <div
                data-testid="hud-coords"
                className="mt-0.5 hidden sm:block font-mono-num text-[10px] text-slate-400"
              >
                {hud.lat.toFixed(5)}°N, {hud.lng.toFixed(5)}°E · HDG {hud.headingDeg}°
              </div>
              {hud.routeSummary && (
                <div
                  data-testid="hud-route"
                  className="mt-1 truncate font-mono-num text-[10px] font-semibold text-amber-300"
                >
                  GP CIRCUIT → {hud.routeSummary.destinationName} ({hud.routeSummary.distanceText})
                </div>
              )}
            </div>

            {/* Fleeting Stunt Callout */}
            {hud.lastStuntLabel && (
              <div className="hidden sm:block rounded-md bg-amber-400 px-4 py-1.5 font-display text-lg font-bold tracking-wide text-slate-950 shadow-lg">
                {hud.lastStuntLabel}
              </div>
            )}

            {/* Top-right utility buttons */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMapViewMode();
                }}
                aria-label="Toggle 3D Vector or Satellite View (V)"
                title="Toggle 3D Vector or Satellite View (V)"
                className="hidden sm:flex h-10 cursor-pointer items-center gap-1.5 rounded-md bg-slate-950/88 border border-white/15 px-3 font-display text-xs font-bold tracking-wider text-sky-300 hover:bg-slate-900 active:scale-95"
              >
                {hud.mapViewMode === 'vector3d' ? '3D CITY' : 'SATELLITE'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleCityMap(true);
                }}
                aria-label="Open City Radar Map (G)"
                title="Open 8.2 km City Radar & Circuit Planner (G)"
                className="flex h-8 sm:h-10 cursor-pointer items-center gap-1 rounded-md bg-slate-950/88 border border-amber-400/35 px-2 sm:px-3 font-display text-[11px] sm:text-xs font-bold tracking-wider text-amber-300 hover:bg-slate-900 active:scale-95"
              >
                RADAR
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleCamera();
                }}
                aria-label="Switch Camera (C)"
                title="Switch Camera (C)"
                className="flex h-8 w-8 sm:h-10 sm:w-10 cursor-pointer items-center justify-center rounded-md bg-slate-950/88 border border-white/15 text-slate-100 hover:bg-slate-900 active:scale-95"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={hud.muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
                title={hud.muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
                className="flex h-8 w-8 sm:h-10 sm:w-10 cursor-pointer items-center justify-center rounded-md bg-slate-950/88 border border-white/15 text-slate-100 hover:bg-slate-900 active:scale-95"
              >
                {hud.muted ? (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5 text-rose-400" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M11 5L6 9H2v6h4l5 4V5z" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M11 5L6 9H2v6h4l5 4V5z" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPause();
                }}
                aria-label="Pause Game (P)"
                title="Pause Game (P)"
                className="flex h-8 w-8 sm:h-10 sm:w-10 cursor-pointer items-center justify-center rounded-md bg-slate-950/88 border border-white/15 text-slate-100 hover:bg-slate-900 active:scale-95"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              </button>
            </div>
          </div>

          {/* Bottom Row: raised pb-8 so Google Maps logo & Map Data attribution stay completely unobscured */}
          <div className="flex items-end justify-between p-3 pb-8 sm:p-4 sm:pb-8 md:p-6 md:pb-8">
            <div className="pointer-events-auto flex items-center gap-2 md:hidden">
              <button
                type="button"
                aria-label="Steer Left"
                onPointerDown={() => onTouchInput({ steer: 1 })}
                onPointerUp={() => onTouchInput({ steer: 0 })}
                onPointerLeave={() => onTouchInput({ steer: 0 })}
                className="flex h-12 w-12 items-center justify-center rounded-md bg-slate-950/88 border border-white/20 text-lg font-bold text-white"
              >
                ◀
              </button>
              <button
                type="button"
                aria-label="Steer Right"
                onPointerDown={() => onTouchInput({ steer: -1 })}
                onPointerUp={() => onTouchInput({ steer: 0 })}
                onPointerLeave={() => onTouchInput({ steer: 0 })}
                className="flex h-12 w-12 items-center justify-center rounded-md bg-slate-950/88 border border-white/20 text-lg font-bold text-white"
              >
                ▶
              </button>
            </div>

            <div className="hidden md:block rounded bg-slate-950/82 px-3.5 py-1.5 text-xs font-medium text-slate-200 border border-white/10">
              Space Drift · Shift Nitro · V {hud.mapViewMode === 'vector3d' ? 'Satellite' : '3D'} · G Radar · C Cam ({hud.cameraMode}) · R Reset
            </div>

            <div className="flex flex-col-reverse items-end gap-2 md:flex-row md:items-end md:gap-3">
              <div className="pointer-events-auto flex items-center gap-2 md:hidden">
                <button
                  type="button"
                  aria-label="Rocket Boost"
                  onPointerDown={() => onTouchInput({ boost: true, throttle: 1 })}
                  onPointerUp={() => onTouchInput({ boost: false, throttle: 0 })}
                  onPointerLeave={() => onTouchInput({ boost: false, throttle: 0 })}
                  className="h-12 px-3.5 rounded-md bg-sky-500 font-display text-xs font-bold text-slate-950 shadow-lg"
                >
                  NITRO
                </button>
                <button
                  type="button"
                  aria-label="Throttle"
                  onPointerDown={() => onTouchInput({ throttle: 1 })}
                  onPointerUp={() => onTouchInput({ throttle: 0 })}
                  onPointerLeave={() => onTouchInput({ throttle: 0 })}
                  className="h-12 px-4 rounded-md bg-orange-500 font-display text-xs font-bold text-slate-950 shadow-lg"
                >
                  GAS
                </button>
              </div>

              {/* F1 Steering-Wheel Telemetry Cluster */}
              <div className="w-[164px] sm:w-auto sm:min-w-[220px] rounded-md bg-slate-950/88 px-3 py-2 sm:px-4 sm:py-3 border border-white/15 shadow-lg">
                <div className="mb-1.5 sm:mb-2.5 flex items-center gap-1" aria-hidden="true">
                  {Array.from({ length: 10 }).map((_, idx) => {
                    const threshold = (idx + 1) / 10;
                    const lit = hud.rpmRatio >= threshold;
                    const ledColor =
                      idx < 4
                        ? lit
                          ? 'bg-emerald-400'
                          : 'bg-slate-800'
                        : idx < 7
                          ? lit
                            ? 'bg-red-500'
                            : 'bg-slate-800'
                          : lit
                            ? 'bg-sky-400'
                            : 'bg-slate-800';
                    return <span key={idx} className={`h-1.5 flex-1 rounded-xs ${ledColor}`} />;
                  })}
                </div>

                <div className="flex items-baseline justify-between gap-2 sm:gap-4">
                  <div className="flex items-baseline gap-1 sm:gap-1.5">
                    <span
                      data-testid="hud-speed"
                      className="font-mono-num text-2xl sm:text-4xl font-bold leading-none text-white"
                    >
                      {hud.speedKmh}
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      KM/H
                    </span>
                  </div>
                  <div className="font-display text-sm sm:text-base font-bold text-amber-400">
                    G{hud.gear}
                  </div>
                </div>

                <div className="mt-1.5 sm:mt-2.5 flex items-center justify-between text-[9px] sm:text-[10px] font-semibold uppercase tracking-widest">
                  <span className={hud.isBoosting ? 'text-sky-300' : 'text-slate-300'}>
                    {hud.isBoosting ? 'Overdrive' : hud.isDrifting ? 'Drift +ERS' : 'Rocket ERS'}
                  </span>
                  <span data-testid="hud-nitro" className="font-mono-num text-sky-400">
                    {nitroPct}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 sm:h-2 w-full overflow-hidden rounded-sm bg-slate-800">
                  <div
                    className={`h-full transition-all duration-75 ${
                      hud.isBoosting ? 'bg-sky-300' : 'bg-sky-500'
                    }`}
                    style={{ width: `${nitroPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* 8.2 KM CITY RADAR & CIRCUIT PLANNER PANEL */}
      {phase === 'playing' && isCityMapOpen && (
        <CityRadarPanel
          lat={hud.lat}
          lng={hud.lng}
          headingDeg={hud.headingDeg}
          checkpoints={checkpoints}
          routeSummary={hud.routeSummary}
          onGridStartCheckpoint={onGridStartCheckpoint}
          onPlotRouteCheckpoint={onPlotRouteCheckpoint}
          onClearRoute={onClearRoute}
          onClose={() => onToggleCityMap(false)}
        />
      )}

      {/* PAUSE MODAL */}
      {phase === 'paused' && (
        <div className="pointer-events-auto flex h-full w-full items-center justify-center bg-slate-950/65 p-6">
          <div className="w-full max-w-sm rounded-lg border border-white/15 bg-slate-900 p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              Paused
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-md bg-slate-950/60 p-3 border border-white/10">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Score</div>
                <div className="font-mono-num text-xl font-bold text-white">{hud.score}</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Checkpoints</div>
                <div className="font-mono-num text-xl font-bold text-amber-400">
                  {hud.ringsCollected}/{hud.totalRings}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="cursor-pointer rounded-md bg-orange-500 px-4 py-2.5 font-display text-base font-bold text-slate-950 hover:bg-orange-400"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="cursor-pointer rounded-md bg-slate-800 px-4 py-2.5 font-medium text-slate-100 hover:bg-slate-700"
              >
                Restart Run
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="cursor-pointer rounded-md bg-slate-800/60 px-4 py-2.5 font-medium text-slate-300 hover:bg-slate-800"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
