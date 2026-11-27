import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { PlayerProfile } from '../../shared/types';
import { OperatorRig } from './OperatorRig';

export class CharacterPreview3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rig: OperatorRig;
  private rafId = 0;
  private lastTs = 0;
  private rotY = -0.35;
  private isDragging = false;
  private dragStartX = 0;

  constructor(container: HTMLElement) {
    const w = container.clientWidth || 280;
    const h = container.clientHeight || 420;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);
    this.camera.position.set(0, 1.22, 3.35);
    this.camera.lookAt(0, 0.98, 0);

    const hemi = new THREE.HemisphereLight('#dce9f5', '#2a2826', 1.5);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#ffe8c4', 2.6);
    keyLight.position.set(2.5, 4.0, 3.2);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#7ea8d4', 1.6);
    rimLight.position.set(-2.6, 2.8, -2.5);
    this.scene.add(rimLight);

    // Turntable pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.84, 0.08, 32),
      new THREE.MeshStandardMaterial({ color: '#1e2329', metalness: 0.75, roughness: 0.3 })
    );
    ped.position.y = -0.04;
    this.scene.add(ped);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.015, 8, 48),
      new THREE.MeshBasicMaterial({ color: '#d49b42' })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    this.scene.add(ring);

    this.rig = new OperatorRig(false);
    this.scene.add(this.rig.root);

    // Load studio HDRI asynchronously for crisp metallic reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    new RGBELoader()
      .loadAsync('./assets/hdr/studio_1k.hdr')
      .then((tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        this.scene.environment = pmrem.fromEquirectangular(tex).texture;
        tex.dispose();
      })
      .catch(() => {});

    // Mouse drag turntable rotation
    const dom = this.renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.dragStartX = e.clientX;
      dom.style.cursor = 'grabbing';
    });
    window.addEventListener('pointerup', () => {
      this.isDragging = false;
      dom.style.cursor = 'grab';
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.dragStartX;
      this.dragStartX = e.clientX;
      this.rotY += dx * 0.012;
    });
  }

  public start(getProfile: () => PlayerProfile) {
    this.lastTs = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - this.lastTs) / 1000);
      this.lastTs = now;
      if (!this.isDragging) {
        this.rotY += dt * 0.28;
      }
      const p = getProfile();
      const weap = p.equipment.primary1?.itemId || p.equipment.primary2?.itemId || 'pm_makarov';
      this.rig.syncPreviewAppearance(
        p.appearance,
        weap,
        p.equipment.helmet?.itemId || null,
        p.equipment.armor?.itemId || null,
        p.equipment.backpack?.itemId || null,
        dt
      );
      this.rig.root.rotation.y = this.rotY;
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public dispose() {
    cancelAnimationFrame(this.rafId);
    this.renderer.dispose();
  }
}
