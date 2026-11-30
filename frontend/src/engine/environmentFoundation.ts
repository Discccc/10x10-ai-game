import * as THREE from 'three';

export type EnvironmentProfileMode = 'f160_baseline' | 'f160_rev1';

/**
 * F1.6.0 & F1.6.0 Rev.1 — Dark Material Universe Environment Foundation.
 *
 * Centralized lighting, localized high-contrast exhibition field (BG-02.2),
 * dynamic spotlight tracking + adaptive coverage (BG-02.3, B+C),
 * Progressive Lighting Reveal (Option B), and Rev.1 spatial depth refinement.
 *
 * Strictly distinguishes three parameter tiers:
 * 1. `prototypeConfirmed`: user-confirmed reference values from ENVIRONMENT LAB 01 & BG-02.2
 *    (NOT raw Three.js Light.intensity physical units).
 * 2. `engineeringCalibration` (F1.6.0 original baseline): frozen F1.6.0 Three.js mapping
 *    preserved intact so `'f160_baseline'` can be restored instantly for exact A/B comparison.
 * 3. `rev1SpatialRefinement` (F1.6.0 Rev.1 engineering trial values — NOT user-locked):
 *    restrained & spatialized rear light field, volumetric core air-shadow pocket,
 *    real 3D SpotLight physical distance decay, and pure-black atmospheric depth recession.
 */
export const ENVIRONMENT_FOUNDATION_CONFIG = Object.freeze({
  visualName: 'Dark Material Universe' as const,
  defaultProfile: 'f160_rev1' as EnvironmentProfileMode,

  /** Tier 1: User-confirmed visual targets from ENVIRONMENT LAB 01 & BG-02.2 */
  prototypeConfirmed: Object.freeze({
    // Section 5.1 — Dark Material Universe base environment
    backgroundGrayscaleLabel: '12/45' as const,
    backgroundGrayscaleValue: 12,
    backgroundGrayscaleScaleMax: 45,
    keyLightStrengthPct: 75,
    rimLightStrengthPct: 55,
    fillLightStrengthPct: 25,
    atmosphericHazeStrengthPct: 41,
    keyLightDirectionDeg: 40,

    // Section 6 — BG-02.2 localized high-contrast light field (53% is light field coverage scope, NOT raw light intensity)
    localLightFieldStrengthPct: 53,
    localHaloStrengthPct: 10,
    floorLightPoolStrengthPct: 21,
    lightFieldEdgeSoftnessPct: 91,
    floatingShadowStrengthPct: 88,
    textSideBackgroundGrayscale255: 0,

    // Section 10.3 — Restored BG-02.3 confirmed visual prototype parameters
    adaptiveSpotlightEnabled: true,
    adaptiveCoverageMarginPct: 12,
    adaptiveExpandResponseMs: 180,
    adaptiveContractResponseMs: 450,
    adaptiveEdgeFalloffPct: 35,
  }),

  /** Tier 2: F1.6.0 Original Engineering Calibration Baseline (frozen for instant rollback & A/B compare) */
  engineeringCalibration: Object.freeze({
    // Protected base studio lighting (F1.1 Rev.2 & Phase 2 gameplay baseline — strictly preserved at reveal = 0)
    baseWallBgHex: 0x08080a,
    galleryVoidBgHex: 0x000000, // Exact 0/255 negative space on text side
    baseKeyIntensity: 2.25,
    baseRimIntensity: 1.45,
    baseTopRimIntensity: 0.9,
    baseHemiIntensity: 0.58,

    // F1.6.0 Gallery lighting intensity mapping (exposure = 1.14 & ACESFilmic strictly unchanged)
    galleryKeySpotIntensity: 2.68,
    galleryKeyDecay: 0,
    galleryKeyAzimuthDeg: -38, // Upper-left-front azimuth while maintaining exact 40° polar zenith angle
    galleryKeyDistance: 27.5, // Distance from tracked cluster center along 40° elevation ray
    galleryKeyPenumbra: 0.82,
    galleryKeyRange: 72,
    galleryKeyMinConeRad: 0.24,
    galleryKeyMaxConeRad: 0.54,
    galleryKeyCoveragePadding: 1.44,

    // Fixed world-space rim & fill lights (BG-02.3: never bound to rotating cluster nodes)
    galleryPrimaryRimIntensity: 1.48,
    galleryCounterRimIntensity: 0.54,
    galleryFillIntensity: 0.44,
    galleryHemiIntensity: 0.22,
    galleryBaseRimResidualRatio: 0.1,
    galleryBaseTopRimResidualRatio: 0.22,

    // F1.6.0 Spatial optical layers baseline
    backdropPlaneZ: -21.0,
    backdropPlaneWidth: 140.0,
    backdropPlaneHeight: 88.0,
    backdropFieldPeakLuma: 0.136,
    backdropHaloPeakLuma: 0.034,
    backdropAmbientMidLuma: 0.047,
    backdropFieldRadiusScale: 1.92,
    backdropHaloRadiusScale: 1.18,
    backdropDirectionalBias: 0.08,
    backdropDirectionalSlopeBase: 0.88,
    backdropDirectionalSlopeGain: 0.16,
    backdropCoreShadowStrength: 0.0,
    backdropCoreShadowRadiusScale: 0.74,
    backdropSightlineAlign: 0.0,
    edgeSoftnessNormalized: 0.91,

    // Atmospheric spotlight haze cone baseline
    atmospherePeakOpacity: 0.044,
    atmosphereBottomDissolveStart: 0.46,
    atmosphereConeLength: 29.5,
    atmosphereTopRadiusRatio: 0.24,
    atmosphereBottomRadiusRatio: 1.12,

    // Open gallery floor light pool (21%) & floating shadow (88%) — strictly preserved across Rev.1
    floorPlaneY: -6.85,
    floorPlaneWidth: 96.0,
    floorPlaneDepth: 56.0,
    floorPoolPeakLuma: 0.275,
    floorPoolRadiusScale: 1.48,
    floatingShadowOcclusion: 0.88,
    floatingShadowRadiusScale: 0.82,

    // BG-02.3 dynamic tracking & asymmetric adaptive coverage damping (mapped from 180ms expand / 450ms contract / 12% margin)
    referenceCompactRadius: 6.45,
    minTrackedRadius: 3.4,
    maxTrackedRadius: 11.8,
    trackingPositionResponseRate: 5.2,
    trackingRadiusResponseRate: 4.4,
    /** Asymmetric expand rate (~95% settled in 180ms -> 3 / 0.18 = 16.67 s^-1; smooth zero overshoot) */
    trackingRadiusExpandRate: 16.67,
    /** Asymmetric contract rate (~95% settled in 450ms -> 3 / 0.45 = 6.67 s^-1; calm contraction) */
    trackingRadiusContractRate: 6.67,
    trackingMicroDeadbandRadius: 0.18,
    /** Dedicated Act 2 foreground close-up exhibition key light (exact 40° angle, localized tight cone, zero left spill) */
    heroCloseKeyRefIntensity: 2.38,
    heroCloseKeyDistance: 16.5,
    heroCloseKeyConeRad: 0.24,
    heroCloseKeyPenumbra: 0.72,

    // Progressive Lighting Reveal — Option B (engineering baseline timing; 900ms full envelope)
    revealTriggerFormProgress: 0.85,
    revealScheduleMs: Object.freeze({
      key: Object.freeze({ delayMs: 0, durationMs: 400 }),
      atmosphere: Object.freeze({ delayMs: 100, durationMs: 800 }),
      rim: Object.freeze({ delayMs: 150, durationMs: 450 }),
      fill: Object.freeze({ delayMs: 300, durationMs: 450 }),
    }),
    reducedMotionRevealTotalMs: 280,
    extinguishToWallDurationMs: 560,
    extinguishForGameplayDurationMs: 920,
    reducedMotionExtinguishMs: 200,
  }),

  /**
   * Tier 3: F1.6.0 Rev.1 Spatial Depth & Lighting Refinement (engineering trial calibration — NOT user-locked).
   * Restrains flat rear grey light field, introduces spatial air-shadow depth behind the hollow core,
   * enables real 3D physical SpotLight distance decay, and adds pure-black atmospheric depth recession
   * so foreground / midground / background separate naturally without dimming foreground materials.
   */
  rev1SpatialRefinement: Object.freeze({
    // 1. Restrained & spatialized deep rear light field (eliminates flat grey backdrop feel)
    backdropPlaneZ: -24.0,
    backdropFieldPeakLuma: 0.082, // -39.7% vs F1.6.0 baseline (0.136)
    backdropHaloPeakLuma: 0.014, // -58.8% vs F1.6.0 baseline (0.034)
    backdropFieldRadiusScale: 1.80, // Tighter exhibition focus preserving 0/255 negative space
    backdropHaloRadiusScale: 1.12,
    backdropDirectionalBias: 0.23, // Shifts subtle light entry upper-left toward 40° overhead beam
    backdropDirectionalSlopeBase: 0.70,
    backdropDirectionalSlopeGain: 0.38, // Clearer diagonal falloff into deep dark background
    backdropCoreShadowStrength: 0.46, // Soft cast-air shadow pocket behind sculpture core (breaks flat disc)
    backdropCoreShadowRadiusScale: 0.76,
    backdropSightlineAlign: 0.88, // Perspective sightline alignment during horizontal cluster tracking

    // 2. Spatialized 40° volumetric beam (clearest in upper-left entry air, dissolves behind lower rear)
    atmospherePeakOpacity: 0.035, // -20.5% vs F1.6.0 baseline (0.044)
    atmosphereBottomDissolveStart: 0.57, // Dissolves higher so rear cavity isn't washed grey

    // 3. Real 3D physical spotlight distance attenuation + foreground-preserving balance
    galleryKeyRefIntensity: 2.58, // Reference irradiance at cluster center (27.5 u)
    galleryKeyDecay: 1.30, // Real distance decay: foreground ~1.10x crisp, midground 1.00x, rear ~0.89x
    galleryPrimaryRimIntensity: 1.68, // Preserves crisp silhouette separation on receding dark rear blocks
    galleryCounterRimIntensity: 0.62,
    galleryFillIntensity: 0.40,
    galleryHemiIntensity: 0.20,
    galleryBaseRimResidualRatio: 0.08,
    galleryBaseTopRimResidualRatio: 0.18,

    // 4. Pure-black (#000000) atmospheric depth recession (strictly active in Dark Material Universe only)
    depthFogEnabled: true,
    /** Fog starts just behind foreground front plane -> all foreground pieces (z >= +0.8) stay 100% untouched (0% fog) */
    depthFogNearOffsetFromCenter: -0.8,
    /** Gradual depth recession -> midground ~4% subtle air, deepest rear ~34% natural fade toward pure #000000 */
    depthFogFarOffsetFromCenter: 17.5,
    /** Effectively infinite far distance used during reveal=0 smooth crossfade */
    depthFogInactiveFar: 420.0,
  }),
});

export type EnvironmentLifecycleMode =
  | 'WALL_BASELINE'
  | 'REVEALING'
  | 'ACTIVE'
  | 'EXTINGUISHING_TO_WALL'
  | 'EXTINGUISHING_TO_GAMEPLAY'
  | 'GAMEPLAY_ISOLATED';

export interface EnvironmentChannelLevels {
  readonly key: number;
  readonly rim: number;
  readonly fill: number;
  readonly atmosphere: number;
}

export interface EnvironmentTrackingDebugOptions {
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly offsetZ?: number;
  readonly spreadScale?: number;
}

export interface EnvironmentDiagnostics {
  readonly visualName: string;
  readonly profile: EnvironmentProfileMode;
  readonly mode: EnvironmentLifecycleMode;
  readonly revealTriggeredCount: number;
  readonly revealElapsedMs: number;
  readonly revealTotalDurationMs: number;
  readonly channels: EnvironmentChannelLevels;
  readonly overallActivation: number;
  readonly trackedCenter: readonly [number, number, number];
  readonly rawSubjectCenter: readonly [number, number, number];
  readonly trackingLagDistance: number;
  readonly trackedRadius: number;
  readonly rawSubjectRadius: number;
  readonly keySpotPosition: readonly [number, number, number];
  readonly keySpotTarget: readonly [number, number, number];
  readonly keySpotAngleDeg: number;
  readonly keySpotAngleFromZenithDeg: number;
  readonly keySpotIntensity: number;
  readonly keySpotRefIrradiance: number;
  readonly keySpotDecay: number;
  readonly rimLightIntensity: number;
  readonly fillLightIntensity: number;
  readonly baseKeyLightIntensity: number;
  readonly baseHemiIntensity: number;
  readonly backdropFieldPeakLuma: number;
  readonly backdropHaloPeakLuma: number;
  readonly backdropCoreShadowStrength: number;
  readonly atmospherePeakOpacity: number;
  readonly depthFogActive: boolean;
  readonly depthFogNear: number | null;
  readonly depthFogFar: number | null;
  readonly sceneBackgroundHex: string;
  readonly opticalLayerVisible: boolean;
  readonly activeShadowCasters: number;
  readonly debugOffset: readonly [number, number, number];
  readonly debugSpreadScale: number;
}

export interface BaseStudioLightRig {
  readonly keyLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;
  readonly topRimLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function cubicEaseOut(u: number): number {
  const t = clamp01(u);
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function cubicEaseInOut(u: number): number {
  const t = clamp01(u);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Matches Three.js r172 `getDistanceAttenuation(lightDistance, cutoffDistance, decayExponent)` exactly
 * so physical spotlight intensity can be normalized cleanly at the cluster's reference distance.
 */
function threeSpotDistanceAttenuation(
  lightDistance: number,
  cutoffDistance: number,
  decayExponent: number
): number {
  let falloff = 1.0 / Math.max(Math.pow(lightDistance, decayExponent), 0.01);
  if (cutoffDistance > 0) {
    const ratio = lightDistance / cutoffDistance;
    const windowFactor = clamp01(1.0 - ratio * ratio * ratio * ratio);
    falloff *= windowFactor * windowFactor;
  }
  return falloff;
}

function createBackdropLightFieldMaterial(): THREE.ShaderMaterial {
  const cal = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0 },
      uTrackCenter: { value: new THREE.Vector2(0, 0) },
      uFieldRadius: { value: cal.referenceCompactRadius * cal.backdropFieldRadiusScale },
      uHaloRadius: { value: cal.referenceCompactRadius * cal.backdropHaloRadiusScale },
      uFieldPeak: { value: cal.backdropFieldPeakLuma },
      uHaloPeak: { value: cal.backdropHaloPeakLuma },
      uDirectionalBias: { value: cal.backdropDirectionalBias },
      uDirectionalSlopeBase: { value: cal.backdropDirectionalSlopeBase },
      uDirectionalSlopeGain: { value: cal.backdropDirectionalSlopeGain },
      uCoreShadowStrength: { value: cal.backdropCoreShadowStrength },
      uCoreShadowRadius: { value: cal.referenceCompactRadius * cal.backdropCoreShadowRadiusScale },
      uEdgeSoftness: { value: cal.edgeSoftnessNormalized },
      uLightDir2D: { value: new THREE.Vector2(-0.56, 0.83) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      uniform float uOpacity;
      uniform vec2 uTrackCenter;
      uniform float uFieldRadius;
      uniform float uHaloRadius;
      uniform float uFieldPeak;
      uniform float uHaloPeak;
      uniform float uDirectionalBias;
      uniform float uDirectionalSlopeBase;
      uniform float uDirectionalSlopeGain;
      uniform float uCoreShadowStrength;
      uniform float uCoreShadowRadius;
      uniform float uEdgeSoftness;
      uniform vec2 uLightDir2D;

      float ignDither(vec2 fragCoord) {
        vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
        return fract(magic.z * fract(dot(fragCoord, magic.xy))) - 0.5;
      }

      void main() {
        if (uOpacity <= 0.0005) discard;

        // Perspective-aligned world XY offset relative to tracked sculpture center
        vec2 rel = vWorldPos.xy - uTrackCenter;

        // 40-deg oblique gallery illumination axis (upper-left lamp entrance -> lower-right recession)
        vec2 lightAxis = normalize(uLightDir2D);
        vec2 perpAxis = vec2(-lightAxis.y, lightAxis.x);

        // Shift localized exhibition backdrop subtly toward upper-left spatial light entry
        vec2 fieldOffset = rel - lightAxis * (uFieldRadius * uDirectionalBias);
        float along = dot(fieldOffset, lightAxis);
        float across = dot(fieldOffset, perpAxis);

        // Controlled gallery ellipticity so opposite left/right text columns stay strictly 0/255 (#000000)
        float ellipDist = length(vec2(across / (uFieldRadius * 0.80), along / (uFieldRadius * 1.12)));

        // High edge softness (91%): smooth C2 falloff with zero hard ring and strict zero tail outside field
        float softFloor = mix(0.65, 0.04, uEdgeSoftness);
        float radialMask = 1.0 - smoothstep(softFloor, 1.02, ellipDist);
        float fieldFalloff = pow(clamp(radialMask, 0.0, 1.0), mix(1.55, 2.60, uEdgeSoftness));

        // Directional spatial depth slope: slightly clearer where 40° beam enters upper-left air,
        // receding naturally toward dark lower-right depth instead of reading as a flat backlit plate
        float directionalSlope = clamp(
          uDirectionalSlopeBase + uDirectionalSlopeGain * clamp(along / max(1.0, uFieldRadius), -0.85, 0.85),
          0.25,
          1.25
        );
        float localField = fieldFalloff * directionalSlope * uFieldPeak;

        // Restrained local halo hugging the sculpture silhouette
        float haloDist = length(rel) / max(1.0, uHaloRadius);
        float haloMask = 1.0 - smoothstep(0.18, 1.18, haloDist);
        float localHalo = pow(clamp(haloMask, 0.0, 1.0), 2.45) * uHaloPeak;

        // Rev.1 Volumetric air-shadow pocket behind the sculpture's rear body (along -lightAxis throw):
        // darkens the space directly behind the hollow cube so the rear recedes into deep dark space
        // rather than lighting up like a grey projector screen behind the blocks.
        vec2 shadowWakeOffset = rel + lightAxis * (uCoreShadowRadius * 0.28);
        float wakeDist = length(shadowWakeOffset) / max(1.0, uCoreShadowRadius * 1.15);
        float wakeShadow = exp(-wakeDist * wakeDist * 1.45) * uCoreShadowStrength;

        float luma = (localField * (1.0 - wakeShadow) + localHalo) * uOpacity;

        // Strict zero floor so opposite text-side negative space reaches exact 0/255 (#000000)
        if (luma <= 0.0005) discard;

        // Subtle 8-bit anti-banding dither (only inside non-zero illuminated field)
        float dither = ignDither(gl_FragCoord.xy) * (0.85 / 255.0) * smoothstep(0.0005, 0.005, luma);
        float finalLuma = max(0.0, luma + dither);

        // Strictly achromatic exhibition neutral (microscopic cool architectural graphite tint)
        vec3 col = vec3(finalLuma * 0.992, finalLuma * 0.996, finalLuma * 1.008);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createAtmosphericBeamMaterial(): THREE.ShaderMaterial {
  const cal = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uOpacity: { value: 0 },
      uPeakOpacity: { value: cal.atmospherePeakOpacity },
      uBottomDissolveStart: { value: cal.atmosphereBottomDissolveStart },
      uEdgeSoftness: { value: cal.edgeSoftnessNormalized },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      uniform float uOpacity;
      uniform float uPeakOpacity;
      uniform float uBottomDissolveStart;
      uniform float uEdgeSoftness;

      float ignDither(vec2 fragCoord) {
        vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
        return fract(magic.z * fract(dot(fragCoord, magic.xy))) - 0.5;
      }

      void main() {
        if (uOpacity <= 0.0005) discard;

        // Silhouette-eliminating C1 Fresnel falloff: cone walls dissolve invisibly into dark gallery air
        float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float smoothNdv = smoothstep(0.10, 0.96, ndv);
        float edgeFade = pow(clamp(smoothNdv, 0.0, 1.0), mix(1.9, 3.15, uEdgeSoftness));

        // Axial fade: soft emergence near overhead spotlight aperture, feathered dissolve before washing rear cavity
        float topFade = smoothstep(1.0, 0.68, vUv.y);
        float bottomFade = smoothstep(0.04, uBottomDissolveStart, vUv.y);
        // Stronger presence in upper-left beam entrance air, tapering softly into deep space
        float heightDensity = mix(0.32, 1.0, pow(vUv.y, 0.85));

        float beam = edgeFade * topFade * bottomFade * heightDensity * uPeakOpacity * uOpacity;
        if (beam <= 0.0004) discard;

        float dither = ignDither(gl_FragCoord.xy) * (0.75 / 255.0) * smoothstep(0.0004, 0.005, beam);
        float finalVal = max(0.0, beam + dither);

        vec3 col = vec3(finalVal * 0.99, finalVal * 0.996, finalVal * 1.012);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createFloorPoolAndShadowMaterial(): THREE.ShaderMaterial {
  const cal = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uPoolOpacity: { value: 0 },
      uShadowStrength: { value: cal.floatingShadowOcclusion },
      uPoolCenterXZ: { value: new THREE.Vector2(0, 0) },
      uShadowCenterXZ: { value: new THREE.Vector2(0, 0) },
      uPoolRadius: { value: cal.referenceCompactRadius * cal.floorPoolRadiusScale },
      uShadowRadius: { value: cal.referenceCompactRadius * cal.floatingShadowRadiusScale },
      uPoolPeak: { value: cal.floorPoolPeakLuma },
      uEdgeSoftness: { value: cal.edgeSoftnessNormalized },
      uHollowBreath: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      uniform float uPoolOpacity;
      uniform float uShadowStrength;
      uniform vec2 uPoolCenterXZ;
      uniform vec2 uShadowCenterXZ;
      uniform float uPoolRadius;
      uniform float uShadowRadius;
      uniform float uPoolPeak;
      uniform float uEdgeSoftness;
      uniform float uHollowBreath;

      float ignDither(vec2 fragCoord) {
        vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
        return fract(magic.z * fract(dot(fragCoord, magic.xy))) - 0.5;
      }

      void main() {
        if (uPoolOpacity <= 0.0005) discard;

        vec2 p = vWorldPos.xz;

        // Open exhibition floor spotlight pool (21% prototype mapping, 91% feathered falloff)
        vec2 relPool = p - uPoolCenterXZ;
        float poolDist = length(vec2(relPool.x / (uPoolRadius * 1.15), relPool.y / (uPoolRadius * 1.28)));
        float poolEdge = 1.0 - smoothstep(0.04, 1.08, poolDist);
        float poolMask = pow(clamp(poolEdge, 0.0, 1.0), mix(1.45, 2.2, uEdgeSoftness));

        float corePool = exp(-poolDist * poolDist * 1.95) * 0.62 + poolMask * 0.38;

        // Floating sculpture shadow (88% prototype mapping)
        vec2 relShadow = p - uShadowCenterXZ;
        float sDist = length(vec2(relShadow.x / (uShadowRadius * 1.06), relShadow.y / (uShadowRadius * 1.02)));
        float outerShadow = exp(-sDist * sDist * 1.85);
        float cavitySoftening = exp(-sDist * sDist * 10.0) * (0.12 + 0.035 * sin(uHollowBreath));
        float shadowMask = clamp(outerShadow - cavitySoftening, 0.0, 1.0);

        float litFloor = corePool * uPoolPeak * (1.0 - uShadowStrength * shadowMask) * uPoolOpacity;

        if (litFloor <= 0.0005) discard;

        float dither = ignDither(gl_FragCoord.xy) * (0.85 / 255.0) * smoothstep(0.0005, 0.006, litFloor);
        float finalLuma = max(0.0, litFloor + dither);

        vec3 col = vec3(finalLuma * 0.985, finalLuma * 0.992, finalLuma * 1.008);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

interface NarrativeShaderState {
  readonly studioKey: boolean;
  readonly rims: boolean;
  readonly fill: boolean;
  readonly fog: boolean;
  readonly hero: boolean;
  readonly hdr?: boolean;
}

// Match the scene's compiled light signatures as the gallery reveals, then
// the ordinary, linear-background and clear-foreground paths around Act 2.
const NARRATIVE_SHADER_STATES: readonly NarrativeShaderState[] = [
  { studioKey: true, rims: false, fill: false, fog: false, hero: false },
  { studioKey: true, rims: true, fill: false, fog: false, hero: false },
  { studioKey: true, rims: true, fill: false, fog: true, hero: false },
  { studioKey: false, rims: true, fill: true, fog: true, hero: false },
  { studioKey: false, rims: true, fill: true, fog: true, hero: true },
  { studioKey: false, rims: true, fill: true, fog: true, hero: false, hdr: true },
  { studioKey: false, rims: true, fill: true, fog: false, hero: true },
];

// Reduced-motion can enter Act 2 while the studio key still casts a shadow.
const REDUCED_MOTION_ACT2_SHADER_STATES: readonly NarrativeShaderState[] = [
  { studioKey: true, rims: true, fill: true, fog: true, hero: false, hdr: true },
  { studioKey: true, rims: true, fill: true, fog: false, hero: true },
];

/**
 * Standalone, zero-per-frame-allocation Three.js Dark Material Universe environment controller.
 *
 * Keeps the existing single WebGLRenderer, toneMapping, and exposure untouched while
 * cleanly decoupling:
 * 1. Protected F1.1 / Phase 2 studio baseline lighting
 * 2. Gallery Dark Material Universe lighting & localized spatial optics (BG-02.2)
 * 3. Dynamic 40° key spotlight tracking + fixed world rim/fill + adaptive cone coverage (BG-02.3)
 * 4. Interruptible, continuous Progressive Lighting Reveal (Option B)
 * 5. Switchable F1.6.0 baseline vs F1.6.0 Rev.1 spatial depth refinement profiles
 */
export class EnvironmentFoundationSystem {
  private readonly scene: THREE.Scene;
  private readonly baseLights: BaseStudioLightRig;
  private nextNarrativeShader = 0;
  private nextReducedMotionShader = 0;

  // Gallery lighting rig (added directly to scene root — NEVER bound to rotating wallGroup!)
  private readonly galleryKeySpot: THREE.SpotLight;
  private readonly galleryKeyTarget: THREE.Object3D;
  private readonly heroCloseSpot: THREE.SpotLight;
  private readonly heroCloseTarget: THREE.Object3D;
  private readonly galleryPrimaryRim: THREE.DirectionalLight;
  private readonly galleryCounterRim: THREE.DirectionalLight;
  private readonly galleryFillLight: THREE.DirectionalLight;
  private heroCloseWeight = 0;
  private readonly heroClosePos = new THREE.Vector3();

  // Pure-black atmospheric depth recession fog (STRICTLY attached only during active Rev.1 Dark Material Universe)
  private readonly depthFog = new THREE.Fog(0x000000, 37.0, 420.0);

  // Optical spatial field meshes (all raycast-disabled to preserve 100% existing picking)
  private readonly opticalGroup: THREE.Group;
  private readonly backdropMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly atmosphereConeMesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private readonly floorPoolMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  // Exact 40° zenith unit direction vector pointing from cluster center toward gallery key lamp
  private readonly keyDirectionUnit: THREE.Vector3;

  // Pre-allocated scratch vectors & colors (zero per-frame heap allocation)
  private readonly baseWallColor = new THREE.Color(
    ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.baseWallBgHex
  );
  private readonly galleryVoidColor = new THREE.Color(
    ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.galleryVoidBgHex
  );
  private readonly currentBgColor = new THREE.Color(
    ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.baseWallBgHex
  );
  private readonly rawCenter = new THREE.Vector3(0, 0, 0);
  private readonly trackedCenter = new THREE.Vector3(0, 0, 0);
  private readonly lastCameraPos = new THREE.Vector3(0, 0, 39.62);
  private readonly scratchVecA = new THREE.Vector3();
  private readonly scratchVecB = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  // Active environment profile ('f160_rev1' default; 'f160_baseline' preserves exact F1.6.0 baseline)
  private profile: EnvironmentProfileMode = ENVIRONMENT_FOUNDATION_CONFIG.defaultProfile;

  // Lifecycle & interruptible continuous reveal channels
  private mode: EnvironmentLifecycleMode = 'WALL_BASELINE';
  private revealTriggeredCount = 0;
  private transitionElapsedMs = 0;
  private transitionDurationMs = 900;
  private reducedMotionActive = false;

  // Continuous live channel levels [0..1]
  private chKey = 0;
  private chRim = 0;
  private chFill = 0;
  private chAtmos = 0;

  // Snapshot channel levels at transition start (guarantees C0 continuity on any mid-flight reversal)
  private startChKey = 0;
  private startChRim = 0;
  private startChFill = 0;
  private startChAtmos = 0;

  // Dynamic tracking & adaptive coverage state
  private rawRadius: number =
    ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.referenceCompactRadius;
  private trackedRadius: number =
    ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.referenceCompactRadius;
  private trackingInitialized = false;
  private hollowBreathPhase = 0;

  // Dev/QA dynamic tracking test offset (zero visible UI; reset on state exit)
  private readonly debugOffset = new THREE.Vector3(0, 0, 0);
  private debugSpreadScale = 1.0;

  constructor(scene: THREE.Scene, baseLights: BaseStudioLightRig) {
    this.scene = scene;
    this.baseLights = baseLights;

    const cal = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
    const confirmed = ENVIRONMENT_FOUNDATION_CONFIG.prototypeConfirmed;

    // Exact 40° off vertical (+Y) zenith angle oriented upper-left-front
    const polarRad = THREE.MathUtils.degToRad(confirmed.keyLightDirectionDeg);
    const azRad = THREE.MathUtils.degToRad(cal.galleryKeyAzimuthDeg);
    this.keyDirectionUnit = new THREE.Vector3(
      Math.sin(polarRad) * Math.sin(azRad),
      Math.cos(polarRad),
      Math.sin(polarRad) * Math.cos(azRad)
    ).normalize();

    // 1. Tracked 40° Gallery Key SpotLight (B+C: smooth spatial translation + adaptive cone, zero rotation inheritance)
    this.galleryKeyTarget = new THREE.Object3D();
    this.galleryKeyTarget.position.set(0, 0, 0);
    this.scene.add(this.galleryKeyTarget);

    this.galleryKeySpot = new THREE.SpotLight(
      0xf6f7fa,
      0,
      cal.galleryKeyRange,
      0.34,
      cal.galleryKeyPenumbra,
      this.getActiveKeyDecay()
    );
    this.galleryKeySpot.position.copy(this.keyDirectionUnit).multiplyScalar(cal.galleryKeyDistance);
    this.galleryKeySpot.target = this.galleryKeyTarget;
    this.galleryKeySpot.castShadow = true;
    this.galleryKeySpot.shadow.mapSize.set(1024, 1024);
    this.galleryKeySpot.shadow.camera.near = 10;
    this.galleryKeySpot.shadow.camera.far = 54;
    this.galleryKeySpot.shadow.bias = -0.00045;
    this.galleryKeySpot.shadow.normalBias = 0.025;
    this.galleryKeySpot.shadow.radius = 2.8;
    this.galleryKeySpot.visible = false;
    this.scene.add(this.galleryKeySpot);

    // 1b. Dedicated localized Act 2 foreground close-up key SpotLight (exact 40° gallery angle, tight cone,
    //     zero shadow-map overhead, zero spill onto left negative space; strictly intensity=0 outside Act 2)
    this.heroCloseTarget = new THREE.Object3D();
    this.heroCloseTarget.position.set(0, 0, 24);
    this.scene.add(this.heroCloseTarget);

    this.heroCloseSpot = new THREE.SpotLight(
      0xf6f7fa,
      0,
      36,
      cal.heroCloseKeyConeRad,
      cal.heroCloseKeyPenumbra,
      0
    );
    this.heroCloseSpot.target = this.heroCloseTarget;
    this.heroCloseSpot.castShadow = false;
    this.heroCloseSpot.visible = false;
    this.scene.add(this.heroCloseSpot);

    // 2. Fixed world-space Rim Lights (BG-02.3: stay fixed in world coordinates while sculpture rotates)
    this.galleryPrimaryRim = new THREE.DirectionalLight(0xeef0f5, 0);
    this.galleryPrimaryRim.position.set(16.5, 7.5, -14.5);
    this.galleryPrimaryRim.visible = false;
    this.scene.add(this.galleryPrimaryRim);

    this.galleryCounterRim = new THREE.DirectionalLight(0xdce0e8, 0);
    this.galleryCounterRim.position.set(-15.0, -5.5, -13.5);
    this.galleryCounterRim.visible = false;
    this.scene.add(this.galleryCounterRim);

    // 3. Fixed world-space Shadow-Recovery Fill Light (25% prototype mapping)
    this.galleryFillLight = new THREE.DirectionalLight(0xd8dade, 0);
    this.galleryFillLight.position.set(13.5, -6.5, 11.5);
    this.galleryFillLight.visible = false;
    this.scene.add(this.galleryFillLight);

    // 4. Optical Spatial Layers (Zero solid pedestals/rooms, raycast completely disabled)
    this.opticalGroup = new THREE.Group();
    this.opticalGroup.name = 'DarkMaterialUniverseOptics';
    this.opticalGroup.visible = false;

    const noopRaycast = () => {};

    // 4a. Deep Localized Exhibition Backdrop Field + Local Halo + Rev.1 Volumetric Core Air-Shadow
    const backdropGeo = new THREE.PlaneGeometry(cal.backdropPlaneWidth, cal.backdropPlaneHeight);
    const backdropMat = createBackdropLightFieldMaterial();
    backdropMat.uniforms.uLightDir2D.value.set(
      this.keyDirectionUnit.x,
      this.keyDirectionUnit.y
    ).normalize();
    this.backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
    this.backdropMesh.position.set(0, 0, cal.backdropPlaneZ);
    this.backdropMesh.renderOrder = -3;
    this.backdropMesh.raycast = noopRaycast;
    this.backdropMesh.frustumCulled = false;
    this.opticalGroup.add(this.backdropMesh);

    // 4b. Open Exhibition Floor Light Pool (21%) + Floating Shadow (88%)
    const floorGeo = new THREE.PlaneGeometry(cal.floorPlaneWidth, cal.floorPlaneDepth);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = createFloorPoolAndShadowMaterial();
    this.floorPoolMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorPoolMesh.position.set(0, cal.floorPlaneY, -2.5);
    this.floorPoolMesh.renderOrder = -2;
    this.floorPoolMesh.raycast = noopRaycast;
    this.floorPoolMesh.frustumCulled = false;
    this.opticalGroup.add(this.floorPoolMesh);

    // 4c. Volumetric Atmospheric Spotlight Shaft (41% prototype mapping, Fresnel edge-dissolved open cone)
    const coneGeo = new THREE.CylinderGeometry(
      cal.atmosphereTopRadiusRatio,
      cal.atmosphereBottomRadiusRatio,
      1.0,
      48,
      1,
      true
    );
    const coneMat = createAtmosphericBeamMaterial();
    this.atmosphereConeMesh = new THREE.Mesh(coneGeo, coneMat);
    this.atmosphereConeMesh.renderOrder = -1;
    this.atmosphereConeMesh.raycast = noopRaycast;
    this.atmosphereConeMesh.frustumCulled = false;
    this.opticalGroup.add(this.atmosphereConeMesh);

    this.scene.add(this.opticalGroup);
    this.applyLightingAndOptics();
  }

  private isRev1(): boolean {
    return this.profile === 'f160_rev1';
  }

  private getActiveKeyDecay(): number {
    return this.isRev1()
      ? ENVIRONMENT_FOUNDATION_CONFIG.rev1SpatialRefinement.galleryKeyDecay
      : ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.galleryKeyDecay;
  }

  /**
   * Switches immediately between `'f160_baseline'` (frozen F1.6.0 parameters) and
   * `'f160_rev1'` (spatial depth & lighting refinement) for zero-relaunch A/B inspection or rollback.
   */
  public setProfile(profile: EnvironmentProfileMode): void {
    if (this.profile === profile) return;
    this.profile = profile;
    this.applyLightingAndOptics();
  }

  public getProfile(): EnvironmentProfileMode {
    return this.profile;
  }

  /** Enqueue one observed narrative variant without drawing or changing visible light state. */
  public precompileNextNarrativeVariant(
    renderer: THREE.WebGLRenderer,
    camera: THREE.Camera,
    pieces: THREE.Group,
    compileBackground: (compile: () => void) => void,
    reducedMotion: boolean
  ): boolean {
    const reducedVariant = reducedMotion &&
      this.nextReducedMotionShader < REDUCED_MOTION_ACT2_SHADER_STATES.length;
    if (!reducedVariant && this.nextNarrativeShader === NARRATIVE_SHADER_STATES.length) return true;
    const variant = reducedVariant
      ? REDUCED_MOTION_ACT2_SHADER_STATES[this.nextReducedMotionShader++]
      : NARRATIVE_SHADER_STATES[this.nextNarrativeShader++];
    const key = this.baseLights.keyLight;
    const spot = this.galleryKeySpot;
    const primary = this.galleryPrimaryRim;
    const counter = this.galleryCounterRim;
    const fill = this.galleryFillLight;
    const hero = this.heroCloseSpot;
    const lights = [key, spot, primary, counter, fill, hero];
    const previousVisibility = lights.map(light => light.visible);
    const previousFog = this.scene.fog;

    key.visible = variant.studioKey;
    spot.visible = true;
    primary.visible = variant.rims;
    counter.visible = variant.rims;
    fill.visible = variant.fill;
    hero.visible = variant.hero;
    this.scene.fog = variant.fog ? this.depthFog : null;
    try {
      const compile = () => renderer.compile(pieces, camera, this.scene);
      if (variant.hdr) compileBackground(compile);
      else compile();
    } finally {
      this.scene.fog = previousFog;
      lights.forEach((light, index) => { light.visible = previousVisibility[index]; });
    }
    return this.nextNarrativeShader === NARRATIVE_SHADER_STATES.length &&
      (!reducedMotion || this.nextReducedMotionShader === REDUCED_MOTION_ACT2_SHADER_STATES.length);
  }

  /**
   * Warm-compiles wall baseline, F1.6.0 gallery lighting, and Rev.1 fog-enabled WebGL shader variants
   * up front so triggering Progressive Lighting Reveal or switching profiles causes zero hitch.
   */
  public precompile(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const prevKeyVis = this.galleryKeySpot.visible;
    const prevRimVis = this.galleryPrimaryRim.visible;
    const prevCounterVis = this.galleryCounterRim.visible;
    const prevFillVis = this.galleryFillLight.visible;
    const prevOpticsVis = this.opticalGroup.visible;
    const prevBackdropVis = this.backdropMesh.visible;
    const prevFloorVis = this.floorPoolMesh.visible;
    const prevAtmosVis = this.atmosphereConeMesh.visible;
    const prevFog = this.scene.fog;

    this.galleryKeySpot.visible = true;
    this.galleryPrimaryRim.visible = true;
    this.galleryCounterRim.visible = true;
    this.galleryFillLight.visible = true;
    this.opticalGroup.visible = true;
    this.backdropMesh.visible = true;
    this.floorPoolMesh.visible = true;
    this.atmosphereConeMesh.visible = true;

    // Compile non-fog gallery variant (baseline) and fog-enabled gallery variant (Rev.1)
    this.scene.fog = null;
    renderer.compile(this.scene, camera);

    this.scene.fog = this.depthFog;
    renderer.compile(this.scene, camera);

    this.scene.fog = prevFog;
    this.galleryKeySpot.visible = prevKeyVis;
    this.galleryPrimaryRim.visible = prevRimVis;
    this.galleryCounterRim.visible = prevCounterVis;
    this.galleryFillLight.visible = prevFillVis;
    this.opticalGroup.visible = prevOpticsVis;
    this.backdropMesh.visible = prevBackdropVis;
    this.floorPoolMesh.visible = prevFloorVis;
    this.atmosphereConeMesh.visible = prevAtmosVis;
  }

  /**
   * Triggers Option B Progressive Lighting Reveal (idempotent: never replays when already
   * REVEALING or ACTIVE, preserving uninterrupted illumination across mode selection / Orbital Return).
   */
  public triggerProgressiveReveal(reducedMotion: boolean): void {
    if (this.mode === 'REVEALING' || this.mode === 'ACTIVE') return;

    this.reducedMotionActive = reducedMotion;
    this.startChKey = this.chKey;
    this.startChRim = this.chRim;
    this.startChFill = this.chFill;
    this.startChAtmos = this.chAtmos;
    this.transitionElapsedMs = 0;

    const cal = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
    const sched = cal.revealScheduleMs;
    const fullMs = Math.max(
      sched.key.delayMs + sched.key.durationMs,
      sched.rim.delayMs + sched.rim.durationMs,
      sched.fill.delayMs + sched.fill.durationMs,
      sched.atmosphere.delayMs + sched.atmosphere.durationMs
    );
    this.transitionDurationMs = reducedMotion ? cal.reducedMotionRevealTotalMs : fullMs;
    this.revealTriggeredCount += 1;
    this.mode = 'REVEALING';
  }

  /**
   * Smoothly extinguishes Dark Material Universe back to the protected F1.1 Rev.2 wall baseline.
   * Captures current live channel levels so mid-reveal interrupts stay 100% continuous (zero snap/jump).
   */
  public extinguishToWall(reducedMotion: boolean): void {
    this.clearDebugPoseOverride();
    if (
      this.mode === 'WALL_BASELINE' ||
      this.mode === 'EXTINGUISHING_TO_WALL' ||
      (this.chKey <= 0.0005 &&
        this.chRim <= 0.0005 &&
        this.chFill <= 0.0005 &&
        this.chAtmos <= 0.0005)
    ) {
      if (this.mode !== 'WALL_BASELINE') {
        this.resetImmediateToWall();
      }
      return;
    }

    const cal = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
    this.reducedMotionActive = reducedMotion;
    this.startChKey = this.chKey;
    this.startChRim = this.chRim;
    this.startChFill = this.chFill;
    this.startChAtmos = this.chAtmos;
    this.transitionElapsedMs = 0;
    this.transitionDurationMs = reducedMotion
      ? cal.reducedMotionExtinguishMs
      : cal.extinguishToWallDurationMs;
    this.mode = 'EXTINGUISHING_TO_WALL';
  }

  /**
   * Smoothly extinguishes homepage Dark Material Universe while entering Phase 2 gameplay so
   * `PHASE2_HANDOFF` -> `GAME_READY` remain strictly isolated from homepage lighting.
   */
  public extinguishForGameplay(reducedMotion: boolean): void {
    this.clearDebugPoseOverride();
    if (this.mode === 'GAMEPLAY_ISOLATED' || this.mode === 'EXTINGUISHING_TO_GAMEPLAY') return;
    if (
      this.chKey <= 0.0005 &&
      this.chRim <= 0.0005 &&
      this.chFill <= 0.0005 &&
      this.chAtmos <= 0.0005
    ) {
      this.mode = 'GAMEPLAY_ISOLATED';
      this.applyLightingAndOptics();
      return;
    }

    const cal = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
    this.reducedMotionActive = reducedMotion;
    this.startChKey = this.chKey;
    this.startChRim = this.chRim;
    this.startChFill = this.chFill;
    this.startChAtmos = this.chAtmos;
    this.transitionElapsedMs = 0;
    this.transitionDurationMs = reducedMotion
      ? cal.reducedMotionExtinguishMs
      : cal.extinguishForGameplayDurationMs;
    this.mode = 'EXTINGUISHING_TO_GAMEPLAY';
  }

  /** Instant reset strictly for `resetToWallImmediate()` automated test setup. */
  public resetImmediateToWall(): void {
    this.clearDebugPoseOverride();
    this.mode = 'WALL_BASELINE';
    this.transitionElapsedMs = 0;
    this.chKey = 0;
    this.chRim = 0;
    this.chFill = 0;
    this.chAtmos = 0;
    this.startChKey = 0;
    this.startChRim = 0;
    this.startChFill = 0;
    this.startChAtmos = 0;
    this.rawCenter.set(0, 0, 0);
    this.trackedCenter.set(0, 0, 0);
    this.rawRadius = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.referenceCompactRadius;
    this.trackedRadius =
      ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration.referenceCompactRadius;
    this.trackingInitialized = false;
    this.applyLightingAndOptics();
  }

  /** Forces exact gameplay isolation immediately (for Phase 2 steady states). */
  public enforceGameplayIsolation(): void {
    if (this.mode === 'GAMEPLAY_ISOLATED') return;
    this.clearDebugPoseOverride();
    this.mode = 'GAMEPLAY_ISOLATED';
    this.chKey = 0;
    this.chRim = 0;
    this.chFill = 0;
    this.chAtmos = 0;
    this.applyLightingAndOptics();
  }

  /**
   * Dev/QA verification & future scroll-narrative hook: sets a horizontal/spatial pose offset
   * and optional spread multiplier for verifying BG-02.3 dynamic tracking, damping, adaptive
   * coverage, and 0/255 negative space without adding any visible product UI.
   */
  public setDebugPoseOverride(options: EnvironmentTrackingDebugOptions | null): void {
    if (!options) {
      this.clearDebugPoseOverride();
      return;
    }
    if (typeof options.offsetX === 'number' && Number.isFinite(options.offsetX)) {
      this.debugOffset.x = THREE.MathUtils.clamp(options.offsetX, -12, 12);
    }
    if (typeof options.offsetY === 'number' && Number.isFinite(options.offsetY)) {
      this.debugOffset.y = THREE.MathUtils.clamp(options.offsetY, -6, 6);
    }
    if (typeof options.offsetZ === 'number' && Number.isFinite(options.offsetZ)) {
      this.debugOffset.z = THREE.MathUtils.clamp(options.offsetZ, -8, 8);
    }
    if (typeof options.spreadScale === 'number' && Number.isFinite(options.spreadScale)) {
      this.debugSpreadScale = THREE.MathUtils.clamp(options.spreadScale, 0.65, 1.55);
    }
  }

  public clearDebugPoseOverride(): void {
    this.debugOffset.set(0, 0, 0);
    this.debugSpreadScale = 1.0;
  }

  public getDebugOffset(): THREE.Vector3 {
    return this.debugOffset;
  }

  public getDebugSpreadScale(): number {
    return this.debugSpreadScale;
  }

  public getOpticalGroup(): THREE.Group {
    return this.opticalGroup;
  }

  public getHeroCloseSpot(): THREE.SpotLight {
    return this.heroCloseSpot;
  }

  /**
   * Updates dedicated Act 2 foreground close-up 40° exhibition spotlight (zero spill to left void).
   * Pass `weight = 0` outside Act 2.
   */
  public setHeroCloseLight(worldPos: THREE.Vector3 | null, weight: number): void {
    this.heroCloseWeight = THREE.MathUtils.clamp(weight, 0, 1);
    if (worldPos) {
      this.heroClosePos.copy(worldPos);
    }
  }

  /**
   * Per-frame update driven strictly inside BlockWallEngine's single requestAnimationFrame loop.
   * Zero per-frame heap allocations.
   */
  public step(
    dt: number,
    piecePositions: readonly THREE.Vector3[],
    pieceBoundingRadii: readonly number[],
    macroReferenceCenter: THREE.Vector3 | null,
    cameraPosition: THREE.Vector3,
    reducedMotion: boolean,
    targetRadiusOverride?: number | null
  ): void {
    const cal = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
    this.lastCameraPos.copy(cameraPosition);

    // 1. Advance lifecycle & continuous reveal/extinguish channels
    if (this.mode === 'REVEALING') {
      this.transitionElapsedMs += dt * 1000;
      if (this.reducedMotionActive || reducedMotion) {
        const u =
          this.transitionDurationMs > 0
            ? clamp01(this.transitionElapsedMs / this.transitionDurationMs)
            : 1;
        const e = cubicEaseOut(u);
        this.chKey = THREE.MathUtils.lerp(this.startChKey, 1, e);
        this.chRim = THREE.MathUtils.lerp(this.startChRim, 1, e);
        this.chFill = THREE.MathUtils.lerp(this.startChFill, 1, e);
        this.chAtmos = THREE.MathUtils.lerp(this.startChAtmos, 1, e);
      } else {
        const sched = cal.revealScheduleMs;
        const evalChan = (start: number, delayMs: number, durationMs: number, smoothInOut: boolean) => {
          const u = durationMs > 0 ? clamp01((this.transitionElapsedMs - delayMs) / durationMs) : 1;
          const e = smoothInOut ? cubicEaseInOut(u) : cubicEaseOut(u);
          return THREE.MathUtils.lerp(start, 1, e);
        };
        this.chKey = evalChan(this.startChKey, sched.key.delayMs, sched.key.durationMs, false);
        this.chRim = evalChan(this.startChRim, sched.rim.delayMs, sched.rim.durationMs, false);
        this.chFill = evalChan(this.startChFill, sched.fill.delayMs, sched.fill.durationMs, false);
        this.chAtmos = evalChan(
          this.startChAtmos,
          sched.atmosphere.delayMs,
          sched.atmosphere.durationMs,
          true
        );
      }

      if (this.transitionElapsedMs >= this.transitionDurationMs) {
        this.chKey = 1;
        this.chRim = 1;
        this.chFill = 1;
        this.chAtmos = 1;
        this.mode = 'ACTIVE';
      }
    } else if (
      this.mode === 'EXTINGUISHING_TO_WALL' ||
      this.mode === 'EXTINGUISHING_TO_GAMEPLAY'
    ) {
      this.transitionElapsedMs += dt * 1000;
      const p =
        this.transitionDurationMs > 0
          ? clamp01(this.transitionElapsedMs / this.transitionDurationMs)
          : 1;
      const fadeAtmos = cubicEaseInOut(clamp01(p / 0.85));
      const fadeFill = cubicEaseInOut(clamp01(p / 0.78));
      const fadeRim = cubicEaseInOut(clamp01((p - 0.06) / 0.84));
      const fadeKey = cubicEaseInOut(clamp01((p - 0.1) / 0.9));

      this.chAtmos = this.startChAtmos * (1 - fadeAtmos);
      this.chFill = this.startChFill * (1 - fadeFill);
      this.chRim = this.startChRim * (1 - fadeRim);
      this.chKey = this.startChKey * (1 - fadeKey);

      if (p >= 1) {
        this.chKey = 0;
        this.chRim = 0;
        this.chFill = 0;
        this.chAtmos = 0;
        this.mode =
          this.mode === 'EXTINGUISHING_TO_GAMEPLAY' ? 'GAMEPLAY_ISOLATED' : 'WALL_BASELINE';
        this.trackingInitialized = false;
      }
    }

    // 2. Dynamic Subject Bounding Center & Adaptive Radius Computation (BG-02.3)
    const activeEnvironment =
      this.chKey > 0.0005 ||
      this.chRim > 0.0005 ||
      this.chFill > 0.0005 ||
      this.chAtmos > 0.0005;

    if (activeEnvironment && piecePositions.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;

      for (let i = 0; i < piecePositions.length; i++) {
        const p = piecePositions[i];
        const r = pieceBoundingRadii[i] ?? 1.0;
        if (p.x - r < minX) minX = p.x - r;
        if (p.x + r > maxX) maxX = p.x + r;
        if (p.y - r < minY) minY = p.y - r;
        if (p.y + r > maxY) maxY = p.y + r;
        if (p.z - r < minZ) minZ = p.z - r;
        if (p.z + r > maxZ) maxZ = p.z + r;
      }

      const bboxCenterX = (minX + maxX) * 0.5;
      const bboxCenterY = (minY + maxY) * 0.5;
      const bboxCenterZ = (minZ + maxZ) * 0.5;

      if (macroReferenceCenter) {
        const dx = bboxCenterX - macroReferenceCenter.x;
        const dy = bboxCenterY - macroReferenceCenter.y;
        const dz = bboxCenterZ - macroReferenceCenter.z;
        const microDist = Math.hypot(dx, dy, dz);
        if (microDist <= cal.trackingMicroDeadbandRadius) {
          this.rawCenter.copy(macroReferenceCenter);
        } else {
          const excessRatio = (microDist - cal.trackingMicroDeadbandRadius) / microDist;
          this.rawCenter.set(
            macroReferenceCenter.x + dx * excessRatio * 0.45,
            macroReferenceCenter.y + dy * excessRatio * 0.45,
            macroReferenceCenter.z + dz * excessRatio * 0.35
          );
        }
      } else {
        this.rawCenter.set(bboxCenterX, bboxCenterY, bboxCenterZ);
      }

      const halfX = (maxX - minX) * 0.5;
      const halfY = (maxY - minY) * 0.5;
      const halfZ = (maxZ - minZ) * 0.5;
      const computedRadius = Math.hypot(halfX * 0.82, halfY * 0.82, halfZ * 0.45);
      const effectiveRadius =
        typeof targetRadiusOverride === 'number' && Number.isFinite(targetRadiusOverride)
          ? targetRadiusOverride
          : computedRadius;
      this.rawRadius = THREE.MathUtils.clamp(
        effectiveRadius,
        cal.minTrackedRadius,
        cal.maxTrackedRadius
      );

      if (!this.trackingInitialized) {
        this.trackedCenter.copy(this.rawCenter);
        this.trackedRadius = this.rawRadius;
        this.trackingInitialized = true;
      } else {
        const posAlpha = reducedMotion
          ? 1
          : 1 - Math.exp(-dt * cal.trackingPositionResponseRate);
        // Restored BG-02.3 asymmetric adaptive spotlight response: fast 180ms expand / calm 450ms contract
        const expanding = this.rawRadius > this.trackedRadius;
        const radRate = expanding
          ? cal.trackingRadiusExpandRate
          : cal.trackingRadiusContractRate;
        const radAlpha = reducedMotion ? 1 : 1 - Math.exp(-dt * radRate);
        this.trackedCenter.lerp(this.rawCenter, posAlpha);
        this.trackedRadius += (this.rawRadius - this.trackedRadius) * radAlpha;
      }

      if (!reducedMotion) {
        this.hollowBreathPhase += dt * 0.72;
      }
    }

    // 3. Apply calibrated light intensities, dynamic spotlight transform, depth recession, and optical shaders
    this.applyLightingAndOptics();
  }

  private applyLightingAndOptics(): void {
    const base = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
    const rev1 = ENVIRONMENT_FOUNDATION_CONFIG.rev1SpatialRefinement;
    const useRev1 = this.isRev1();

    const keyDecay = useRev1 ? rev1.galleryKeyDecay : base.galleryKeyDecay;
    const keyRefIrradiance = useRev1 ? rev1.galleryKeyRefIntensity : base.galleryKeySpotIntensity;
    const rimPrimaryPeak = useRev1
      ? rev1.galleryPrimaryRimIntensity
      : base.galleryPrimaryRimIntensity;
    const rimCounterPeak = useRev1
      ? rev1.galleryCounterRimIntensity
      : base.galleryCounterRimIntensity;
    const fillPeak = useRev1 ? rev1.galleryFillIntensity : base.galleryFillIntensity;
    const hemiTarget = useRev1 ? rev1.galleryHemiIntensity : base.galleryHemiIntensity;
    const baseRimRes = useRev1
      ? rev1.galleryBaseRimResidualRatio
      : base.galleryBaseRimResidualRatio;
    const baseTopRimRes = useRev1
      ? rev1.galleryBaseTopRimResidualRatio
      : base.galleryBaseTopRimResidualRatio;

    const backdropZ = useRev1 ? rev1.backdropPlaneZ : base.backdropPlaneZ;
    const backdropFieldPeak = useRev1 ? rev1.backdropFieldPeakLuma : base.backdropFieldPeakLuma;
    const backdropHaloPeak = useRev1 ? rev1.backdropHaloPeakLuma : base.backdropHaloPeakLuma;
    const backdropFieldRadScale = useRev1
      ? rev1.backdropFieldRadiusScale
      : base.backdropFieldRadiusScale;
    const backdropHaloRadScale = useRev1
      ? rev1.backdropHaloRadiusScale
      : base.backdropHaloRadiusScale;
    const backdropDirBias = useRev1 ? rev1.backdropDirectionalBias : base.backdropDirectionalBias;
    const backdropSlopeBase = useRev1
      ? rev1.backdropDirectionalSlopeBase
      : base.backdropDirectionalSlopeBase;
    const backdropSlopeGain = useRev1
      ? rev1.backdropDirectionalSlopeGain
      : base.backdropDirectionalSlopeGain;
    const backdropCoreShadow = useRev1
      ? rev1.backdropCoreShadowStrength
      : base.backdropCoreShadowStrength;
    const backdropCoreShadowRadScale = useRev1
      ? rev1.backdropCoreShadowRadiusScale
      : base.backdropCoreShadowRadiusScale;
    const backdropSightlineAlign = useRev1
      ? rev1.backdropSightlineAlign
      : base.backdropSightlineAlign;
    const atmosPeak = useRev1 ? rev1.atmospherePeakOpacity : base.atmospherePeakOpacity;
    const atmosBottomStart = useRev1
      ? rev1.atmosphereBottomDissolveStart
      : base.atmosphereBottomDissolveStart;

    const anyGalleryActive =
      this.chKey > 0.0005 ||
      this.chRim > 0.0005 ||
      this.chFill > 0.0005 ||
      this.chAtmos > 0.0005;

    // A. Background crossfade: #08080a (WALL_IDLE & Gameplay) <-> #000000 (0/255 Dark Material Universe)
    const bgBlend = clamp01(Math.max(this.chAtmos, this.chKey * 0.35));
    this.currentBgColor.copy(this.baseWallColor).lerp(this.galleryVoidColor, bgBlend);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.currentBgColor);
    } else {
      this.scene.background = this.currentBgColor.clone();
    }

    // B. Protected Base Studio Rig vs Gallery Rig Smooth Crossfade (zero dips, zero double-stacking)
    const baseKeyIntensity = base.baseKeyIntensity * (1 - this.chKey);
    this.baseLights.keyLight.intensity = baseKeyIntensity;
    this.baseLights.keyLight.visible = baseKeyIntensity > 0.002;

    const baseRimIntensity = base.baseRimIntensity * (1 - this.chRim * (1 - baseRimRes));
    this.baseLights.rimLight.intensity = baseRimIntensity;
    this.baseLights.rimLight.visible = baseRimIntensity > 0.002;

    const baseTopRimIntensity = base.baseTopRimIntensity * (1 - this.chRim * (1 - baseTopRimRes));
    this.baseLights.topRimLight.intensity = baseTopRimIntensity;
    this.baseLights.topRimLight.visible = baseTopRimIntensity > 0.002;

    const hemiBlend = Math.max(this.chFill, this.chKey * 0.5);
    this.baseLights.hemiLight.intensity = THREE.MathUtils.lerp(
      base.baseHemiIntensity,
      hemiTarget,
      hemiBlend
    );

    // C. Tracked 40° Gallery Key SpotLight (B + C + Rev.1 Real Physical Distance Decay)
    const keyVisible = this.chKey > 0.0005;
    this.galleryKeySpot.visible = keyVisible;
    this.galleryKeySpot.decay = keyDecay;
    const refAtten =
      keyDecay > 0
        ? threeSpotDistanceAttenuation(base.galleryKeyDistance, base.galleryKeyRange, keyDecay)
        : 1.0;
    const normalizedSpotPower = keyRefIrradiance / Math.max(1e-5, refAtten);
    this.galleryKeySpot.intensity = normalizedSpotPower * this.chKey;

    if (keyVisible || this.chAtmos > 0.0005) {
      this.galleryKeyTarget.position.copy(this.trackedCenter);
      this.galleryKeySpot.position
        .copy(this.trackedCenter)
        .addScaledVector(this.keyDirectionUnit, base.galleryKeyDistance);
      this.galleryKeyTarget.updateMatrixWorld();

      const desiredHalfAngle = Math.atan2(
        this.trackedRadius * base.galleryKeyCoveragePadding,
        base.galleryKeyDistance
      );
      this.galleryKeySpot.angle = THREE.MathUtils.clamp(
        desiredHalfAngle,
        base.galleryKeyMinConeRad,
        base.galleryKeyMaxConeRad
      );
    }

    // C2. Dedicated localized Act 2 foreground close-up 40° SpotLight (strictly zero outside Act 2)
    const heroSpotLevel = this.chKey * this.heroCloseWeight;
    const heroSpotVisible = heroSpotLevel > 0.002;
    this.heroCloseSpot.visible = heroSpotVisible;
    this.heroCloseSpot.intensity = base.heroCloseKeyRefIntensity * heroSpotLevel;
    if (heroSpotVisible) {
      this.heroCloseTarget.position.copy(this.heroClosePos);
      this.heroCloseSpot.position
        .copy(this.heroClosePos)
        .addScaledVector(this.keyDirectionUnit, base.heroCloseKeyDistance);
      this.heroCloseTarget.updateMatrixWorld();
    }

    // D. Fixed World-Space Rim & Fill Lights (BG-02.3)
    const rimVisible = this.chRim > 0.0005;
    this.galleryPrimaryRim.visible = rimVisible;
    this.galleryPrimaryRim.intensity = rimPrimaryPeak * this.chRim;
    this.galleryCounterRim.visible = rimVisible;
    this.galleryCounterRim.intensity = rimCounterPeak * this.chRim;

    const fillVisible = this.chFill > 0.0005;
    this.galleryFillLight.visible = fillVisible;
    this.galleryFillLight.intensity = fillPeak * this.chFill;

    // E. Rev.1 Pure-Black (#000000) Atmospheric Depth Recession (strictly active in Dark Material Universe only)
    const fogStrength = useRev1 && rev1.depthFogEnabled ? this.chAtmos : 0;
    if (fogStrength > 0.002 && anyGalleryActive) {
      const camDist = this.lastCameraPos.distanceTo(this.trackedCenter);
      const targetNear = Math.max(8.0, camDist + rev1.depthFogNearOffsetFromCenter);
      const targetFar = targetNear + Math.max(10.0, rev1.depthFogFarOffsetFromCenter - rev1.depthFogNearOffsetFromCenter);
      // Smoothly draw far plane in from infinity as atmosphere channel reveals (zero abrupt pop)
      const invFar = THREE.MathUtils.lerp(
        1.0 / rev1.depthFogInactiveFar,
        1.0 / targetFar,
        fogStrength
      );
      this.depthFog.near = targetNear;
      this.depthFog.far = 1.0 / Math.max(1e-5, invFar);
      if (this.scene.fog !== this.depthFog) {
        this.scene.fog = this.depthFog;
      }
    } else if (this.scene.fog !== null) {
      this.scene.fog = null;
    }

    // F. Optical Spatial Layers (Backdrop Field + Halo + Core Air-Shadow, Atmospheric Cone, Floor Pool + Shadow)
    const opticsVisible = anyGalleryActive && (this.chAtmos > 0.0005 || this.chKey > 0.0005);
    this.opticalGroup.visible = opticsVisible;

    if (opticsVisible) {
      const backdropStrength = clamp01(this.chAtmos * 0.86 + this.chKey * 0.14);
      this.backdropMesh.position.z = backdropZ;
      const bUniforms = this.backdropMesh.material.uniforms;
      bUniforms.uOpacity.value = backdropStrength;

      // Project trackedCenter cleanly along camera sightline onto deep backdropZ so shifted cluster & light stay aligned
      const camDzToSubject = Math.max(4.0, this.lastCameraPos.z - this.trackedCenter.z);
      const camDzToBackdrop = Math.max(camDzToSubject, this.lastCameraPos.z - backdropZ);
      const sightScale = THREE.MathUtils.lerp(
        1.0,
        camDzToBackdrop / camDzToSubject,
        backdropSightlineAlign
      );
      const bgCenterX =
        this.lastCameraPos.x + (this.trackedCenter.x - this.lastCameraPos.x) * sightScale;
      const bgCenterY =
        this.lastCameraPos.y + (this.trackedCenter.y - this.lastCameraPos.y) * sightScale;

      bUniforms.uTrackCenter.value.set(bgCenterX, bgCenterY);
      bUniforms.uFieldRadius.value = this.trackedRadius * backdropFieldRadScale;
      bUniforms.uHaloRadius.value = this.trackedRadius * backdropHaloRadScale;
      bUniforms.uFieldPeak.value = backdropFieldPeak;
      bUniforms.uHaloPeak.value = backdropHaloPeak;
      bUniforms.uDirectionalBias.value = backdropDirBias;
      bUniforms.uDirectionalSlopeBase.value = backdropSlopeBase;
      bUniforms.uDirectionalSlopeGain.value = backdropSlopeGain;
      bUniforms.uCoreShadowStrength.value = backdropCoreShadow;
      bUniforms.uCoreShadowRadius.value = this.trackedRadius * backdropCoreShadowRadScale;
      this.backdropMesh.visible = backdropStrength > 0.0005;

      // Atmospheric spotlight shaft aligned along exact 40° key light vector -> tracked cluster center
      const atmosStrength = this.chAtmos;
      this.atmosphereConeMesh.visible = atmosStrength > 0.0005;
      if (this.atmosphereConeMesh.visible) {
        const coneLen = base.atmosphereConeLength;
        this.scratchVecA
          .copy(this.trackedCenter)
          .addScaledVector(this.keyDirectionUnit, coneLen * 0.34);
        this.atmosphereConeMesh.position.copy(this.scratchVecA);
        this.scratchQuat.setFromUnitVectors(this.upAxis, this.keyDirectionUnit);
        this.atmosphereConeMesh.quaternion.copy(this.scratchQuat);

        const coneRadialScale = this.trackedRadius * 1.18;
        this.atmosphereConeMesh.scale.set(coneRadialScale, coneLen, coneRadialScale);
        const aUniforms = this.atmosphereConeMesh.material.uniforms;
        aUniforms.uOpacity.value = atmosStrength;
        aUniforms.uPeakOpacity.value = atmosPeak;
        aUniforms.uBottomDissolveStart.value = atmosBottomStart;
      }

      // Open Floor Light Pool (21%) & Floating Shadow (88%) — strictly preserved overall design
      const floorStrength = clamp01(this.chAtmos * 0.78 + this.chKey * 0.22);
      this.floorPoolMesh.visible = floorStrength > 0.0005;
      if (this.floorPoolMesh.visible) {
        const dynamicFloorY = Math.min(
          base.floorPlaneY,
          this.trackedCenter.y - Math.max(Math.abs(base.floorPlaneY), this.trackedRadius * 1.12)
        );
        this.floorPoolMesh.position.y = dynamicFloorY;

        const dropHeight = Math.max(1.0, this.trackedCenter.y - dynamicFloorY);
        const rayScale = dropHeight / Math.max(0.25, this.keyDirectionUnit.y);
        const throwX = -this.keyDirectionUnit.x * rayScale;
        const throwZ = -this.keyDirectionUnit.z * rayScale;

        const fUniforms = this.floorPoolMesh.material.uniforms;
        fUniforms.uPoolOpacity.value = floorStrength;
        fUniforms.uPoolCenterXZ.value.set(
          this.trackedCenter.x + throwX * 0.42,
          this.trackedCenter.z + throwZ * 0.62
        );
        fUniforms.uShadowCenterXZ.value.set(
          this.trackedCenter.x + throwX * 0.3,
          this.trackedCenter.z + throwZ * 0.54
        );
        fUniforms.uPoolRadius.value = this.trackedRadius * base.floorPoolRadiusScale;
        fUniforms.uShadowRadius.value = this.trackedRadius * base.floatingShadowRadiusScale;
        fUniforms.uHollowBreath.value = this.hollowBreathPhase;
      }
    }
  }

  public getDiagnostics(): EnvironmentDiagnostics {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const toLamp = this.scratchVecB
      .copy(this.galleryKeySpot.position)
      .sub(this.galleryKeyTarget.position);
    const toLampLen = toLamp.length();
    const zenithDeg =
      toLampLen > 0.001
        ? THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(toLamp.y / toLampLen, -1, 1)))
        : ENVIRONMENT_FOUNDATION_CONFIG.prototypeConfirmed.keyLightDirectionDeg;

    const activeShadowCasters =
      (this.baseLights.keyLight.visible && this.baseLights.keyLight.castShadow ? 1 : 0) +
      (this.galleryKeySpot.visible && this.galleryKeySpot.castShadow ? 1 : 0);

    const useRev1 = this.isRev1();
    const base = ENVIRONMENT_FOUNDATION_CONFIG.engineeringCalibration;
    const rev1 = ENVIRONMENT_FOUNDATION_CONFIG.rev1SpatialRefinement;
    const fogActive = this.scene.fog === this.depthFog;

    return {
      visualName: ENVIRONMENT_FOUNDATION_CONFIG.visualName,
      profile: this.profile,
      mode: this.mode,
      revealTriggeredCount: this.revealTriggeredCount,
      revealElapsedMs: Math.round(this.transitionElapsedMs * 10) / 10,
      revealTotalDurationMs: this.transitionDurationMs,
      channels: {
        key: r3(this.chKey),
        rim: r3(this.chRim),
        fill: r3(this.chFill),
        atmosphere: r3(this.chAtmos),
      },
      overallActivation: r3((this.chKey + this.chRim + this.chFill + this.chAtmos) * 0.25),
      trackedCenter: [
        r3(this.trackedCenter.x),
        r3(this.trackedCenter.y),
        r3(this.trackedCenter.z),
      ],
      rawSubjectCenter: [r3(this.rawCenter.x), r3(this.rawCenter.y), r3(this.rawCenter.z)],
      trackingLagDistance: r3(this.trackedCenter.distanceTo(this.rawCenter)),
      trackedRadius: r3(this.trackedRadius),
      rawSubjectRadius: r3(this.rawRadius),
      keySpotPosition: [
        r3(this.galleryKeySpot.position.x),
        r3(this.galleryKeySpot.position.y),
        r3(this.galleryKeySpot.position.z),
      ],
      keySpotTarget: [
        r3(this.galleryKeyTarget.position.x),
        r3(this.galleryKeyTarget.position.y),
        r3(this.galleryKeyTarget.position.z),
      ],
      keySpotAngleDeg: r2(THREE.MathUtils.radToDeg(this.galleryKeySpot.angle)),
      keySpotAngleFromZenithDeg: r2(zenithDeg),
      keySpotIntensity: r3(this.galleryKeySpot.intensity),
      keySpotRefIrradiance: r3(
        (useRev1 ? rev1.galleryKeyRefIntensity : base.galleryKeySpotIntensity) * this.chKey
      ),
      keySpotDecay: r3(this.galleryKeySpot.decay),
      rimLightIntensity: r3(this.galleryPrimaryRim.intensity),
      fillLightIntensity: r3(this.galleryFillLight.intensity),
      baseKeyLightIntensity: r3(this.baseLights.keyLight.intensity),
      baseHemiIntensity: r3(this.baseLights.hemiLight.intensity),
      backdropFieldPeakLuma: useRev1 ? rev1.backdropFieldPeakLuma : base.backdropFieldPeakLuma,
      backdropHaloPeakLuma: useRev1 ? rev1.backdropHaloPeakLuma : base.backdropHaloPeakLuma,
      backdropCoreShadowStrength: useRev1
        ? rev1.backdropCoreShadowStrength
        : base.backdropCoreShadowStrength,
      atmospherePeakOpacity: useRev1 ? rev1.atmospherePeakOpacity : base.atmospherePeakOpacity,
      depthFogActive: fogActive,
      depthFogNear: fogActive ? r2(this.depthFog.near) : null,
      depthFogFar: fogActive ? r2(this.depthFog.far) : null,
      sceneBackgroundHex: `#${this.currentBgColor.getHexString()}`,
      opticalLayerVisible: this.opticalGroup.visible,
      activeShadowCasters,
      debugOffset: [r3(this.debugOffset.x), r3(this.debugOffset.y), r3(this.debugOffset.z)],
      debugSpreadScale: r3(this.debugSpreadScale),
    };
  }

  public dispose(): void {
    if (this.scene.fog === this.depthFog) {
      this.scene.fog = null;
    }
    this.scene.remove(this.galleryKeySpot);
    this.scene.remove(this.galleryKeyTarget);
    this.scene.remove(this.heroCloseSpot);
    this.scene.remove(this.heroCloseTarget);
    this.scene.remove(this.galleryPrimaryRim);
    this.scene.remove(this.galleryCounterRim);
    this.scene.remove(this.galleryFillLight);
    this.scene.remove(this.opticalGroup);

    this.galleryKeySpot.dispose();
    this.heroCloseSpot.dispose();
    this.galleryPrimaryRim.dispose();
    this.galleryCounterRim.dispose();
    this.galleryFillLight.dispose();

    this.backdropMesh.geometry.dispose();
    this.backdropMesh.material.dispose();
    this.atmosphereConeMesh.geometry.dispose();
    this.atmosphereConeMesh.material.dispose();
    this.floorPoolMesh.geometry.dispose();
    this.floorPoolMesh.material.dispose();
  }
}
