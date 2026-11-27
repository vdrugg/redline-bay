export type GraphicsPreset = 'minimal' | 'medium' | 'high' | 'ultra' | 'custom';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high' | 'ultra';
export type AntiAliasingMode = 'off' | 'fxaa' | 'smaa';
export type TextureDetail = 'low' | 'medium' | 'high';
export type ParticleDensity = 'minimal' | 'medium' | 'high' | 'ultra';
export type DisplayMode = 'windowed' | 'borderless' | 'fullscreen';

export interface GameSettings {
  preset: GraphicsPreset;
  renderScale: number; // 0.55 - 1.25
  shadowQuality: ShadowQuality;
  antiAliasing: AntiAliasingMode;
  postProcessing: boolean;
  bloom: boolean;
  ambientOcclusion: boolean;
  wetReflections: boolean;
  textureDetail: TextureDetail;
  particles: ParticleDensity;
  dynamicLights: boolean;
  weatherEffects: boolean;
  fpsCap: 0 | 30 | 60 | 120 | 144;
  showTelemetry: boolean;
  displayMode: DisplayMode;
  audio: {
    master: number;
    sfx: number;
    ambient: number;
    ui: number;
  };
  gameplay: {
    screenShake: number; // 0..1
    cameraLead: number; // 0..1
    laserColor: '#d9483b' | '#46b868' | '#e09f3e';
  };
  keybinds: {
    moveUp: string;
    moveDown: string;
    moveLeft: string;
    moveRight: string;
    sprint: string;
    reload: string;
    interact: string;
    flashlight: string;
    inventory: string;
    quick4: string;
    quick5: string;
    quick6: string;
    grenade: string;
  };
}

export type ItemCategory =
  | 'weapon'
  | 'ammo'
  | 'attachment'
  | 'helmet'
  | 'armor'
  | 'jacket'
  | 'pants'
  | 'backpack'
  | 'tool'
  | 'med'
  | 'grenade'
  | 'loot';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'contraband';

export type WeaponArchetype =
  | 'pistol'
  | 'smg'
  | 'shotgun'
  | 'carbine'
  | 'assault'
  | 'sniper'
  | 'lmg';

export type Caliber = '9x19' | '45acp' | '12g' | '545x39' | '556x45' | '762x51';

export type AttachmentSlot = 'optic' | 'muzzle' | 'underbarrel' | 'mag';

export interface WeaponStats {
  archetype: WeaponArchetype;
  caliber: Caliber;
  damage: number;
  armorPen: number; // 1..60
  rpm: number;
  magSize: number;
  reloadSec: number;
  spreadDeg: number;
  recoil: number;
  pelletCount: number;
  projectileSpeed: number;
  range: number;
  noiseRadius: number;
  auto: boolean;
  suppressedDefault?: boolean;
}

export interface AttachmentStats {
  attachSlot: AttachmentSlot;
  spreadMult?: number;
  recoilMult?: number;
  noiseMult?: number;
  magBonus?: number;
  rangeMult?: number;
  suppressed?: boolean;
  hasLaser?: boolean;
}

export interface GearBuffs {
  armorClass?: number; // 1..6
  maxDurability?: number;
  moveSpeedPct?: number; // e.g. +6 or -8
  noiseMult?: number; // e.g. 0.78 for quiet boots/pants
  bleedResistPct?: number; // 0..80
  backpackSlots?: number; // +slots when worn
  carryWeightKg?: number; // +max weight
  hackSpeedPct?: number; // +decoder speed
  recoilControlPct?: number;
  visualColor?: string;
  visualAccent?: string;
}

export interface ToolStats {
  hackTier: 1 | 2 | 3 | 4;
  hackSpeedMult: number;
  alarmSuppressPct: number;
  maxUses: number;
}

export interface MedStats {
  healHp: number;
  stopsBleed: boolean;
  staminaRestore: number;
  speedBuffSec: number;
  painkillerSec: number;
  useTimeSec: number;
}

export interface GrenadeStats {
  damage: number;
  blastRadius: number;
  stunSec: number;
  smokeSec: number;
  fuseSec: number;
}

export interface ItemDef {
  id: string;
  name: string;
  shortName: string;
  category: ItemCategory;
  rarity: ItemRarity;
  description: string;
  value: number; // rubles / syndicate credits
  weightKg: number;
  maxStack: number;
  iconId: string;
  weapon?: WeaponStats;
  attachment?: AttachmentStats;
  gear?: GearBuffs;
  tool?: ToolStats;
  med?: MedStats;
  grenade?: GrenadeStats;
}

export interface WeaponAttachmentsState {
  optic?: string | null;
  muzzle?: string | null;
  underbarrel?: string | null;
  mag?: string | null;
}

export interface ItemInstance {
  uid: string;
  itemId: string;
  count: number;
  durability?: number; // for armor/tools
  ammoInMag?: number; // for weapons
  attachments?: WeaponAttachmentsState;
}

export type EquipSlotKey =
  | 'primary1'
  | 'primary2'
  | 'helmet'
  | 'armor'
  | 'jacket'
  | 'pants'
  | 'backpack'
  | 'tool';

export type QuickSlotIndex = 0 | 1 | 2;

export interface PlayerEquipment {
  primary1: ItemInstance | null;
  primary2: ItemInstance | null;
  helmet: ItemInstance | null;
  armor: ItemInstance | null;
  jacket: ItemInstance | null;
  pants: ItemInstance | null;
  backpack: ItemInstance | null;
  tool: ItemInstance | null;
  quick: [ItemInstance | null, ItemInstance | null, ItemInstance | null];
}

export type HideoutModuleId =
  | 'generator'
  | 'workbench'
  | 'cryptolab'
  | 'armory'
  | 'medbay'
  | 'stash';

export type MaskStyle = 'none' | 'balaclava' | 'skull' | 'respirator' | 'visor';

export interface CharacterAppearance {
  callsign: string;
  skinTone: string;
  camoId: string;
  maskStyle: MaskStyle;
  tattooId: string;
  weaponCamoId: string;
}

export interface PrestigeState {
  rank: number;
  totalWipes: number;
  authorityPoints: number;
  lifetimeExtractedValue: number;
  lifetimeRaidsWon: number;
  unlockedTattoos: string[];
  unlockedCamos: string[];
  unlockedWeaponCamos: string[];
  unlockedMasks: MaskStyle[];
  perks: {
    bonusPouchSlots: number;
    hackSpeedPct: number;
    traderBonusPct: number;
    startingCashBonus: number;
  };
}

export interface ContractProgress {
  contractId: string;
  progress: number;
  completed: boolean;
  claimed: boolean;
}

export interface PlayerProfile {
  version: number;
  playerId: string;
  appearance: CharacterAppearance;
  cash: number;
  xp: number;
  level: number;
  equipment: PlayerEquipment;
  backpackItems: ItemInstance[];
  safePouch: ItemInstance[];
  stash: ItemInstance[];
  hideout: Record<HideoutModuleId, number>;
  researchedNodes: string[];
  contracts: ContractProgress[];
  prestige: PrestigeState;
  stats: {
    raidsEntered: number;
    raidsExtracted: number;
    kills: number;
    safesCracked: number;
    bossesKilled: number;
  };
}

export type DistrictId =
  | 'south_docks'
  | 'sunset_motel'
  | 'harbor_terminal'
  | 'central_bank'
  | 'quartz_facility';

export interface DistrictDef {
  id: DistrictId;
  name: string;
  code: string;
  riskLabel: 'НИЗКИЙ' | 'СРЕДНИЙ' | 'ПОВЫШЕННЫЙ' | 'ВЫСОКИЙ' | 'ЭКСТРИМ';
  riskTier: 1 | 2 | 3 | 4 | 5;
  recommendedGear: string;
  maxSafeTier: 1 | 2 | 3 | 4;
  durationSec: number;
  timeOfDay: 'dusk' | 'night_rain' | 'overcast' | 'midnight' | 'storm';
  summary: string;
  lootHighlights: string[];
  mapSize: number; // world meters (e.g. 110..150)
  unlockLevel: number;
  ambientTint: string;
  fogDensity: number;
}

export type BuildingKind =
  | 'warehouse'
  | 'office'
  | 'motel'
  | 'bank'
  | 'lab'
  | 'security_post'
  | 'garage';

export interface WallSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height: number;
  thickness: number;
  material: 'brick' | 'concrete' | 'steel' | 'glass_wall' | 'fence';
  blocksSight: boolean;
  blocksBullets: boolean;
  buildingId?: string;
}

export interface DoorEntity {
  id: string;
  x: number;
  z: number;
  width: number;
  horizontal: boolean; // true = along X, false = along Z
  open: boolean;
  lockedTier: 0 | 1 | 2 | 3;
  buildingId: string;
}

export interface BuildingFootprint {
  id: string;
  kind: BuildingKind;
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  floorMaterial: 'concrete_tile' | 'wood_plank' | 'marble' | 'lab_floor' | 'industrial';
}

export type ContainerKind =
  | 'wooden_crate'
  | 'weapon_case'
  | 'med_cabinet'
  | 'jacket_rack'
  | 'server_rack'
  | 'safe_t1'
  | 'safe_t2'
  | 'safe_t3'
  | 'safe_t4'
  | 'corpse';

export interface LootContainerEntity {
  id: string;
  kind: ContainerKind;
  label: string;
  x: number;
  z: number;
  rotY: number;
  safeTier: 0 | 1 | 2 | 3 | 4;
  locked: boolean;
  alarmArmed: boolean;
  searched: boolean;
  hackProgress: number; // 0..100
  hackingByPlayerId: string | null;
  sweetSpotCenter: number; // 0.25..0.75 for calibration bonus
  items: ItemInstance[];
  buildingId?: string;
}

export type MapPropKind =
  | 'shipping_container'
  | 'armored_van'
  | 'police_car'
  | 'sedan'
  | 'street_lamp'
  | 'concrete_barrier'
  | 'sandbags'
  | 'forklift'
  | 'dumpster'
  | 'pine_tree'
  | 'dead_tree'
  | 'generator_prop'
  | 'desk'
  | 'shelf';

export interface MapProp {
  id: string;
  kind: MapPropKind;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotY: number;
  colorVariant: number;
  collides: boolean;
  blocksSight: boolean;
  buildingId?: string;
}

export interface RoadStrip {
  x: number;
  z: number;
  w: number;
  d: number;
  axis: 'x' | 'z';
}

export interface ExtractionZone {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  holdSec: number;
}

export interface GeneratedRaidMap {
  seed: number;
  districtId: DistrictId;
  size: number;
  roads: RoadStrip[];
  buildings: BuildingFootprint[];
  walls: WallSegment[];
  doors: DoorEntity[];
  props: MapProp[];
  containers: LootContainerEntity[];
  extractions: ExtractionZone[];
  playerSpawns: Array<{ x: number; z: number }>;
  enemySpawns: Array<{ x: number; z: number; archetype: EnemyArchetype; buildingId?: string }>;
}

export type EnemyArchetype =
  | 'scav'
  | 'patrol'
  | 'sniper'
  | 'enforcer'
  | 'rival_raider'
  | 'warden_boss';

export interface ActorNetState {
  id: string;
  name: string;
  isPlayer: boolean;
  archetype?: EnemyArchetype;
  x: number;
  z: number;
  vx: number;
  vz: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  armorDurability: number;
  maxArmor: number;
  stamina: number;
  bleeding: boolean;
  downed: boolean; // co-op revive state!
  reviveProgress: number; // 0..100
  dead: boolean;
  extracted: boolean;
  sprinting: boolean;
  reloading: boolean;
  flashlightOn: boolean;
  activeSlot: 1 | 2;
  weaponId: string;
  ammoInMag: number;
  reserveAmmo: number;
  appearance: CharacterAppearance;
  helmetId: string | null;
  armorId: string | null;
  backpackId: string | null;
  alertState?: 'idle' | 'suspicious' | 'combat' | 'looting';
  extractProgress: number; // 0..1
}

export interface ProjectileEvent {
  id: string;
  ownerId: string;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  caliber: Caliber;
  suppressed: boolean;
  hitKind: 'none' | 'wall' | 'flesh' | 'armor' | 'target';
  damageDealt?: number;
}

export interface SoundWaveEvent {
  id: string;
  x: number;
  z: number;
  radius: number;
  kind: 'gunshot' | 'footstep' | 'alarm' | 'explosion' | 'drill';
}

export interface DroppedGrenadeState {
  id: string;
  itemId: string;
  x: number;
  z: number;
  timer: number;
  exploded: boolean;
}

export interface RaidSnapshot {
  tick: number;
  mode: 'hideout' | 'raid';
  districtId: DistrictId | null;
  timeLeftSec: number;
  alarmActive: boolean;
  alarmTimerSec: number;
  actors: ActorNetState[];
  containers: Array<{
    id: string;
    locked: boolean;
    searched: boolean;
    hackProgress: number;
    hackingByPlayerId: string | null;
    sweetSpotCenter: number;
    itemCount: number;
  }>;
  doors: Array<{ id: string; open: boolean; lockedTier: number }>;
  grenades: DroppedGrenadeState[];
  rangeTargets?: Array<{
    id: string;
    x: number;
    z: number;
    hp: number;
    maxHp: number;
    downTimer: number;
    lastDamage: number;
  }>;
  events: ProjectileEvent[];
  sounds: SoundWaveEvent[];
  feed: string[];
}
