import * as THREE from 'three';
import { DISTRICTS } from '../../shared/districts';
import { HIDEOUT_MODULES } from '../../shared/hideoutData';
import {
  ActorNetState,
  DistrictId,
  GameSettings,
  GeneratedRaidMap,
  HideoutModuleId,
  PlayerProfile,
  ProjectileEvent,
  RaidSnapshot,
  SoundWaveEvent,
} from '../../shared/types';
import { soundEngine } from '../audio/SoundEngine';
import { OperatorRig } from './OperatorRig';
import { PropBuilder } from './PropBuilder';
import { QualityPipeline } from './QualityPipeline';
import { textureFactory } from './TextureFactory';
import { VisibilitySystem } from './VisibilitySystem';

export interface HideoutStationZone {
  id: HideoutModuleId | 'raid_map';
  label: string;
  x: number;
  z: number;
  radius: number;
}

export const HIDEOUT_STATIONS: HideoutStationZone[] = [
  { id: 'raid_map', label: 'Тактический Стол Вылазок [E]', x: -1.5, z: -2.2, radius: 2.4 },
  { id: 'workbench', label: 'Оружейная Мастерская [E]', x: 2.8, z: -6.8, radius: 2.3 },
  { id: 'cryptolab', label: 'Лаборатория Дешифровки [E]', x: -5.8, z: -6.8, radius: 2.3 },
  { id: 'armory', label: 'Швейно-Броневой Цех [E]', x: -10.5, z: -2.2, radius: 2.3 },
  { id: 'medbay', label: 'Медблок и Стимуляторы [E]', x: -10.5, z: 5.2, radius: 2.3 },
  { id: 'stash', label: 'Схрон и Сейф-Подсумок [E]', x: -4.2, z: 6.8, radius: 2.4 },
  { id: 'generator', label: 'Дизель-Энергоузел [E]', x: 2.4, z: 6.8, radius: 2.3 },
];

interface TracerFX {
  line: THREE.Line;
  life: number;
}

interface ShellCasingFX {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface SoundRingFX {
  mesh: THREE.Mesh;
  maxScale: number;
  life: number;
  maxLife: number;
}

export class WorldRenderer {
  public pipeline: QualityPipeline;
  public scene = new THREE.Scene();
  public camera: THREE.PerspectiveCamera;

  private sceneMode: 'menu' | 'hideout' | 'raid' = 'menu';
  private settings: GameSettings;
  private worldGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private actorGroup = new THREE.Group();

  private rigs = new Map<string, OperatorRig>();
  private menuRig: OperatorRig | null = null;
  private containerVisuals = new Map<
    string,
    { group: THREE.Group; statusLight: THREE.Mesh; wheel?: THREE.Object3D }
  >();
  private doorVisuals = new Map<string, { pivot: THREE.Group; horizontal: boolean }>();
  private roofVisuals = new Map<
    string,
    { group: THREE.Group; mat: THREE.MeshStandardMaterial; opacity: number }
  >();
  private rangeTargetVisuals = new Map<string, THREE.Group>();
  private policeBeacons: THREE.Mesh[] = [];
  private weatherPoints: THREE.Points | null = null;

  private tracers: TracerFX[] = [];
  private shells: ShellCasingFX[] = [];
  private soundRings: SoundRingFX[] = [];
  private grenadeMeshes = new Map<string, THREE.Mesh>();

  private currentRaidMap: GeneratedRaidMap | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private shakeStrength = 0;
  private menuTime = 0;
  private lastAlarmSirenAt = 0;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(container: HTMLElement, settings: GameSettings) {
    this.settings = settings;
    this.pipeline = new QualityPipeline(container, settings);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.2, 220);

    this.scene.add(this.worldGroup);
    this.scene.add(this.actorGroup);
    this.scene.add(this.fxGroup);

    window.addEventListener('resize', () => {
      const cw = container.clientWidth || window.innerWidth;
      const ch = container.clientHeight || window.innerHeight;
      this.camera.aspect = cw / ch;
      this.camera.updateProjectionMatrix();
      this.pipeline.resize(cw, ch);
    });
  }

  public applySettings(next: GameSettings, profileForRebuild?: PlayerProfile) {
    const texChanged =
      next.textureDetail !== this.settings.textureDetail ||
      next.wetReflections !== this.settings.wetReflections;
    this.settings = next;
    if (texChanged) {
      textureFactory.clearCache();
      if (this.sceneMode === 'menu' && profileForRebuild) {
        this.buildMenuDiorama(profileForRebuild);
      } else if (this.sceneMode === 'hideout' && profileForRebuild) {
        this.buildHideoutWorld(profileForRebuild);
      } else if (this.sceneMode === 'raid' && this.currentRaidMap) {
        this.buildRaidWorld(this.currentRaidMap);
      }
    } else {
      this.updateShadowSettings();
      this.pipeline.configureForScene(this.scene, this.camera, next);
    }
  }

  private updateShadowSettings() {
    if (!this.sunLight) return;
    if (this.settings.shadowQuality === 'off') {
      this.sunLight.castShadow = false;
    } else {
      this.sunLight.castShadow = true;
      const sz = this.pipeline.getShadowMapSize(this.settings);
      if (this.sunLight.shadow.mapSize.width !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  private clearSceneContents() {
    this.worldGroup.clear();
    this.actorGroup.clear();
    this.fxGroup.clear();
    this.rigs.clear();
    this.menuRig = null;
    this.containerVisuals.clear();
    this.doorVisuals.clear();
    this.roofVisuals.clear();
    this.rangeTargetVisuals.clear();
    this.policeBeacons = [];
    this.weatherPoints = null;
    this.tracers = [];
    this.shells = [];
    this.soundRings = [];
    this.grenadeMeshes.clear();
  }

  // ==================== 1. MAIN MENU 3D DIORAMA ====================
  public buildMenuDiorama(profile: PlayerProfile) {
    this.sceneMode = 'menu';
    this.clearSceneContents();

    this.scene.background = new THREE.Color('#10151b');
    this.scene.fog = new THREE.FogExp2('#10151b', 0.032);
    this.pipeline.applyHdrEnvironment(this.scene, 'overpass');

    const hemi = new THREE.HemisphereLight('#9ab8d4', '#2a221c', 1.25);
    this.worldGroup.add(hemi);

    const key = new THREE.DirectionalLight('#ffcf91', 2.8);
    key.position.set(6, 9, 5);
    key.castShadow = this.settings.shadowQuality !== 'off';
    const sz = this.pipeline.getShadowMapSize(this.settings);
    key.shadow.mapSize.set(sz, sz);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 35;
    this.sunLight = key;
    this.worldGroup.add(key);

    const coolRim = new THREE.PointLight('#5b8fc9', 5.0, 18);
    coolRim.position.set(-4, 3.5, -3);
    this.worldGroup.add(coolRim);

    // Wet Harbor Asphalt Floor
    const floorMaps = textureFactory.getPbrMaps(
      'asphalt_ground',
      this.settings.textureDetail,
      this.settings.wetReflections,
      8,
      8
    );
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 42),
      new THREE.MeshStandardMaterial({
        map: floorMaps.map,
        normalMap: floorMaps.normalMap,
        roughnessMap: floorMaps.roughnessMap,
        roughness: this.settings.wetReflections ? 0.42 : 0.85,
        metalness: 0.15,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.worldGroup.add(floor);

    // Background armored van + shipping container + vault safe + streetlamp (staged cleanly behind operator!)
    const van = PropBuilder.buildMapProp(
      { id: 'm_van', kind: 'police_car', x: 3.2, z: -4.2, w: 4.5, d: 2.1, h: 1.75, rotY: -2.45, colorVariant: 0, collides: true, blocksSight: false },
      this.settings.textureDetail,
      this.settings.wetReflections
    );
    this.worldGroup.add(van.group);

    const container = PropBuilder.buildMapProp(
      { id: 'm_cnt', kind: 'shipping_container', x: -2.4, z: -5.8, w: 6.0, d: 2.5, h: 2.7, rotY: 0.22, colorVariant: 1, collides: true, blocksSight: true },
      this.settings.textureDetail,
      this.settings.wetReflections
    );
    this.worldGroup.add(container.group);

    const lamp = PropBuilder.buildMapProp(
      { id: 'm_lmp', kind: 'street_lamp', x: 3.4, z: -1.5, w: 0.5, d: 0.5, h: 5.4, rotY: -2.1, colorVariant: 0, collides: true, blocksSight: false },
      this.settings.textureDetail,
      this.settings.wetReflections
    );
    this.worldGroup.add(lamp.group);

    const safe = PropBuilder.buildLootContainer({
      id: 'm_safe',
      kind: 'safe_t3',
      label: 'Хранилище',
      x: 0.35,
      z: -1.4,
      rotY: 0.42,
      safeTier: 3,
      locked: false,
      alarmArmed: false,
      searched: false,
      hackProgress: 100,
      hackingByPlayerId: null,
      sweetSpotCenter: 0.5,
      items: [],
    });
    this.worldGroup.add(safe.group);

    // Customized Operator standing heroically facing camera-left in 3/4 view!
    this.menuRig = new OperatorRig(this.settings.dynamicLights);
    this.menuRig.root.position.set(1.65, 0, 0.85);
    this.actorGroup.add(this.menuRig.root);

    this.buildWeatherParticles(25, true);
    this.pipeline.configureForScene(this.scene, this.camera, this.settings);
  }

  // ==================== 2. WALKABLE 3D HIDEOUT + SHOOTING RANGE ====================
  public buildHideoutWorld(profile: PlayerProfile) {
    this.sceneMode = 'hideout';
    this.currentRaidMap = null;
    this.clearSceneContents();

    this.scene.background = new THREE.Color('#12161b');
    this.scene.fog = new THREE.FogExp2('#12161b', 0.012);
    this.pipeline.applyHdrEnvironment(this.scene, 'studio');

    const hemi = new THREE.HemisphereLight('#d4e2f0', '#2d2620', 1.35);
    this.worldGroup.add(hemi);

    const dir = new THREE.DirectionalLight('#ffebd0', 2.2);
    dir.position.set(8, 18, 10);
    dir.castShadow = this.settings.shadowQuality !== 'off';
    const sz = this.pipeline.getShadowMapSize(this.settings);
    dir.shadow.mapSize.set(sz, sz);
    dir.shadow.camera.left = -22;
    dir.shadow.camera.right = 22;
    dir.shadow.camera.top = 18;
    dir.shadow.camera.bottom = -18;
    this.sunLight = dir;
    this.worldGroup.add(dir);

    // Bunker tiled concrete floor (34m x 22m)
    const fMaps = textureFactory.getPbrMaps(
      'bunker_floor',
      this.settings.textureDetail,
      this.settings.wetReflections,
      10,
      7
    );
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 22),
      new THREE.MeshStandardMaterial({
        map: fMaps.map,
        normalMap: fMaps.normalMap,
        roughnessMap: fMaps.roughnessMap,
        roughness: 0.55,
        metalness: 0.2,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(1, 0, 0);
    floor.receiveShadow = true;
    this.worldGroup.add(floor);

    // Bunker perimeter concrete walls
    const wMaps = textureFactory.getPbrMaps('concrete_wall', this.settings.textureDetail, false, 8, 1);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wMaps.map,
      normalMap: wMaps.normalMap,
      roughness: 0.8,
    });
    const addWall = (x: number, z: number, w: number, d: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 3.8, d), wallMat);
      m.position.set(x, 1.9, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.worldGroup.add(m);
    };
    addWall(1, -10.6, 34, 0.7); // North
    addWall(1, 10.6, 34, 0.7); // South
    addWall(-15.6, 0, 0.7, 21.8); // West
    addWall(17.6, 0, 0.7, 21.8); // East backstop behind Shooting Range

    // Shooting Range Firing Line Barrier at X = 6.3
    const firingDesk = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 1.05, 19.6),
      new THREE.MeshStandardMaterial({ color: '#3b3229', roughness: 0.7 })
    );
    firingDesk.position.set(6.3, 0.52, 0);
    firingDesk.castShadow = true;
    this.worldGroup.add(firingDesk);

    // Caution amber stripe on floor before Shooting Range
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(0.35, 19.6),
      new THREE.MeshBasicMaterial({ color: '#d49b42' })
    );
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(5.85, 0.015, 0);
    this.worldGroup.add(stripe);

    // Shooting range lane dividers & sandbag backstop
    for (const lz of [-3.2, 3.2]) {
      const laneWall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.4, 0.16), wallMat);
      laneWall.position.set(11.8, 0.7, lz);
      this.worldGroup.add(laneWall);
    }

    // Build 3 Reactive Range Silhouette Targets
    for (const [id, x, z] of [
      ['rt_1', 11.5, -5.5],
      ['rt_2', 14.5, 0],
      ['rt_3', 12.5, 5.5],
    ] as const) {
      const tg = new THREE.Group();
      tg.position.set(x, 0, z);
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.5, 0.6),
        new THREE.MeshStandardMaterial({ color: '#22262a', metalness: 0.7 })
      );
      stand.position.y = 0.25;
      tg.add(stand);

      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 1.15, 0.58),
        new THREE.MeshStandardMaterial({ color: '#c9453b', metalness: 0.5, roughness: 0.35 })
      );
      plate.position.y = 1.05;
      plate.castShadow = true;
      tg.add(plate);

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.28, 0.28),
        new THREE.MeshStandardMaterial({ color: '#e2a444', metalness: 0.5, roughness: 0.35 })
      );
      head.position.y = 1.78;
      tg.add(head);

      this.worldGroup.add(tg);
      this.rangeTargetVisuals.set(id, tg);
    }

    // Center Tactical Raid Map Table (`raid_map` station)
    const mapTable = new THREE.Group();
    mapTable.position.set(-1.5, 0, -2.2);
    const tBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.92, 1.8),
      new THREE.MeshStandardMaterial({ color: '#242a30', metalness: 0.7, roughness: 0.35 })
    );
    tBase.position.y = 0.46;
    tBase.castShadow = true;
    mapTable.add(tBase);
    const holoMap = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.4),
      new THREE.MeshBasicMaterial({ color: '#d49b42', transparent: true, opacity: 0.78 })
    );
    holoMap.rotation.x = -Math.PI / 2;
    holoMap.position.y = 0.94;
    mapTable.add(holoMap);
    this.worldGroup.add(mapTable);

    // 6 Upgradeable Hideout Modules
    for (const st of HIDEOUT_STATIONS) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.45, 1.6, 32),
        new THREE.MeshBasicMaterial({
          color: st.id === 'raid_map' ? '#e09f3e' : '#6396b8',
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(st.x, 0.02, st.z);
      this.worldGroup.add(ring);

      if (st.id !== 'raid_map') {
        const lvl = profile.hideout[st.id] || 1;
        const stationMesh = PropBuilder.buildHideoutStation(st.id, lvl);
        stationMesh.position.set(st.x, 0, st.z);
        if (st.z > 4) stationMesh.rotation.y = Math.PI;
        else if (st.x < -8) stationMesh.rotation.y = Math.PI / 2;
        this.worldGroup.add(stationMesh);
      }
    }

    this.pipeline.configureForScene(this.scene, this.camera, this.settings);
  }

  // ==================== 3. PROCEDURAL RAID DISTRICT 3D WORLD ====================
  public buildRaidWorld(map: GeneratedRaidMap) {
    this.sceneMode = 'raid';
    this.currentRaidMap = map;
    this.clearSceneContents();

    const distDef = DISTRICTS[map.districtId];
    const skyColors: Record<DistrictId, string> = {
      south_docks: '#1c1816',
      sunset_motel: '#121820',
      harbor_terminal: '#181e24',
      central_bank: '#10141c',
      quartz_facility: '#111a18',
    };
    const bgHex = skyColors[map.districtId];
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, distDef.fogDensity);
    this.pipeline.applyHdrEnvironment(this.scene, 'overpass');

    // Strong balanced outdoor lighting so NOTHING is pitch-black!
    const amb = new THREE.AmbientLight('#cfdbe8', 0.85);
    this.worldGroup.add(amb);

    const hemi = new THREE.HemisphereLight(distDef.ambientTint, '#3c434d', 1.65);
    this.worldGroup.add(hemi);

    const sun = new THREE.DirectionalLight(
      distDef.timeOfDay === 'dusk' ? '#ffbe7d' : '#b8d0eb',
      2.35
    );
    sun.position.set(34, 52, 28);
    sun.castShadow = this.settings.shadowQuality !== 'off';
    const sz = this.pipeline.getShadowMapSize(this.settings);
    sun.shadow.mapSize.set(sz, sz);
    const camBound = map.size * 0.52;
    sun.shadow.camera.left = -camBound;
    sun.shadow.camera.right = camBound;
    sun.shadow.camera.top = camBound;
    sun.shadow.camera.bottom = -camBound;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 150;
    sun.shadow.bias = -0.0005;
    this.sunLight = sun;
    this.worldGroup.add(sun);

    // Base District Ground
    const gMaps = textureFactory.getPbrMaps(
      'asphalt_ground',
      this.settings.textureDetail,
      this.settings.wetReflections,
      Math.round(map.size / 6),
      Math.round(map.size / 6)
    );
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(map.size + 24, map.size + 24),
      new THREE.MeshStandardMaterial({
        map: gMaps.map,
        normalMap: gMaps.normalMap,
        roughnessMap: gMaps.roughnessMap,
        roughness: this.settings.wetReflections ? 0.48 : 0.88,
        metalness: 0.12,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    // Asphalt Roads with lane markings
    for (const rd of map.roads) {
      const rMaps = textureFactory.getPbrMaps(
        'road_lane',
        this.settings.textureDetail,
        this.settings.wetReflections,
        rd.axis === 'x' ? Math.round(rd.w / 10) : Math.round(rd.d / 10),
        1
      );
      const roadMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(rd.axis === 'x' ? rd.w : rd.d, rd.axis === 'x' ? rd.d : rd.w),
        new THREE.MeshStandardMaterial({
          map: rMaps.map,
          normalMap: rMaps.normalMap,
          roughnessMap: rMaps.roughnessMap,
          roughness: this.settings.wetReflections ? 0.35 : 0.82,
          metalness: 0.18,
        })
      );
      roadMesh.rotation.x = -Math.PI / 2;
      if (rd.axis === 'z') roadMesh.rotation.z = Math.PI / 2;
      roadMesh.position.set(rd.x, 0.015, rd.z);
      roadMesh.receiveShadow = true;
      this.worldGroup.add(roadMesh);
    }

    // Buildings: Interior Floor + Interior Ceiling Warm Light + Cutaway Roof!
    for (const b of map.buildings) {
      const floorKind =
        b.floorMaterial === 'industrial' ? 'concrete_tile' : b.floorMaterial;
      const bfMaps = textureFactory.getPbrMaps(
        floorKind,
        this.settings.textureDetail,
        false,
        Math.max(2, Math.round(b.w / 4)),
        Math.max(2, Math.round(b.d / 4))
      );
      const bFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(b.w, b.d),
        new THREE.MeshStandardMaterial({
          map: bfMaps.map,
          normalMap: bfMaps.normalMap,
          roughness: 0.65,
        })
      );
      bFloor.rotation.x = -Math.PI / 2;
      bFloor.position.set(b.x, 0.025, b.z);
      bFloor.receiveShadow = true;
      this.worldGroup.add(bFloor);

      // Warm interior point light so inside rooms look inviting & clear
      if (this.settings.dynamicLights) {
        const roomLight = new THREE.PointLight('#ffd296', 3.4, Math.max(b.w, b.d) * 0.95);
        roomLight.position.set(b.x, 2.9, b.z);
        this.worldGroup.add(roomLight);
      }

      // Cutaway Roof Group
      const roofGroup = new THREE.Group();
      const rMaps = textureFactory.getPbrMaps('concrete_wall', this.settings.textureDetail, false, 3, 3);
      const roofMat = new THREE.MeshStandardMaterial({
        color: '#2c3238',
        map: rMaps.map,
        roughness: 0.78,
        metalness: 0.25,
      });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 0.28, b.d + 0.5), roofMat);
      slab.position.set(b.x, b.height + 0.14, b.z);
      slab.castShadow = true;
      slab.receiveShadow = true;
      roofGroup.add(slab);

      // Rooftop HVAC unit detail
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.75, 1.5), roofMat);
      hvac.position.set(b.x - b.w * 0.2, b.height + 0.62, b.z + b.d * 0.15);
      roofGroup.add(hvac);

      this.worldGroup.add(roofGroup);
      this.roofVisuals.set(b.id, { group: roofGroup, mat: roofMat, opacity: 1.0 });
    }

    // Walls & Glass Windows
    const brickMaps = textureFactory.getPbrMaps('brick_wall', this.settings.textureDetail, false, 2, 1);
    const concMaps = textureFactory.getPbrMaps('concrete_wall', this.settings.textureDetail, false, 2, 1);
    const steelMaps = textureFactory.getPbrMaps('corrugated_steel', this.settings.textureDetail, false, 2, 1);

    const wallMats = {
      brick: new THREE.MeshStandardMaterial({ map: brickMaps.map, normalMap: brickMaps.normalMap, roughness: 0.82 }),
      concrete: new THREE.MeshStandardMaterial({ map: concMaps.map, normalMap: concMaps.normalMap, roughness: 0.8 }),
      steel: new THREE.MeshStandardMaterial({ map: steelMaps.map, normalMap: steelMaps.normalMap, metalness: 0.55, roughness: 0.5 }),
      glass_wall: new THREE.MeshStandardMaterial({
        color: '#7da5c4',
        transparent: true,
        opacity: 0.34,
        metalness: 0.85,
        roughness: 0.12,
      }),
      fence: new THREE.MeshStandardMaterial({ color: '#454c54', metalness: 0.6, roughness: 0.5 }),
    };

    for (const w of map.walls) {
      const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
      if (len < 0.05) continue;
      const cx = (w.x1 + w.x2) / 2;
      const cz = (w.z1 + w.z2) / 2;
      const ang = Math.atan2(w.z2 - w.z1, w.x2 - w.x1);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(len, w.height, w.thickness),
        wallMats[w.material]
      );
      mesh.position.set(cx, w.height / 2, cz);
      mesh.rotation.y = -ang;
      mesh.castShadow = w.material !== 'glass_wall';
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
    }

    // Interactive Doors
    for (const d of map.doors) {
      const pivot = new THREE.Group();
      const hingeOffset = d.width / 2;
      pivot.position.set(
        d.horizontal ? d.x - hingeOffset : d.x,
        0,
        d.horizontal ? d.z : d.z - hingeOffset
      );
      const leafMat = new THREE.MeshStandardMaterial({
        color: d.lockedTier > 0 ? '#6e352f' : '#4a3f35',
        metalness: d.lockedTier > 0 ? 0.65 : 0.25,
        roughness: 0.55,
      });
      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(d.horizontal ? d.width : 0.14, 2.55, d.horizontal ? 0.14 : d.width),
        leafMat
      );
      leaf.position.set(d.horizontal ? hingeOffset : 0, 1.28, d.horizontal ? 0 : hingeOffset);
      leaf.castShadow = true;
      pivot.add(leaf);
      pivot.rotation.y = d.open ? Math.PI * 0.48 : 0;
      this.worldGroup.add(pivot);
      this.doorVisuals.set(d.id, { pivot, horizontal: d.horizontal });
    }

    // Exterior & Interior Props
    for (const pr of map.props) {
      const built = PropBuilder.buildMapProp(pr, this.settings.textureDetail, this.settings.wetReflections);
      this.worldGroup.add(built.group);
      if (built.beaconLights) {
        this.policeBeacons.push(...built.beaconLights);
      }
    }

    // Loot Containers & Safes
    for (const cnt of map.containers) {
      const built = PropBuilder.buildLootContainer(cnt);
      this.worldGroup.add(built.group);
      this.containerVisuals.set(cnt.id, built);
    }

    // Extraction Zones (Glowing Emerald Perimeter + Signal Flare Pillar)
    for (const ext of map.extractions) {
      const extRing = new THREE.Mesh(
        new THREE.RingGeometry(ext.radius - 0.25, ext.radius, 40),
        new THREE.MeshBasicMaterial({
          color: '#52c478',
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
        })
      );
      extRing.rotation.x = -Math.PI / 2;
      extRing.position.set(ext.x, 0.04, ext.z);
      this.worldGroup.add(extRing);

      const flare = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.55, 5.5, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#52c478',
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      flare.position.set(ext.x, 2.75, ext.z);
      this.worldGroup.add(flare);
    }

    if (this.settings.weatherEffects) {
      this.buildWeatherParticles(
        map.size * 0.7,
        distDef.timeOfDay === 'night_rain' || distDef.timeOfDay === 'storm'
      );
    }

    this.pipeline.configureForScene(this.scene, this.camera, this.settings);
  }

  private buildWeatherParticles(spread: number, isRain: boolean) {
    const counts = { minimal: 0, medium: 180, high: 380, ultra: 650 };
    const cnt = counts[this.settings.particles];
    if (cnt <= 0) return;

    const pos = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      pos[i * 3] = (Math.random() - 0.5) * spread * 2;
      pos[i * 3 + 1] = Math.random() * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * spread * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: isRain ? '#9ec0de' : '#d8bfa0',
      size: isRain ? 0.14 : 0.09,
      transparent: true,
      opacity: isRain ? 0.45 : 0.28,
      depthWrite: false,
    });
    this.weatherPoints = new THREE.Points(geo, mat);
    this.fxGroup.add(this.weatherPoints);
  }

  // ==================== LIVE FRAME UPDATE ====================
  public updateMenuFrame(dt: number, profile: PlayerProfile) {
    this.menuTime += dt;
    const camX = 2.65 + Math.sin(this.menuTime * 0.25) * 0.25;
    const camZ = 4.55 + Math.cos(this.menuTime * 0.2) * 0.2;
    this.camera.position.set(camX, 1.95, camZ);
    this.camera.lookAt(0.55, 1.12, -0.45);

    if (this.menuRig) {
      const weap = profile.equipment.primary1?.itemId || profile.equipment.primary2?.itemId || 'pm_makarov';
      this.menuRig.syncPreviewAppearance(
        profile.appearance,
        weap,
        profile.equipment.helmet?.itemId || null,
        profile.equipment.armor?.itemId || null,
        profile.equipment.backpack?.itemId || null,
        dt
      );
      this.menuRig.root.rotation.y = 0.28 + Math.sin(this.menuTime * 0.4) * 0.05;
    }

    this.stepWeather(dt, 0, 0);
    this.pipeline.setDamagePulse(0);
    this.pipeline.render(this.scene, this.camera);
  }

  public updateWorldFrame(
    dt: number,
    snapshot: RaidSnapshot | null,
    localPlayerId: string,
    mouseNdcX: number,
    mouseNdcY: number
  ) {
    if (!snapshot) {
      this.pipeline.render(this.scene, this.camera);
      return;
    }

    const localActor = snapshot.actors.find((a) => a.id === localPlayerId) || snapshot.actors[0];

    // 1. Sync Actor Rigs + Line-of-Sight Occlusion
    const seenIds = new Set<string>();
    for (const actor of snapshot.actors) {
      if (actor.dead || actor.extracted) continue;
      seenIds.add(actor.id);
      let rig = this.rigs.get(actor.id);
      if (!rig) {
        rig = new OperatorRig(this.settings.dynamicLights && actor.isPlayer);
        rig.root.position.set(actor.x, 0, actor.z);
        this.actorGroup.add(rig.root);
        this.rigs.set(actor.id, rig);
      }
      rig.syncFromActor(actor, dt, this.settings.gameplay.laserColor);

      // True Raycasted Line-of-Sight Fog-of-War against enemies!
      if (!actor.isPlayer && localActor && this.currentRaidMap) {
        const visible = VisibilitySystem.canPlayerSeePoint(
          localActor.x,
          localActor.z,
          actor.x,
          actor.z,
          this.currentRaidMap.walls,
          this.currentRaidMap.doors.map((d) => {
            const snapD = snapshot.doors.find((sd) => sd.id === d.id);
            return snapD ? { ...d, open: snapD.open } : d;
          }),
          this.currentRaidMap.props
        );
        rig.root.visible = visible;
      } else {
        rig.root.visible = true;
      }
    }

    for (const [id, rig] of this.rigs.entries()) {
      if (!seenIds.has(id)) {
        this.actorGroup.remove(rig.root);
        this.rigs.delete(id);
      }
    }

    // 2. Sync Doors, Safes, Roof Cutaway & Range Targets
    if (this.currentRaidMap) {
      for (const sd of snapshot.doors) {
        const dv = this.doorVisuals.get(sd.id);
        if (dv) {
          const targetRot = sd.open ? Math.PI * 0.52 : 0;
          dv.pivot.rotation.y += (targetRot - dv.pivot.rotation.y) * Math.min(1, dt * 12);
        }
        const mapDoor = this.currentRaidMap.doors.find((md) => md.id === sd.id);
        if (mapDoor) mapDoor.open = sd.open;
      }

      for (const sc of snapshot.containers) {
        let cv = this.containerVisuals.get(sc.id);
        if (!cv) {
          // Dynamically spawned corpse or dropped loot!
          const mapC = this.currentRaidMap.containers.find((mc) => mc.id === sc.id);
          if (mapC) {
            cv = PropBuilder.buildLootContainer(mapC);
            this.worldGroup.add(cv.group);
            this.containerVisuals.set(sc.id, cv);
          }
        }
        if (cv) {
          const mat = cv.statusLight.material as THREE.MeshBasicMaterial;
          if (sc.hackingByPlayerId) mat.color.set('#f2a93b');
          else if (sc.locked) mat.color.set('#d9483b');
          else if (sc.itemCount > 0) mat.color.set('#52c478');
          else mat.color.set('#495057');

          if (cv.wheel && sc.hackingByPlayerId) {
            cv.wheel.rotation.z += dt * 4.5;
          }
        }
      }

      if (localActor) {
        VisibilitySystem.updateRoofCutaways(
          localActor.x,
          localActor.z,
          this.currentRaidMap.buildings,
          this.roofVisuals,
          dt
        );
      }
    }

    if (snapshot.rangeTargets) {
      for (const rt of snapshot.rangeTargets) {
        const tg = this.rangeTargetVisuals.get(rt.id);
        if (tg) {
          const targetAngle = rt.downTimer > 0 ? Math.PI * 0.48 : 0;
          tg.rotation.z += (targetAngle - tg.rotation.z) * Math.min(1, dt * 14);
        }
      }
    }

    // 3. Alarm flashing police beacons & siren
    if (snapshot.alarmActive) {
      const blink = Math.sin(performance.now() * 0.015) > 0;
      this.policeBeacons.forEach((b, idx) => {
        b.visible = idx % 2 === 0 ? blink : !blink;
      });
      if (performance.now() - this.lastAlarmSirenAt > 2600) {
        this.lastAlarmSirenAt = performance.now();
        soundEngine.playAlarmSiren();
      }
    }

    // 4. Grenades
    const activeGrenIds = new Set<string>();
    for (const g of snapshot.grenades) {
      activeGrenIds.add(g.id);
      let gm = this.grenadeMeshes.get(g.id);
      if (!gm) {
        gm = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 10, 10),
          new THREE.MeshStandardMaterial({ color: '#c98a35', emissive: '#d9483b', emissiveIntensity: 0.6 })
        );
        this.fxGroup.add(gm);
        this.grenadeMeshes.set(g.id, gm);
      }
      gm.position.set(g.x, 0.16 + Math.abs(Math.sin(g.timer * 7)) * 0.25, g.z);
    }
    for (const [gid, gm] of this.grenadeMeshes.entries()) {
      if (!activeGrenIds.has(gid)) {
        this.fxGroup.remove(gm);
        this.grenadeMeshes.delete(gid);
      }
    }

    // 5. Camera Follow + Cursor Lead + Screen Shake
    if (localActor) {
      const leadScale = this.settings.gameplay.cameraLead * 3.4;
      const targetX = localActor.x + mouseNdcX * leadScale;
      const targetZ = localActor.z - mouseNdcY * leadScale;

      if (this.shakeStrength > 0) {
        this.shakeStrength = Math.max(0, this.shakeStrength - dt * 3.5);
      }
      const sx = (Math.random() - 0.5) * this.shakeStrength;
      const sz = (Math.random() - 0.5) * this.shakeStrength;

      const desiredCamX = targetX + sx;
      const desiredCamY = snapshot.mode === 'hideout' ? 14.5 : 17.5;
      const desiredCamZ = targetZ + (snapshot.mode === 'hideout' ? 10.5 : 12.2) + sz;

      const camLerp = Math.min(1, dt * 8.5);
      this.camera.position.x += (desiredCamX - this.camera.position.x) * camLerp;
      this.camera.position.y += (desiredCamY - this.camera.position.y) * camLerp;
      this.camera.position.z += (desiredCamZ - this.camera.position.z) * camLerp;
      this.camera.lookAt(
        this.camera.position.x,
        0.6,
        this.camera.position.z - (snapshot.mode === 'hideout' ? 10.5 : 12.2)
      );

      // Low HP / Bleed red edge pulse
      const hpRatio = localActor.hp / Math.max(1, localActor.maxHp);
      const pulse =
        localActor.bleeding || hpRatio < 0.38
          ? (1 - hpRatio) * 0.65 + (Math.sin(performance.now() * 0.008) * 0.5 + 0.5) * 0.35
          : 0;
      this.pipeline.setDamagePulse(pulse);

      this.stepWeather(dt, localActor.x, localActor.z);
    }

    this.stepTransientFX(dt);
    this.pipeline.render(this.scene, this.camera);
  }

  public consumeSnapshotEvents(
    events: ProjectileEvent[],
    sounds: SoundWaveEvent[],
    localActor: ActorNetState | undefined
  ) {
    for (const ev of events) {
      const shooterRig = this.rigs.get(ev.ownerId);
      shooterRig?.triggerMuzzleFlash();

      const dist = localActor ? Math.hypot(ev.fromX - localActor.x, ev.fromZ - localActor.z) : 0;
      soundEngine.playGunshot(ev.caliber, ev.suppressed, dist);

      if (localActor && ev.ownerId === localActor.id) {
        this.shakeStrength = Math.min(
          0.42,
          this.shakeStrength + 0.11 * this.settings.gameplay.screenShake
        );
        if (ev.hitKind === 'flesh' || ev.hitKind === 'armor' || ev.hitKind === 'target') {
          soundEngine.playHitMarker(ev.hitKind === 'armor');
        }
      }

      // Bullet tracer
      const pts = [
        new THREE.Vector3(ev.fromX, 1.24, ev.fromZ),
        new THREE.Vector3(ev.toX, 1.18, ev.toZ),
      ];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: ev.suppressed ? '#c9b487' : '#ffd27d',
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      this.fxGroup.add(line);
      this.tracers.push({ line, life: 0.075 });

      // Brass shell casing if particles >= medium
      if (this.settings.particles !== 'minimal' && dist < 24) {
        const shell = new THREE.Mesh(
          new THREE.CylinderGeometry(0.018, 0.018, 0.06, 6),
          new THREE.MeshStandardMaterial({ color: '#d9a441', metalness: 0.85, roughness: 0.25 })
        );
        shell.position.set(ev.fromX, 1.25, ev.fromZ);
        this.fxGroup.add(shell);
        this.shells.push({
          mesh: shell,
          vx: (Math.random() - 0.5) * 2.4,
          vy: 2.2 + Math.random() * 1.4,
          vz: (Math.random() - 0.5) * 2.4,
          life: 1.4,
        });
      }
    }

    // Sound radar floor rings for distant / occluded sounds!
    for (const s of sounds) {
      if (!localActor) continue;
      const dist = Math.hypot(s.x - localActor.x, s.z - localActor.z);
      if (dist < 2.2 || dist > 48) continue;
      const color =
        s.kind === 'alarm' || s.kind === 'explosion'
          ? '#e04f44'
          : s.kind === 'gunshot'
          ? '#e09f3e'
          : '#7aa6c9';
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.35, 0.5, 24),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(s.x, 0.08, s.z);
      this.fxGroup.add(ring);
      this.soundRings.push({ mesh: ring, maxScale: s.kind === 'footstep' ? 2.6 : 4.8, life: 0.65, maxLife: 0.65 });
    }
  }

  public syncDraggedLootContainer(map: GeneratedRaidMap) {
    this.currentRaidMap = map;
  }

  private stepTransientFX(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      (tr.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, tr.life / 0.075);
      if (tr.life <= 0) {
        this.fxGroup.remove(tr.line);
        tr.line.geometry.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.life -= dt;
      sh.vy -= 9.8 * dt;
      sh.mesh.position.x += sh.vx * dt;
      sh.mesh.position.y += sh.vy * dt;
      sh.mesh.position.z += sh.vz * dt;
      sh.mesh.rotation.x += dt * 12;
      if (sh.mesh.position.y < 0.03) {
        sh.mesh.position.y = 0.03;
        sh.vy = Math.abs(sh.vy) * 0.35;
        sh.vx *= 0.6;
        sh.vz *= 0.6;
      }
      if (sh.life <= 0) {
        this.fxGroup.remove(sh.mesh);
        sh.mesh.geometry.dispose();
        this.shells.splice(i, 1);
      }
    }

    for (let i = this.soundRings.length - 1; i >= 0; i--) {
      const sr = this.soundRings[i];
      sr.life -= dt;
      const p = 1 - sr.life / sr.maxLife;
      const sc = 1 + p * sr.maxScale;
      sr.mesh.scale.set(sc, sc, 1);
      (sr.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.6;
      if (sr.life <= 0) {
        this.fxGroup.remove(sr.mesh);
        sr.mesh.geometry.dispose();
        this.soundRings.splice(i, 1);
      }
    }
  }

  private stepWeather(dt: number, centerX: number, centerZ: number) {
    if (!this.weatherPoints) return;
    const attr = this.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] -= dt * 2.2;
      arr[i + 1] -= dt * 16.5;
      if (arr[i + 1] < 0) {
        arr[i] = centerX + (Math.random() - 0.5) * 44;
        arr[i + 1] = 13 + Math.random() * 3;
        arr[i + 2] = centerZ + (Math.random() - 0.5) * 44;
      }
    }
    attr.needsUpdate = true;
  }

  public screenToWorldGround(ndcX: number, ndcY: number): { x: number; z: number } {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return { x: hit.x, z: hit.z };
    }
    return { x: 0, z: 0 };
  }
}
