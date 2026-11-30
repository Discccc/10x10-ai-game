import { useEffect, useState } from 'react';
import type {
  EditorialDisplayFontId,
  EditorialFontWeight,
  NarrativeConfig,
  NarrativeConfigPatch,
  NarrativeDiagnostics,
  NarrativeEasingCurve,
  TypographyConfig,
  TypographyConfigPatch,
  TypographyDiagnostics,
  TypographyPresetId,
} from '../engine/BlockWallEngine';
import {
  ACT1_FONT_CANDIDATES,
  ACT2_FONT_CANDIDATES,
  ACT3_FONT_CANDIDATES,
  EDITORIAL_FONT_META,
} from '../engine/editorialTypography';
import { WALL_BLUEPRINT } from '../engine/wallBlueprint';

interface NarrativeParamLabProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly config: NarrativeConfig;
  readonly diagnostics: NarrativeDiagnostics | null;
  readonly onUpdateConfig: (patch: NarrativeConfigPatch) => void;
  readonly onResetConfig: () => void;
  readonly typographyConfig: TypographyConfig;
  readonly getTypographyDiagnostics: () => TypographyDiagnostics;
  readonly onUpdateTypographyConfig: (patch: TypographyConfigPatch) => void;
  readonly onApplyTypographyPreset: (presetId: TypographyPresetId) => void;
  readonly onResetTypographyConfig: () => void;
  readonly onSetScrollProgress: (progress: number, immediate?: boolean) => void;
  readonly onPlayPreview: (direction: 'forward' | 'reverse', durationSec?: number) => void;
  readonly onStopPreview: () => void;
  readonly onSetTimeScale: (scale: number) => void;
  readonly onSetInspectionCamera: (yawDeg: number, pitchDeg: number) => void;
}

interface RangeRowProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
  readonly onChange: (val: number) => void;
}

function RangeRow({ label, value, min, max, step, unit = '', onChange }: RangeRowProps) {
  return (
    <label className="narrative-lab__row">
      <span className="narrative-lab__label">{label}</span>
      <input
        className="narrative-lab__slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
      <span className="narrative-lab__value">
        {Number.isInteger(step) ? Math.round(value) : value.toFixed(step < 0.05 ? 2 : 1)}
        {unit}
      </span>
    </label>
  );
}

/**
 * Dev-only F1.6.1 Dynamic Parameter Laboratory Drawer.
 * Strictly unmounted / invisible in normal user experience; opens ONLY via
 * `?lab=1`, `Shift+L` inside CLUSTER_IDLE, or `window.__BLOCK_WALL_CONTROL__.setNarrativeLabOpen(true)`.
 */
export function NarrativeParamLab({
  open,
  onClose,
  config,
  diagnostics,
  onUpdateConfig,
  onResetConfig,
  typographyConfig,
  getTypographyDiagnostics,
  onUpdateTypographyConfig,
  onApplyTypographyPreset,
  onResetTypographyConfig,
  onSetScrollProgress,
  onPlayPreview,
  onStopPreview,
  onSetTimeScale,
  onSetInspectionCamera,
}: NarrativeParamLabProps) {
  const [timeScale, setTimeScaleState] = useState(1.0);
  const [camYaw, setCamYaw] = useState(0);
  const [camPitch, setCamPitch] = useState(0);
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    if (!copiedNotice) return;
    const id = window.setTimeout(() => setCopiedNotice(false), 1800);
    return () => window.clearTimeout(id);
  }, [copiedNotice]);

  if (!open) return null;

  const progress = diagnostics?.smoothScrollProgress ?? 0;

  const handleCopyJson = () => {
    const payload = JSON.stringify(
      {
        note: 'F1.6.1 / F1.6.2 Spatial Narrative & Editorial Typography Engineering Calibration Parameters',
        narrativeConfig: config,
        typographyConfig,
        narrativeSnapshot: diagnostics,
        typographySnapshot: getTypographyDiagnostics(),
      },
      null,
      2
    );
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(payload).then(() => setCopiedNotice(true));
    } else {
      console.log(payload);
      setCopiedNotice(true);
    }
  };

  const handleResetAll = () => {
    onResetConfig();
    onResetTypographyConfig();
  };

  const applyTimeScale = (s: number) => {
    setTimeScaleState(s);
    onSetTimeScale(s);
  };

  const applyCam = (yaw: number, pitch: number) => {
    setCamYaw(yaw);
    setCamPitch(pitch);
    onSetInspectionCamera(yaw, pitch);
  };

  return (
    <aside
      className="narrative-lab"
      aria-label="F1.6.1 Spatial Narrative Dev Parameter Lab"
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="narrative-lab__head">
        <div>
          <p className="narrative-lab__eyebrow">DEV LAB · SHIFT+L</p>
          <h2 className="narrative-lab__title">F1.6 Narrative &amp; Typography</h2>
        </div>
        <button type="button" className="narrative-lab__close" onClick={onClose}>
          ESC / CLOSE
        </button>
      </div>

      <div className="narrative-lab__telemetry">
        <span>ACT: {diagnostics?.currentAct ?? 'COMPACT_CUBE'}</span>
        <span>P: {(progress * 100).toFixed(1)}%</span>
        <span>DOF: {(diagnostics?.dofBlurRadiusPx ?? 0).toFixed(1)}px</span>
      </div>

      <div className="narrative-lab__body">
        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">00 · Global Scroll & Playback</h3>
          <RangeRow
            label="Progress"
            value={progress}
            min={0}
            max={1}
            step={0.005}
            onChange={(v) => onSetScrollProgress(v, true)}
          />
          <div className="narrative-lab__btn-row">
            <button type="button" onClick={() => onSetScrollProgress(0, false)}>
              Cube
            </button>
            <button type="button" onClick={() => onSetScrollProgress((config.act1EnterEnd + config.act1HoldEnd) * 0.5, false)}>
              Act 1
            </button>
            <button type="button" onClick={() => onSetScrollProgress((config.act2EnterEnd + config.act2HoldEnd) * 0.5, false)}>
              Act 2
            </button>
            <button type="button" onClick={() => onSetScrollProgress(0.96, false)}>
              Act 3
            </button>
          </div>
          <div className="narrative-lab__btn-row">
            <button type="button" onClick={() => onPlayPreview('forward', 11)}>
              Play →
            </button>
            <button type="button" onClick={() => onPlayPreview('reverse', 11)}>
              ← Rev
            </button>
            <button type="button" onClick={onStopPreview}>
              Stop
            </button>
            <button
              type="button"
              className={timeScale < 0.75 ? 'is-active' : ''}
              onClick={() => applyTimeScale(timeScale < 0.75 ? 1.0 : 0.5)}
            >
              {timeScale < 0.75 ? '0.5× ON' : '0.5×'}
            </button>
          </div>

          <label className="narrative-lab__row">
            <span className="narrative-lab__label">Easing Curve</span>
            <select
              className="narrative-lab__select"
              value={config.easingCurve}
              onChange={(e) => onUpdateConfig({ easingCurve: e.target.value as NarrativeEasingCurve })}
            >
              <option value="quintic">quintic</option>
              <option value="cubic">cubic</option>
              <option value="sine">sine</option>
            </select>
          </label>
          <RangeRow
            label="Runway Height"
            value={config.scrollHeightVh}
            min={300}
            max={900}
            step={20}
            unit="vh"
            onChange={(v) => onUpdateConfig({ scrollHeightVh: v })}
          />
          <RangeRow
            label="Act1 End"
            value={config.act1EnterEnd}
            min={0.12}
            max={0.32}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act1EnterEnd: v })}
          />
          <RangeRow
            label="Act1 Hold"
            value={config.act1HoldEnd}
            min={0.22}
            max={0.46}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act1HoldEnd: v })}
          />
          <RangeRow
            label="Act2 End"
            value={config.act2EnterEnd}
            min={0.42}
            max={0.68}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act2EnterEnd: v })}
          />
          <RangeRow
            label="Act2 Hold"
            value={config.act2HoldEnd}
            min={0.56}
            max={0.82}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act2HoldEnd: v })}
          />
          <RangeRow
            label="Act3 End"
            value={config.act3EnterEnd}
            min={0.78}
            max={0.98}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act3EnterEnd: v })}
          />
          <label className="narrative-lab__toggle">
            <input
              type="checkbox"
              checked={config.autoDeconstructOnWallWheel}
              onChange={(e) => onUpdateConfig({ autoDeconstructOnWallWheel: e.target.checked })}
            />
            <span>Wall Wheel → Deconstruct Trial</span>
          </label>
        </section>

        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">01 · SPACE / Double Helix</h3>
          <RangeRow
            label="Center X Ratio"
            value={config.act1CenterXRatio}
            min={0.15}
            max={0.52}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act1CenterXRatio: v })}
          />
          <RangeRow
            label="Helix Height"
            value={config.act1Height}
            min={9.0}
            max={15.5}
            step={0.2}
            onChange={(v) => onUpdateConfig({ act1Height: v })}
          />
          <RangeRow
            label="Helix Radius"
            value={config.act1Radius}
            min={2.2}
            max={4.6}
            step={0.05}
            onChange={(v) => onUpdateConfig({ act1Radius: v })}
          />
          <RangeRow
            label="Helix Turns"
            value={config.act1Turns}
            min={0.9}
            max={2.4}
            step={0.05}
            onChange={(v) => onUpdateConfig({ act1Turns: v })}
          />
          <RangeRow
            label="Spin Speed ×"
            value={config.act1SpinSpeedScale}
            min={0.2}
            max={2.2}
            step={0.05}
            onChange={(v) => onUpdateConfig({ act1SpinSpeedScale: v })}
          />
          <RangeRow
            label="Axis Tilt"
            value={config.act1AxisTiltDeg}
            min={-22}
            max={22}
            step={0.5}
            unit="°"
            onChange={(v) => onUpdateConfig({ act1AxisTiltDeg: v })}
          />
        </section>

        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">02 · MIND / Gravitational Close-up</h3>
          <label className="narrative-lab__row">
            <span className="narrative-lab__label">Hero Piece ID</span>
            <select
              className="narrative-lab__select"
              value={config.act2HeroPieceId}
              onChange={(e) => onUpdateConfig({ act2HeroPieceId: e.target.value })}
            >
              {WALL_BLUEPRINT.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} ({p.cells.length}c · {p.materialTier})
                </option>
              ))}
            </select>
          </label>
          <RangeRow
            label="Close Dist"
            value={config.act2HeroDistanceFromCam}
            min={9.5}
            max={20.0}
            step={0.2}
            onChange={(v) => onUpdateConfig({ act2HeroDistanceFromCam: v, act2DofFocusDistance: v })}
          />
          <RangeRow
            label="Hero X Ratio"
            value={config.act2HeroCenterXRatio}
            min={0.08}
            max={0.48}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act2HeroCenterXRatio: v })}
          />
          <RangeRow
            label="Tumble Pitch"
            value={config.act2TumblePitchDeg}
            min={0}
            max={900}
            step={15}
            unit="°"
            onChange={(v) => onUpdateConfig({ act2TumblePitchDeg: v })}
          />
          <RangeRow
            label="Tumble Yaw"
            value={config.act2TumbleYawDeg}
            min={0}
            max={720}
            step={15}
            unit="°"
            onChange={(v) => onUpdateConfig({ act2TumbleYawDeg: v })}
          />
          <RangeRow
            label="Tumble Roll"
            value={config.act2TumbleRollDeg}
            min={0}
            max={360}
            step={10}
            unit="°"
            onChange={(v) => onUpdateConfig({ act2TumbleRollDeg: v })}
          />
          <RangeRow
            label="Decel Start"
            value={config.act2DecelStart}
            min={0.25}
            max={0.6}
            step={0.02}
            onChange={(v) => onUpdateConfig({ act2DecelStart: v })}
          />
          <RangeRow
            label="Decel End"
            value={config.act2DecelEnd}
            min={0.62}
            max={0.92}
            step={0.02}
            onChange={(v) => onUpdateConfig({ act2DecelEnd: v })}
          />
          <RangeRow
            label="DOF Blur ×"
            value={config.act2DofBlurStrength}
            min={0}
            max={2.0}
            step={0.05}
            onChange={(v) => onUpdateConfig({ act2DofBlurStrength: v })}
          />
          <RangeRow
            label="Float Amp"
            value={config.act2FloatAmp}
            min={0}
            max={0.32}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act2FloatAmp: v })}
          />
          <RangeRow
            label="Sway Angle"
            value={config.act2SwayDeg}
            min={0}
            max={18}
            step={0.5}
            unit="°"
            onChange={(v) => onUpdateConfig({ act2SwayDeg: v })}
          />
          <RangeRow
            label="Gleam Period"
            value={config.act2GleamPeriodSec}
            min={3}
            max={16}
            step={0.5}
            unit="s"
            onChange={(v) => onUpdateConfig({ act2GleamPeriodSec: v })}
          />
          <RangeRow
            label="BG Disturb ×"
            value={config.act2BgDisturbanceScale}
            min={0}
            max={1.0}
            step={0.05}
            onChange={(v) => onUpdateConfig({ act2BgDisturbanceScale: v })}
          />
        </section>

        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">03 · ABOUT / Open Portal</h3>
          <RangeRow
            label="Center X Ratio"
            value={config.act3CenterXRatio}
            min={-0.52}
            max={-0.15}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act3CenterXRatio: v })}
          />
          <RangeRow
            label="Portal Height"
            value={config.act3Height}
            min={8.0}
            max={14.5}
            step={0.2}
            onChange={(v) => onUpdateConfig({ act3Height: v })}
          />
          <RangeRow
            label="Portal Depth"
            value={config.act3Depth}
            min={5.0}
            max={13.0}
            step={0.2}
            onChange={(v) => onUpdateConfig({ act3Depth: v })}
          />
          <RangeRow
            label="Portal Radius"
            value={config.act3RadiusX}
            min={3.0}
            max={5.8}
            step={0.1}
            onChange={(v) => onUpdateConfig({ act3RadiusX: v })}
          />
          <RangeRow
            label="Open Angle"
            value={config.act3OpenHalfAngleDeg}
            min={42}
            max={100}
            step={2}
            unit="°"
            onChange={(v) => onUpdateConfig({ act3OpenHalfAngleDeg: v })}
          />
          <RangeRow
            label="Float Amp"
            value={config.act3FloatAmp}
            min={0}
            max={0.3}
            step={0.01}
            onChange={(v) => onUpdateConfig({ act3FloatAmp: v })}
          />
          <RangeRow
            label="Sway Angle"
            value={config.act3SwayDeg}
            min={0}
            max={14}
            step={0.5}
            unit="°"
            onChange={(v) => onUpdateConfig({ act3SwayDeg: v })}
          />
        </section>

        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">04 · Editorial Typography (F1.6.2 Rev.1)</h3>
          <div className="narrative-lab__btn-row">
            <button
              type="button"
              className={typographyConfig.presetId === 'rev1_recommended' ? 'is-active' : ''}
              onClick={() => onApplyTypographyPreset('rev1_recommended')}
            >
              Rev.1 Rec
            </button>
            <button
              type="button"
              className={typographyConfig.presetId === 'f162_baseline' ? 'is-active' : ''}
              onClick={() => onApplyTypographyPreset('f162_baseline')}
            >
              F1.6.2 Base
            </button>
            <button
              type="button"
              className={typographyConfig.presetId === 'alt_swiss_space' ? 'is-active' : ''}
              onClick={() => onApplyTypographyPreset('alt_swiss_space')}
            >
              Swiss+SG
            </button>
            <button
              type="button"
              className={typographyConfig.presetId === 'alt_nordic_host' ? 'is-active' : ''}
              onClick={() => onApplyTypographyPreset('alt_nordic_host')}
            >
              Nordic+HG
            </button>
          </div>
          <label className="narrative-lab__row">
            <span className="narrative-lab__label">SPACE Font</span>
            <select
              className="narrative-lab__select"
              value={typographyConfig.act1Font}
              onChange={(e) =>
                onUpdateTypographyConfig({ act1Font: e.target.value as EditorialDisplayFontId })
              }
            >
              {ACT1_FONT_CANDIDATES.map((fid) => (
                <option key={fid} value={fid}>
                  {EDITORIAL_FONT_META[fid].label}
                </option>
              ))}
            </select>
          </label>
          <label className="narrative-lab__row">
            <span className="narrative-lab__label">MIND Font</span>
            <select
              className="narrative-lab__select"
              value={typographyConfig.act2Font}
              onChange={(e) =>
                onUpdateTypographyConfig({ act2Font: e.target.value as EditorialDisplayFontId })
              }
            >
              {ACT2_FONT_CANDIDATES.map((fid) => (
                <option key={fid} value={fid}>
                  {EDITORIAL_FONT_META[fid].label}
                </option>
              ))}
            </select>
          </label>
          <label className="narrative-lab__row">
            <span className="narrative-lab__label">ABOUT Font</span>
            <select
              className="narrative-lab__select"
              value={typographyConfig.act3Font}
              onChange={(e) =>
                onUpdateTypographyConfig({ act3Font: e.target.value as EditorialDisplayFontId })
              }
            >
              {ACT3_FONT_CANDIDATES.map((fid) => (
                <option key={fid} value={fid}>
                  {EDITORIAL_FONT_META[fid].label}
                </option>
              ))}
            </select>
          </label>
          <RangeRow
            label="Global Scale"
            value={typographyConfig.globalScale}
            min={0.75}
            max={1.35}
            step={0.02}
            unit="×"
            onChange={(v) => onUpdateTypographyConfig({ globalScale: v })}
          />
          <RangeRow
            label="Travel Dist"
            value={typographyConfig.travelDistancePx}
            min={24}
            max={220}
            step={4}
            unit="px"
            onChange={(v) => onUpdateTypographyConfig({ travelDistancePx: v })}
          />

          <RangeRow
            label="SPACE Scale"
            value={typographyConfig.act1Scale}
            min={0.75}
            max={1.35}
            step={0.02}
            unit="×"
            onChange={(v) => onUpdateTypographyConfig({ act1Scale: v })}
          />
          <RangeRow
            label="SPACE Wt"
            value={typographyConfig.act1TitleWeight}
            min={400}
            max={600}
            step={100}
            onChange={(v) =>
              onUpdateTypographyConfig({ act1TitleWeight: v as EditorialFontWeight })
            }
          />
          <RangeRow
            label="SPACE Size"
            value={typographyConfig.act1TitleBasePx}
            min={44}
            max={84}
            step={1}
            unit="px"
            onChange={(v) => onUpdateTypographyConfig({ act1TitleBasePx: v })}
          />
          <RangeRow
            label="SPACE Track"
            value={typographyConfig.act1TitleTrackingEm}
            min={-0.08}
            max={0.04}
            step={0.004}
            unit="em"
            onChange={(v) => onUpdateTypographyConfig({ act1TitleTrackingEm: v })}
          />
          <RangeRow
            label="A1 ZH Wt"
            value={typographyConfig.act1CoreWeight}
            min={300}
            max={500}
            step={100}
            onChange={(v) =>
              onUpdateTypographyConfig({ act1CoreWeight: v as EditorialFontWeight })
            }
          />
          <RangeRow
            label="A1 ZH Size"
            value={typographyConfig.act1CoreBasePx}
            min={14}
            max={26}
            step={0.5}
            unit="px"
            onChange={(v) => onUpdateTypographyConfig({ act1CoreBasePx: v })}
          />
          <RangeRow
            label="A1 Body LH"
            value={typographyConfig.act1BodyLineHeight}
            min={1.3}
            max={2.1}
            step={0.02}
            onChange={(v) => onUpdateTypographyConfig({ act1BodyLineHeight: v })}
          />
          <RangeRow
            label="A1 Body Trk"
            value={typographyConfig.act1BodyTrackingEm}
            min={0}
            max={0.08}
            step={0.005}
            unit="em"
            onChange={(v) => onUpdateTypographyConfig({ act1BodyTrackingEm: v })}
          />

          <RangeRow
            label="MIND Scale"
            value={typographyConfig.act2Scale}
            min={0.75}
            max={1.35}
            step={0.02}
            unit="×"
            onChange={(v) => onUpdateTypographyConfig({ act2Scale: v })}
          />
          <RangeRow
            label="MIND Wt"
            value={typographyConfig.act2TitleWeight}
            min={400}
            max={600}
            step={100}
            onChange={(v) =>
              onUpdateTypographyConfig({ act2TitleWeight: v as EditorialFontWeight })
            }
          />
          <RangeRow
            label="MIND Size"
            value={typographyConfig.act2TitleBasePx}
            min={66}
            max={114}
            step={1}
            unit="px"
            onChange={(v) => onUpdateTypographyConfig({ act2TitleBasePx: v })}
          />
          <RangeRow
            label="MIND Track"
            value={typographyConfig.act2TitleTrackingEm}
            min={-0.08}
            max={0.04}
            step={0.004}
            unit="em"
            onChange={(v) => onUpdateTypographyConfig({ act2TitleTrackingEm: v })}
          />
          <RangeRow
            label="A2 ZH Wt"
            value={typographyConfig.act2CoreWeight}
            min={300}
            max={500}
            step={100}
            onChange={(v) =>
              onUpdateTypographyConfig({ act2CoreWeight: v as EditorialFontWeight })
            }
          />
          <RangeRow
            label="A2 ZH Size"
            value={typographyConfig.act2CoreBasePx}
            min={16}
            max={28}
            step={0.5}
            unit="px"
            onChange={(v) => onUpdateTypographyConfig({ act2CoreBasePx: v })}
          />
          <RangeRow
            label="A2 Body LH"
            value={typographyConfig.act2BodyLineHeight}
            min={1.3}
            max={2.1}
            step={0.02}
            onChange={(v) => onUpdateTypographyConfig({ act2BodyLineHeight: v })}
          />
          <RangeRow
            label="A2 Body Trk"
            value={typographyConfig.act2BodyTrackingEm}
            min={0}
            max={0.08}
            step={0.005}
            unit="em"
            onChange={(v) => onUpdateTypographyConfig({ act2BodyTrackingEm: v })}
          />

          <RangeRow
            label="ABOUT Scale"
            value={typographyConfig.act3Scale}
            min={0.75}
            max={1.35}
            step={0.02}
            unit="×"
            onChange={(v) => onUpdateTypographyConfig({ act3Scale: v })}
          />
          <RangeRow
            label="ABOUT Wt"
            value={typographyConfig.act3TitleWeight}
            min={300}
            max={600}
            step={100}
            onChange={(v) =>
              onUpdateTypographyConfig({ act3TitleWeight: v as EditorialFontWeight })
            }
          />
          <RangeRow
            label="ABOUT Size"
            value={typographyConfig.act3TitleBasePx}
            min={66}
            max={114}
            step={1}
            unit="px"
            onChange={(v) => onUpdateTypographyConfig({ act3TitleBasePx: v })}
          />
          <RangeRow
            label="ABOUT Track"
            value={typographyConfig.act3TitleTrackingEm}
            min={-0.08}
            max={0.04}
            step={0.004}
            unit="em"
            onChange={(v) => onUpdateTypographyConfig({ act3TitleTrackingEm: v })}
          />
          <RangeRow
            label="Member Row"
            value={typographyConfig.act3MemberRowGapRatio}
            min={1.2}
            max={2.2}
            step={0.05}
            onChange={(v) => onUpdateTypographyConfig({ act3MemberRowGapRatio: v })}
          />
          <RangeRow
            label="Member Col"
            value={typographyConfig.act3MemberColGapEm}
            min={1.6}
            max={4.8}
            step={0.05}
            unit="em"
            onChange={(v) => onUpdateTypographyConfig({ act3MemberColGapEm: v })}
          />
        </section>

        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">Inspection Camera Orbit</h3>
          <RangeRow
            label="Cam Yaw"
            value={camYaw}
            min={-55}
            max={55}
            step={1}
            unit="°"
            onChange={(v) => applyCam(v, camPitch)}
          />
          <RangeRow
            label="Cam Pitch"
            value={camPitch}
            min={-35}
            max={35}
            step={1}
            unit="°"
            onChange={(v) => applyCam(camYaw, v)}
          />
          <div className="narrative-lab__btn-row">
            <button type="button" onClick={() => applyCam(0, 0)}>
              Reset Cam
            </button>
            <button type="button" onClick={() => applyCam(-32, 12)}>
              Portal 3/4 L
            </button>
            <button type="button" onClick={() => applyCam(32, 12)}>
              Portal 3/4 R
            </button>
          </div>
        </section>
      </div>

      <div className="narrative-lab__foot">
        <button type="button" onClick={handleResetAll}>
          Reset Defaults
        </button>
        <button type="button" className="is-primary" onClick={handleCopyJson}>
          {copiedNotice ? 'Copied JSON ✓' : 'Export JSON'}
        </button>
      </div>
    </aside>
  );
}
