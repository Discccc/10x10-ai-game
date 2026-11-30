import { useEffect, useMemo, useRef } from 'react';
import {
  generateCollapseFragments,
  rasterizeCollapseFieldRgba,
  XRAY_CONFIG,
  type XRayViewState,
} from '../engine/xrayView';

interface XRayDomCollapseFilterProps {
  readonly viewState: XRayViewState;
  readonly transitionProgress: number;
  readonly collapseSeed: number;
  readonly reducedMotion: boolean;
}

const DOM_MAP_W = 128;
const DOM_MAP_H = 72;

export const XR7_DOM_FILTER_ID = 'xr7-dom-collapse-filter';

/**
 * XR.7 Live DOM Real Pixel Displacement Synchronizer.
 *
 * Uses the EXACT SAME deterministic multi-morphology fragment field (`20%` squares, `40%` short
 * rects, `25%` horizontal strips, `15%` notched irregular blocks) as the WebGL `XRayPostPass`
 * to update an inline SVG `<feImage>` + `<feDisplacementMap>` filter applied directly to the
 * live `GameplayHud` & `XRayAnalysisOverlay` wrapper during the `650ms` Digital Reality Collapse.
 *
 * Result: Real live DOM text (`SCORE`, `MATERIAL MATRIX`, HUD controls, `ACTION SPACE`,
 * `Q-VALUE FIELD`, `FEATURE ANALYSIS`, `TOP 5 ACTIONS`, `AGENT TRACE`) visibly shears horizontally
 * in real pixels in sync with the WebGL scene fragments — zero fake screenshots, zero second WebGL!
 */
export function XRayDomCollapseFilter({
  viewState,
  transitionProgress,
  collapseSeed,
  reducedMotion,
}: XRayDomCollapseFilterProps) {
  const active = viewState === 'EXITING_XRAY' && !reducedMotion;
  const feImageRef = useRef<SVGFEImageElement | null>(null);
  const feDispRef = useRef<SVGFEDisplacementMapElement | null>(null);
  const surfaceRef = useRef<{
    canvas: HTMLCanvasElement;
    context: CanvasRenderingContext2D;
    image: ImageData;
  } | null>(null);
  const rgbaRef = useRef<Uint8Array | null>(null);

  const fragments = useMemo(
    () => (active ? generateCollapseFragments(collapseSeed) : []),
    [active, collapseSeed]
  );

  useEffect(() => {
    if (!active || fragments.length === 0) return;

    let surface = surfaceRef.current;
    if (!surface) {
      const canvas = document.createElement('canvas');
      canvas.width = DOM_MAP_W;
      canvas.height = DOM_MAP_H;
      // Each frame reads these pixels back into the live SVG displacement image.
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return;
      surface = { canvas, context, image: context.createImageData(DOM_MAP_W, DOM_MAP_H) };
      surfaceRef.current = surface;
    }
    const { canvas, context, image } = surface;

    let rgba = rgbaRef.current;
    if (!rgba) {
      rgba = new Uint8Array(DOM_MAP_W * DOM_MAP_H * 4);
      rgbaRef.current = rgba;
    }

    rasterizeCollapseFieldRgba(fragments, transitionProgress, DOM_MAP_W, DOM_MAP_H, rgba, false);

    // Encode horizontal displacement strictly on R channel and neutral 128 on G channel (zero vertical shear!)
    const dst = image.data;
    for (let i = 0; i < DOM_MAP_W * DOM_MAP_H; i++) {
      const o = i * 4;
      dst[o] = rgba[o]; // R: horizontal shift [0..255], 128 = 0
      dst[o + 1] = 128; // G: strictly 0 vertical displacement
      dst[o + 2] = 128;
      dst[o + 3] = 255;
    }
    context.putImageData(image, 0, 0);

    const dataUrl = canvas.toDataURL('image/png');
    const feImg = feImageRef.current;
    if (feImg) {
      feImg.setAttribute('href', dataUrl);
      feImg.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', dataUrl);
    }

    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const maxShiftCssPx = Math.max(
      14,
      viewportW * XRAY_CONFIG.prototypeBaseline.exitHorizontalOffsetViewportRatio * 2.0
    );
    if (feDispRef.current) {
      feDispRef.current.setAttribute('scale', maxShiftCssPx.toFixed(1));
    }
  }, [active, fragments, transitionProgress]);

  if (!active) return null;

  return (
    <svg
      className="xr7-dom-filter-svg"
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      data-xr7-dom-filter="active"
    >
      <defs>
        <filter
          id={XR7_DOM_FILTER_ID}
          x="-6%"
          y="0%"
          width="112%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            ref={feImageRef}
            result="xr7Map"
            preserveAspectRatio="none"
            x="0%"
            y="0%"
            width="100%"
            height="100%"
          />
          <feDisplacementMap
            ref={feDispRef}
            in="SourceGraphic"
            in2="xr7Map"
            scale="32"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
