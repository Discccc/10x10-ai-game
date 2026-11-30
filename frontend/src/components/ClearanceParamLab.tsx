import { useEffect, useState } from 'react';
import type {
  ClearanceFullConfig,
  ClearanceFullConfigPatch,
  ClearanceLabScenarioId,
  ClearanceSystemDiagnostics,
} from '../engine/BlockWallEngine';
import { CLEARANCE_LAB_SCENARIOS } from '../engine/clearanceLabScenarios';
import {
  OBSIDIAN_BASELINE_PARAMS,
  OBSIDIAN_REV1_PARAMS,
} from '../engine/materialDestruction';

interface ClearanceParamLabProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly config: ClearanceFullConfig;
  readonly getDiagnostics: () => ClearanceSystemDiagnostics | null;
  readonly onUpdateConfig: (patch: ClearanceFullConfigPatch) => void;
  readonly onResetConfig: () => void;
  readonly onExportJson: () => string;
  readonly onRunScenario: (id: ClearanceLabScenarioId) => void;
  readonly onReplayScenario: () => void;
  readonly onSetTimeScale: (scale: number) => void;
}

interface RangeRowProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
  readonly displayMultiplier?: number;
  readonly onChange: (val: number) => void;
}

function RangeRow({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  displayMultiplier = 1,
  onChange,
}: RangeRowProps) {
  const displayVal = value * displayMultiplier;
  const formatted =
    displayMultiplier !== 1 || Number.isInteger(step)
      ? Math.round(displayVal)
      : displayVal.toFixed(step < 0.05 ? 3 : 2);
  return (
    <label className="narrative-lab__row">
      <span className="narrative-lab__label" title={label}>
        {label}
      </span>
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
        {formatted}
        {unit}
      </span>
    </label>
  );
}

type MaterialTab = 'aluminum' | 'graphite' | 'obsidian' | 'carbon_fiber';

const MATERIAL_TABS: readonly { readonly id: MaterialTab; readonly label: string }[] = [
  { id: 'aluminum', label: '铝合金' },
  { id: 'graphite', label: '石墨' },
  { id: 'obsidian', label: '黑曜石' },
  { id: 'carbon_fiber', label: '碳纤维' },
];

/**
 * Hidden Dev-Only P2.5 Resonance Clearance & Four-Material Destruction Parameter Laboratory.
 * Strictly invisible in normal product UI; opens ONLY via `Shift+L` inside gameplay states,
 * `?lab=1` in gameplay, or `window.__BLOCK_WALL_CONTROL__.setClearanceLabOpen(true)`.
 * All previews run on isolated visual snapshots and NEVER send requests to the real game session.
 */
export function ClearanceParamLab({
  open,
  onClose,
  config,
  getDiagnostics,
  onUpdateConfig,
  onResetConfig,
  onExportJson,
  onRunScenario,
  onReplayScenario,
  onSetTimeScale,
}: ClearanceParamLabProps) {
  const [activeScenario, setActiveScenario] = useState<ClearanceLabScenarioId>('mat_obsidian_row');
  const [activeMatTab, setActiveMatTab] = useState<MaterialTab>('obsidian');
  const [timeScale, setTimeScale] = useState<number>(1.0);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [diag, setDiag] = useState<ClearanceSystemDiagnostics | null>(null);

  useEffect(() => {
    if (!open) return;
    const poll = window.setInterval(() => {
      setDiag(getDiagnostics());
    }, 120);
    setDiag(getDiagnostics());
    return () => window.clearInterval(poll);
  }, [open, getDiagnostics]);

  useEffect(() => {
    if (!copiedNotice) return;
    const id = window.setTimeout(() => setCopiedNotice(false), 1800);
    return () => window.clearTimeout(id);
  }, [copiedNotice]);

  if (!open) return null;

  const res = config.resonance;
  const mat = config.materials;

  const handleRun = (id: ClearanceLabScenarioId) => {
    setActiveScenario(id);
    onRunScenario(id);
  };

  const handleSpeed = (scale: number) => {
    setTimeScale(scale);
    onSetTimeScale(scale);
  };

  const handleExport = () => {
    const json = onExportJson();
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).catch(() => {});
    }
    setCopiedNotice(true);
  };

  return (
    <aside
      className="narrative-lab clearance-lab"
      aria-label="P2.5 共振消除与四材质解体参数实验室（仅开发调试）"
      data-clearance-lab="true"
    >
      <header className="narrative-lab__head">
        <div>
          <p className="narrative-lab__eyebrow">DEV LAB · P2.5 CLEARANCE (ISOLATED)</p>
          <h2 className="narrative-lab__title">共振消除与四材质参数实验室</h2>
        </div>
        <button
          type="button"
          className="narrative-lab__close"
          onClick={() => {
            handleSpeed(1.0);
            onClose();
          }}
        >
          SHIFT+L / CLOSE
        </button>
      </header>

      <div className="narrative-lab__telemetry">
        <span>PHASE: {diag?.resonance.phase ?? 'IDLE'}</span>
        <span>ELEMS: {diag?.destruction.totalActiveElements ?? 0}</span>
        <span>LOCK: {diag?.inputLockedByClear ? 'ON' : 'OFF'}</span>
      </div>

      <div className="narrative-lab__body">
        {/* Playback Speed & Replay */}
        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">演出控制 · 隔离模拟（不写后端）</h3>
          <div className="narrative-lab__btn-row">
            <button
              type="button"
              className={timeScale === 1.0 ? 'is-active' : ''}
              onClick={() => handleSpeed(1.0)}
            >
              1.0× 正常
            </button>
            <button
              type="button"
              className={timeScale === 0.5 ? 'is-active' : ''}
              onClick={() => handleSpeed(0.5)}
            >
              0.5× 慢放
            </button>
            <button type="button" onClick={onReplayScenario}>
              重播当前
            </button>
            <button
              type="button"
              onClick={() => {
                handleSpeed(1.0);
                onResetConfig();
              }}
            >
              参数复位
            </button>
          </div>
        </section>

        {/* Geometry & Integration Scenarios */}
        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">消除组合场景预览</h3>
          <div className="narrative-lab__btn-row">
            {CLEARANCE_LAB_SCENARIOS.filter((s) => s.category !== 'material').map((s) => (
              <button
                key={s.id}
                type="button"
                title={s.description}
                className={activeScenario === s.id ? 'is-active' : ''}
                onClick={() => handleRun(s.id)}
              >
                {s.shortLabel}
              </button>
            ))}
          </div>
        </section>

        {/* Four Material Dedicated Previews */}
        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">四材质专项解体预览（整行 / 单格）</h3>
          <div className="narrative-lab__btn-row">
            {CLEARANCE_LAB_SCENARIOS.filter((s) => s.category === 'material').map((s) => (
              <button
                key={s.id}
                type="button"
                title={s.description}
                className={activeScenario === s.id ? 'is-active' : ''}
                onClick={() => handleRun(s.id)}
              >
                {s.shortLabel}
              </button>
            ))}
          </div>
        </section>

        {/* Resonance Timeline & Peripheral Coupling */}
        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">共振唤醒 · 外围校准 · 反向释放</h3>
          <RangeRow
            label="中心唤醒"
            value={res.awakeningDurationMs}
            min={40}
            max={300}
            step={10}
            unit="ms"
            onChange={(v) => onUpdateConfig({ resonance: { awakeningDurationMs: v } })}
          />
          <RangeRow
            label="端点波数"
            value={res.rippleCount}
            min={1}
            max={5}
            step={1}
            onChange={(v) => onUpdateConfig({ resonance: { rippleCount: v } })}
          />
          <RangeRow
            label="首波抵达"
            value={res.firstWaveArriveMs}
            min={80}
            max={360}
            step={10}
            unit="ms"
            onChange={(v) => onUpdateConfig({ resonance: { firstWaveArriveMs: v } })}
          />
          <RangeRow
            label="波纹强度"
            value={res.rippleIntensity}
            min={0.2}
            max={1.0}
            step={0.05}
            onChange={(v) => onUpdateConfig({ resonance: { rippleIntensity: v } })}
          />
          <RangeRow
            label="接收晃动"
            value={res.wobbleAngleDeg}
            min={0}
            max={16}
            step={0.5}
            unit="°"
            onChange={(v) => onUpdateConfig({ resonance: { wobbleAngleDeg: v } })}
          />
          <RangeRow
            label="磁场校准"
            value={res.alignmentDurationMs}
            min={120}
            max={480}
            step={10}
            unit="ms"
            onChange={(v) => onUpdateConfig({ resonance: { alignmentDurationMs: v } })}
          />
          <RangeRow
            label="辅耦一层"
            value={res.auxLayer1Strength}
            min={0}
            max={1.0}
            step={0.05}
            onChange={(v) => onUpdateConfig({ resonance: { auxLayer1Strength: v } })}
          />
          <RangeRow
            label="辅耦二层"
            value={res.auxLayer2Strength}
            min={0}
            max={0.8}
            step={0.05}
            onChange={(v) => onUpdateConfig({ resonance: { auxLayer2Strength: v } })}
          />
          <RangeRow
            label="反向汇聚"
            value={res.reverseConvergeMs}
            min={100}
            max={480}
            step={10}
            unit="ms"
            onChange={(v) => onUpdateConfig({ resonance: { reverseConvergeMs: v } })}
          />
          <RangeRow
            label="解体波速"
            value={res.outwardDestructionMs}
            min={80}
            max={380}
            step={5}
            unit="ms"
            onChange={(v) => onUpdateConfig({ resonance: { outwardDestructionMs: v } })}
          />
        </section>

        {/* Four-Material Dedicated Tuning Tabs */}
        <section className="narrative-lab__section">
          <h3 className="narrative-lab__section-title">四材质解体参数调节</h3>
          <div className="narrative-lab__btn-row">
            {MATERIAL_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={activeMatTab === t.id ? 'is-active' : ''}
                onClick={() => setActiveMatTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeMatTab === 'aluminum' ? (
            <>
              <RangeRow
                label="碎片数/格"
                value={mat.aluminum.blockCount}
                min={16}
                max={48}
                step={8}
                onChange={(v) => onUpdateConfig({ materials: { aluminum: { blockCount: v } } })}
              />
              <RangeRow
                label="解体时长"
                value={mat.aluminum.durationMs}
                min={350}
                max={1300}
                step={25}
                unit="ms"
                onChange={(v) => onUpdateConfig({ materials: { aluminum: { durationMs: v } } })}
              />
              <RangeRow
                label="扩散距离"
                value={mat.aluminum.spreadCells}
                min={0.5}
                max={2.4}
                step={0.05}
                unit="格"
                onChange={(v) => onUpdateConfig({ materials: { aluminum: { spreadCells: v } } })}
              />
              <RangeRow
                label="摩擦系数"
                value={mat.aluminum.friction}
                min={0.1}
                max={0.9}
                step={0.05}
                onChange={(v) => onUpdateConfig({ materials: { aluminum: { friction: v } } })}
              />
              <RangeRow
                label="淡出起点"
                value={mat.aluminum.fadeStart}
                min={0.3}
                max={0.85}
                step={0.02}
                onChange={(v) => onUpdateConfig({ materials: { aluminum: { fadeStart: v } } })}
              />
            </>
          ) : null}

          {activeMatTab === 'graphite' ? (
            <>
              <RangeRow
                label="颗粒数/格"
                value={mat.graphite.particleCount}
                min={200}
                max={1200}
                step={50}
                onChange={(v) => onUpdateConfig({ materials: { graphite: { particleCount: v } } })}
              />
              <RangeRow
                label="解体时长"
                value={mat.graphite.durationMs}
                min={400}
                max={1500}
                step={25}
                unit="ms"
                onChange={(v) => onUpdateConfig({ materials: { graphite: { durationMs: v } } })}
              />
              <RangeRow
                label="扩散距离"
                value={mat.graphite.spreadCells}
                min={0.6}
                max={2.2}
                step={0.05}
                unit="格"
                onChange={(v) => onUpdateConfig({ materials: { graphite: { spreadCells: v } } })}
              />
              <RangeRow
                label="空气阻尼"
                value={mat.graphite.airDamping}
                min={0.2}
                max={1.0}
                step={0.05}
                onChange={(v) => onUpdateConfig({ materials: { graphite: { airDamping: v } } })}
              />
              <RangeRow
                label="雾化强度"
                value={mat.graphite.mistIntensity}
                min={0}
                max={1.0}
                step={0.05}
                onChange={(v) => onUpdateConfig({ materials: { graphite: { mistIntensity: v } } })}
              />
              <RangeRow
                label="淡出起点"
                value={mat.graphite.fadeStart}
                min={0.25}
                max={0.8}
                step={0.02}
                onChange={(v) => onUpdateConfig({ materials: { graphite: { fadeStart: v } } })}
              />
            </>
          ) : null}

          {activeMatTab === 'obsidian' ? (
            <>
              <div className="narrative-lab__btn-row" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className={
                    Math.abs(mat.obsidian.shardVisualScale - OBSIDIAN_REV1_PARAMS.shardVisualScale) <
                      0.01 &&
                    Math.abs(mat.obsidian.facetReflectivity - OBSIDIAN_REV1_PARAMS.facetReflectivity) <
                      0.01 &&
                    Math.abs(mat.obsidian.shardRoughness - OBSIDIAN_REV1_PARAMS.shardRoughness) <
                      0.01
                      ? 'is-active'
                      : ''
                  }
                  onClick={() => onUpdateConfig({ materials: { obsidian: { ...OBSIDIAN_REV1_PARAMS } } })}
                >
                  精修版 Rev.1
                </button>
                <button
                  type="button"
                  className={
                    Math.abs(
                      mat.obsidian.shardVisualScale - OBSIDIAN_BASELINE_PARAMS.shardVisualScale
                    ) < 0.01 &&
                    Math.abs(
                      mat.obsidian.facetReflectivity - OBSIDIAN_BASELINE_PARAMS.facetReflectivity
                    ) < 0.01 &&
                    Math.abs(mat.obsidian.shardRoughness - OBSIDIAN_BASELINE_PARAMS.shardRoughness) <
                      0.01
                      ? 'is-active'
                      : ''
                  }
                  onClick={() =>
                    onUpdateConfig({ materials: { obsidian: { ...OBSIDIAN_BASELINE_PARAMS } } })
                  }
                >
                  原版 Baseline
                </button>
              </div>
              <RangeRow
                label="碎片尺寸"
                value={mat.obsidian.shardVisualScale}
                min={0.4}
                max={1.1}
                step={0.05}
                displayMultiplier={100}
                unit="%"
                onChange={(v) =>
                  onUpdateConfig({ materials: { obsidian: { shardVisualScale: v } } })
                }
              />
              <RangeRow
                label="裂纹亮度"
                value={mat.obsidian.crackBrightness}
                min={0.1}
                max={0.9}
                step={0.05}
                displayMultiplier={100}
                unit="%"
                onChange={(v) =>
                  onUpdateConfig({ materials: { obsidian: { crackBrightness: v } } })
                }
              />
              <RangeRow
                label="高光强度"
                value={mat.obsidian.facetReflectivity}
                min={0.15}
                max={1.0}
                step={0.05}
                displayMultiplier={100}
                unit="%"
                onChange={(v) =>
                  onUpdateConfig({ materials: { obsidian: { facetReflectivity: v } } })
                }
              />
              <RangeRow
                label="碎片粗糙"
                value={mat.obsidian.shardRoughness}
                min={0.04}
                max={0.56}
                step={0.02}
                onChange={(v) =>
                  onUpdateConfig({ materials: { obsidian: { shardRoughness: v } } })
                }
              />
              <RangeRow
                label="扩散距离"
                value={mat.obsidian.spreadCells}
                min={0.5}
                max={2.0}
                step={0.05}
                unit="格"
                onChange={(v) => onUpdateConfig({ materials: { obsidian: { spreadCells: v } } })}
              />
              <RangeRow
                label="最大翻滚"
                value={mat.obsidian.maxTumbleDeg}
                min={90}
                max={720}
                step={45}
                unit="°"
                onChange={(v) => onUpdateConfig({ materials: { obsidian: { maxTumbleDeg: v } } })}
              />
              <RangeRow
                label="碎片数/格"
                value={mat.obsidian.shardCount}
                min={10}
                max={24}
                step={2}
                onChange={(v) => onUpdateConfig({ materials: { obsidian: { shardCount: v } } })}
              />
              <RangeRow
                label="裂纹时长"
                value={mat.obsidian.crackDurationMs}
                min={60}
                max={260}
                step={10}
                unit="ms"
                onChange={(v) =>
                  onUpdateConfig({ materials: { obsidian: { crackDurationMs: v } } })
                }
              />
              <RangeRow
                label="总时长"
                value={mat.obsidian.durationMs}
                min={550}
                max={1600}
                step={25}
                unit="ms"
                onChange={(v) => onUpdateConfig({ materials: { obsidian: { durationMs: v } } })}
              />
              <RangeRow
                label="摩擦系数"
                value={mat.obsidian.friction}
                min={0.15}
                max={0.9}
                step={0.05}
                onChange={(v) => onUpdateConfig({ materials: { obsidian: { friction: v } } })}
              />
            </>
          ) : null}

          {activeMatTab === 'carbon_fiber' ? (
            <>
              <RangeRow
                label="纤维束/格"
                value={mat.carbon_fiber.bundleCount}
                min={12}
                max={80}
                step={4}
                onChange={(v) =>
                  onUpdateConfig({ materials: { carbon_fiber: { bundleCount: v } } })
                }
              />
              <RangeRow
                label="束内纤维"
                value={mat.carbon_fiber.strandsPerBundle}
                min={1}
                max={4}
                step={1}
                onChange={(v) =>
                  onUpdateConfig({ materials: { carbon_fiber: { strandsPerBundle: v } } })
                }
              />
              <RangeRow
                label="束长系数"
                value={mat.carbon_fiber.bundleLengthCells}
                min={0.45}
                max={1.7}
                step={0.05}
                unit="格"
                onChange={(v) =>
                  onUpdateConfig({ materials: { carbon_fiber: { bundleLengthCells: v } } })
                }
              />
              <RangeRow
                label="纤维宽度"
                value={mat.carbon_fiber.bundleWidthCells}
                min={0.015}
                max={0.055}
                step={0.002}
                unit="格"
                onChange={(v) =>
                  onUpdateConfig({ materials: { carbon_fiber: { bundleWidthCells: v } } })
                }
              />
              <RangeRow
                label="解体时长"
                value={mat.carbon_fiber.durationMs}
                min={500}
                max={1500}
                step={25}
                unit="ms"
                onChange={(v) =>
                  onUpdateConfig({ materials: { carbon_fiber: { durationMs: v } } })
                }
              />
              <RangeRow
                label="扩散距离"
                value={mat.carbon_fiber.spreadCells}
                min={0.7}
                max={2.4}
                step={0.05}
                unit="格"
                onChange={(v) =>
                  onUpdateConfig({ materials: { carbon_fiber: { spreadCells: v } } })
                }
              />
              <RangeRow
                label="回弹阻尼"
                value={mat.carbon_fiber.reboundDamping}
                min={0.3}
                max={0.95}
                step={0.05}
                onChange={(v) =>
                  onUpdateConfig({ materials: { carbon_fiber: { reboundDamping: v } } })
                }
              />
            </>
          ) : null}
        </section>
      </div>

      <footer className="narrative-lab__foot">
        <button type="button" onClick={onResetConfig}>
          恢复默认基线
        </button>
        <button type="button" className="is-primary" onClick={handleExport}>
          {copiedNotice ? '已复制 JSON' : '导出参数 JSON'}
        </button>
      </footer>
    </aside>
  );
}
