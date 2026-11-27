import * as THREE from 'three';
import { CAMO_CATALOG, TATTOO_CATALOG } from '../../shared/hideoutData';
import { CharacterAppearance, TextureDetail } from '../../shared/types';

export interface PbrMaterialMaps {
  map: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

class ProceduralTextureFactory {
  private cache = new Map<string, PbrMaterialMaps>();
  private skinCache = new Map<string, THREE.CanvasTexture>();

  private detailRes(detail: TextureDetail): number {
    return detail === 'low' ? 128 : detail === 'medium' ? 192 : 256;
  }

  public clearCache() {
    for (const v of this.cache.values()) {
      v.map.dispose();
      v.normalMap?.dispose();
      v.roughnessMap?.dispose();
    }
    this.cache.clear();
  }

  private hash2(ix: number, iy: number): number {
    const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  // Smooth tileable value noise (period P)
  private tileNoise(u: number, v: number, period: number): number {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);

    const x0 = ((ix % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y0 = ((iy % period) + period) % period;
    const y1 = (y0 + 1) % period;

    const a = this.hash2(x0, y0);
    const b = this.hash2(x1, y0);
    const c = this.hash2(x0, y1);
    const d = this.hash2(x1, y1);

    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }

  private fbm(u: number, v: number): number {
    return (
      0.55 * this.tileNoise(u, v, 4) +
      0.3 * this.tileNoise(u, v, 8) +
      0.15 * this.tileNoise(u, v, 16)
    );
  }

  private smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  private heightToNormalCanvas(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    const hAt = (x: number, y: number) => {
      const wx = ((x % size) + size) % size;
      const wy = ((y % size) + size) % size;
      return height[wy * size + wx];
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tl = hAt(x - 1, y - 1);
        const l = hAt(x - 1, y);
        const bl = hAt(x - 1, y + 1);
        const t = hAt(x, y - 1);
        const b = hAt(x, y + 1);
        const tr = hAt(x + 1, y - 1);
        const r = hAt(x + 1, y);
        const br = hAt(x + 1, y + 1);

        const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
        const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
        const invLen = 1 / Math.hypot(dX, dY, 1);

        const idx = (y * size + x) * 4;
        data[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  private wrapTex(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, isColor: boolean): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  public getPbrMaps(
    kind:
      | 'asphalt_ground'
      | 'road_lane'
      | 'brick_wall'
      | 'concrete_wall'
      | 'corrugated_steel'
      | 'concrete_tile'
      | 'wood_plank'
      | 'marble'
      | 'lab_floor'
      | 'bunker_floor',
    detail: TextureDetail,
    wetReflections: boolean,
    repeatX = 1,
    repeatY = 1
  ): PbrMaterialMaps {
    const key = `${kind}_${detail}_${wetReflections ? 1 : 0}_${repeatX.toFixed(1)}_${repeatY.toFixed(1)}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const S = this.detailRes(detail);
    const colCanvas = document.createElement('canvas');
    colCanvas.width = S;
    colCanvas.height = S;
    const cctx = colCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = S;
    roughCanvas.height = S;
    const rctx = roughCanvas.getContext('2d')!;

    const height = new Float32Array(S * S);
    const colImg = cctx.createImageData(S, S);
    const roughImg = rctx.createImageData(S, S);

    let normalStrength = detail === 'high' ? 0.9 : 0.55;

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const fine = (this.hash2(x, y) - 0.5) * 10;
        const macro = this.fbm(u, v);

        let r = 42;
        let g = 45;
        let b = 50;
        let h = 0.5 + fine * 0.004;
        let rough = 215;

        if (kind === 'asphalt_ground' || kind === 'road_lane') {
          normalStrength = 0.45;
          const base = kind === 'road_lane' ? 58 : 68;
          const patch = (macro - 0.5) * 18;
          r = base + patch + fine * 0.5;
          g = base + 3 + patch + fine * 0.5;
          b = base + 7 + patch + fine * 0.55;

          if (wetReflections) {
            const damp = this.smoothstep(0.56, 0.78, macro);
            r *= 1 - damp * 0.28;
            g *= 1 - damp * 0.25;
            b *= 1 - damp * 0.2;
            rough = Math.round(215 - damp * 165);
            h = 0.5 + (1 - damp) * fine * 0.004;
          } else {
            rough = 220;
          }

          if (kind === 'road_lane') {
            if (Math.abs(v - 0.5) < 0.016 && u % 0.25 < 0.14) {
              r = 194 + fine * 0.4;
              g = 142 + fine * 0.4;
              b = 58;
              rough = 175;
            } else if (Math.abs(v - 0.07) < 0.011 || Math.abs(v - 0.93) < 0.011) {
              r = 142;
              g = 146;
              b = 150;
            }
          }
        } else if (kind === 'brick_wall') {
          normalStrength = 1.35;
          const rows = 10;
          const cols = 5;
          const ry = v * rows;
          const rowIdx = Math.floor(ry);
          const fy = ry - rowIdx;
          const rx = (u + (rowIdx % 2) * 0.5 / cols) * cols;
          const fx = rx - Math.floor(rx);
          const isMortar = fy < 0.09 || fx < 0.05;
          if (isMortar) {
            r = 54 + fine * 0.3;
            g = 55 + fine * 0.3;
            b = 57 + fine * 0.3;
            h = 0.32;
            rough = 235;
          } else {
            const brickTint = (this.hash2(Math.floor(rx), rowIdx) - 0.5) * 20;
            r = 106 + brickTint + fine * 0.4;
            g = 63 + brickTint * 0.5 + fine * 0.3;
            b = 50 + brickTint * 0.4 + fine * 0.3;
            h = 0.72 + fine * 0.003;
            rough = 200;
          }
        } else if (kind === 'concrete_wall') {
          normalStrength = 0.7;
          const panelBorder = u < 0.018 || v < 0.018;
          const mottling = (macro - 0.5) * 16;
          r = (panelBorder ? 52 : 74 + mottling) + fine * 0.35;
          g = (panelBorder ? 55 : 77 + mottling) + fine * 0.35;
          b = (panelBorder ? 59 : 81 + mottling) + fine * 0.35;
          h = panelBorder ? 0.38 : 0.62;
          rough = 210;
        } else if (kind === 'corrugated_steel') {
          normalStrength = 1.4;
          const rib = Math.sin(u * Math.PI * 20);
          const shade = rib * 14;
          r = 74 + shade + fine * 0.25;
          g = 80 + shade + fine * 0.25;
          b = 86 + shade + fine * 0.25;
          h = 0.5 + rib * 0.35;
          rough = 128;
        } else if (kind === 'bunker_floor' || kind === 'concrete_tile') {
          // Warm matte industrial concrete slabs — zero neon seam artifacts!
          normalStrength = 0.28;
          const grid = kind === 'bunker_floor' ? 2 : 3;
          const gx = (u * grid) % 1;
          const gy = (v * grid) % 1;
          const seam = gx < 0.022 || gy < 0.022;
          const wear = (macro - 0.5) * 14;
          const base = kind === 'bunker_floor' ? 52 : 64;
          r = (seam ? base - 10 : base + wear) + fine * 0.3;
          g = (seam ? base - 9 : base + 2 + wear) + fine * 0.3;
          b = (seam ? base - 8 : base + 4 + wear) + fine * 0.3;
          h = seam ? 0.45 : 0.55;
          rough = kind === 'bunker_floor' ? 195 : 180;
        } else if (kind === 'wood_plank') {
          normalStrength = 0.65;
          const plank = (v * 7) % 1;
          const seam = plank < 0.035;
          const fiber = Math.sin(u * 32 + macro * 6) * 6;
          r = (seam ? 44 : 98 + fiber) + fine * 0.25;
          g = (seam ? 32 : 70 + fiber * 0.7) + fine * 0.25;
          b = (seam ? 24 : 48 + fiber * 0.5) + fine * 0.2;
          h = seam ? 0.35 : 0.65;
          rough = 165;
        } else if (kind === 'marble') {
          normalStrength = 0.3;
          const vein = Math.abs(Math.sin((u * 2 + v * 2 + macro * 1.4) * Math.PI));
          const gx = (u * 3) % 1;
          const gy = (v * 3) % 1;
          const seam = gx < 0.02 || gy < 0.02;
          const lum = seam ? 64 : 108 + vein * 22;
          r = lum + fine * 0.15;
          g = lum + 3 + fine * 0.15;
          b = lum + 7 + fine * 0.15;
          h = seam ? 0.44 : 0.6;
          rough = wetReflections ? 85 : 135;
        } else if (kind === 'lab_floor') {
          normalStrength = 0.35;
          const gx = (u * 4) % 1;
          const gy = (v * 4) % 1;
          const seam = gx < 0.025 || gy < 0.025;
          r = seam ? 46 : 78 + fine * 0.2;
          g = seam ? 54 : 88 + fine * 0.2;
          b = seam ? 58 : 92 + fine * 0.2;
          h = seam ? 0.42 : 0.62;
          rough = 115;
        }

        const idx = (y * S + x) * 4;
        colImg.data[idx] = Math.max(0, Math.min(255, r));
        colImg.data[idx + 1] = Math.max(0, Math.min(255, g));
        colImg.data[idx + 2] = Math.max(0, Math.min(255, b));
        colImg.data[idx + 3] = 255;

        roughImg.data[idx] = rough;
        roughImg.data[idx + 1] = rough;
        roughImg.data[idx + 2] = rough;
        roughImg.data[idx + 3] = 255;

        height[y * S + x] = h;
      }
    }

    cctx.putImageData(colImg, 0, 0);
    rctx.putImageData(roughImg, 0, 0);

    const maps: PbrMaterialMaps = {
      map: this.wrapTex(colCanvas, repeatX, repeatY, true),
    };

    if (detail !== 'low') {
      const nCanvas = this.heightToNormalCanvas(height, S, normalStrength);
      maps.normalMap = this.wrapTex(nCanvas, repeatX, repeatY, false);
      maps.roughnessMap = this.wrapTex(roughCanvas, repeatX, repeatY, false);
    }

    this.cache.set(key, maps);
    return maps;
  }

  public getOperatorCamoTexture(appearance: CharacterAppearance): THREE.CanvasTexture {
    const key = `${appearance.camoId}_${appearance.tattooId}_${appearance.skinTone}`;
    const cached = this.skinCache.get(key);
    if (cached) return cached;

    const camo = CAMO_CATALOG.find((c) => c.id === appearance.camoId) || CAMO_CATALOG[0];
    const tattoo = TATTOO_CATALOG.find((t) => t.id === appearance.tattooId) || TATTOO_CATALOG[0];

    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = camo.primary;
    ctx.fillRect(0, 0, 256, 256);

    ctx.fillStyle = camo.secondary;
    for (let i = 0; i < 38; i++) {
      const rx = (i * 73) % 240;
      const ry = (i * 137) % 240;
      ctx.fillRect(rx, ry, 28 + (i % 18), 16 + (i % 14));
    }

    ctx.fillStyle = camo.accent;
    ctx.fillRect(0, 118, 256, 8);

    if (tattoo.pattern !== 'none') {
      ctx.strokeStyle = tattoo.inkColor;
      ctx.lineWidth = 3;
      for (let x = 8; x < 248; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 40);
        ctx.lineTo(x + 12, 68);
        ctx.lineTo(x, 96);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    this.skinCache.set(key, tex);
    return tex;
  }
}

export const textureFactory = new ProceduralTextureFactory();
