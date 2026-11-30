import * as THREE from 'three';
import {
  generateCollapseFragments,
  rasterizeCollapseFieldRgba,
  XRAY_CONFIG,
  type CollapseFragment,
  type CollapseFragmentKind,
  countCollapseMorphologies,
} from './xrayView';

const XRAY_QUAD_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Single-WebGL Full-Screen X-RAY Post-Processing Fragment Shader:
 * - Mode 1 (XR.1 Hybrid Scan & XRAY Steady):
 *   4-corner converging primary scan fronts + off-screen auxiliary horizontal/vertical sweeps +
 *   full-screen electronic cold-blue optical film covering 100% of viewport (background, board,
 *   occupied blocks, candidates & 28 peripheral pieces) with crisp readability & zero neon/RGB blur.
 * - Mode 2 (XR.7 Digital Reality Collapse):
 *   Reads real multi-morphology fragment DataTexture (squares 20%, short rects 40%, horizontal
 *   strips 25%, notched irregular blocks 15%), shifts REAL scene UV horizontally inside active
 *   fragments (so board lines, piece outlines & telemetry visibly shear!), alternates locally
 *   between X-RAY blue and recovering 3D monochrome world, and adds restrained dying snow noise.
 */
const XRAY_POST_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tCollapseField;
uniform vec2 uResolution;
uniform int uMode;
uniform float uProgress;
uniform float uScanIntensity;
uniform float uTime;
uniform float uMaxShiftPx;
uniform float uReducedMotion;

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Transforms monochrome industrial RGB into calibrated X-RAY electronic cold-blue spectrum
// preserving full luminance readability for board cells, bevels & dark negative space.
vec3 toXRayElectronicBlue(vec3 srgb, vec2 uv) {
  float lum = dot(srgb, vec3(0.299, 0.587, 0.114));
  // Subtle deep electronic navy floor so even pure dark background visibly enters the blue visor
  vec3 deepBg = vec3(0.018, 0.062, 0.138);
  vec3 midBlue = vec3(0.145, 0.495, 0.865);
  vec3 highCyan = vec3(0.660, 0.915, 1.000);

  vec3 blueTone = lum < 0.36
    ? mix(deepBg, midBlue, smoothstep(0.0, 0.36, lum))
    : mix(midBlue, highCyan, smoothstep(0.36, 0.92, lum));

  // Whisper-fine holographic scanlines + subtle vignette edge reinforcement
  float scanline = sin(uv.y * uResolution.y * 0.65) * 0.018;
  vec2 centered = uv - 0.5;
  float edgeGlow = smoothstep(0.28, 0.72, length(centered)) * 0.045;
  return clamp(blueTone + vec3(0.015, 0.045, 0.085) * edgeGlow + scanline, 0.0, 1.0);
}

void main() {
  if (uMode == 1) {
    // XR.1 Hybrid Scan (uProgress 0 -> 1 during enter, 1.0 during steady XRAY)
    vec4 raw = texture2D(tScene, vUv);
    vec3 baseColor = raw.rgb;
    vec3 blueColor = toXRayElectronicBlue(baseColor, vUv);

    if (uProgress >= 0.999) {
      gl_FragColor = vec4(blueColor, 1.0);
      return;
    }

    float p = clamp(uProgress, 0.0, 1.0);
    if (uReducedMotion > 0.5) {
      gl_FragColor = vec4(mix(baseColor, blueColor, smoothstep(0.0, 1.0, p)), 1.0);
      return;
    }

    // 4-corner converging primary scan fronts (Manhattan + Euclidean hybrid toward center 0.5, 0.5)
    vec2 distCorner = min(vUv, 1.0 - vUv);
    float cornerMetric = (distCorner.x + distCorner.y) * 0.65 + length(distCorner) * 0.52;
    float front = p * 1.08;
    float primaryMask = 1.0 - smoothstep(front - 0.075, front + 0.025, cornerMetric);

    // Primary converging optical frontier glow
    float primaryRim = exp(-pow((cornerMetric - front) / 0.024, 2.0)) * sin(p * 3.14159);

    // Off-screen auxiliary horizontal + vertical sweeps
    float auxY = 1.0 - p * 1.15;
    float auxBandH = exp(-pow((vUv.y - auxY) / 0.014, 2.0)) * sin(p * 3.14159);
    float auxX = p * 1.15;
    float auxBandV = exp(-pow((vUv.x - auxX) / 0.010, 2.0)) * sin(p * 3.14159) * 0.65;

    float coverage = clamp(max(primaryMask, smoothstep(0.75, 0.98, p)), 0.0, 1.0);
    vec3 col = mix(baseColor, blueColor, coverage);
    vec3 scanBeamColor = vec3(0.36, 0.80, 1.00);
    float beamEnergy = (primaryRim * 0.85 + auxBandH * 0.55 + auxBandV * 0.45) * uScanIntensity;
    col += scanBeamColor * beamEnergy * 0.62;

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  if (uMode == 2) {
    // XR.7 Digital Reality Collapse (uProgress 0 -> 1 over 650ms)
    float p = clamp(uProgress, 0.0, 1.0);
    if (uReducedMotion > 0.5) {
      vec3 baseColor = texture2D(tScene, vUv).rgb;
      vec3 blueColor = toXRayElectronicBlue(baseColor, vUv);
      gl_FragColor = vec4(mix(blueColor, baseColor, smoothstep(0.0, 1.0, p)), 1.0);
      return;
    }

    vec4 field = texture2D(tCollapseField, vUv);
    // Decode horizontal shift [-1, +1] -> exact pixel shift mapped to UV
    float shiftNorm = (field.r - 0.5) * 2.0;
    float shiftUvX = (shiftNorm * uMaxShiftPx) / max(1.0, uResolution.x);
    vec2 displacedUv = vec2(clamp(vUv.x + shiftUvX, 0.0005, 0.9995), vUv.y);

    // REAL local framebuffer sampling at displaced coordinate!
    vec3 sampledScene = texture2D(tScene, displacedUv).rgb;
    vec3 sampledBlue = toXRayElectronicBlue(sampledScene, displacedUv);

    // Local reality alternation: blue electronic visor vs recovering normal 3D monochrome world
    float blueMix = field.g;
    vec3 col = mix(sampledScene, sampledBlue, blueMix);

    // Subtle crisp fragment seam luminance accent (strictly monochrome/blue, zero RGB dispersion)
    float mask = field.a;
    vec2 texel = vec2(1.0 / 128.0, 1.0 / 72.0);
    float edgeDelta = abs(field.r - texture2D(tCollapseField, vUv + vec2(0.0, texel.y)).r);
    float seamHighlight = smoothstep(0.05, 0.25, edgeDelta) * mask * 0.28;
    col += mix(vec3(0.75, 0.78, 0.84), vec3(0.42, 0.82, 1.0), blueMix) * seamHighlight;

    // Restrained local monochrome/blue digital snow noise inside dying fragments
    float snowWeight = field.b;
    if (snowWeight > 0.01) {
      vec2 grainCell = floor(vUv * uResolution * 0.38);
      float n = hash21(grainCell + vec2(floor(uTime * 36.0), 17.0));
      float snowSpark = step(0.62, n) * (n - 0.62) * 1.55;
      vec3 snowColor = mix(vec3(0.84, 0.86, 0.90), vec3(0.52, 0.86, 1.0), blueMix);
      col = mix(col, snowColor, clamp(snowSpark * snowWeight * 0.38, 0.0, 0.28));
    }

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  gl_FragColor = texture2D(tScene, vUv);
}
`;

export interface XRayPostRenderParams {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly mode: 'scan' | 'collapse';
  readonly progress: number;
  readonly reducedMotion: boolean;
  readonly timeSec: number;
  readonly collapseSeed: number;
  readonly viewportCssWidth: number;
}

const FIELD_W = 128;
const FIELD_H = 72;

/**
 * Single-WebGL-context full-screen X-RAY post-processing pass.
 * Lazily allocates ONE reusable `WebGLRenderTarget` + ONE `128×72` `DataTexture` on first
 * X-RAY entry and reuses them across all subsequent toggles (0 leak across 10+ cycles).
 */
export class XRayPostPass {
  private readonly quadCamera: THREE.OrthographicCamera;
  private readonly quadGeo: THREE.PlaneGeometry;
  private readonly postScene: THREE.Scene;
  private readonly postMaterial: THREE.ShaderMaterial;
  private readonly fieldData = new Uint8Array(FIELD_W * FIELD_H * 4);
  private readonly fieldTexture: THREE.DataTexture;

  private sceneTarget: THREE.WebGLRenderTarget | null = null;
  private rtWidth = 0;
  private warmupTarget: THREE.WebGLRenderTarget | null = null;
  private rtHeight = 0;
  private cachedSeed = -1;
  private cachedFragments: readonly CollapseFragment[] = [];
  private disposed = false;

  constructor() {
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    this.fieldTexture = new THREE.DataTexture(
      this.fieldData,
      FIELD_W,
      FIELD_H,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.fieldTexture.minFilter = THREE.NearestFilter;
    this.fieldTexture.magFilter = THREE.NearestFilter;
    this.fieldTexture.generateMipmaps = false;
    this.fieldTexture.needsUpdate = true;

    this.postMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tCollapseField: { value: this.fieldTexture },
        uResolution: { value: new THREE.Vector2(1440, 900) },
        uMode: { value: 1 },
        uProgress: { value: 0 },
        uScanIntensity: { value: XRAY_CONFIG.prototypeBaseline.enterScanIntensity },
        uTime: { value: 0 },
        uMaxShiftPx: { value: 15 },
        uReducedMotion: { value: 0 },
      },
      vertexShader: XRAY_QUAD_VERTEX_SHADER,
      fragmentShader: XRAY_POST_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.postScene = new THREE.Scene();
    const quad = new THREE.Mesh(this.quadGeo, this.postMaterial);
    quad.frustumCulled = false;
    this.postScene.add(quad);
  }

  private ensureRenderTarget(width: number, height: number): THREE.WebGLRenderTarget {
    const w = Math.max(64, Math.round(width));
    const h = Math.max(64, Math.round(height));
    if (!this.sceneTarget) {
      this.sceneTarget = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
      });
      this.sceneTarget.texture.colorSpace = THREE.SRGBColorSpace;
      this.rtWidth = w;
      this.rtHeight = h;
    } else if (this.rtWidth !== w || this.rtHeight !== h) {
      this.sceneTarget.setSize(w, h);
      this.rtWidth = w;
      this.rtHeight = h;
    }
    return this.sceneTarget;
  }

  /** Compile the same linear offscreen output without allocating the viewport-sized target. */
  public precompileScene(
    renderer: THREE.WebGLRenderer,
    compile: () => void
  ): void {
    const target = this.warmupTarget ??= new THREE.WebGLRenderTarget(1, 1);
    const previous = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const mip = renderer.getActiveMipmapLevel();
    try {
      renderer.setRenderTarget(target);
      compile();
    } finally {
      renderer.setRenderTarget(previous, face, mip);
    }
  }

  public precompileComposite(renderer: THREE.WebGLRenderer): void {
    renderer.compile(this.postScene, this.quadCamera);
  }

  public releaseWarmupTarget(): void {
    this.warmupTarget?.dispose();
    this.warmupTarget = null;
  }

  public getMorphologyCounts(): Readonly<Record<CollapseFragmentKind, number>> {
    if (this.cachedFragments.length === 0) {
      this.cachedFragments = generateCollapseFragments(1);
      this.cachedSeed = 1;
    }
    return countCollapseMorphologies(this.cachedFragments);
  }

  public getDiagnostics() {
    return {
      allocated: this.sceneTarget !== null,
      width: this.rtWidth,
      height: this.rtHeight,
      morphologyCounts: this.getMorphologyCounts(),
    };
  }

  public render(params: XRayPostRenderParams): { readonly drawCalls: number; readonly triangles: number } {
    if (this.disposed) return { drawCalls: 0, triangles: 0 };

    const { renderer, scene, camera, mode, progress, reducedMotion, timeSec, collapseSeed, viewportCssWidth } =
      params;
    const dpr = renderer.getPixelRatio();
    const drawBufSize = new THREE.Vector2();
    renderer.getDrawingBufferSize(drawBufSize);
    const rt = this.ensureRenderTarget(drawBufSize.x, drawBufSize.y);

    // 1. Render live Three.js scene into offscreen RT (single WebGL context!)
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    const sceneCalls = renderer.info.render.calls;
    const sceneTris = renderer.info.render.triangles;

    // 2. Update collapse field texture only during non-reduced XR.7 exit
    if (mode === 'collapse' && !reducedMotion) {
      if (this.cachedSeed !== collapseSeed || this.cachedFragments.length === 0) {
        this.cachedSeed = collapseSeed;
        this.cachedFragments = generateCollapseFragments(collapseSeed);
      }
      rasterizeCollapseFieldRgba(
        this.cachedFragments,
        progress,
        FIELD_W,
        FIELD_H,
        this.fieldData,
        true
      );
      this.fieldTexture.needsUpdate = true;
    }

    // Map 15px @ 960px baseline cleanly to actual backing-buffer pixels (respecting CSS viewport & DPR)
    const maxShiftCssPx = Math.max(
      12,
      viewportCssWidth * XRAY_CONFIG.prototypeBaseline.exitHorizontalOffsetViewportRatio
    );
    const maxShiftBackingPx = maxShiftCssPx * dpr;

    this.postMaterial.uniforms.tScene.value = rt.texture;
    this.postMaterial.uniforms.uResolution.value.set(drawBufSize.x, drawBufSize.y);
    this.postMaterial.uniforms.uMode.value = mode === 'scan' ? 1 : 2;
    this.postMaterial.uniforms.uProgress.value = progress;
    this.postMaterial.uniforms.uTime.value = timeSec;
    this.postMaterial.uniforms.uMaxShiftPx.value = maxShiftBackingPx;
    this.postMaterial.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;

    // 3. Composite fullscreen X-RAY scan or XR.7 Digital Reality Collapse onto screen
    renderer.setRenderTarget(prevTarget);
    renderer.render(this.postScene, this.quadCamera);

    return {
      drawCalls: sceneCalls + renderer.info.render.calls,
      triangles: sceneTris + renderer.info.render.triangles,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseWarmupTarget();
    this.sceneTarget?.dispose();
    this.sceneTarget = null;
    this.rtWidth = 0;
    this.rtHeight = 0;
    this.fieldTexture.dispose();
    this.quadGeo.dispose();
    this.postMaterial.dispose();
  }
}
