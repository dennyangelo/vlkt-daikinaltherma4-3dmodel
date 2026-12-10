import { useCallback, useEffect, useMemo, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { HeatPumpViewport } from './scene/HeatPumpViewport';
import {
  AirflowVisibilityPreset,
  CABINET_COLOR_PRESETS,
  CameraPreset,
  CinematicShotId,
  DEFAULT_LOGO_TRANSFORM,
  DEFAULT_SIDE_STICKER_TRANSFORM,
  DEFAULT_STUDIO_LIGHT_SETTINGS,
  FanSpeedPreset,
  LogoTransform,
  SideStickerTransform,
  StudioLightSettings,
} from './simulation/heatPumpKinematics';

export default function App() {
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [fanSpeed, setFanSpeed] = useState<FanSpeedPreset>('normaal');
  const [airflowLevel, setAirflowLevel] = useState<AirflowVisibilityPreset>('normaal');
  const [liveRpm, setLiveRpm] = useState<number>(620);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('cinema');
  const [cinemaShot, setCinemaShot] = useState<CinematicShotId | null>('low-hero');
  const [cameraPresetSeq, setCameraPresetSeq] = useState<number>(0);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [cabinetColor, setCabinetColor] = useState<string>(CABINET_COLOR_PRESETS[0].hex);
  const [studioLight, setStudioLight] = useState<StudioLightSettings>({
    ...DEFAULT_STUDIO_LIGHT_SETTINGS,
  });
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoStatus, setLogoStatus] = useState<'default' | 'loaded' | 'error'>('default');
  const [logoTransform, setLogoTransform] = useState<LogoTransform>({ ...DEFAULT_LOGO_TRANSFORM });
  const [sideStickerFile, setSideStickerFile] = useState<File | null>(null);
  const [sideStickerStatus, setSideStickerStatus] = useState<'none' | 'loaded' | 'error'>('none');
  const [sideStickerTransform, setSideStickerTransform] = useState<SideStickerTransform>({
    ...DEFAULT_SIDE_STICKER_TRANSFORM,
  });

  const handleToggleRunning = useCallback(() => {
    setIsRunning((prev) => !prev);
  }, []);

  const handleCameraPresetChange = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraPresetSeq((seq) => seq + 1);
  }, []);

  const handleUserOrbitStart = useCallback(() => {
    setCameraPreset((prev) => (prev === 'idle' || prev === 'cinema' ? 'hero' : prev));
  }, []);

  const handleLogoFileSelect = useCallback((file: File | null) => {
    setLogoFile(file);
    if (!file) {
      setLogoStatus('default');
    }
  }, []);

  const handleSideStickerFileSelect = useCallback((file: File | null) => {
    setSideStickerFile(file);
    if (!file) {
      setSideStickerStatus('none');
    } else {
      // Start centered and cleanly fitted with rounded cast-vinyl defaults, and swing camera to right-side view
      setSideStickerTransform({ ...DEFAULT_SIDE_STICKER_TRANSFORM });
      setCameraPreset('right');
      setCameraPresetSeq((seq) => seq + 1);
    }
  }, []);

  // Keyboard shortcuts: Space = start/stop fan, H = toggle Clean shot UI, C = Cinema, 0 = Idle, 1-5 = camera views
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleToggleRunning();
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'c' || e.key === 'C') {
        handleCameraPresetChange('cinema');
      } else if (e.key === '0') {
        handleCameraPresetChange('idle');
      } else if (e.key === '1') {
        handleCameraPresetChange('hero');
      } else if (e.key === '2') {
        handleCameraPresetChange('front');
      } else if (e.key === '3') {
        handleCameraPresetChange('side');
      } else if (e.key === '4') {
        handleCameraPresetChange('right');
      } else if (e.key === '5') {
        handleCameraPresetChange('fan');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCameraPresetChange, handleToggleRunning]);

  const controlTarget = useMemo(
    () => ({
      isRunning,
      fanSpeed,
      airflowLevel,
    }),
    [isRunning, fanSpeed, airflowLevel],
  );

  const activeColorLabel =
    CABINET_COLOR_PRESETS.find((p) => p.hex.toLowerCase() === cabinetColor.toLowerCase())?.label ??
    cabinetColor.toUpperCase();

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#05070B]"
      data-fan-running={isRunning ? 'true' : 'false'}
      data-fan-speed={fanSpeed}
      data-fan-rpm={liveRpm}
      data-airflow-level={airflowLevel}
      data-camera-preset={cameraPreset}
      data-cinema-shot={cinemaShot ?? 'none'}
      data-cabinet-color={cabinetColor}
      data-logo-status={logoStatus}
      data-side-sticker-status={sideStickerStatus}
      data-clean-shot={dockCollapsed ? 'true' : 'false'}
    >
      {/* Full-viewport 3D Three.js Scene */}
      <HeatPumpViewport
        controlTarget={controlTarget}
        cameraPreset={cameraPreset}
        cameraPresetSeq={cameraPresetSeq}
        cabinetColor={cabinetColor}
        studioLight={studioLight}
        logoFile={logoFile}
        logoTransform={logoTransform}
        sideStickerFile={sideStickerFile}
        sideStickerTransform={sideStickerTransform}
        onLiveRpmChange={setLiveRpm}
        onLogoStatusChange={setLogoStatus}
        onSideStickerStatusChange={setSideStickerStatus}
        onCinemaShotChange={setCinemaShot}
        onUserOrbitStart={handleUserOrbitStart}
      />

      {/* Minimal Top-Left Architectural Title Lockup (hidden in Clean shot mode) */}
      <header
        aria-hidden={dockCollapsed}
        className={`pointer-events-none fixed left-5 top-5 z-10 transition-opacity duration-200 sm:left-7 sm:top-6 ${
          dockCollapsed ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <h1 className="text-lg font-bold tracking-tight text-[#F4F6FA] sm:text-xl">
          Daikin Altherma 4
        </h1>
        <div className="mt-0.5 flex items-center gap-2 text-xs font-medium text-[#9BA3B4]">
          <span>Warmtepomp buitenunit</span>
          <span aria-hidden="true">·</span>
          <span>{activeColorLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{liveRpm} RPM</span>
        </div>
        {(logoStatus === 'error' || sideStickerStatus === 'error') && (
          <p className="mt-1.5 text-xs font-medium text-[#F87171]">
            Afbeelding kon niet worden geladen. Kies een PNG, SVG, JPG of WebP bestand.
          </p>
        )}
      </header>

      {/* Collapsible Bottom-Center Control Dock */}
      <ControlDock
        isRunning={isRunning}
        fanSpeed={fanSpeed}
        airflowLevel={airflowLevel}
        cameraPreset={cameraPreset}
        dockCollapsed={dockCollapsed}
        cabinetColor={cabinetColor}
        studioLight={studioLight}
        logoName={logoFile?.name ?? null}
        logoTransform={logoTransform}
        sideStickerName={sideStickerFile?.name ?? null}
        sideStickerTransform={sideStickerTransform}
        onToggleRunning={handleToggleRunning}
        onFanSpeedChange={setFanSpeed}
        onAirflowLevelChange={setAirflowLevel}
        onCameraPresetChange={handleCameraPresetChange}
        onCabinetColorChange={setCabinetColor}
        onStudioLightChange={setStudioLight}
        onLogoFileSelect={handleLogoFileSelect}
        onLogoTransformChange={setLogoTransform}
        onSideStickerFileSelect={handleSideStickerFileSelect}
        onSideStickerTransformChange={setSideStickerTransform}
        onToggleDockCollapsed={() => setDockCollapsed((prev) => !prev)}
      />
    </main>
  );
}
