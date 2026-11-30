import * as THREE from 'three';
import { BOARD_TOTAL_SPAN } from './boardConstruction';

const DURATION_MS = 500;
const REDUCED_DURATION_MS = 160;

// Shares the existing board transform and depth buffer. It never owns cells or input.
export class InitializeFeedback {
  readonly mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_TOTAL_SPAN, BOARD_TOTAL_SPAN),
    new THREE.ShaderMaterial({
      uniforms: { progress: { value: 0 }, reducedMotion: { value: false } },
      vertexShader: `
        varying vec2 boardUv;
        void main() {
          boardUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float progress;
        uniform bool reducedMotion;
        varying vec2 boardUv;
        void main() {
          float radius = distance(boardUv, vec2(0.5));
          float front = progress * 0.84;
          float wave = 1.0 - smoothstep(0.025, 0.145, abs(radius - front));
          float strength = (reducedMotion ? 0.42 : wave * 0.9 + 0.1)
            * (1.0 - smoothstep(0.64, 1.0, progress));
          gl_FragColor = vec4(0.86, 0.90, 0.94, strength * 0.40);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  private startedAt = 0;
  private duration = DURATION_MS;

  constructor() {
    this.mesh.name = 'Initialize board feedback';
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.023;
    this.mesh.visible = false;
  }

  start(now: number, reducedMotion: boolean) {
    this.startedAt = now;
    this.duration = reducedMotion ? REDUCED_DURATION_MS : DURATION_MS;
    this.mesh.material.uniforms.reducedMotion.value = reducedMotion;
    this.mesh.material.uniforms.progress.value = 0;
    this.mesh.visible = true;
  }

  update(now: number, allowed: boolean) {
    if (!this.mesh.visible) return;
    const progress = (now - this.startedAt) / this.duration;
    if (!allowed || progress >= 1) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.material.uniforms.progress.value = Math.max(0, progress);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
