import * as THREE from 'three';
import {
  ContainerKind,
  HideoutModuleId,
  LootContainerEntity,
  MapProp,
  TextureDetail,
} from '../../shared/types';
import { textureFactory } from './TextureFactory';

export class PropBuilder {
  public static buildMapProp(
    prop: MapProp,
    detail: TextureDetail,
    wet: boolean
  ): { group: THREE.Group; beaconLights?: THREE.Mesh[] } {
    const g = new THREE.Group();
    g.position.set(prop.x, 0, prop.z);
    g.rotation.y = prop.rotY;

    if (prop.kind === 'shipping_container') {
      const palettes = ['#7a332e', '#2c465e', '#3f4f3c', '#7c5832', '#3d434a'];
      const maps = textureFactory.getPbrMaps('corrugated_steel', detail, wet, 3, 1);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: palettes[prop.colorVariant % palettes.length],
        map: maps.map,
        normalMap: maps.normalMap,
        roughnessMap: maps.roughnessMap,
        metalness: 0.55,
        roughness: 0.58,
      });
      const frameMat = new THREE.MeshStandardMaterial({ color: '#22262b', metalness: 0.7, roughness: 0.45 });

      const body = new THREE.Mesh(new THREE.BoxGeometry(prop.w, prop.h, prop.d), bodyMat);
      body.position.y = prop.h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      // Steel locking rods on container ends
      for (const side of [-1, 1]) {
        for (const barOff of [-0.45, 0.45]) {
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, prop.h - 0.15, 6), frameMat);
          rod.position.set(side * (prop.w / 2 + 0.02), prop.h / 2, barOff);
          g.add(rod);
        }
      }
      return { group: g };
    }

    if (prop.kind === 'sedan' || prop.kind === 'police_car' || prop.kind === 'armored_van') {
      const isVan = prop.kind === 'armored_van';
      const isPolice = prop.kind === 'police_car';
      const bodyColors = ['#3c444d', '#5c3431', '#384a42', '#6b675e'];
      const paintColor = isPolice ? '#1e242e' : isVan ? '#2c3330' : bodyColors[prop.colorVariant % bodyColors.length];

      const paintMat = new THREE.MeshStandardMaterial({
        color: paintColor,
        metalness: 0.68,
        roughness: 0.28,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#121a22',
        metalness: 0.9,
        roughness: 0.1,
      });
      const tireMat = new THREE.MeshStandardMaterial({ color: '#151719', roughness: 0.88 });

      // Lower chassis
      const lowerH = isVan ? 1.05 : 0.72;
      const lower = new THREE.Mesh(new THREE.BoxGeometry(prop.w, lowerH, prop.d), paintMat);
      lower.position.y = 0.32 + lowerH / 2;
      lower.castShadow = true;
      lower.receiveShadow = true;
      g.add(lower);

      // White police door stripe
      if (isPolice) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(prop.w * 0.52, lowerH * 0.82, prop.d + 0.03),
          new THREE.MeshStandardMaterial({ color: '#d8dde2', roughness: 0.35, metalness: 0.4 })
        );
        stripe.position.y = lower.position.y;
        g.add(stripe);
      }

      // Upper cabin
      const cabLen = isVan ? prop.w * 0.86 : prop.w * 0.54;
      const cabH = isVan ? 0.85 : 0.62;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(cabLen, cabH, prop.d * 0.88), paintMat);
      cab.position.set(isVan ? -0.15 : -0.1, 0.32 + lowerH + cabH / 2 - 0.04, 0);
      cab.castShadow = true;
      g.add(cab);

      // Windshield & windows
      const wind = new THREE.Mesh(new THREE.BoxGeometry(cabLen + 0.04, cabH * 0.68, prop.d * 0.9), glassMat);
      wind.position.copy(cab.position);
      g.add(wind);

      // 4 Wheels
      for (const wx of [-prop.w * 0.32, prop.w * 0.32]) {
        for (const wz of [-prop.d * 0.48, prop.d * 0.48]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12), tireMat);
          wheel.rotation.x = Math.PI / 2;
          wheel.position.set(wx, 0.36, wz);
          g.add(wheel);
        }
      }

      // Headlights & Taillights
      const headMat = new THREE.MeshBasicMaterial({ color: '#ffe5ad' });
      const tailMat = new THREE.MeshBasicMaterial({ color: '#c93832' });
      for (const lz of [-prop.d * 0.34, prop.d * 0.34]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.28), headMat);
        hl.position.set(prop.w / 2 + 0.01, 0.68, lz);
        g.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.28), tailMat);
        tl.position.set(-prop.w / 2 - 0.01, 0.7, lz);
        g.add(tl);
      }

      const beaconLights: THREE.Mesh[] = [];
      if (isPolice) {
        const redB = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.14, 0.48),
          new THREE.MeshBasicMaterial({ color: '#ff3b30' })
        );
        redB.position.set(-0.1, 0.32 + lowerH + cabH + 0.06, -0.28);
        const blueB = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.14, 0.48),
          new THREE.MeshBasicMaterial({ color: '#2b7cff' })
        );
        blueB.position.set(-0.1, 0.32 + lowerH + cabH + 0.06, 0.28);
        g.add(redB, blueB);
        beaconLights.push(redB, blueB);
      }

      return { group: g, beaconLights };
    }

    if (prop.kind === 'street_lamp') {
      const poleMat = new THREE.MeshStandardMaterial({ color: '#2a3036', metalness: 0.75, roughness: 0.4 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 5.2, 8), poleMat);
      pole.position.y = 2.6;
      pole.castShadow = true;
      g.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.4), poleMat);
      arm.position.set(0, 5.15, 0.6);
      g.add(arm);

      const bulb = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.12, 0.52),
        new THREE.MeshBasicMaterial({ color: '#ffcb7d' })
      );
      bulb.position.set(0, 5.08, 1.18);
      g.add(bulb);

      // Translucent volumetric sodium lamp glow cone
      const glowCone = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 5.0, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#ffbe6b',
          transparent: true,
          opacity: 0.055,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        })
      );
      glowCone.position.set(0, 2.55, 1.18);
      g.add(glowCone);
      return { group: g };
    }

    if (prop.kind === 'pine_tree') {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.26, 1.8, 7),
        new THREE.MeshStandardMaterial({ color: '#3d2e24', roughness: 0.9 })
      );
      trunk.position.y = 0.9;
      trunk.castShadow = true;
      g.add(trunk);

      const foliageMat = new THREE.MeshStandardMaterial({ color: '#2c3d30', roughness: 0.85 });
      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(1.45 - tier * 0.32, 1.8, 8),
          foliageMat
        );
        cone.position.y = 2.0 + tier * 1.05;
        cone.castShadow = true;
        g.add(cone);
      }
      return { group: g };
    }

    if (prop.kind === 'concrete_barrier') {
      const cMaps = textureFactory.getPbrMaps('concrete_wall', detail, wet, 1, 1);
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(prop.w, prop.h, prop.d),
        new THREE.MeshStandardMaterial({
          map: cMaps.map,
          normalMap: cMaps.normalMap,
          roughness: 0.85,
        })
      );
      bar.position.y = prop.h / 2;
      bar.castShadow = true;
      bar.receiveShadow = true;
      g.add(bar);
      return { group: g };
    }

    // Default interior desk / sandbags
    const mat = new THREE.MeshStandardMaterial({
      color: prop.kind === 'sandbags' ? '#6c634b' : '#4a3d33',
      roughness: 0.78,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(prop.w, prop.h, prop.d), mat);
    box.position.y = prop.h / 2;
    box.castShadow = true;
    box.receiveShadow = true;
    g.add(box);
    return { group: g };
  }

  public static buildLootContainer(
    cont: LootContainerEntity
  ): { group: THREE.Group; statusLight: THREE.Mesh; wheel?: THREE.Object3D } {
    const g = new THREE.Group();
    g.position.set(cont.x, 0, cont.z);
    g.rotation.y = cont.rotY;

    const isSafe = cont.safeTier > 0;
    const statusMat = new THREE.MeshBasicMaterial({
      color: cont.locked ? '#d9483b' : '#58b368',
    });
    const statusLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), statusMat);

    if (isSafe) {
      const safeColors: Record<number, string> = {
        1: '#3d434a',
        2: '#2c3947',
        3: '#2c2924',
        4: '#1d2b28',
      };
      const h = 1.15 + cont.safeTier * 0.14;
      const w = 0.95 + cont.safeTier * 0.08;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: safeColors[cont.safeTier] || '#363b40',
        metalness: 0.82,
        roughness: 0.28,
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: cont.safeTier >= 3 ? '#d9a441' : '#9aa4ad',
        metalness: 0.88,
        roughness: 0.22,
      });

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.88), bodyMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, h * 0.84, 0.08), brassMat);
      door.position.set(0, h / 2, 0.44);
      g.add(door);

      // Vault spoke wheel
      const wheel = new THREE.Group();
      wheel.position.set(-w * 0.14, h / 2, 0.5);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 8, 18), bodyMat);
      wheel.add(ring);
      for (let i = 0; i < 3; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.03), bodyMat);
        spoke.rotation.z = (i * Math.PI) / 3;
        wheel.add(spoke);
      }
      g.add(wheel);

      statusLight.position.set(w * 0.24, h * 0.66, 0.5);
      g.add(statusLight);
      return { group: g, statusLight, wheel };
    }

    // Standard containers & corpses
    const dims: Record<ContainerKind, [number, number, number, string]> = {
      wooden_crate: [1.1, 0.82, 1.0, '#6e5338'],
      weapon_case: [1.35, 0.52, 0.68, '#2b332b'],
      med_cabinet: [0.85, 1.35, 0.48, '#cfd6dc'],
      jacket_rack: [1.1, 1.55, 0.55, '#473e38'],
      server_rack: [0.9, 1.85, 0.85, '#1e2329'],
      corpse: [0.95, 0.34, 0.62, '#3a342e'],
      safe_t1: [1, 1, 1, '#333'],
      safe_t2: [1, 1, 1, '#333'],
      safe_t3: [1, 1, 1, '#333'],
      safe_t4: [1, 1, 1, '#333'],
    };
    const [cw, ch, cd, col] = dims[cont.kind];
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(cw, ch, cd),
      new THREE.MeshStandardMaterial({
        color: col,
        roughness: cont.kind === 'server_rack' || cont.kind === 'weapon_case' ? 0.38 : 0.78,
        metalness: cont.kind === 'server_rack' || cont.kind === 'weapon_case' ? 0.6 : 0.15,
      })
    );
    box.position.y = ch / 2;
    box.castShadow = true;
    box.receiveShadow = true;
    g.add(box);

    statusLight.position.set(0, ch + 0.06, 0);
    g.add(statusLight);
    return { group: g, statusLight };
  }

  public static buildHideoutStation(moduleId: HideoutModuleId, level: number): THREE.Group {
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: '#2b3138', metalness: 0.72, roughness: 0.36 });
    const wood = new THREE.MeshStandardMaterial({ color: '#5c432d', roughness: 0.72 });
    const brass = new THREE.MeshStandardMaterial({ color: '#c98e38', metalness: 0.8, roughness: 0.28 });
    const screenGlow = new THREE.MeshBasicMaterial({
      color: level >= 3 ? '#5ad497' : '#e0a243',
    });

    // Base industrial platform
    const pad = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 2.4), steel);
    pad.position.y = 0.06;
    pad.receiveShadow = true;
    g.add(pad);

    // Table / Housing
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.92, 1.4),
      moduleId === 'workbench' || moduleId === 'armory' ? wood : steel
    );
    desk.position.y = 0.56;
    desk.castShadow = true;
    desk.receiveShadow = true;
    g.add(desk);

    // Backboard / Equipment rack scaling with upgrade level!
    const rackH = 1.4 + level * 0.22;
    const backboard = new THREE.Mesh(new THREE.BoxGeometry(2.7, rackH, 0.18), steel);
    backboard.position.set(0, 0.9 + rackH / 2, -0.62);
    backboard.castShadow = true;
    g.add(backboard);

    // Glowing terminal / oscilloscope monitors (more screens at higher levels!)
    const monitorCount = Math.min(3, level);
    for (let i = 0; i < monitorCount; i++) {
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.06), screenGlow);
      mon.position.set(-0.7 + i * 0.72, 1.38, -0.5);
      g.add(mon);
    }

    // Accent coils / canisters for Generator & Medbay
    for (let c = 0; c < level; c++) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.65, 10), brass);
      cyl.position.set(-1.0 + c * 0.55, 1.34, 0.22);
      cyl.castShadow = true;
      g.add(cyl);
    }

    // Overhead warm station worklight
    const pt = new THREE.PointLight(
      moduleId === 'medbay' ? '#9fd8ff' : moduleId === 'cryptolab' ? '#7fdba8' : '#ffc980',
      2.2 + level * 0.5,
      9.5
    );
    pt.position.set(0, 2.7, 0.4);
    g.add(pt);

    return g;
  }
}
