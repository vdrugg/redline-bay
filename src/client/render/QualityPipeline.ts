import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GameSettings } from '../../shared/types';

const TacticalGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.28 },
    uContrast: { value: 1.06 },
    uDamagePulse: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uContrast;
    uniform float uDamagePulse;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = (texel.rgb - 0.5) * uContrast + 0.5;
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      float vig = smoothstep(0.82, 0.28, dist);
      col *= mix(1.0, vig, uVignette);
      if (uDamagePulse > 0.001) {
        float edge = smoothstep(0.24, 0.72, dist);
        col = mix(col, vec3(0.68, 0.09, 0.08), edge * uDamagePulse * 0.65);
      }
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

export class QualityPipeline {
  public renderer: THREE.WebGLRenderer;
  public composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private smaaPass: SMAAPass | null = null;

  private pmrem: THREE.PMREMGenerator;
  private envCache = new Map<string, THREE.Texture>();
  private fallbackEnv: THREE.Texture;

  private width = 1280;
  private height = 720;
  private activeSettings: GameSettings;

  constructor(container: HTMLElement, initialSettings: GameSettings) {
    this.activeSettings = initialSettings;
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    this.fallbackEnv = this.createProceduralFallbackEnv();

    this.resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  }

  private createProceduralFallbackEnv(): THREE.Texture {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#232c36');
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#3b4d5e', side: THREE.BackSide })
    );
    envScene.add(sky);
    const warmPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 8),
      new THREE.MeshBasicMaterial({ color: '#ffbe73', side: THREE.DoubleSide })
    );
    warmPanel.position.set(8, 10, 6);
    warmPanel.lookAt(0, 0, 0);
    envScene.add(warmPanel);

    const coolPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 10),
      new THREE.MeshBasicMaterial({ color: '#6b94bd', side: THREE.DoubleSide })
    );
    coolPanel.position.set(-9, 8, -7);
    coolPanel.lookAt(0, 0, 0);
    envScene.add(coolPanel);

    return this.pmrem.fromScene(envScene).texture;
  }

  public async applyHdrEnvironment(scene: THREE.Scene, hdrKind: 'studio' | 'overpass') {
    scene.environment = this.fallbackEnv;
    scene.environmentIntensity = this.activeSettings.wetReflections ? 1.05 : 0.7;

    const url = hdrKind === 'studio' ? './assets/hdr/studio_1k.hdr' : './assets/hdr/overpass_1k.hdr';
    const cached = this.envCache.get(url);
    if (cached) {
      scene.environment = cached;
      return;
    }

    try {
      const loader = new RGBELoader();
      const hdrTex = await loader.loadAsync(url);
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const envMap = this.pmrem.fromEquirectangular(hdrTex).texture;
      hdrTex.dispose();
      this.envCache.set(url, envMap);
      scene.environment = envMap;
    } catch {
      scene.environment = this.fallbackEnv;
    }
  }

  public configureForScene(scene: THREE.Scene, camera: THREE.Camera, settings: GameSettings) {
    this.activeSettings = settings;

    // 1. Shadows
    if (settings.shadowQuality === 'off') {
      this.renderer.shadowMap.enabled = false;
    } else {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type =
        settings.shadowQuality === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    }

    scene.environmentIntensity = settings.wetReflections ? 1.1 : 0.68;

    // 2. Dispose previous composer passes cleanly
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.renderPass = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.fxaaPass = null;
    this.smaaPass = null;

    const dpr = this.computeEffectivePixelRatio(settings);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);

    // 3. Post-processing composer (High/Ultra or Custom when enabled)
    if (settings.postProcessing || settings.antiAliasing !== 'off' || settings.bloom) {
      const rtWidth = Math.max(320, Math.floor(this.width * dpr));
      const rtHeight = Math.max(240, Math.floor(this.height * dpr));
      const composer = new EffectComposer(this.renderer);
      composer.setPixelRatio(dpr);
      composer.setSize(this.width, this.height);

      this.renderPass = new RenderPass(scene, camera);
      composer.addPass(this.renderPass);

      if (settings.bloom && settings.postProcessing) {
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(rtWidth, rtHeight),
          0.36, // subtle crisp highlight bloom, zero neon washout
          0.32,
          0.84
        );
        composer.addPass(this.bloomPass);
      }

      if (settings.postProcessing) {
        this.gradePass = new ShaderPass(TacticalGradeShader);
        this.gradePass.uniforms.uVignette.value = settings.ambientOcclusion ? 0.34 : 0.16;
        this.gradePass.uniforms.uContrast.value = settings.ambientOcclusion ? 1.07 : 1.02;
        composer.addPass(this.gradePass);
      }

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      if (settings.antiAliasing === 'smaa') {
        this.smaaPass = new SMAAPass(rtWidth, rtHeight);
        composer.addPass(this.smaaPass);
      } else if (settings.antiAliasing === 'fxaa') {
        this.fxaaPass = new ShaderPass(FXAAShader);
        this.fxaaPass.material.uniforms['resolution'].value.set(1 / rtWidth, 1 / rtHeight);
        composer.addPass(this.fxaaPass);
      }

      this.composer = composer;
    }
  }

  private computeEffectivePixelRatio(settings: GameSettings): number {
    const device = Math.min(2, window.devicePixelRatio || 1);
    const base = settings.preset === 'minimal' ? 1 : device;
    return Math.max(0.5, Math.min(2.0, base * settings.renderScale));
  }

  public getShadowMapSize(settings: GameSettings): number {
    switch (settings.shadowQuality) {
      case 'off':
        return 256;
      case 'low':
        return 512;
      case 'medium':
        return 1024;
      case 'high':
        return 2048;
      case 'ultra':
        return 4096;
    }
  }

  public setDamagePulse(intensity: number) {
    if (this.gradePass) {
      this.gradePass.uniforms.uDamagePulse.value = Math.max(0, Math.min(1, intensity));
    }
  }

  public resize(width: number, height: number) {
    this.width = Math.max(320, width);
    this.height = Math.max(240, height);
    const dpr = this.computeEffectivePixelRatio(this.activeSettings);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(this.width, this.height);
      const rtW = Math.max(320, Math.floor(this.width * dpr));
      const rtH = Math.max(240, Math.floor(this.height * dpr));
      if (this.fxaaPass) {
        this.fxaaPass.material.uniforms['resolution'].value.set(1 / rtW, 1 / rtH);
      }
    }
  }

  private lastSceneCalls = 0;

  public render(scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
    this.lastSceneCalls = this.renderer.info.render.calls;
  }

  public getDrawCalls(): number {
    return this.lastSceneCalls;
  }
}
