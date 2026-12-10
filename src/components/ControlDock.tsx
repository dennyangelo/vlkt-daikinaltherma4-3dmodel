import { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Fan,
  Flame,
  Power,
  RotateCcw,
  SlidersHorizontal,
  Sticker,
  Sun,
  Tag,
  Video,
  X,
} from 'lucide-react';
import {
  AirflowVisibilityPreset,
  CABINET_COLOR_PRESETS,
  CameraPreset,
  DEFAULT_LOGO_TRANSFORM,
  DEFAULT_SIDE_STICKER_TRANSFORM,
  DEFAULT_STUDIO_LIGHT_SETTINGS,
  FanSpeedPreset,
  LogoTransform,
  SideStickerTransform,
  StudioLightSettings,
  VinylFinishPreset,
} from '../simulation/heatPumpKinematics';

export interface ControlDockProps {
  isRunning: boolean;
  fanSpeed: FanSpeedPreset;
  airflowLevel: AirflowVisibilityPreset;
  cameraPreset: CameraPreset;
  dockCollapsed: boolean;
  cabinetColor: string;
  studioLight: StudioLightSettings;
  logoName: string | null;
  logoTransform: LogoTransform;
  sideStickerName: string | null;
  sideStickerTransform: SideStickerTransform;
  onToggleRunning: () => void;
  onFanSpeedChange: (speed: FanSpeedPreset) => void;
  onAirflowLevelChange: (level: AirflowVisibilityPreset) => void;
  onCameraPresetChange: (preset: CameraPreset) => void;
  onCabinetColorChange: (hex: string) => void;
  onStudioLightChange: (settings: StudioLightSettings) => void;
  onLogoFileSelect: (file: File | null) => void;
  onLogoTransformChange: (transform: LogoTransform) => void;
  onSideStickerFileSelect: (file: File | null) => void;
  onSideStickerTransformChange: (transform: SideStickerTransform) => void;
  onToggleDockCollapsed: () => void;
}

const FAN_SPEED_OPTIONS: { value: FanSpeedPreset; label: string }[] = [
  { value: 'laag', label: 'Laag' },
  { value: 'normaal', label: 'Normaal' },
  { value: 'turbo', label: 'Turbo' },
];

const AIRFLOW_LEVEL_OPTIONS: { value: AirflowVisibilityPreset; label: string }[] = [
  { value: 'subtiel', label: 'Subtiel' },
  { value: 'normaal', label: 'Normaal' },
  { value: 'sterk', label: 'Sterk' },
];

const CAMERA_OPTIONS: { value: CameraPreset; label: string }[] = [
  { value: 'cinema', label: 'Cinema' },
  { value: 'idle', label: 'Idle' },
  { value: 'hero', label: '3/4' },
  { value: 'front', label: 'Voor' },
  { value: 'side', label: 'Links' },
  { value: 'right', label: 'Rechts' },
  { value: 'fan', label: 'Fan' },
];

const VINYL_FINISH_OPTIONS: { value: VinylFinishPreset; label: string }[] = [
  { value: 'mat', label: 'Mat' },
  { value: 'satijn', label: 'Satijn' },
  { value: 'glans', label: 'Glans' },
];

export function ControlDock({
  isRunning,
  fanSpeed,
  airflowLevel,
  cameraPreset,
  dockCollapsed,
  cabinetColor,
  studioLight,
  logoName,
  logoTransform,
  sideStickerName,
  sideStickerTransform,
  onToggleRunning,
  onFanSpeedChange,
  onAirflowLevelChange,
  onCameraPresetChange,
  onCabinetColorChange,
  onStudioLightChange,
  onLogoFileSelect,
  onLogoTransformChange,
  onSideStickerFileSelect,
  onSideStickerTransformChange,
  onToggleDockCollapsed,
}: ControlDockProps) {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const sideStickerInputRef = useRef<HTMLInputElement | null>(null);
  const [activePopover, setActivePopover] = useState<
    'none' | 'color' | 'light' | 'logoPos' | 'stickerPos'
  >('none');
  const colorPanelOpen = activePopover === 'color';
  const lightPanelOpen = activePopover === 'light';
  const logoPosPanelOpen = activePopover === 'logoPos';
  const stickerPosPanelOpen = activePopover === 'stickerPos';

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      onLogoFileSelect(file);
    }
    e.target.value = '';
  };

  const handleSideStickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      onSideStickerFileSelect(file);
      setActivePopover('stickerPos');
    }
    e.target.value = '';
  };

  const isDefaultLogoPos =
    logoTransform.xPct === DEFAULT_LOGO_TRANSFORM.xPct &&
    logoTransform.yPct === DEFAULT_LOGO_TRANSFORM.yPct &&
    logoTransform.scale === DEFAULT_LOGO_TRANSFORM.scale;

  const isDefaultStickerPos =
    sideStickerTransform.xPct === DEFAULT_SIDE_STICKER_TRANSFORM.xPct &&
    sideStickerTransform.yPct === DEFAULT_SIDE_STICKER_TRANSFORM.yPct &&
    sideStickerTransform.scale === DEFAULT_SIDE_STICKER_TRANSFORM.scale &&
    sideStickerTransform.cornerRadiusPct === DEFAULT_SIDE_STICKER_TRANSFORM.cornerRadiusPct &&
    sideStickerTransform.vinylFinish === DEFAULT_SIDE_STICKER_TRANSFORM.vinylFinish;

  const isDefaultLight =
    Math.abs(studioLight.lightIntensity - DEFAULT_STUDIO_LIGHT_SETTINGS.lightIntensity) < 0.01 &&
    Math.abs(studioLight.shadowStrength - DEFAULT_STUDIO_LIGHT_SETTINGS.shadowStrength) < 0.01;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-4 sm:px-5 sm:pb-5"
      data-dock-collapsed={dockCollapsed ? 'true' : 'false'}
    >
      {/* Collapsible Cabinet Finish Popover */}
      {!dockCollapsed && colorPanelOpen && (
        <div
          id="hp-color-picker-popover"
          role="dialog"
          aria-label="Behuizing kleur kiezen"
          className="pointer-events-auto mb-2 w-[min(420px,94vw)] rounded-2xl border border-white/12 bg-[#12161F]/98 p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.58)]"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F1F4F9]">Behuizing afwerking</span>
            <button
              type="button"
              onClick={() => setActivePopover('none')}
              aria-label="Sluit kleurkeuze paneel"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#9AA3B5] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {CABINET_COLOR_PRESETS.map((preset) => {
              const active = cabinetColor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onCabinetColorChange(preset.hex)}
                  aria-pressed={active}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'border-[#F97316] bg-[#F97316]/16 text-[#FDBA74]'
                      : 'border-white/10 bg-[#1A1F2B] text-[#DCE2EE] hover:bg-[#232A39]'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                    style={{ backgroundColor: preset.hex }}
                    aria-hidden="true"
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#1A1F2B] px-2.5 py-2">
            <label htmlFor="hp-custom-color-input" className="text-xs font-medium text-[#C8D0DF]">
              Eigen kleur kiezen
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-[11px] uppercase text-[#9AA3B5]">
                {cabinetColor}
              </span>
              <input
                id="hp-custom-color-input"
                type="color"
                value={cabinetColor}
                onChange={(e) => onCabinetColorChange(e.target.value)}
                aria-label="Kies eigen kleur voor de behuizing"
                className="h-7 w-10 cursor-pointer rounded border border-white/20 bg-transparent p-0.5"
              />
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Studio Light Intensity & Shadow Control Popover */}
      {!dockCollapsed && lightPanelOpen && (
        <div
          id="hp-light-shadow-popover"
          role="dialog"
          aria-label="Lichtsterkte en schaduw instellen"
          className="pointer-events-auto mb-2 w-[min(360px,92vw)] rounded-2xl border border-white/12 bg-[#12161F]/98 p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.58)]"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F1F4F9]">Licht & schaduw</span>
            <div className="flex items-center gap-1.5">
              {!isDefaultLight && (
                <button
                  type="button"
                  onClick={() => onStudioLightChange({ ...DEFAULT_STUDIO_LIGHT_SETTINGS })}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1A1F2B] px-2 py-1 text-[11px] font-medium text-[#D5DCE8] hover:bg-[#252C3C]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivePopover('none')}
                aria-label="Sluit licht en schaduw paneel"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#9AA3B5] hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-light-intensity-slider">Lichtsterkte</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {Math.round(studioLight.lightIntensity * 100)}%
                </span>
              </div>
              <input
                id="hp-light-intensity-slider"
                type="range"
                min={35}
                max={200}
                step={5}
                value={Math.round(studioLight.lightIntensity * 100)}
                onChange={(e) =>
                  onStudioLightChange({
                    ...studioLight,
                    lightIntensity: Number(e.target.value) / 100,
                  })
                }
                className="ac-slider w-full"
                aria-label="Lichtsterkte"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-shadow-strength-slider">Schaduw</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {studioLight.shadowStrength <= 0.01
                    ? 'Uit'
                    : `${Math.round(studioLight.shadowStrength * 100)}%`}
                </span>
              </div>
              <input
                id="hp-shadow-strength-slider"
                type="range"
                min={0}
                max={100}
                step={2}
                value={Math.round(studioLight.shadowStrength * 100)}
                onChange={(e) =>
                  onStudioLightChange({
                    ...studioLight,
                    shadowStrength: Number(e.target.value) / 100,
                  })
                }
                className="ac-slider w-full"
                aria-label="Schaduwsterkte"
              />
              <div className="mt-0.5 flex items-center gap-1">
                {[
                  { label: 'Uit', value: 0 },
                  { label: 'Zacht', value: 0.4 },
                  { label: 'Normaal', value: 0.78 },
                  { label: 'Sterk', value: 1.0 },
                ].map((opt) => {
                  const active = Math.abs(studioLight.shadowStrength - opt.value) < 0.04;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() =>
                        onStudioLightChange({ ...studioLight, shadowStrength: opt.value })
                      }
                      aria-pressed={active}
                      className={`flex-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#F97316] bg-[#F97316]/16 text-[#FDBA74]'
                          : 'border-white/10 bg-[#1A1F2B] text-[#B2BACB] hover:bg-[#232A39] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Logo Badge Position & Size Popover */}
      {!dockCollapsed && logoPosPanelOpen && (
        <div
          id="hp-logo-position-popover"
          role="dialog"
          aria-label="Logo bordje positie en grootte aanpassen"
          className="pointer-events-auto mb-2 w-[min(360px,92vw)] rounded-2xl border border-white/12 bg-[#12161F]/98 p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.58)]"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F1F4F9]">Logo bordje op rooster</span>
            <div className="flex items-center gap-1.5">
              {!isDefaultLogoPos && (
                <button
                  type="button"
                  onClick={() => onLogoTransformChange({ ...DEFAULT_LOGO_TRANSFORM })}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1A1F2B] px-2 py-1 text-[11px] font-medium text-[#D5DCE8] hover:bg-[#252C3C]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivePopover('none')}
                aria-label="Sluit logo positie paneel"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#9AA3B5] hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-logo-x-slider">Horizontaal (links ↔ rechts)</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {Math.round(logoTransform.xPct)}%
                </span>
              </div>
              <input
                id="hp-logo-x-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={logoTransform.xPct}
                onChange={(e) =>
                  onLogoTransformChange({ ...logoTransform, xPct: Number(e.target.value) })
                }
                className="ac-slider w-full"
                aria-label="Logo horizontale positie"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-logo-y-slider">Verticaal (onder ↔ boven)</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {Math.round(logoTransform.yPct)}%
                </span>
              </div>
              <input
                id="hp-logo-y-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={logoTransform.yPct}
                onChange={(e) =>
                  onLogoTransformChange({ ...logoTransform, yPct: Number(e.target.value) })
                }
                className="ac-slider w-full"
                aria-label="Logo verticale positie"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-logo-scale-slider">Grootte</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {Math.round(logoTransform.scale * 100)}%
                </span>
              </div>
              <input
                id="hp-logo-scale-slider"
                type="range"
                min={50}
                max={240}
                step={5}
                value={Math.round(logoTransform.scale * 100)}
                onChange={(e) =>
                  onLogoTransformChange({ ...logoTransform, scale: Number(e.target.value) / 100 })
                }
                className="ac-slider w-full"
                aria-label="Logo grootte"
              />
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Right-Side Vinyl Sticker Position, Size, Corner Radius & Sheen Popover */}
      {!dockCollapsed && stickerPosPanelOpen && (
        <div
          id="hp-sticker-position-popover"
          role="dialog"
          aria-label="Vinyl sticker op rechterkant aanpassen"
          className="pointer-events-auto mb-2 w-[min(370px,92vw)] rounded-2xl border border-white/12 bg-[#12161F]/98 p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.58)]"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F1F4F9]">Vinyl sticker rechterkant</span>
            <div className="flex items-center gap-1.5">
              {!isDefaultStickerPos && (
                <button
                  type="button"
                  onClick={() =>
                    onSideStickerTransformChange({ ...DEFAULT_SIDE_STICKER_TRANSFORM })
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1A1F2B] px-2 py-1 text-[11px] font-medium text-[#D5DCE8] hover:bg-[#252C3C]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivePopover('none')}
                aria-label="Sluit sticker instellingen paneel"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#9AA3B5] hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-sticker-scale-slider">Grootte</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {Math.round(sideStickerTransform.scale * 100)}%
                </span>
              </div>
              <input
                id="hp-sticker-scale-slider"
                type="range"
                min={35}
                max={185}
                step={5}
                value={Math.round(sideStickerTransform.scale * 100)}
                onChange={(e) =>
                  onSideStickerTransformChange({
                    ...sideStickerTransform,
                    scale: Number(e.target.value) / 100,
                  })
                }
                className="ac-slider w-full"
                aria-label="Sticker grootte op rechterkant"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-sticker-radius-slider">Hoekradius (ronde hoeken)</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {Math.round(sideStickerTransform.cornerRadiusPct)}%
                </span>
              </div>
              <input
                id="hp-sticker-radius-slider"
                type="range"
                min={0}
                max={50}
                step={1}
                value={Math.round(sideStickerTransform.cornerRadiusPct)}
                onChange={(e) =>
                  onSideStickerTransformChange({
                    ...sideStickerTransform,
                    cornerRadiusPct: Number(e.target.value),
                  })
                }
                className="ac-slider w-full"
                aria-label="Sticker hoekradius"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[#9AA3B5]">Vinyl effect</span>
              <div
                role="group"
                aria-label="Vinyl afwerking van sticker"
                className="flex items-center gap-1"
              >
                {VINYL_FINISH_OPTIONS.map((opt) => {
                  const active = sideStickerTransform.vinylFinish === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onSideStickerTransformChange({
                          ...sideStickerTransform,
                          vinylFinish: opt.value,
                        })
                      }
                      aria-pressed={active}
                      className={`flex-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#F97316] bg-[#F97316]/16 text-[#FDBA74]'
                          : 'border-white/10 bg-[#1A1F2B] text-[#B2BACB] hover:bg-[#232A39] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-sticker-x-slider">Horizontaal (voor ↔ achter)</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {Math.round(sideStickerTransform.xPct)}%
                </span>
              </div>
              <input
                id="hp-sticker-x-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={sideStickerTransform.xPct}
                onChange={(e) =>
                  onSideStickerTransformChange({
                    ...sideStickerTransform,
                    xPct: Number(e.target.value),
                  })
                }
                className="ac-slider w-full"
                aria-label="Sticker horizontale positie op rechterkant"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#9AA3B5]">
                <label htmlFor="hp-sticker-y-slider">Verticaal (boven klepje ↔ bovenrand)</label>
                <span className="font-mono-tabular text-[#F1F4F9]">
                  {Math.round(sideStickerTransform.yPct)}%
                </span>
              </div>
              <input
                id="hp-sticker-y-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={sideStickerTransform.yPct}
                onChange={(e) =>
                  onSideStickerTransformChange({
                    ...sideStickerTransform,
                    yPct: Number(e.target.value),
                  })
                }
                className="ac-slider w-full"
                aria-label="Sticker verticale positie op rechterkant"
              />
            </div>
          </div>
        </div>
      )}

      {/* Collapse / Expand toggle tab for spotless Clean shot studio framing */}
      <button
        type="button"
        onClick={onToggleDockCollapsed}
        aria-expanded={!dockCollapsed}
        aria-controls="hp-control-dock-panel"
        className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-sm transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 ${
          dockCollapsed
            ? 'fixed bottom-4 right-5 border-white/12 bg-[#12161F]/80 text-[#C9D1E0] opacity-70 hover:bg-[#191F2C] hover:text-white hover:opacity-100'
            : 'mb-1.5 border-white/12 bg-[#12161F]/95 text-[#DDE3EE] hover:bg-[#1A202D]'
        }`}
      >
        {dockCollapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5 text-[#9AA3B5]" aria-hidden="true" />
            <span>Toon bediening</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5 text-[#9AA3B5]" aria-hidden="true" />
            <span>Clean shot</span>
          </>
        )}
      </button>

      {/* Unified Collapsible Bottom Control Dock (solid dark-studio surface — zero backdrop-filter over WebGL) */}
      <div
        id="hp-control-dock-panel"
        className={`pointer-events-auto w-fit max-w-[min(1300px,96vw)] rounded-2xl border border-white/10 bg-[#11151E]/96 px-3 py-2.5 shadow-[0_18px_48px_rgba(0,0,0,0.55)] transition-all duration-200 ease-out sm:px-3.5 sm:py-3 ${
          dockCollapsed
            ? 'pointer-events-none translate-y-[120%] opacity-0'
            : 'translate-y-0 opacity-100'
        }`}
        aria-hidden={dockCollapsed}
      >
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 xl:flex-nowrap xl:gap-x-3">
          {/* 1. Primary Action: Fan Power On/Off */}
          <button
            type="button"
            onClick={onToggleRunning}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 sm:text-sm ${
              isRunning
                ? 'border border-white/14 bg-[#202635] text-white hover:bg-[#2B3347]'
                : 'bg-[#EA580C] text-white hover:bg-[#F97316]'
            }`}
          >
            <Power className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            <span>{isRunning ? 'Fan stoppen' : 'Fan starten'}</span>
          </button>

          <div className="hidden h-7 w-px bg-white/10 xl:block shrink-0" aria-hidden="true" />

          {/* 2. Fan Rotation Speed */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#9AA3B5] whitespace-nowrap shrink-0">
              <Fan className="h-3.5 w-3.5 text-[#9AA3B5]" aria-hidden="true" />
              <span className="hidden 2xl:inline">Fan</span>
            </span>
            <div
              role="group"
              aria-label="Ventilatorsnelheid"
              className="flex items-center gap-0.5 rounded-lg bg-[#1A1F2B] p-0.5"
            >
              {FAN_SPEED_OPTIONS.map((opt) => {
                const active = fanSpeed === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onFanSpeedChange(opt.value)}
                    aria-pressed={active}
                    className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#EA580C] text-white shadow-xs'
                        : 'text-[#B2BACB] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Orange Thermal Airflow Intensity */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#9AA3B5] whitespace-nowrap shrink-0">
              <Flame className="h-3.5 w-3.5 text-[#F97316]" aria-hidden="true" />
              <span className="hidden 2xl:inline">Oranje</span>
            </span>
            <div
              role="group"
              aria-label="Oranje luchtstroom sterkte"
              className="flex items-center gap-0.5 rounded-lg bg-[#1A1F2B] p-0.5"
            >
              {AIRFLOW_LEVEL_OPTIONS.map((opt) => {
                const active = airflowLevel === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onAirflowLevelChange(opt.value)}
                    aria-pressed={active}
                    className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#2A3244] text-white shadow-xs'
                        : 'text-[#B2BACB] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hidden h-7 w-px bg-white/10 xl:block shrink-0" aria-hidden="true" />

          {/* 4. Camera View Presets */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#9AA3B5] whitespace-nowrap shrink-0">
              <Video className="h-3.5 w-3.5 text-[#9AA3B5]" aria-hidden="true" />
            </span>
            <div
              role="group"
              aria-label="Camerastandpunt"
              className="flex items-center gap-0.5 rounded-lg bg-[#1A1F2B] p-0.5"
            >
              {CAMERA_OPTIONS.map((opt) => {
                const active = cameraPreset === opt.value;
                const isCinema = opt.value === 'cinema';
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onCameraPresetChange(opt.value)}
                    aria-pressed={active}
                    className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 ${
                      active
                        ? isCinema
                          ? 'bg-[#EA580C] text-white shadow-xs'
                          : 'bg-[#2A3244] text-white shadow-xs'
                        : 'text-[#B2BACB] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hidden h-7 w-px bg-white/10 xl:block shrink-0" aria-hidden="true" />

          {/* 5. Cabinet Finish Picker */}
          <button
            type="button"
            onClick={() => setActivePopover((prev) => (prev === 'color' ? 'none' : 'color'))}
            aria-expanded={colorPanelOpen}
            aria-controls="hp-color-picker-popover"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 ${
              colorPanelOpen
                ? 'border-[#F97316]/60 bg-[#F97316]/16 text-[#FDBA74]'
                : 'border-white/12 bg-[#1A1F2B] text-[#DCE2EE] hover:bg-[#242B3B]'
            }`}
            title="Behuizing kleur kiezen"
          >
            <span
              className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
              style={{ backgroundColor: cabinetColor }}
              aria-hidden="true"
            />
            <span>Kleur</span>
          </button>

          {/* 5b. Adjustable Studio Light Intensity & Shadow Control */}
          <button
            type="button"
            onClick={() => setActivePopover((prev) => (prev === 'light' ? 'none' : 'light'))}
            aria-expanded={lightPanelOpen}
            aria-controls="hp-light-shadow-popover"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 ${
              lightPanelOpen || !isDefaultLight
                ? 'border-[#F97316]/60 bg-[#F97316]/16 text-[#FDBA74]'
                : 'border-white/12 bg-[#1A1F2B] text-[#DCE2EE] hover:bg-[#242B3B]'
            }`}
            title="Lichtsterkte en schaduw instellen"
          >
            <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Licht</span>
          </button>

          {/* 6. Custom Logo Upload + Position/Size Controls on Top of Front Grille */}
          <div className="flex items-center gap-1 shrink-0">
            <input
              ref={logoInputRef}
              id="hp-logo-file-input"
              type="file"
              accept="image/*"
              onChange={handleLogoChange}
              className="sr-only"
              aria-label="Eigen logo voor bordje kiezen"
            />
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 ${
                logoName
                  ? 'border-[#F97316]/50 bg-[#F97316]/16 text-[#FDBA74] hover:bg-[#F97316]/24'
                  : 'border-white/12 bg-[#1A1F2B] text-[#DCE2EE] hover:bg-[#242B3B]'
              }`}
              title={logoName ? `Eigen logo: ${logoName}` : 'Eigen logo op het Daikin-bordje plaatsen'}
            >
              <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="max-w-[76px] truncate">{logoName ? logoName : 'Logo'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePopover((prev) => (prev === 'logoPos' ? 'none' : 'logoPos'))}
              aria-expanded={logoPosPanelOpen}
              aria-controls="hp-logo-position-popover"
              aria-label="Logo bordje positie en grootte aanpassen"
              title="Logo positie & grootte aanpassen"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] shrink-0 ${
                logoPosPanelOpen || !isDefaultLogoPos
                  ? 'border-[#F97316]/55 bg-[#F97316]/16 text-[#FDBA74]'
                  : 'border-white/12 bg-[#1A1F2B] text-[#A8B1C4] hover:bg-[#242B3B] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {logoName && (
              <button
                type="button"
                onClick={() => onLogoFileSelect(null)}
                aria-label="Herstel standaard Daikin logo"
                title="Herstel standaard Daikin logo"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-[#1A1F2B] text-[#A8B1C4] transition-colors hover:bg-[#242B3B] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] shrink-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* 7. Custom Sticker Upload + Position/Size Controls on Right Panel Above Lower Service Cover */}
          <div className="flex items-center gap-1 shrink-0">
            <input
              ref={sideStickerInputRef}
              id="hp-side-sticker-file-input"
              type="file"
              accept="image/*"
              onChange={handleSideStickerChange}
              className="sr-only"
              aria-label="Sticker kiezen voor rechterkant boven klepje"
            />
            <button
              type="button"
              onClick={() => sideStickerInputRef.current?.click()}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] whitespace-nowrap shrink-0 ${
                sideStickerName
                  ? 'border-[#F97316]/50 bg-[#F97316]/16 text-[#FDBA74] hover:bg-[#F97316]/24'
                  : 'border-white/12 bg-[#1A1F2B] text-[#DCE2EE] hover:bg-[#242B3B]'
              }`}
              title={
                sideStickerName
                  ? `Sticker rechterkant: ${sideStickerName}`
                  : 'Sticker op rechterkant boven het klepje plakken'
              }
            >
              <Sticker className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="max-w-[76px] truncate">
                {sideStickerName ? sideStickerName : 'Sticker'}
              </span>
            </button>
            {sideStickerName && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActivePopover((prev) => (prev === 'stickerPos' ? 'none' : 'stickerPos'))
                  }
                  aria-expanded={stickerPosPanelOpen}
                  aria-controls="hp-sticker-position-popover"
                  aria-label="Sticker positie en grootte aanpassen"
                  title="Sticker positie & grootte aanpassen"
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] shrink-0 ${
                    stickerPosPanelOpen || !isDefaultStickerPos
                      ? 'border-[#F97316]/55 bg-[#F97316]/16 text-[#FDBA74]'
                      : 'border-white/12 bg-[#1A1F2B] text-[#A8B1C4] hover:bg-[#242B3B] hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSideStickerFileSelect(null);
                    if (activePopover === 'stickerPos') {
                      setActivePopover('none');
                    }
                  }}
                  aria-label="Verwijder sticker van rechterkant"
                  title="Verwijder sticker van rechterkant"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-[#1A1F2B] text-[#A8B1C4] transition-colors hover:bg-[#242B3B] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#F97316] shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
