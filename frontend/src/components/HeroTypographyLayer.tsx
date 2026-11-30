import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  computeResponsiveR2DLayout,
  evaluateHeroTypographyFloat,
  R2D_CACHED_WORDS,
  R2D_COLORS,
  R2D_REFERENCE_VIEWPORT,
  R2D_TOTAL_LIGATURE_CONDUITS,
  R2D_TYPOGRAPHY_CONFIG,
  type HeroTypographyDiagnostics,
  type HeroTypographyFrameSnapshot,
  type WordGlyphData,
} from '../engine/heroTypography';

export interface HeroTypographyLayerHandle {
  readonly applyFrame: (frame: HeroTypographyFrameSnapshot) => void;
  readonly getDiagnostics: () => HeroTypographyDiagnostics;
}

const CachedWordSvg = memo(function CachedWordSvg({
  word,
  scale,
  slotClassName,
}: {
  readonly word: WordGlyphData;
  readonly scale: number;
  readonly slotClassName?: string;
}) {
  const width = (word.baseWidthPx * scale).toFixed(2);
  const height = (word.baseHeightPx * scale).toFixed(2);
  const markup = useMemo(() => ({ __html: word.innerSvg }), [word.innerSvg]);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={slotClassName}
      viewBox={word.viewBox}
      width={width}
      height={height}
      overflow="visible"
      shapeRendering="geometricPrecision"
      aria-label={word.text}
      data-word-id={word.id}
      dangerouslySetInnerHTML={markup}
    />
  );
});

/**
 * MC-014A — Production R2-D NOCTURNAL LIGATURE Homepage Typography Layer.
 *
 * Architectural contract:
 * - Mounted BEFORE BlockWallStage at z-index 0 so the real 3D WebGL monolith renders
 *   naturally in the foreground (`occlusionMode: 'behind'`) with true bevel & hover occlusion.
 * - Strictly `pointer-events: none` — never intercepts monolith hover, raycast, or click.
 * - Zero per-frame React re-renders, zero per-frame SVG path regeneration, zero extra RAF loops:
 *   driven imperatively from BlockWallEngine's single animation loop via `applyFrame()`.
 * - Pauses automatically when hidden or outside homepage lifecycle (`WALL_IDLE` / exit / restore).
 */
export const HeroTypographyLayer = forwardRef<HeroTypographyLayerHandle>(
  function HeroTypographyLayer(_props, ref) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const leftPlaneRef = useRef<HTMLDivElement | null>(null);
    const rightPlaneRef = useRef<HTMLDivElement | null>(null);

    const [viewport, setViewport] = useState<{ readonly w: number; readonly h: number }>(() => ({
      w: typeof window !== 'undefined' ? window.innerWidth : R2D_REFERENCE_VIEWPORT.width,
      h: typeof window !== 'undefined' ? window.innerHeight : R2D_REFERENCE_VIEWPORT.height,
    }));

    useEffect(() => {
      let resizeRaf = 0;
      const onResize = () => {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = 0;
          setViewport((prev) => {
            const w = window.innerWidth;
            const h = window.innerHeight;
            return prev.w === w && prev.h === h ? prev : { w, h };
          });
        });
      };
      window.addEventListener('resize', onResize, { passive: true });
      return () => {
        window.removeEventListener('resize', onResize);
        if (resizeRaf) cancelAnimationFrame(resizeRaf);
      };
    }, []);

    const layout = useMemo(
      () => computeResponsiveR2DLayout(viewport.w, viewport.h, R2D_TYPOGRAPHY_CONFIG),
      [viewport.w, viewport.h]
    );
    const layoutRef = useRef(layout);
    layoutRef.current = layout;

    const lastFrameRef = useRef<HeroTypographyFrameSnapshot>({
      visible: false,
      opacity: 0,
      floatTimeSec: 0,
      reducedMotion: false,
      wallState: 'WALL_IDLE',
    });

    const lastFloatRef = useRef<{ leftPx: number; rightPx: number }>({ leftPx: 0, rightPx: 0 });
    const lastAppliedVisibleRef = useRef<boolean | null>(null);
    const lastAppliedOpacityRef = useRef<number>(-1);

    const applyFrameNow = useCallback((frame: HeroTypographyFrameSnapshot) => {
      lastFrameRef.current = frame;
      const rootEl = rootRef.current;
      const leftEl = leftPlaneRef.current;
      const rightEl = rightPlaneRef.current;
      if (!rootEl || !leftEl || !rightEl) return;

      const curLayout = layoutRef.current;
      const isVisible = frame.visible && frame.opacity > 0.002;

      if (lastAppliedVisibleRef.current !== isVisible) {
        lastAppliedVisibleRef.current = isVisible;
        rootEl.style.visibility = isVisible ? 'visible' : 'hidden';
        rootEl.setAttribute('aria-hidden', isVisible ? 'false' : 'true');
        rootEl.dataset.active = isVisible ? 'true' : 'false';
      }

      const clampedOpacity = isVisible ? Math.max(0, Math.min(1, frame.opacity)) : 0;
      const hitEndpoint =
        (clampedOpacity === 1 || clampedOpacity === 0) &&
        lastAppliedOpacityRef.current !== clampedOpacity;
      if (hitEndpoint || Math.abs(lastAppliedOpacityRef.current - clampedOpacity) > 0.0005) {
        lastAppliedOpacityRef.current = clampedOpacity;
        rootEl.style.opacity =
          clampedOpacity === 1 ? '1' : clampedOpacity === 0 ? '0' : clampedOpacity.toFixed(4);
      }

      if (!isVisible) {
        return;
      }

      const { leftPx, rightPx } = evaluateHeroTypographyFloat(
        frame.floatTimeSec,
        curLayout.effectiveFloatAmplitudePx,
        frame.reducedMotion,
        R2D_TYPOGRAPHY_CONFIG
      );
      lastFloatRef.current.leftPx = leftPx;
      lastFloatRef.current.rightPx = rightPx;

      const angle = R2D_TYPOGRAPHY_CONFIG.perspectiveAngleDeg;
      const pitchX = R2D_TYPOGRAPHY_CONFIG.planePitchXDeg;

      leftEl.style.transform = `translate3d(0, ${leftPx.toFixed(2)}px, 0) rotateY(${angle}deg) rotateX(${pitchX}deg)`;
      rightEl.style.transform = `translate3d(0, ${rightPx.toFixed(2)}px, 0) rotateY(${-angle}deg) rotateX(${-pitchX}deg)`;
    }, []);

    // Re-apply latest frame immediately after viewport resize so transforms never lag behind new layout
    useEffect(() => {
      applyFrameNow(lastFrameRef.current);
    }, [layout, applyFrameNow]);

    useImperativeHandle(
      ref,
      () => ({
        applyFrame: applyFrameNow,
        getDiagnostics: (): HeroTypographyDiagnostics => {
          const f = lastFrameRef.current;
          const l = layoutRef.current;
          return {
            directionId: R2D_TYPOGRAPHY_CONFIG.directionId,
            visible: f.visible && f.opacity > 0.002,
            opacity: Number(Math.max(0, Math.min(1, f.opacity)).toFixed(4)),
            floatTimeSec: Number(f.floatTimeSec.toFixed(3)),
            floatLeftPx: Number(lastFloatRef.current.leftPx.toFixed(2)),
            floatRightPx: Number(lastFloatRef.current.rightPx.toFixed(2)),
            reducedMotion: f.reducedMotion,
            viewportWidth: l.viewportWidth,
            viewportHeight: l.viewportHeight,
            monolithSizePx: Number(l.monolithSizePx.toFixed(2)),
            flankWidthPx: Number(l.flankWidthPx.toFixed(2)),
            planeScale: Number(l.planeScale.toFixed(5)),
            orbitScale: Number(l.orbitScale.toFixed(5)),
            effectivePerspectivePx: Number(l.perspectivePx.toFixed(2)),
            occlusionMode: R2D_TYPOGRAPHY_CONFIG.occlusionMode,
            occlusionOverlapPx: R2D_TYPOGRAPHY_CONFIG.occlusionOverlapPx,
            effectiveOverlapPx: Number(l.effectiveOverlapPx.toFixed(2)),
            uniqueA: R2D_TYPOGRAPHY_CONFIG.uniqueA,
            uniqueB: R2D_TYPOGRAPHY_CONFIG.uniqueB,
            intraLetterDislocation: R2D_TYPOGRAPHY_CONFIG.intraLetterDislocation,
            ligatureConduitCount: R2D_TOTAL_LIGATURE_CONDUITS,
            sweptFootRendered: R2D_CACHED_WORDS.ible.hasSweptFoot,
            opticalNeedleRendered: R2D_CACHED_WORDS.ible.hasOpticalNeedle,
            copyEn: R2D_TYPOGRAPHY_CONFIG.copyEn,
            copyZh: R2D_TYPOGRAPHY_CONFIG.copyZh,
          };
        },
      }),
      [applyFrameNow]
    );

    const orbitWidthPx = R2D_REFERENCE_VIEWPORT.width * layout.orbitScale;
    const orbitHeightPx = R2D_REFERENCE_VIEWPORT.height * layout.orbitScale;

    const leftWingStyle: CSSProperties = {
      right: `calc(50% + ${layout.monolithHalfPx.toFixed(2)}px)`,
      top: `${layout.planeTopOffsetPx.toFixed(2)}px`,
      width: `${layout.planeWidthPx.toFixed(2)}px`,
      height: `${layout.planeHeightPx.toFixed(2)}px`,
      perspective: `${layout.perspectivePx.toFixed(2)}px`,
      perspectiveOrigin: `calc(100% + ${layout.perspectiveOriginOffsetPx.toFixed(2)}px) 50%`,
    };

    const rightWingStyle: CSSProperties = {
      left: `calc(50% + ${layout.monolithHalfPx.toFixed(2)}px)`,
      top: `${layout.planeTopOffsetPx.toFixed(2)}px`,
      width: `${layout.planeWidthPx.toFixed(2)}px`,
      height: `${layout.planeHeightPx.toFixed(2)}px`,
      perspective: `${layout.perspectivePx.toFixed(2)}px`,
      perspectiveOrigin: `${(-layout.perspectiveOriginOffsetPx).toFixed(2)}px 50%`,
    };

    const angle = R2D_TYPOGRAPHY_CONFIG.perspectiveAngleDeg;
    const pitchX = R2D_TYPOGRAPHY_CONFIG.planePitchXDeg;

    return (
      <div
        ref={rootRef}
        className="hero-typo-layer"
        data-direction-id={R2D_TYPOGRAPHY_CONFIG.directionId}
        data-occlusion-mode={R2D_TYPOGRAPHY_CONFIG.occlusionMode}
        data-active="false"
        aria-label="MATERIAL MATRIX 首页实验性空间字体"
        aria-hidden="true"
        style={{ opacity: 0, visibility: 'hidden' }}
      >
        {/* Dual concentric orbital ellipses behind monolith (exact R2-D backdrop) */}
        <div className="hero-typo-backdrop" aria-hidden="true">
          <svg
            className="hero-typo-backdrop__svg"
            viewBox="0 0 1920 1080"
            width={orbitWidthPx.toFixed(2)}
            height={orbitHeightPx.toFixed(2)}
            fill="none"
          >
            <ellipse
              cx="960"
              cy="540"
              rx="775"
              ry="400"
              fill="none"
              stroke={R2D_COLORS.accentColor}
              strokeWidth="1.0"
              transform="rotate(-10 960 540)"
            />
            <ellipse
              cx="960"
              cy="540"
              rx="660"
              ry="360"
              fill="none"
              stroke={R2D_COLORS.accentColor}
              strokeWidth="0.75"
              strokeDasharray="3 8"
              transform="rotate(6 960 540)"
            />
          </svg>
        </div>

        {/* Left 3D perspective wing — hinge locked to monolith left boundary */}
        <div className="hero-typo-wing hero-typo-wing--left" style={leftWingStyle}>
          <div
            ref={leftPlaneRef}
            className="hero-typo-plane hero-typo-plane--left"
            style={{
              width: `${layout.planeWidthPx.toFixed(2)}px`,
              height: `${layout.planeHeightPx.toFixed(2)}px`,
              transformOrigin: `${layout.planeWidthPx.toFixed(2)}px ${(layout.planeHeightPx * 0.5).toFixed(2)}px`,
              transform: `translate3d(0, 0px, 0) rotateY(${angle}deg) rotateX(${pitchX}deg)`,
            }}
          >
            <div
              className="hero-typo-slot"
              style={{
                right: `${layout.leftSlots.making.rightPx.toFixed(2)}px`,
                top: `${layout.leftSlots.making.topPx.toFixed(2)}px`,
                transform: `skewY(${layout.leftSlots.making.skewYDeg}deg)`,
              }}
            >
              <CachedWordSvg word={R2D_CACHED_WORDS.making} scale={layout.planeScale} />
            </div>
            <div
              className="hero-typo-slot"
              style={{
                right: `${layout.leftSlots.intel.rightPx.toFixed(2)}px`,
                top: `${layout.leftSlots.intel.topPx.toFixed(2)}px`,
                transform: `skewY(${layout.leftSlots.intel.skewYDeg}deg)`,
              }}
            >
              <CachedWordSvg word={R2D_CACHED_WORDS.intel} scale={layout.planeScale} />
            </div>
            <div
              className="hero-typo-slot"
              style={{
                right: `${layout.leftSlots.ligence.rightPx.toFixed(2)}px`,
                top: `${layout.leftSlots.ligence.topPx.toFixed(2)}px`,
                transform: `skewY(${layout.leftSlots.ligence.skewYDeg}deg)`,
              }}
            >
              <CachedWordSvg word={R2D_CACHED_WORDS.ligence} scale={layout.planeScale} />
            </div>
          </div>
        </div>

        {/* Right 3D perspective wing — hinge locked to monolith right boundary */}
        <div className="hero-typo-wing hero-typo-wing--right" style={rightWingStyle}>
          <div
            ref={rightPlaneRef}
            className="hero-typo-plane hero-typo-plane--right"
            style={{
              width: `${layout.planeWidthPx.toFixed(2)}px`,
              height: `${layout.planeHeightPx.toFixed(2)}px`,
              transformOrigin: `0px ${(layout.planeHeightPx * 0.5).toFixed(2)}px`,
              transform: `translate3d(0, 0px, 0) rotateY(${-angle}deg) rotateX(${-pitchX}deg)`,
            }}
          >
            <div
              className="hero-typo-slot"
              style={{
                left: `${layout.rightSlots.vis.leftPx.toFixed(2)}px`,
                top: `${layout.rightSlots.vis.topPx.toFixed(2)}px`,
                transform: `skewY(${layout.rightSlots.vis.skewYDeg}deg)`,
              }}
            >
              <CachedWordSvg word={R2D_CACHED_WORDS.vis} scale={layout.planeScale} />
            </div>
            <div
              className="hero-typo-slot"
              style={{
                left: `${layout.rightSlots.ible.leftPx.toFixed(2)}px`,
                top: `${layout.rightSlots.ible.topPx.toFixed(2)}px`,
                transform: `skewY(${layout.rightSlots.ible.skewYDeg}deg)`,
              }}
            >
              <CachedWordSvg word={R2D_CACHED_WORDS.ible} scale={layout.planeScale} />
            </div>
            <div
              className="hero-typo-zh-group"
              data-copy-zh="true"
              style={{
                left: `${layout.rightSlots.zhGroup.leftPx.toFixed(2)}px`,
                top: `${layout.rightSlots.zhGroup.topPx.toFixed(2)}px`,
                transform: `skewY(${layout.rightSlots.zhGroup.skewYDeg}deg)`,
                color: R2D_COLORS.zhColor,
              }}
            >
              <span
                className="hero-typo-zh-line hero-typo-zh-line--top"
                style={{ fontSize: `${layout.rightSlots.zhGroup.fontSizePx.toFixed(2)}px` }}
              >
                {R2D_TYPOGRAPHY_CONFIG.copyZhTop}
              </span>
              <span
                className="hero-typo-zh-line hero-typo-zh-line--bottom"
                style={{
                  fontSize: `${layout.rightSlots.zhGroup.fontSizePx.toFixed(2)}px`,
                  marginTop: `${layout.rightSlots.zhGroup.bottomMarginTopPx.toFixed(2)}px`,
                  marginLeft: `${layout.rightSlots.zhGroup.bottomMarginLeftPx.toFixed(2)}px`,
                }}
              >
                {R2D_TYPOGRAPHY_CONFIG.copyZhBottom}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
