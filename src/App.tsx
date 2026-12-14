import { APIProvider } from '@vis.gl/react-google-maps';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import {
  HAS_HARDWARE_WEBGL,
  MapsRocketArena,
  type CityArenaController,
} from './components/MapsRocketArena';
import { buildDefaultSectorCheckpoints, CITY_CENTER, type CityCheckpoint } from './game/geo';
import type { GamePhase, HudSnapshot, InputState, MapViewMode } from './game/types';

const INITIAL_MAP_VIEW_MODE: MapViewMode = HAS_HARDWARE_WEBGL ? 'vector3d' : 'satellite';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  nitro: 100,
  isBoosting: false,
  isDrifting: false,
  gear: 1,
  rpmRatio: 0.16,
  score: 0,
  ringsCollected: 0,
  totalRings: 12,
  airTime: 0,
  lastStuntLabel: '',
  districtName: 'Sector 0 · Origin Pin',
  cameraMode: 'chase',
  muted: false,
  lat: CITY_CENTER.lat,
  lng: CITY_CENTER.lng,
  headingDeg: 0,
  nearestDistanceM: 180,
  mapViewMode: INITIAL_MAP_VIEW_MODE,
  vector3dActive: false,
  routeSummary: null,
};

function getInitialPhase(): GamePhase {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
  }
  return 'title';
}

export default function App() {
  const controllerRef = useRef<CityArenaController | null>(null);
  const [phase, setPhase] = useState<GamePhase>(getInitialPhase);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [mapViewMode, setMapViewMode] = useState<MapViewMode>(INITIAL_MAP_VIEW_MODE);
  const [isCityMapOpen, setIsCityMapOpen] = useState(false);
  const [checkpoints, setCheckpoints] = useState<CityCheckpoint[]>(() =>
    buildDefaultSectorCheckpoints(),
  );
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const phaseRef = useRef<GamePhase>(phase);

  // Case A Demo Key Tier 2 Listener (persists across child unmounts)
  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const applyPhase = useCallback((nextPhase: GamePhase) => {
    phaseRef.current = nextPhase;
    document.body.dataset.state = nextPhase;
    setPhase(nextPhase);
    controllerRef.current?.setPhase(nextPhase);
  }, []);

  useEffect(() => {
    document.body.dataset.state = phaseRef.current;
  }, []);

  const handleStart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    applyPhase('playing');
  }, [applyPhase]);

  useEffect(() => {
    const onTitleKey = (e: KeyboardEvent) => {
      if (phaseRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStart();
      }
    };
    window.addEventListener('keydown', onTitleKey);
    return () => window.removeEventListener('keydown', onTitleKey);
  }, [handleStart]);

  const handleResume = useCallback(() => applyPhase('playing'), [applyPhase]);
  const handleRestart = useCallback(() => {
    setIsCityMapOpen(false);
    controllerRef.current?.restart();
    applyPhase('playing');
  }, [applyPhase]);
  const handleReturnTitle = useCallback(() => {
    setIsCityMapOpen(false);
    controllerRef.current?.restart();
    applyPhase('title');
  }, [applyPhase]);

  const handleTouchInput = useCallback((partial: Partial<InputState>) => {
    controllerRef.current?.setTouchInput(partial);
  }, []);

  const handleControllerReady = useCallback((ctrl: CityArenaController | null) => {
    controllerRef.current = ctrl;
  }, []);

  const handleGridStartCheckpoint = useCallback((cp: CityCheckpoint) => {
    controllerRef.current?.teleportToLatLng(cp.lat, cp.lng);
    setIsCityMapOpen(false);
  }, []);

  const handlePlotRouteCheckpoint = useCallback(async (cp: CityCheckpoint) => {
    if (controllerRef.current) {
      await controllerRef.current.plotRouteToCheckpoint(cp);
    }
  }, []);

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <main className="relative flex h-screen w-screen flex-col overflow-hidden bg-slate-950">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="relative flex-1 w-full overflow-hidden">
        <APIProvider apiKey={apiKey} region="IN" language="en">
          <MapsRocketArena
            initialPhase={phaseRef.current}
            mapViewMode={mapViewMode}
            isCityMapOpen={isCityMapOpen}
            checkpoints={checkpoints}
            onCheckpointsLoaded={setCheckpoints}
            onHudUpdate={setHud}
            onPhaseRequest={applyPhase}
            onMapViewModeChange={setMapViewMode}
            onCityMapOpenChange={setIsCityMapOpen}
            onControllerReady={handleControllerReady}
          />
        </APIProvider>

        <GameHud
          phase={phase}
          hud={hud}
          isCityMapOpen={isCityMapOpen}
          checkpoints={checkpoints}
          onStart={handleStart}
          onResume={handleResume}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
          onToggleMute={() => controllerRef.current?.toggleMute()}
          onCycleCamera={() => controllerRef.current?.cycleCamera()}
          onToggleMapViewMode={() => controllerRef.current?.toggleMapViewMode()}
          onToggleCityMap={(open) => controllerRef.current?.setCityMapOpen(open)}
          onGridStartCheckpoint={handleGridStartCheckpoint}
          onPlotRouteCheckpoint={handlePlotRouteCheckpoint}
          onClearRoute={() => controllerRef.current?.clearRoute()}
          onPause={() => applyPhase('paused')}
          onTouchInput={handleTouchInput}
        />
      </div>
    </main>
  );
}
