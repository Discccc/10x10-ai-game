import * as THREE from 'three';

const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * 13-tap linear-HDR separable Gaussian/bokeh blur shader operating on premultiplied RGBA
 * (RGB = linear HDR radiance of 27 helix pieces, A = piece coverage).
 * Empty dark air has RGBA = (0,0,0,0) so blurring never contaminates 0/255 negative space
 * or shifts F1.6.0 Rev.1 optical backdrop / floor pool luminance.
 */
const SEPARABLE_BLUR_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexelStep;
varying vec2 vUv;

void main() {
  vec4 acc = texture2D(tDiffuse, vUv) * 0.1636;

  vec2 s1 = uTexelStep * 1.42;
  vec2 s2 = uTexelStep * 3.15;
  vec2 s3 = uTexelStep * 5.05;
  vec2 s4 = uTexelStep * 7.10;
  vec2 s5 = uTexelStep * 9.25;
  vec2 s6 = uTexelStep * 11.45;

  acc += (texture2D(tDiffuse, clamp(vUv + s1, 0.001, 0.999)) + texture2D(tDiffuse, clamp(vUv - s1, 0.001, 0.999))) * 0.1518;
  acc += (texture2D(tDiffuse, clamp(vUv + s2, 0.001, 0.999)) + texture2D(tDiffuse, clamp(vUv - s2, 0.001, 0.999))) * 0.1196;
  acc += (texture2D(tDiffuse, clamp(vUv + s3, 0.001, 0.999)) + texture2D(tDiffuse, clamp(vUv - s3, 0.001, 0.999))) * 0.0785;
  acc += (texture2D(tDiffuse, clamp(vUv + s4, 0.001, 0.999)) + texture2D(tDiffuse, clamp(vUv - s4, 0.001, 0.999))) * 0.0422;
  acc += (texture2D(tDiffuse, clamp(vUv + s5, 0.001, 0.999)) + texture2D(tDiffuse, clamp(vUv - s5, 0.001, 0.999))) * 0.0191;
  acc += (texture2D(tDiffuse, clamp(vUv + s6, 0.001, 0.999)) + texture2D(tDiffuse, clamp(vUv - s6, 0.001, 0.999))) * 0.0070;

  gl_FragColor = acc;
}
`;

/**
 * Composites blurred linear-HDR 27-piece Double Helix directly over the untouched F1.6.0 Rev.1
 * optical environment using exact native Three.js ACESFilmicToneMapping + sRGB conversion.
 * Premultiplied alpha blending (`OneFactor`, `OneMinusSrcAlphaFactor`) guarantees:
 * - Zero brightness shift on backdropMesh / atmosphereConeMesh / floorPoolMesh (exact bit-for-bit!)
 * - Exact continuity as dofStrength -> 0 (zero pop entering or exiting Act 2!)
 * - Silky cinema bokeh on background specular bevels without washing the negative space grey.
 */
const COMPOSITE_BG_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tBackground;
uniform float uRecessionDim;
varying vec2 vUv;

void main() {
  vec4 sampleRgba = texture2D(tBackground, vUv);
  float a = clamp(sampleRgba.a, 0.0, 1.0);
  if (a <= 0.001) discard;

  // Un-premultiply linear HDR radiance, apply subtle dark atmospheric recession, then exact native ACESFilmic + sRGB
  vec3 linearRgb = (sampleRgba.rgb / max(a, 0.001)) * (1.0 - uRecessionDim);
  gl_FragColor = vec4(linearRgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  // Re-premultiply display sRGB color for exact One / OneMinusSrcAlpha blend over untouched optical layer
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}
`;

export interface LayeredDofRenderParams {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly heroRoot: THREE.Object3D;
  readonly backgroundRoots: readonly THREE.Object3D[];
  readonly opticalGroup: THREE.Object3D;
  readonly heroKeyLight: THREE.Light | null;
  readonly dofStrength: number;
  readonly blurRadiusPx: number;
}

/**
 * Single-WebGL-context, zero-halo Linear-HDR Two-Layer Selective Depth-of-Field Renderer.
 * Active ONLY during Act 2 (MIND) when `dofStrength > 0.002`. Zero overhead in all other states.
 */
export class LayeredDofRenderer {
  private readonly quadCamera: THREE.OrthographicCamera;
  private readonly quadGeo: THREE.PlaneGeometry;

  private readonly blurScene: THREE.Scene;
  private readonly blurMaterial: THREE.ShaderMaterial;

  private readonly compositeScene: THREE.Scene;
  private readonly compositeMaterial: THREE.ShaderMaterial;

  private readonly clearColorScratch = new THREE.Color();

  private bgTarget: THREE.WebGLRenderTarget;
  private blurTempTarget: THREE.WebGLRenderTarget;
  private blurFinalTarget: THREE.WebGLRenderTarget;

  private rtWidth = 1;
  private rtHeight = 1;
  private disposed = false;

  constructor(initialWidth: number, initialHeight: number) {
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    this.blurMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelStep: { value: new THREE.Vector2(0, 0) },
      },
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: SEPARABLE_BLUR_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.blurScene = new THREE.Scene();
    const blurQuad = new THREE.Mesh(this.quadGeo, this.blurMaterial);
    blurQuad.frustumCulled = false;
    this.blurScene.add(blurQuad);

    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tBackground: { value: null },
        uRecessionDim: { value: 0 },
      },
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: COMPOSITE_BG_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });
    this.compositeScene = new THREE.Scene();
    const compQuad = new THREE.Mesh(this.quadGeo, this.compositeMaterial);
    compQuad.frustumCulled = false;
    this.compositeScene.add(compQuad);

    const w = Math.max(64, Math.round(initialWidth * 0.75));
    const h = Math.max(64, Math.round(initialHeight * 0.75));
    this.rtWidth = w;
    this.rtHeight = h;

    const opts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    };
    const blurOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.bgTarget = new THREE.WebGLRenderTarget(w, h, opts);
    this.blurTempTarget = new THREE.WebGLRenderTarget(w, h, blurOpts);
    this.blurFinalTarget = new THREE.WebGLRenderTarget(w, h, blurOpts);
  }

  public resize(cssWidth: number, cssHeight: number, pixelRatio: number): void {
    if (this.disposed) return;
    const scale = pixelRatio > 1.25 ? 0.62 : 0.75;
    const w = Math.max(64, Math.round(cssWidth * pixelRatio * scale));
    const h = Math.max(64, Math.round(cssHeight * pixelRatio * scale));
    if (w === this.rtWidth && h === this.rtHeight) return;

    this.rtWidth = w;
    this.rtHeight = h;
    this.bgTarget.setSize(w, h);
    this.blurTempTarget.setSize(w, h);
    this.blurFinalTarget.setSize(w, h);
  }

  public precompile(renderer: THREE.WebGLRenderer): void {
    if (this.disposed) return;
    renderer.compile(this.blurScene, this.quadCamera);
    renderer.compile(this.compositeScene, this.quadCamera);
  }


  /** Prepare the actual linear HDR variants while preserving the current target and output. */
  public precompileBackground(renderer: THREE.WebGLRenderer, compile: () => void): void {
    if (this.disposed) return;
    const previousTarget = renderer.getRenderTarget();
    const previousFace = renderer.getActiveCubeFace();
    const previousMip = renderer.getActiveMipmapLevel();
    try {
      renderer.setRenderTarget(this.bgTarget);
      compile();
      renderer.compile(this.blurScene, this.quadCamera);
    } finally {
      renderer.setRenderTarget(previousTarget, previousFace, previousMip);
    }
  }

  public render(params: LayeredDofRenderParams): { readonly drawCalls: number; readonly triangles: number } {
    const {
      renderer,
      scene,
      camera,
      heroRoot,
      backgroundRoots,
      opticalGroup,
      heroKeyLight,
      dofStrength,
      blurRadiusPx,
    } = params;

    let totalCalls = 0;
    let totalTriangles = 0;
    const recordPassStats = () => {
      totalCalls += renderer.info.render.calls;
      totalTriangles += renderer.info.render.triangles;
    };

    const prevToneMapping = renderer.toneMapping;
    const prevAutoClear = renderer.autoClear;
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColorScratch);
    const prevFog = scene.fog;
    const prevBg = scene.background;
    const prevOpticalVis = opticalGroup.visible;
    const prevHeroVis = heroRoot.visible;
    const prevHeroLightVis = heroKeyLight ? heroKeyLight.visible : false;

    // 1. Pass 1: Render ONLY the 27 background Double Helix PBR pieces into HalfFloat Linear-HDR RT
    heroRoot.visible = false;
    opticalGroup.visible = false;
    if (heroKeyLight) heroKeyLight.visible = false;
    scene.background = null;

    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.bgTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    recordPassStats();

    // 2. Pass 2 & 3: Separable 13-tap linear-HDR bokeh blur (2 lightweight fullscreen quads)
    const blurScale = Math.max(0, blurRadiusPx) / 11.45;
    const stepX = blurScale / Math.max(1, this.rtWidth);
    const stepY = blurScale / Math.max(1, this.rtHeight);

    this.blurMaterial.uniforms.tDiffuse.value = this.bgTarget.texture;
    this.blurMaterial.uniforms.uTexelStep.value.set(stepX, 0);
    renderer.setRenderTarget(this.blurTempTarget);
    renderer.clear(true, false, false);
    renderer.render(this.blurScene, this.quadCamera);
    recordPassStats();

    this.blurMaterial.uniforms.tDiffuse.value = this.blurTempTarget.texture;
    this.blurMaterial.uniforms.uTexelStep.value.set(0, stepY);
    renderer.setRenderTarget(this.blurFinalTarget);
    renderer.clear(true, false, false);
    renderer.render(this.blurScene, this.quadCamera);
    recordPassStats();

    // 3. Pass 4a: Render untouched F1.6.0 Rev.1 Dark Material Universe optical field + pure #000000 background to MSAA screen
    const prevBgVis: boolean[] = new Array(backgroundRoots.length);
    for (let i = 0; i < backgroundRoots.length; i++) {
      prevBgVis[i] = backgroundRoots[i].visible;
      backgroundRoots[i].visible = false;
    }

    renderer.setRenderTarget(null);
    renderer.toneMapping = prevToneMapping;
    renderer.setClearColor(this.clearColorScratch, prevClearAlpha);
    renderer.autoClear = true;
    scene.background = prevBg;
    opticalGroup.visible = prevOpticalVis;
    renderer.render(scene, camera);
    recordPassStats();

    // 4. Pass 4b: Composite blurred linear-HDR 27-piece helix cleanly over the untouched optical field
    renderer.autoClear = false;
    this.compositeMaterial.uniforms.tBackground.value = this.blurFinalTarget.texture;
    this.compositeMaterial.uniforms.uRecessionDim.value = THREE.MathUtils.clamp(dofStrength * 0.14, 0, 0.22);
    renderer.render(this.compositeScene, this.quadCamera);
    recordPassStats();

    // 5. Pass 5: Crisp native-MSAA foreground close-up Hero Piece (zero fog dimming, zero background halo!)
    opticalGroup.visible = false;
    heroRoot.visible = prevHeroVis;
    if (heroKeyLight) heroKeyLight.visible = prevHeroLightVis;
    scene.background = null;
    scene.fog = null;

    renderer.clearDepth();
    renderer.render(scene, camera);
    recordPassStats();

    // 6. Strictly restore all scene & renderer state
    scene.background = prevBg;
    scene.fog = prevFog;
    opticalGroup.visible = prevOpticalVis;
    for (let i = 0; i < backgroundRoots.length; i++) {
      backgroundRoots[i].visible = prevBgVis[i];
    }
    if (heroKeyLight) heroKeyLight.visible = prevHeroLightVis;
    renderer.autoClear = prevAutoClear;

    return { drawCalls: totalCalls, triangles: totalTriangles };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.quadGeo.dispose();
    this.blurMaterial.dispose();
    this.compositeMaterial.dispose();
    this.bgTarget.dispose();
    this.blurTempTarget.dispose();
    this.blurFinalTarget.dispose();
  }
}
