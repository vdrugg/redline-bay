import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CAMO_CATALOG, WEAPON_CAMOS } from '../../shared/hideoutData';
import { ITEMS } from '../../shared/items';
import { ActorNetState, CharacterAppearance, WeaponArchetype } from '../../shared/types';
import { textureFactory } from './TextureFactory';

interface LoadedSoldierAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

let soldierAssetPromise: Promise<LoadedSoldierAsset | null> | null = null;

export function preloadSoldierAsset(): Promise<LoadedSoldierAsset | null> {
  if (!soldierAssetPromise) {
    const loader = new GLTFLoader();
    soldierAssetPromise = loader
      .loadAsync('./assets/models/Soldier.glb')
      .then((gltf) => ({
        scene: gltf.scene,
        animations: gltf.animations || [],
      }))
      .catch((err) => {
        console.warn('Soldier.glb fallback:', err);
        return null;
      });
  }
  return soldierAssetPromise;
}

export function buildDetailedWeaponMesh(
  weaponId: string,
  weaponCamoId = 'gunmetal',
  hasLaser = true
): { group: THREE.Group; muzzleTip: THREE.Object3D; laserBeam: THREE.Mesh } {
  const def = ITEMS[weaponId];
  const arch: WeaponArchetype = def?.weapon?.archetype || 'pistol';
  const camo = WEAPON_CAMOS.find((c) => c.id === weaponCamoId) || WEAPON_CAMOS[0];

  const metalMat = new THREE.MeshStandardMaterial({
    color: camo.primary,
    metalness: 0.78,
    roughness: 0.32,
  });
  const darkPolyMat = new THREE.MeshStandardMaterial({
    color: camo.secondary,
    metalness: 0.25,
    roughness: 0.65,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: camo.accent,
    metalness: 0.65,
    roughness: 0.38,
  });

  const group = new THREE.Group();

  const bodyLen =
    arch === 'pistol'
      ? 0.22
      : arch === 'smg'
      ? 0.42
      : arch === 'shotgun'
      ? 0.68
      : arch === 'sniper'
      ? 0.86
      : arch === 'lmg'
      ? 0.82
      : 0.64;

  // Receiver
  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, 0.095, bodyLen * 0.58),
    metalMat
  );
  receiver.position.set(0, 0, bodyLen * 0.18);
  receiver.castShadow = true;
  group.add(receiver);

  // Barrel & Handguard
  if (arch !== 'pistol') {
    const hg = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.068, bodyLen * 0.48),
      darkPolyMat
    );
    hg.position.set(0, 0.005, bodyLen * 0.56);
    group.add(hg);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, bodyLen * 0.42, 8),
      metalMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.015, bodyLen * 0.82);
    group.add(barrel);

    // Buttstock
    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.11, 0.24),
      darkPolyMat
    );
    stock.position.set(0, -0.015, -0.12);
    group.add(stock);
  }

  // Magazine
  if (arch === 'lmg') {
    const boxMag = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.14), accentMat);
    boxMag.position.set(0, -0.1, bodyLen * 0.25);
    group.add(boxMag);
  } else if (arch !== 'shotgun') {
    const magLen = arch === 'pistol' ? 0.11 : 0.19;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, magLen, 0.065), accentMat);
    mag.position.set(0, -magLen * 0.55, arch === 'pistol' ? 0.06 : bodyLen * 0.3);
    mag.rotation.x = arch === 'pistol' ? -0.15 : 0.22;
    group.add(mag);
  }

  // Optic / Scope on rifles & snipers
  if (arch === 'assault' || arch === 'sniper' || arch === 'smg') {
    const opticLen = arch === 'sniper' ? 0.26 : 0.1;
    const scope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, opticLen, 10),
      accentMat
    );
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.072, bodyLen * 0.22);
    group.add(scope);
  }

  // Suppressed barrel extension if default suppressed
  if (def?.weapon?.suppressedDefault) {
    const sup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.2, 10),
      darkPolyMat
    );
    sup.rotation.x = Math.PI / 2;
    sup.position.set(0, 0.015, bodyLen + 0.06);
    group.add(sup);
  }

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.015, bodyLen + (def?.weapon?.suppressedDefault ? 0.16 : 0.04));
  group.add(muzzleTip);

  // Subtle tactical laser beam
  const laserGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 12),
  ]);
  const laserMat = new THREE.LineBasicMaterial({
    color: '#d9483b',
    transparent: true,
    opacity: hasLaser ? 0.42 : 0.0,
  });
  const laserLine = new THREE.Line(laserGeo, laserMat) as unknown as THREE.Mesh;
  laserLine.position.copy(muzzleTip.position);
  group.add(laserLine);

  return { group, muzzleTip, laserBeam: laserLine };
}

export class OperatorRig {
  public root = new THREE.Group();
  private modelHolder = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
  } = {};
  private activeAnim: 'idle' | 'walk' | 'run' = 'idle';

  private rightArmBone: THREE.Object3D | null = null;
  private rightForeArmBone: THREE.Object3D | null = null;
  private leftArmBone: THREE.Object3D | null = null;
  private leftForeArmBone: THREE.Object3D | null = null;

  private weaponMount = new THREE.Group();
  private gearMount = new THREE.Group();
  private flashlightCone: THREE.Mesh;
  private spotLight: THREE.SpotLight | null = null;
  private muzzleFlashMesh: THREE.Mesh;
  private muzzleFlashTimer = 0;

  private currentWeaponKey = '';
  private currentGearKey = '';
  private currentAppearanceKey = '';
  private bodyMaterials: THREE.MeshStandardMaterial[] = [];
  private visorMaterials: THREE.MeshStandardMaterial[] = [];

  constructor(enableSpotLight: boolean) {
    this.root.add(this.modelHolder);

    // Ready-aim weapon mount positioned cleanly at operator right-hand waist/chest line facing +Z
    this.weaponMount.position.set(0.18, 1.08, 0.26);
    this.root.add(this.weaponMount);

    this.gearMount.position.set(0, 0, 0);
    this.root.add(this.gearMount);

    // Subtle volumetric flashlight beam
    const coneGeo = new THREE.ConeGeometry(1.65, 8.5, 20, 1, true);
    coneGeo.translate(0, -4.25, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: '#ffe6bd',
      transparent: true,
      opacity: 0.032,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
    this.flashlightCone = new THREE.Mesh(coneGeo, coneMat);
    this.flashlightCone.position.set(0.17, 1.24, 0.65);
    this.root.add(this.flashlightCone);

    if (enableSpotLight) {
      const spot = new THREE.SpotLight('#ffdfad', 5.5, 20, Math.PI / 5.2, 0.55, 1.3);
      spot.position.set(0.17, 1.35, 0.45);
      const target = new THREE.Object3D();
      target.position.set(0.17, 0.9, 10);
      this.root.add(target);
      spot.target = target;
      this.root.add(spot);
      this.spotLight = spot;
    }

    // Muzzle flash star
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#ffcf6e',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), flashMat);
    this.muzzleFlashMesh.scale.set(0.8, 0.8, 2.4);
    this.muzzleFlashMesh.visible = false;
    this.weaponMount.add(this.muzzleFlashMesh);

    this.initModel();
  }

  private async initModel() {
    const asset = await preloadSoldierAsset();
    if (!asset) return;

    const cloned = SkeletonUtils.clone(asset.scene) as THREE.Group;
    // Soldier.glb faces -Z natively; rotate Y by PI so it faces +Z matching weaponMount!
    cloned.rotation.y = Math.PI;

    this.bodyMaterials = [];
    this.visorMaterials = [];

    cloned.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const origMat = mesh.material as THREE.MeshStandardMaterial;
        const mat = origMat.clone();
        mesh.material = mat;
        if (mesh.name.toLowerCase().includes('visor')) {
          this.visorMaterials.push(mat);
        } else {
          this.bodyMaterials.push(mat);
        }
      }
      const n = child.name;
      if (n.endsWith('RightArm')) this.rightArmBone = child;
      else if (n.endsWith('RightForeArm')) this.rightForeArmBone = child;
      else if (n.endsWith('LeftArm')) this.leftArmBone = child;
      else if (n.endsWith('LeftForeArm')) this.leftForeArmBone = child;
    });

    this.modelHolder.add(cloned);

    this.mixer = new THREE.AnimationMixer(cloned);
    for (const clip of asset.animations) {
      const lower = clip.name.toLowerCase();
      if (lower.includes('idle')) this.actions.idle = this.mixer.clipAction(clip);
      else if (lower.includes('walk')) this.actions.walk = this.mixer.clipAction(clip);
      else if (lower.includes('run')) this.actions.run = this.mixer.clipAction(clip);
    }

    this.actions.idle?.play();
    // Re-apply cached appearance once GLB finishes loading
    if (this.lastActorSnapshot) {
      this.applyAppearanceAndGear(this.lastActorSnapshot);
    }
  }

  private lastActorSnapshot: ActorNetState | null = null;

  public triggerMuzzleFlash() {
    this.muzzleFlashTimer = 0.055;
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI;
  }

  public syncFromActor(actor: ActorNetState, dt: number, laserColor = '#d9483b') {
    this.lastActorSnapshot = actor;

    // Smooth position interpolation
    const dist = Math.hypot(actor.x - this.root.position.x, actor.z - this.root.position.z);
    if (dist > 6) {
      this.root.position.set(actor.x, 0, actor.z);
    } else {
      const lerp = Math.min(1, dt * 16);
      this.root.position.x += (actor.x - this.root.position.x) * lerp;
      this.root.position.z += (actor.z - this.root.position.z) * lerp;
    }

    // +Z of root faces (cos(aimAngle), 0, sin(aimAngle)) when rotation.y = Math.PI/2 - aimAngle
    const targetRotY = Math.PI / 2 - actor.aimAngle;
    this.root.rotation.y = targetRotY;

    // Downed crouch state
    this.modelHolder.position.y = actor.downed ? -0.55 : 0;
    this.weaponMount.visible = !actor.downed;

    // Flashlight visibility
    this.flashlightCone.visible = actor.flashlightOn && !actor.downed;
    if (this.spotLight) {
      this.spotLight.visible = actor.flashlightOn && !actor.downed;
    }

    // Animation state transitions
    const speed = Math.hypot(actor.vx, actor.vz);
    const desiredAnim: 'idle' | 'walk' | 'run' =
      actor.downed || speed < 0.35 ? 'idle' : actor.sprinting || speed > 5.4 ? 'run' : 'walk';

    if (desiredAnim !== this.activeAnim && this.mixer) {
      const prev = this.actions[this.activeAnim];
      const next = this.actions[desiredAnim];
      if (next) {
        next.reset().fadeIn(0.18).play();
        prev?.fadeOut(0.18);
        this.activeAnim = desiredAnim;
      }
    }

    if (this.mixer) {
      this.mixer.update(dt);
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) this.muzzleFlashMesh.visible = false;
    }

    this.applyAppearanceAndGear(actor, laserColor);
  }

  public syncPreviewAppearance(
    appearance: CharacterAppearance,
    weaponId: string,
    helmetId: string | null,
    armorId: string | null,
    backpackId: string | null,
    dt: number
  ) {
    if (this.mixer) {
      this.mixer.update(dt);
    }
    this.flashlightCone.visible = false;
    if (this.spotLight) this.spotLight.visible = false;

    this.applyAppearanceAndGear(
      {
        id: 'preview',
        name: appearance.callsign,
        isPlayer: true,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        aimAngle: 0,
        hp: 100,
        maxHp: 100,
        armorDurability: 100,
        maxArmor: 100,
        stamina: 100,
        bleeding: false,
        downed: false,
        reviveProgress: 0,
        dead: false,
        extracted: false,
        sprinting: false,
        reloading: false,
        flashlightOn: false,
        activeSlot: 1,
        weaponId,
        ammoInMag: 30,
        reserveAmmo: 90,
        appearance,
        helmetId,
        armorId,
        backpackId,
        extractProgress: 0,
      },
      '#d9483b'
    );
  }

  private applyAppearanceAndGear(actor: ActorNetState, laserColor = '#d9483b') {
    const app = actor.appearance;
    const appKey = `${app.camoId}_${app.maskStyle}_${app.tattooId}_${actor.archetype || 'plr'}`;
    if (appKey !== this.currentAppearanceKey && this.bodyMaterials.length > 0) {
      this.currentAppearanceKey = appKey;
      const camo = CAMO_CATALOG.find((c) => c.id === app.camoId) || CAMO_CATALOG[0];
      const camoTex = textureFactory.getOperatorCamoTexture(app);

      for (const m of this.bodyMaterials) {
        // Tint Soldier.glb's sculpted armor into grounded matte tactical cordura & kevlar
        m.color.set(camo.primary).lerp(new THREE.Color('#8e969e'), 0.28);
        m.roughness = 0.72;
        m.metalness = 0.22;
        if (app.tattooId !== 'none') {
          m.emissiveMap = camoTex;
          m.emissive.set(camo.accent);
          m.emissiveIntensity = 0.06;
        } else {
          m.emissiveIntensity = 0;
        }
        m.needsUpdate = true;
      }

      for (const vm of this.visorMaterials) {
        if (actor.archetype === 'warden_boss' || actor.archetype === 'rival_raider') {
          vm.color.set('#221414');
          vm.emissive.set('#c43c35');
          vm.emissiveIntensity = 0.75;
        } else if (app.maskStyle === 'visor') {
          vm.color.set('#1f2830');
          vm.emissive.set('#d49b42');
          vm.emissiveIntensity = 0.55;
        } else if (app.maskStyle === 'skull') {
          vm.color.set('#d8d4cc');
          vm.emissive.set('#000000');
          vm.emissiveIntensity = 0;
        } else {
          vm.color.set('#181d22');
          vm.emissive.set('#385268');
          vm.emissiveIntensity = 0.2;
        }
        vm.metalness = 0.85;
        vm.roughness = 0.18;
      }
    }

    // Rebuild 3D Weapon if changed
    const weapKey = `${actor.weaponId}_${app.weaponCamoId}_${laserColor}`;
    if (weapKey !== this.currentWeaponKey) {
      this.currentWeaponKey = weapKey;
      while (this.weaponMount.children.length > 0) {
        const ch = this.weaponMount.children[0];
        this.weaponMount.remove(ch);
      }
      this.weaponMount.add(this.muzzleFlashMesh);
      const built = buildDetailedWeaponMesh(actor.weaponId, app.weaponCamoId, true);
      ((built.laserBeam as unknown as THREE.Line).material as THREE.LineBasicMaterial).color.set(
        actor.isPlayer ? laserColor : '#c94038'
      );
      this.muzzleFlashMesh.position.copy(built.muzzleTip.position);
      this.weaponMount.add(built.group);
    }

    // Rebuild compact 3D Backpack & Heavy Helmet attachments (Soldier.glb already has sculpted chest armor!)
    const gearKey = `${actor.helmetId || ''}_${actor.backpackId || ''}`;
    if (gearKey !== this.currentGearKey) {
      this.currentGearKey = gearKey;
      this.gearMount.clear();

      if (actor.backpackId) {
        const bagDef = ITEMS[actor.backpackId]?.gear;
        const isLarge = actor.backpackId === 'bag_ataka' || actor.backpackId === 'bag_titan';
        const bagMat = new THREE.MeshStandardMaterial({
          color: bagDef?.visualColor || '#2d332c',
          roughness: 0.78,
          metalness: 0.15,
        });
        const bag = new THREE.Mesh(
          new THREE.BoxGeometry(isLarge ? 0.28 : 0.23, isLarge ? 0.36 : 0.29, isLarge ? 0.15 : 0.11),
          bagMat
        );
        bag.position.set(0, 1.24, -0.17);
        bag.castShadow = true;
        this.gearMount.add(bag);
      }

      if (actor.helmetId === 'helm_altyn' || actor.helmetId === 'helm_ssh68') {
        const helmDef = ITEMS[actor.helmetId]?.gear;
        const helmMat = new THREE.MeshStandardMaterial({
          color: helmDef?.visualColor || '#364035',
          roughness: 0.45,
          metalness: 0.5,
        });
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
          helmMat
        );
        dome.position.set(0, 1.66, -0.01);
        this.gearMount.add(dome);
      }
    }
  }
}
