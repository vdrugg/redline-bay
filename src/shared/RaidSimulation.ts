import { DISTRICTS } from './districts';
import { FIXER_CONTRACTS } from './hideoutData';
import { CALIBER_AMMO_ITEM, getEffectiveWeaponStats, ITEMS, makeItem } from './items';
import { generateRaidMap, SeededRng } from './mapGen';
import {
  ClientToServerMsg,
  PlayerInputCmd,
  PlayerSyncGearPayload,
  ServerToClientMsg,
} from './protocol';
import { addItemToList } from './saveMigration';
import {
  ActorNetState,
  Caliber,
  DistrictId,
  DoorEntity,
  DroppedGrenadeState,
  EnemyArchetype,
  GeneratedRaidMap,
  ItemInstance,
  LootContainerEntity,
  PlayerEquipment,
  ProjectileEvent,
  RaidSnapshot,
  SoundWaveEvent,
} from './types';

interface SimPlayer {
  id: string;
  appearance: PlayerSyncGearPayload['appearance'];
  x: number;
  z: number;
  vx: number;
  vz: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  stamina: number;
  bleeding: boolean;
  bleedTickAcc: number;
  downed: boolean;
  downedTimer: number;
  reviveProgress: number;
  dead: boolean;
  extracted: boolean;
  extractProgress: number;
  sprinting: boolean;
  flashlightOn: boolean;
  activeSlot: 1 | 2;
  fireCooldown: number;
  reloadTimer: number;
  speedBuffTimer: number;
  moveSpeedMult: number;
  noiseMult: number;
  bleedResistPct: number;
  hackSpeedMult: number;
  recoilMult: number;
  equipment: PlayerEquipment;
  backpackItems: ItemInstance[];
  safePouch: ItemInstance[];
  input: PlayerInputCmd;
  lastCalibrateCooldown: number;
  raidKills: number;
  raidSafesCracked: number;
  raidEndedSent: boolean;
}

interface SimEnemy {
  id: string;
  name: string;
  archetype: EnemyArchetype;
  x: number;
  z: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  patrolTargetX: number;
  patrolTargetZ: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  armorClass: number;
  armorDurability: number;
  maxArmor: number;
  weaponId: string;
  fireCooldown: number;
  burstLeft: number;
  stunTimer: number;
  alertState: 'idle' | 'suspicious' | 'combat' | 'looting';
  alertX: number;
  alertZ: number;
  alertMemorySec: number;
  strafeSign: number;
  strafeTimer: number;
  flashlightOn: boolean;
}

interface RangeTarget {
  id: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  downTimer: number;
  lastDamage: number;
}

const DEFAULT_INPUT: PlayerInputCmd = {
  moveX: 0,
  moveZ: 0,
  aimAngle: 0,
  aimWorldX: 0,
  aimWorldZ: 0,
  sprinting: false,
  firing: false,
  reloadPressed: false,
  interactHeld: false,
  flashlightToggle: false,
  switchSlot: 0,
  useQuickSlot: -1,
  throwGrenade: false,
  calibratePulse: false,
};

function cloneEquipment(eq: PlayerEquipment): PlayerEquipment {
  return JSON.parse(JSON.stringify(eq));
}

function segmentIntersectsSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): { hit: boolean; t: number; ix: number; iz: number } {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-6) return { hit: false, t: 1, ix: bx, iz: bz };
  const qpX = cx - ax;
  const qpZ = cz - az;
  const t = (qpX * sZ - qpZ * sX) / denom;
  const u = (qpX * rZ - qpZ * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { hit: true, t, ix: ax + t * rX, iz: az + t * rZ };
  }
  return { hit: false, t: 1, ix: bx, iz: bz };
}

function closestPointOnSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return { x: ax, z: az };
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return { x: ax + t * abx, z: az + t * abz };
}

export class RaidSimulation {
  private tickCount = 0;
  private mode: 'hideout' | 'raid' = 'hideout';
  private districtId: DistrictId | null = null;
  private raidMap: GeneratedRaidMap | null = null;
  private timeLeftSec = 0;
  private alarmActive = false;
  private alarmTimerSec = 0;
  private alarmWaveSpawned = false;

  private players = new Map<string, SimPlayer>();
  private enemies: SimEnemy[] = [];
  private grenades: DroppedGrenadeState[] = [];
  private rangeTargets: RangeTarget[] = [
    { id: 'rt_1', x: 11.5, z: -5.5, hp: 100, maxHp: 100, downTimer: 0, lastDamage: 0 },
    { id: 'rt_2', x: 14.5, z: 0, hp: 140, maxHp: 140, downTimer: 0, lastDamage: 0 },
    { id: 'rt_3', x: 12.5, z: 5.5, hp: 100, maxHp: 100, downTimer: 0, lastDamage: 0 },
  ];

  private pendingEvents: ProjectileEvent[] = [];
  private pendingSounds: SoundWaveEvent[] = [];
  private feed: string[] = ['Добро пожаловать в Убежище Кордона. Проверь снаряжение или протестируй оружие в тире справа.'];
  private onSendToPlayer: (playerId: string, msg: ServerToClientMsg) => void;
  private onBroadcast: (msg: ServerToClientMsg) => void;
  private seq = 1;

  constructor(
    onSendToPlayer: (playerId: string, msg: ServerToClientMsg) => void,
    onBroadcast: (msg: ServerToClientMsg) => void
  ) {
    this.onSendToPlayer = onSendToPlayer;
    this.onBroadcast = onBroadcast;
  }

  public getMode() {
    return this.mode;
  }

  public getDistrictId() {
    return this.districtId;
  }

  public getRaidMap() {
    return this.raidMap;
  }

  public getPlayerCount() {
    return this.players.size;
  }

  private pushFeed(line: string) {
    this.feed.unshift(line);
    if (this.feed.length > 6) this.feed.length = 6;
  }

  public addOrUpdatePlayer(payload: PlayerSyncGearPayload): SimPlayer {
    const existing = this.players.get(payload.playerId);
    const idx = this.players.size;
    const spawn =
      this.mode === 'raid' && this.raidMap
        ? this.raidMap.playerSpawns[idx % this.raidMap.playerSpawns.length]
        : { x: -3 + idx * 2.2, z: 2.5 };

    const p: SimPlayer = existing || {
      id: payload.playerId,
      appearance: payload.appearance,
      x: spawn.x,
      z: spawn.z,
      vx: 0,
      vz: 0,
      aimAngle: 0,
      hp: payload.maxHp,
      maxHp: payload.maxHp,
      stamina: 100,
      bleeding: false,
      bleedTickAcc: 0,
      downed: false,
      downedTimer: 0,
      reviveProgress: 0,
      dead: false,
      extracted: false,
      extractProgress: 0,
      sprinting: false,
      flashlightOn: true,
      activeSlot: 1,
      fireCooldown: 0,
      reloadTimer: 0,
      speedBuffTimer: 0,
      moveSpeedMult: payload.moveSpeedMult,
      noiseMult: payload.noiseMult,
      bleedResistPct: payload.bleedResistPct,
      hackSpeedMult: payload.hackSpeedMult,
      recoilMult: payload.recoilMult,
      equipment: cloneEquipment(payload.equipment),
      backpackItems: JSON.parse(JSON.stringify(payload.backpackItems)),
      safePouch: JSON.parse(JSON.stringify(payload.safePouch)),
      input: { ...DEFAULT_INPUT },
      lastCalibrateCooldown: 0,
      raidKills: 0,
      raidSafesCracked: 0,
      raidEndedSent: false,
    };

    if (existing && this.mode === 'hideout') {
      p.appearance = payload.appearance;
      p.maxHp = payload.maxHp;
      p.hp = payload.maxHp;
      p.moveSpeedMult = payload.moveSpeedMult;
      p.noiseMult = payload.noiseMult;
      p.bleedResistPct = payload.bleedResistPct;
      p.hackSpeedMult = payload.hackSpeedMult;
      p.recoilMult = payload.recoilMult;
      p.equipment = cloneEquipment(payload.equipment);
      p.backpackItems = JSON.parse(JSON.stringify(payload.backpackItems));
      p.safePouch = JSON.parse(JSON.stringify(payload.safePouch));
      if (!p.equipment.primary1 && p.equipment.primary2) p.activeSlot = 2;
      else p.activeSlot = 1;
    }

    this.players.set(p.id, p);
    return p;
  }

  public removePlayer(playerId: string) {
    this.players.delete(playerId);
    if (this.raidMap) {
      for (const c of this.raidMap.containers) {
        if (c.hackingByPlayerId === playerId) c.hackingByPlayerId = null;
      }
    }
  }

  public handleClientMessage(playerId: string, msg: ClientToServerMsg) {
    if (msg.type === 'hello' || msg.type === 'sync_gear') {
      this.addOrUpdatePlayer(msg.payload);
      return;
    }
    const p = this.players.get(playerId);
    if (!p) return;

    if (msg.type === 'input') {
      if (msg.input.flashlightToggle) {
        p.flashlightOn = !p.flashlightOn;
      }
      if (msg.input.switchSlot === 1 && p.equipment.primary1) p.activeSlot = 1;
      if (msg.input.switchSlot === 2 && p.equipment.primary2) p.activeSlot = 2;
      if (msg.input.reloadPressed) {
        this.tryStartReload(p);
      }
      if (msg.input.useQuickSlot >= 0 && msg.input.useQuickSlot <= 2) {
        this.tryUseQuickSlot(p, msg.input.useQuickSlot as 0 | 1 | 2);
      }
      if (msg.input.throwGrenade) {
        this.tryThrowGrenade(p);
      }
      if (msg.input.calibratePulse) {
        this.trySafeCalibratePulse(p);
      }
      p.input = {
        ...msg.input,
        flashlightToggle: false,
        reloadPressed: false,
        switchSlot: 0,
        useQuickSlot: -1,
        throwGrenade: false,
        calibratePulse: false,
      };
    } else if (msg.type === 'start_raid') {
      this.startRaid(msg.districtId, msg.seed);
    } else if (msg.type === 'return_hideout') {
      this.enterHideout();
    } else if (msg.type === 'take_container_item') {
      this.tryTakeContainerItem(p, msg.containerId, msg.itemUid, Boolean(msg.toPouch));
    } else if (msg.type === 'drop_item') {
      this.spawnDroppedLootNearPlayer(p, msg.item);
    } else if (msg.type === 'ping') {
      this.onSendToPlayer(playerId, { type: 'pong', clientTs: msg.clientTs });
    }
  }

  public startRaid(districtId: DistrictId, explicitSeed?: number) {
    const map = generateRaidMap(districtId, explicitSeed);
    this.mode = 'raid';
    this.districtId = districtId;
    this.raidMap = map;
    this.timeLeftSec = DISTRICTS[districtId].durationSec;
    this.alarmActive = false;
    this.alarmTimerSec = 0;
    this.alarmWaveSpawned = false;
    this.grenades = [];
    this.enemies = [];

    let idx = 0;
    for (const p of this.players.values()) {
      const sp = map.playerSpawns[idx % map.playerSpawns.length];
      idx++;
      p.x = sp.x;
      p.z = sp.z;
      p.vx = 0;
      p.vz = 0;
      p.hp = p.maxHp;
      p.stamina = 100;
      p.bleeding = false;
      p.downed = false;
      p.dead = false;
      p.extracted = false;
      p.extractProgress = 0;
      p.reloadTimer = 0;
      p.raidKills = 0;
      p.raidSafesCracked = 0;
      p.raidEndedSent = false;
      if (!p.equipment.primary1 && p.equipment.primary2) p.activeSlot = 2;
      else p.activeSlot = 1;
    }

    const rng = new SeededRng(map.seed ^ 0x55aa1234);
    for (const es of map.enemySpawns) {
      this.enemies.push(this.createEnemy(es.archetype, es.x, es.z, rng));
    }

    this.pushFeed(`Высадка в район «${DISTRICTS[districtId].name}». Находи сейфы и выходи к точке эвакуации!`);
    this.onBroadcast({ type: 'raid_started', districtId, raidMap: map });
  }

  public enterHideout() {
    this.mode = 'hideout';
    this.districtId = null;
    this.raidMap = null;
    this.enemies = [];
    this.grenades = [];
    this.alarmActive = false;
    let idx = 0;
    for (const p of this.players.values()) {
      p.x = -3.5 + idx * 2.4;
      p.z = 2.0;
      p.vx = 0;
      p.vz = 0;
      p.hp = p.maxHp;
      p.stamina = 100;
      p.bleeding = false;
      p.downed = false;
      p.dead = false;
      p.extracted = false;
      p.extractProgress = 0;
      idx++;
    }
    this.pushFeed('Группа вернулась в Убежище.');
    this.onBroadcast({ type: 'hideout_entered' });
  }

  private createEnemy(archetype: EnemyArchetype, x: number, z: number, rng: SeededRng): SimEnemy {
    const configs: Record<
      EnemyArchetype,
      { name: string; hp: number; armorClass: number; armorDur: number; weap: string; light: boolean }
    > = {
      scav: { name: 'Мародёр Доков', hp: 85, armorClass: 1, armorDur: 20, weap: rng.chance(0.45) ? 'mp133_tactical' : 'pm_makarov', light: false },
      patrol: { name: 'Патрульный Кордона', hp: 105, armorClass: 2, armorDur: 45, weap: rng.chance(0.5) ? 'pp19_vityaz' : 'aks74u', light: true },
      sniper: { name: 'Стрелок Наблюдения', hp: 90, armorClass: 3, armorDur: 40, weap: 'svds_phantom', light: false },
      enforcer: { name: 'Штурмовик ОБР', hp: 135, armorClass: 4, armorDur: 90, weap: 'ak105_zenit', light: true },
      rival_raider: { name: 'Чёрный Рейдер (Конкурент)', hp: 125, armorClass: 4, armorDur: 75, weap: 'mp7_cordon', light: true },
      warden_boss: { name: 'Комендант «Кварца» [БОСС]', hp: 320, armorClass: 6, armorDur: 160, weap: 'pkp_pecheneg', light: true },
    };
    const cfg = configs[archetype];
    return {
      id: `enm_${this.seq++}`,
      name: cfg.name,
      archetype,
      x,
      z,
      vx: 0,
      vz: 0,
      homeX: x,
      homeZ: z,
      patrolTargetX: x + rng.range(-12, 12),
      patrolTargetZ: z + rng.range(-12, 12),
      aimAngle: rng.range(0, Math.PI * 2),
      hp: cfg.hp,
      maxHp: cfg.hp,
      armorClass: cfg.armorClass,
      armorDurability: cfg.armorDur,
      maxArmor: cfg.armorDur,
      weaponId: cfg.weap,
      fireCooldown: rng.range(0.4, 1.2),
      burstLeft: 0,
      stunTimer: 0,
      alertState: archetype === 'rival_raider' ? 'looting' : 'idle',
      alertX: x,
      alertZ: z,
      alertMemorySec: 0,
      strafeSign: rng.chance(0.5) ? 1 : -1,
      strafeTimer: rng.range(1.2, 2.8),
      flashlightOn: cfg.light,
    };
  }

  private getActiveWeaponInst(p: SimPlayer): ItemInstance | null {
    return p.activeSlot === 2 ? p.equipment.primary2 : p.equipment.primary1;
  }

  private countReserveAmmo(p: SimPlayer, caliber: Caliber): number {
    if (this.mode === 'hideout') return 999;
    const ammoItemId = CALIBER_AMMO_ITEM[caliber];
    let total = 0;
    for (const it of p.backpackItems) {
      if (it.itemId === ammoItemId) total += it.count;
    }
    for (const it of p.safePouch) {
      if (it.itemId === ammoItemId) total += it.count;
    }
    return total;
  }

  private consumeReserveAmmo(p: SimPlayer, caliber: Caliber, needed: number): number {
    if (this.mode === 'hideout') return needed;
    const ammoItemId = CALIBER_AMMO_ITEM[caliber];
    let taken = 0;
    for (const list of [p.backpackItems, p.safePouch]) {
      for (let i = list.length - 1; i >= 0 && taken < needed; i--) {
        if (list[i].itemId !== ammoItemId) continue;
        const t = Math.min(list[i].count, needed - taken);
        list[i].count -= t;
        taken += t;
        if (list[i].count <= 0) list.splice(i, 1);
      }
    }
    return taken;
  }

  private tryStartReload(p: SimPlayer) {
    if (p.dead || p.downed || p.extracted || p.reloadTimer > 0) return;
    const wInst = this.getActiveWeaponInst(p);
    const wStats = getEffectiveWeaponStats(wInst);
    if (!wInst || !wStats) return;
    const cur = wInst.ammoInMag ?? 0;
    if (cur >= wStats.magSize) return;
    if (this.countReserveAmmo(p, wStats.caliber) <= 0) return;
    p.reloadTimer = wStats.reloadSec;
  }

  private finishReload(p: SimPlayer) {
    const wInst = this.getActiveWeaponInst(p);
    const wStats = getEffectiveWeaponStats(wInst);
    if (!wInst || !wStats) return;
    const cur = wInst.ammoInMag ?? 0;
    const need = wStats.magSize - cur;
    if (need <= 0) return;
    const loaded = this.consumeReserveAmmo(p, wStats.caliber, need);
    wInst.ammoInMag = cur + loaded;
  }

  private tryUseQuickSlot(p: SimPlayer, idx: 0 | 1 | 2) {
    if (p.dead || p.downed || p.extracted) return;
    const inst = p.equipment.quick[idx];
    if (!inst) return;
    const def = ITEMS[inst.itemId];
    if (def?.med) {
      if (p.hp >= p.maxHp && !p.bleeding && def.med.speedBuffSec <= 0) return;
      p.hp = Math.min(p.maxHp, p.hp + def.med.healHp);
      if (def.med.stopsBleed) p.bleeding = false;
      p.stamina = Math.min(100, p.stamina + def.med.staminaRestore);
      if (def.med.speedBuffSec > 0) p.speedBuffTimer = Math.max(p.speedBuffTimer, def.med.speedBuffSec);
      inst.count -= 1;
      if (inst.count <= 0) p.equipment.quick[idx] = null;
      this.pushFeed(`${p.appearance.callsign} применил «${def.shortName}».`);
    }
  }

  private tryThrowGrenade(p: SimPlayer) {
    if (p.dead || p.downed || p.extracted) return;
    // Look in quick slots first, then backpack
    let foundId: string | null = null;
    for (let i = 0; i < 3; i++) {
      const q = p.equipment.quick[i];
      if (q && ITEMS[q.itemId]?.grenade) {
        foundId = q.itemId;
        q.count -= 1;
        if (q.count <= 0) p.equipment.quick[i] = null;
        break;
      }
    }
    if (!foundId) {
      for (let i = 0; i < p.backpackItems.length; i++) {
        const b = p.backpackItems[i];
        if (ITEMS[b.itemId]?.grenade) {
          foundId = b.itemId;
          b.count -= 1;
          if (b.count <= 0) p.backpackItems.splice(i, 1);
          break;
        }
      }
    }
    if (!foundId) return;
    const gDef = ITEMS[foundId].grenade!;
    const dist = Math.min(14, Math.hypot(p.input.aimWorldX - p.x, p.input.aimWorldZ - p.z) || 9);
    const tx = p.x + Math.cos(p.aimAngle) * dist;
    const tz = p.z + Math.sin(p.aimAngle) * dist;
    this.grenades.push({
      id: `grn_${this.seq++}`,
      itemId: foundId,
      x: tx,
      z: tz,
      timer: gDef.fuseSec,
      exploded: false,
    });
    this.pushFeed(`${p.appearance.callsign} метнул ${ITEMS[foundId].shortName}!`);
  }

  private trySafeCalibratePulse(p: SimPlayer) {
    if (this.mode !== 'raid' || !this.raidMap || p.lastCalibrateCooldown > 0) return;
    const cont = this.raidMap.containers.find((c) => c.hackingByPlayerId === p.id && c.locked);
    if (!cont) return;
    p.lastCalibrateCooldown = 0.7;
    const norm = cont.hackProgress / 100;
    const diff = Math.abs(norm - cont.sweetSpotCenter);
    if (diff <= 0.12) {
      cont.hackProgress = Math.min(100, cont.hackProgress + 24);
      cont.sweetSpotCenter = Number((0.28 + Math.random() * 0.46).toFixed(2));
      this.pushFeed(`Точная калибровка декодера (+24% без шума)!`);
    } else {
      // Missed calibration -> sparks & noise, chance to trip alarm on armed vaults!
      this.emitSound(cont.x, cont.z, 30, 'drill');
      if (cont.alarmArmed && !this.alarmActive) {
        const suppress = p.equipment.tool ? ITEMS[p.equipment.tool.itemId]?.tool?.alarmSuppressPct || 0 : 0;
        if (Math.random() * 100 > suppress) {
          this.triggerVaultAlarm(cont.x, cont.z, cont.label);
        }
      }
    }
  }

  private triggerVaultAlarm(x: number, z: number, label: string) {
    if (this.alarmActive || !this.raidMap) return;
    this.alarmActive = true;
    this.alarmTimerSec = 45;
    this.emitSound(x, z, 65, 'alarm');
    this.pushFeed(`ТРЕВОГА ХРАНИЛИЩА («${label}»)! К объекту выдвинулась штурмовая группа ОБР!`);

    if (!this.alarmWaveSpawned) {
      this.alarmWaveSpawned = true;
      const rng = new SeededRng(Date.now());
      const half = this.raidMap.size / 2 - 7;
      const sx = x > 0 ? half : -half;
      const sz = z > 0 ? -half : half;
      for (let i = 0; i < 2; i++) {
        const enf = this.createEnemy('enforcer', sx + i * 2.2, sz + i * 1.5, rng);
        enf.alertState = 'combat';
        enf.alertX = x;
        enf.alertZ = z;
        enf.alertMemorySec = 40;
        this.enemies.push(enf);
      }
    }
  }

  private emitSound(x: number, z: number, radius: number, kind: SoundWaveEvent['kind']) {
    this.pendingSounds.push({ id: `snd_${this.seq++}`, x, z, radius, kind });
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (Math.hypot(e.x - x, e.z - z) <= radius) {
        if (e.alertState !== 'combat') e.alertState = 'suspicious';
        e.alertX = x;
        e.alertZ = z;
        e.alertMemorySec = Math.max(e.alertMemorySec, 12);
      }
    }
  }

  public step(dt: number) {
    this.tickCount++;
    const clampedDt = Math.min(0.06, dt);

    if (this.mode === 'hideout') {
      this.stepHideout(clampedDt);
    } else {
      this.stepRaid(clampedDt);
    }

    const snap = this.buildSnapshot();
    this.onBroadcast({ type: 'snapshot', snapshot: snap });
    this.pendingEvents = [];
    this.pendingSounds = [];
  }

  private stepHideout(dt: number) {
    for (const rt of this.rangeTargets) {
      if (rt.downTimer > 0) {
        rt.downTimer -= dt;
        if (rt.downTimer <= 0) {
          rt.hp = rt.maxHp;
          rt.downTimer = 0;
        }
      }
    }

    for (const p of this.players.values()) {
      this.updatePlayerMovementAndWeapons(p, dt, true);
      // Clamp inside Hideout Bunker (X: -14..16, Z: -10..10, shooting line barrier at X = 6.2)
      p.x = Math.max(-13.2, Math.min(5.8, p.x));
      p.z = Math.max(-9.2, Math.min(9.2, p.z));
    }
  }

  private stepRaid(dt: number) {
    if (!this.raidMap) return;

    this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
    if (this.alarmTimerSec > 0) {
      this.alarmTimerSec = Math.max(0, this.alarmTimerSec - dt);
      if (this.alarmTimerSec <= 0) this.alarmActive = false;
    }

    // Raid timeout check
    if (this.timeLeftSec <= 0) {
      for (const p of this.players.values()) {
        if (!p.dead && !p.extracted && !p.raidEndedSent) {
          p.dead = true;
          this.sendRaidEnded(p, 'mia_timeout');
        }
      }
    }

    // Grenades
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.timer -= dt;
      if (g.timer <= 0 && !g.exploded) {
        g.exploded = true;
        const gDef = ITEMS[g.itemId]?.grenade;
        if (gDef) {
          this.emitSound(g.x, g.z, 45, 'explosion');
          for (const e of this.enemies) {
            const d = Math.hypot(e.x - g.x, e.z - g.z);
            if (d <= gDef.blastRadius) {
              const falloff = 1 - d / gDef.blastRadius;
              e.hp -= Math.round(gDef.damage * (0.4 + 0.6 * falloff));
              if (gDef.stunSec > 0) e.stunTimer = Math.max(e.stunTimer, gDef.stunSec);
              if (e.hp <= 0) this.onEnemyKilled(e, null);
            }
          }
          for (const p of this.players.values()) {
            if (p.dead || p.extracted) continue;
            const d = Math.hypot(p.x - g.x, p.z - g.z);
            if (d <= gDef.blastRadius && gDef.damage > 30) {
              this.applyDamageToPlayer(p, Math.round(gDef.damage * 0.45 * (1 - d / gDef.blastRadius)), 30);
            }
          }
        }
        this.grenades.splice(i, 1);
      }
    }

    const livingPlayers = Array.from(this.players.values()).filter((p) => !p.dead && !p.extracted);

    for (const p of this.players.values()) {
      if (p.dead || p.extracted) continue;

      if (p.downed) {
        p.downedTimer -= dt;
        if (p.downedTimer <= 0 || livingPlayers.every((lp) => lp.downed)) {
          p.downed = false;
          p.dead = true;
          this.pushFeed(`${p.appearance.callsign} погиб в рейде.`);
          this.sendRaidEnded(p, 'kia');
        }
        continue;
      }

      if (p.bleeding) {
        p.bleedTickAcc += dt;
        if (p.bleedTickAcc >= 1.2) {
          p.bleedTickAcc = 0;
          this.applyDamageToPlayer(p, 2.2, 99, true);
        }
      }

      this.updatePlayerMovementAndWeapons(p, dt, false);
      this.resolveRaidCollisions(p, 0.46);
      this.handlePlayerInteractions(p, dt);
      this.handleExtractionCheck(p, dt);
    }

    // Reset container hacking if player walked away or released E
    for (const c of this.raidMap.containers) {
      if (c.hackingByPlayerId) {
        const hacker = this.players.get(c.hackingByPlayerId);
        if (!hacker || hacker.dead || hacker.downed || !hacker.input.interactHeld || Math.hypot(hacker.x - c.x, hacker.z - c.z) > 2.9) {
          c.hackingByPlayerId = null;
        }
      }
    }

    // Step AI Enemies
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      this.stepEnemyAI(e, dt);
    }
  }

  private updatePlayerMovementAndWeapons(p: SimPlayer, dt: number, inHideout: boolean) {
    p.aimAngle = p.input.aimAngle;
    if (p.lastCalibrateCooldown > 0) p.lastCalibrateCooldown = Math.max(0, p.lastCalibrateCooldown - dt);
    if (p.speedBuffTimer > 0) p.speedBuffTimer = Math.max(0, p.speedBuffTimer - dt);

    let mx = p.input.moveX;
    let mz = p.input.moveZ;
    const len = Math.hypot(mx, mz);
    if (len > 1e-3) {
      mx /= len;
      mz /= len;
    }

    const wantsSprint = p.input.sprinting && len > 0.1 && p.stamina > 6 && p.reloadTimer <= 0 && !p.input.firing;
    p.sprinting = wantsSprint;
    if (wantsSprint && !inHideout) {
      p.stamina = Math.max(0, p.stamina - 21 * dt);
      if (this.tickCount % 12 === 0) {
        this.emitSound(p.x, p.z, 17 * p.noiseMult, 'footstep');
      }
    } else {
      p.stamina = Math.min(100, p.stamina + 18 * dt);
    }

    const stimBoost = p.speedBuffTimer > 0 ? 1.18 : 1.0;
    const baseSpeed = 4.9 * p.moveSpeedMult * stimBoost * (wantsSprint ? 1.44 : 1.0);
    p.vx = mx * baseSpeed;
    p.vz = mz * baseSpeed;
    p.x += p.vx * dt;
    p.z += p.vz * dt;

    if (p.reloadTimer > 0) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        p.reloadTimer = 0;
        this.finishReload(p);
      }
    }

    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.input.firing && p.fireCooldown <= 0 && p.reloadTimer <= 0) {
      this.firePlayerWeapon(p, inHideout);
    }
  }

  private firePlayerWeapon(p: SimPlayer, inHideout: boolean) {
    const wInst = this.getActiveWeaponInst(p);
    const wStats = getEffectiveWeaponStats(wInst);
    if (!wInst || !wStats) return;

    if (!inHideout) {
      const cur = wInst.ammoInMag ?? 0;
      if (cur <= 0) {
        this.tryStartReload(p);
        return;
      }
      wInst.ammoInMag = cur - 1;
    }

    p.fireCooldown = 60 / wStats.rpm;
    if (!wStats.auto) {
      p.input.firing = false;
    }

    const movePenalty = Math.hypot(p.vx, p.vz) > 1.5 ? 1.35 : 1.0;
    const spreadRad = ((wStats.spreadDeg * movePenalty * p.recoilMult) * Math.PI) / 180;
    const muzzleX = p.x + Math.cos(p.aimAngle) * 0.65;
    const muzzleZ = p.z + Math.sin(p.aimAngle) * 0.65;

    if (!inHideout) {
      this.emitSound(muzzleX, muzzleZ, wStats.noiseRadius, 'gunshot');
    }

    for (let pel = 0; pel < wStats.pelletCount; pel++) {
      const angle = p.aimAngle + (Math.random() - 0.5) * spreadRad;
      const maxEndX = muzzleX + Math.cos(angle) * wStats.range;
      const maxEndZ = muzzleZ + Math.sin(angle) * wStats.range;
      this.castBullet(p.id, true, muzzleX, muzzleZ, maxEndX, maxEndZ, wStats.damage, wStats.armorPen, wStats.caliber, wStats.suppressed);
    }
  }

  private castBullet(
    ownerId: string,
    fromPlayer: boolean,
    sx: number,
    sz: number,
    ex: number,
    ez: number,
    damage: number,
    armorPen: number,
    caliber: Caliber,
    suppressed: boolean
  ) {
    let bestT = 1.0;
    let hitX = ex;
    let hitZ = ez;
    let hitKind: ProjectileEvent['hitKind'] = 'none';
    let hitDamage = 0;

    // 1. Check Hideout Range Targets
    if (this.mode === 'hideout') {
      for (const rt of this.rangeTargets) {
        if (rt.downTimer > 0) continue;
        const cp = closestPointOnSegment(rt.x, rt.z, sx, sz, ex, ez);
        const d = Math.hypot(cp.x - rt.x, cp.z - rt.z);
        const t = Math.hypot(cp.x - sx, cp.z - sz) / (Math.hypot(ex - sx, ez - sz) || 1);
        if (d <= 0.62 && t < bestT) {
          bestT = t;
          hitX = cp.x;
          hitZ = cp.z;
          hitKind = 'target';
        }
      }
      if (hitKind === 'target') {
        for (const rt of this.rangeTargets) {
          if (Math.hypot(rt.x - hitX, rt.z - hitZ) <= 0.7 && rt.downTimer <= 0) {
            rt.lastDamage = damage;
            rt.hp -= damage;
            hitDamage = damage;
            if (rt.hp <= 0) {
              rt.hp = 0;
              rt.downTimer = 2.4;
            }
            break;
          }
        }
      }
      this.pendingEvents.push({
        id: `prj_${this.seq++}`,
        ownerId,
        fromX: sx,
        fromZ: sz,
        toX: hitX,
        toZ: hitZ,
        caliber,
        suppressed,
        hitKind,
        damageDealt: hitDamage || undefined,
      });
      return;
    }

    // 2. Check Raid Walls & Closed Doors & Shipping Containers
    if (this.raidMap) {
      for (const w of this.raidMap.walls) {
        if (!w.blocksBullets) continue;
        const res = segmentIntersectsSegment(sx, sz, ex, ez, w.x1, w.z1, w.x2, w.z2);
        if (res.hit && res.t < bestT) {
          bestT = res.t;
          hitX = res.ix;
          hitZ = res.iz;
          hitKind = 'wall';
        }
      }
      for (const d of this.raidMap.doors) {
        if (d.open) continue;
        const dx1 = d.horizontal ? d.x - d.width / 2 : d.x;
        const dz1 = d.horizontal ? d.z : d.z - d.width / 2;
        const dx2 = d.horizontal ? d.x + d.width / 2 : d.x;
        const dz2 = d.horizontal ? d.z : d.z + d.width / 2;
        const res = segmentIntersectsSegment(sx, sz, ex, ez, dx1, dz1, dx2, dz2);
        if (res.hit && res.t < bestT) {
          bestT = res.t;
          hitX = res.ix;
          hitZ = res.iz;
          hitKind = 'wall';
        }
      }
      for (const pr of this.raidMap.props) {
        if (!pr.collides || pr.kind === 'street_lamp' || pr.kind === 'pine_tree') continue;
        const rad = Math.min(pr.w, pr.d) * 0.48;
        const cp = closestPointOnSegment(pr.x, pr.z, sx, sz, ex, ez);
        const dist = Math.hypot(cp.x - pr.x, cp.z - pr.z);
        const t = Math.hypot(cp.x - sx, cp.z - sz) / (Math.hypot(ex - sx, ez - sz) || 1);
        if (dist <= rad && t < bestT) {
          bestT = t;
          hitX = cp.x;
          hitZ = cp.z;
          hitKind = 'wall';
        }
      }
    }

    // 3. Check Enemies (can be hit by players OR by rival_raider / crossfire!)
    let hitEnemy: SimEnemy | null = null;
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.id === ownerId) continue;
      if (!fromPlayer) {
        // Only rival_raider shoots other factions
        const shooter = this.enemies.find((s) => s.id === ownerId);
        if (!shooter || (shooter.archetype !== 'rival_raider' && e.archetype !== 'rival_raider')) continue;
      }
      const cp = closestPointOnSegment(e.x, e.z, sx, sz, ex, ez);
      const dist = Math.hypot(cp.x - e.x, cp.z - e.z);
      const t = Math.hypot(cp.x - sx, cp.z - sz) / (Math.hypot(ex - sx, ez - sz) || 1);
      if (dist <= 0.56 && t < bestT) {
        bestT = t;
        hitX = cp.x;
        hitZ = cp.z;
        hitEnemy = e;
      }
    }

    // 4. Check Players (hit by enemies)
    let hitPlayer: SimPlayer | null = null;
    if (!fromPlayer) {
      for (const p of this.players.values()) {
        if (p.dead || p.extracted || p.downed) continue;
        const cp = closestPointOnSegment(p.x, p.z, sx, sz, ex, ez);
        const dist = Math.hypot(cp.x - p.x, cp.z - p.z);
        const t = Math.hypot(cp.x - sx, cp.z - sz) / (Math.hypot(ex - sx, ez - sz) || 1);
        if (dist <= 0.52 && t < bestT) {
          bestT = t;
          hitX = cp.x;
          hitZ = cp.z;
          hitPlayer = p;
          hitEnemy = null;
        }
      }
    }

    if (hitEnemy) {
      const armorThreshold = hitEnemy.armorClass * 9;
      let finalDmg = damage;
      if (hitEnemy.armorDurability > 0 && armorPen < armorThreshold) {
        const penRatio = Math.max(0.28, armorPen / armorThreshold);
        finalDmg = Math.max(5, Math.round(damage * penRatio));
        hitEnemy.armorDurability = Math.max(0, hitEnemy.armorDurability - Math.round(damage * 0.42));
        hitKind = 'armor';
      } else {
        if (hitEnemy.armorDurability > 0) {
          hitEnemy.armorDurability = Math.max(0, hitEnemy.armorDurability - Math.round(damage * 0.25));
        }
        hitKind = 'flesh';
      }
      hitEnemy.hp -= finalDmg;
      hitDamage = finalDmg;
      hitEnemy.alertState = 'combat';
      hitEnemy.alertX = sx;
      hitEnemy.alertZ = sz;
      hitEnemy.alertMemorySec = 18;
      if (hitEnemy.hp <= 0) {
        const killerPlayer = fromPlayer ? this.players.get(ownerId) || null : null;
        this.onEnemyKilled(hitEnemy, killerPlayer);
      }
    } else if (hitPlayer) {
      const res = this.applyDamageToPlayer(hitPlayer, damage, armorPen);
      hitKind = res.absorbedByArmor ? 'armor' : 'flesh';
      hitDamage = res.dealt;
    }

    this.pendingEvents.push({
      id: `prj_${this.seq++}`,
      ownerId,
      fromX: sx,
      fromZ: sz,
      toX: hitX,
      toZ: hitZ,
      caliber,
      suppressed,
      hitKind,
      damageDealt: hitDamage || undefined,
    });
  }

  private applyDamageToPlayer(
    p: SimPlayer,
    rawDamage: number,
    armorPen: number,
    ignoreArmor = false
  ): { dealt: number; absorbedByArmor: boolean } {
    let absorbedByArmor = false;
    let finalDmg = rawDamage;

    const armorInst = p.equipment.armor;
    const armorDef = armorInst ? ITEMS[armorInst.itemId]?.gear : undefined;
    if (!ignoreArmor && armorInst && armorDef?.armorClass && (armorInst.durability ?? 0) > 0) {
      const armorVal = armorDef.armorClass * 9.5;
      if (armorPen < armorVal) {
        const ratio = Math.max(0.25, armorPen / armorVal);
        finalDmg = Math.max(3, Math.round(rawDamage * ratio));
        absorbedByArmor = true;
      }
      armorInst.durability = Math.max(0, (armorInst.durability ?? 0) - Math.round(rawDamage * 0.35));
    }

    p.hp = Math.max(0, p.hp - finalDmg);
    if (!ignoreArmor && !absorbedByArmor && Math.random() * 100 > p.bleedResistPct + 45) {
      p.bleeding = true;
    }

    if (p.hp <= 0 && !p.downed && !p.dead) {
      const otherAlive = Array.from(this.players.values()).some(
        (other) => other.id !== p.id && !other.dead && !other.extracted && !other.downed
      );
      if (otherAlive) {
        p.downed = true;
        p.downedTimer = 35;
        p.reviveProgress = 0;
        this.pushFeed(`${p.appearance.callsign} тяжело ранен! Напарник может поднять его [E]!`);
      } else {
        p.dead = true;
        this.pushFeed(`${p.appearance.callsign} пал в бою.`);
        this.sendRaidEnded(p, 'kia');
      }
    }

    return { dealt: Math.round(finalDmg), absorbedByArmor };
  }

  private onEnemyKilled(e: SimEnemy, killer: SimPlayer | null) {
    e.hp = 0;
    if (killer) {
      killer.raidKills += 1;
      this.pushFeed(`${killer.appearance.callsign} ликвидировал: ${e.name}.`);
    }
    // Spawn lootable corpse container on raid map!
    if (this.raidMap) {
      const rng = new SeededRng((this.tickCount * 7919) ^ e.id.length);
      const dropItems: ItemInstance[] = [];
      const wDef = ITEMS[e.weaponId]?.weapon;
      if (wDef) {
        dropItems.push(makeItem(CALIBER_AMMO_ITEM[wDef.caliber], rng.int(16, 36)));
      }
      if (e.archetype === 'warden_boss') {
        dropItems.push(makeItem('pkp_pecheneg', 1), makeItem('loot_quartz_core', 1), makeItem('med_adrenaline', 2));
      } else if (e.archetype === 'rival_raider') {
        dropItems.push(makeItem(e.weaponId, 1), makeItem('loot_crypto_ledger', 1), makeItem('med_ifak', 1));
      } else if (e.archetype === 'enforcer') {
        if (rng.chance(0.55)) dropItems.push(makeItem(e.weaponId, 1));
        dropItems.push(makeItem('med_ifak', 1), makeItem('loot_cash_bundle', 1));
      } else {
        if (rng.chance(0.32)) dropItems.push(makeItem(e.weaponId, 1));
        dropItems.push(makeItem(rng.pick(['med_bandage', 'med_ai2', 'mat_scrap', 'mat_wires', 'loot_cash_bundle']), 1));
      }

      this.raidMap.containers.push({
        id: `corpse_${this.seq++}`,
        kind: 'corpse',
        label: `Снаряжение: ${e.name}`,
        x: e.x,
        z: e.z,
        rotY: e.aimAngle,
        safeTier: 0,
        locked: false,
        alarmArmed: false,
        searched: false,
        hackProgress: 100,
        hackingByPlayerId: null,
        sweetSpotCenter: 0.5,
        items: dropItems,
      });
    }
  }

  private handlePlayerInteractions(p: SimPlayer, dt: number) {
    if (!this.raidMap || !p.input.interactHeld) return;

    // 1. Priority: Revive downed teammate!
    for (const mate of this.players.values()) {
      if (mate.id === p.id || !mate.downed || mate.dead) continue;
      if (Math.hypot(mate.x - p.x, mate.z - p.z) <= 2.5) {
        mate.reviveProgress = Math.min(100, mate.reviveProgress + 30 * dt);
        if (mate.reviveProgress >= 100) {
          mate.downed = false;
          mate.hp = Math.round(mate.maxHp * 0.4);
          mate.bleeding = false;
          mate.reviveProgress = 0;
          this.pushFeed(`${p.appearance.callsign} поднял на ноги ${mate.appearance.callsign}!`);
        }
        return;
      }
    }

    // 2. Doors within 2.5m
    for (const d of this.raidMap.doors) {
      if (Math.hypot(d.x - p.x, d.z - p.z) <= 2.4) {
        if (d.lockedTier > 0) {
          const toolTier = p.equipment.tool ? ITEMS[p.equipment.tool.itemId]?.tool?.hackTier || 0 : 0;
          if (toolTier < d.lockedTier) {
            p.input.interactHeld = false;
            this.pushFeed(`Запертая гермодверь! Требуется устройство взлома Ур.${d.lockedTier}+.`);
            return;
          }
          d.lockedTier = 0;
          d.open = true;
          p.input.interactHeld = false;
          this.pushFeed(`${p.appearance.callsign} вскрыл замок двери.`);
          return;
        } else {
          d.open = !d.open;
          p.input.interactHeld = false;
          return;
        }
      }
    }

    // 3. Containers & Safes within 2.6m
    let nearest: LootContainerEntity | null = null;
    let nearestDist = 2.7;
    for (const c of this.raidMap.containers) {
      const dist = Math.hypot(c.x - p.x, c.z - p.z);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = c;
      }
    }
    if (!nearest) return;

    if (nearest.locked) {
      const toolInst = p.equipment.tool;
      const toolStats = toolInst ? ITEMS[toolInst.itemId]?.tool : undefined;
      const playerTier = toolStats ? toolStats.hackTier : 0;
      if (playerTier < nearest.safeTier) {
        p.input.interactHeld = false;
        this.pushFeed(`«${nearest.label}»: нужен прибор взлома Т${nearest.safeTier}+ (изучи в Лаборатории на базе)!`);
        return;
      }
      nearest.hackingByPlayerId = p.id;
      const baseSeconds = 3.5 + nearest.safeTier * 2.4;
      nearest.hackProgress = Math.min(100, nearest.hackProgress + (100 / baseSeconds) * p.hackSpeedMult * dt);
      if (this.tickCount % 20 === 0) {
        this.emitSound(nearest.x, nearest.z, 14 + nearest.safeTier * 4, 'drill');
      }
      if (nearest.hackProgress >= 100) {
        nearest.locked = false;
        nearest.hackingByPlayerId = null;
        nearest.searched = true;
        p.raidSafesCracked += 1;
        p.input.interactHeld = false;
        if (toolInst && toolInst.durability !== undefined) {
          toolInst.durability -= 1;
          if (toolInst.durability <= 0) p.equipment.tool = null;
        }
        this.pushFeed(`${p.appearance.callsign} вскрыл «${nearest.label}»!`);
        this.onSendToPlayer(p.id, {
          type: 'container_contents',
          containerId: nearest.id,
          label: nearest.label,
          items: nearest.items,
        });
      }
    } else {
      nearest.searched = true;
      p.input.interactHeld = false;
      this.onSendToPlayer(p.id, {
        type: 'container_contents',
        containerId: nearest.id,
        label: nearest.label,
        items: nearest.items,
      });
    }
  }

  private tryTakeContainerItem(p: SimPlayer, containerId: string, itemUid: string, toPouch: boolean) {
    if (!this.raidMap || p.dead || p.downed) return;
    const cont = this.raidMap.containers.find((c) => c.id === containerId);
    if (!cont || cont.locked || Math.hypot(cont.x - p.x, cont.z - p.z) > 4.2) return;
    const idx = cont.items.findIndex((it) => it.uid === itemUid);
    if (idx < 0) return;
    const item = cont.items[idx];

    if (toPouch) {
      if (addItemToList(p.safePouch, 6, { ...item })) {
        cont.items.splice(idx, 1);
        this.onSendToPlayer(p.id, { type: 'loot_granted', item, toPouch: true });
      }
    } else {
      if (addItemToList(p.backpackItems, 34, { ...item })) {
        cont.items.splice(idx, 1);
        this.onSendToPlayer(p.id, { type: 'loot_granted', item, toPouch: false });
      }
    }

    this.onSendToPlayer(p.id, {
      type: 'container_contents',
      containerId: cont.id,
      label: cont.label,
      items: cont.items,
    });
  }

  private spawnDroppedLootNearPlayer(p: SimPlayer, item: ItemInstance) {
    if (this.mode !== 'raid' || !this.raidMap) return;
    this.raidMap.containers.push({
      id: `drop_${this.seq++}`,
      kind: 'wooden_crate',
      label: `Сброшено: ${ITEMS[item.itemId]?.shortName || 'Сверток'}`,
      x: p.x + Math.cos(p.aimAngle) * 1.1,
      z: p.z + Math.sin(p.aimAngle) * 1.1,
      rotY: 0,
      safeTier: 0,
      locked: false,
      alarmArmed: false,
      searched: true,
      hackProgress: 100,
      hackingByPlayerId: null,
      sweetSpotCenter: 0.5,
      items: [item],
    });
  }

  private handleExtractionCheck(p: SimPlayer, dt: number) {
    if (!this.raidMap) return;
    let inZone = false;
    for (const ext of this.raidMap.extractions) {
      if (Math.hypot(p.x - ext.x, p.z - ext.z) <= ext.radius) {
        inZone = true;
        p.extractProgress = Math.min(1, p.extractProgress + dt / ext.holdSec);
        if (p.extractProgress >= 1 && !p.extracted) {
          p.extracted = true;
          this.pushFeed(`${p.appearance.callsign} успешно эвакуировался через «${ext.name}»!`);
          this.sendRaidEnded(p, 'extracted');
        }
        break;
      }
    }
    if (!inZone) {
      p.extractProgress = Math.max(0, p.extractProgress - dt * 0.5);
    }
  }

  private sendRaidEnded(p: SimPlayer, outcome: 'extracted' | 'kia' | 'mia_timeout') {
    if (p.raidEndedSent) return;
    p.raidEndedSent = true;

    let lootValue = 0;
    for (const it of [...p.backpackItems, ...p.safePouch]) {
      const def = ITEMS[it.itemId];
      if (def) lootValue += def.value * it.count;
    }
    const xpGained =
      outcome === 'extracted'
        ? 220 + p.raidKills * 85 + p.raidSafesCracked * 160 + Math.round(lootValue / 140)
        : 40 + p.raidKills * 45;

    this.onSendToPlayer(p.id, {
      type: 'raid_ended',
      playerId: p.id,
      outcome,
      kills: p.raidKills,
      safesCracked: p.raidSafesCracked,
      lootValue,
      xpGained,
      carriedEquipment: cloneEquipment(p.equipment),
      carriedBackpack: JSON.parse(JSON.stringify(p.backpackItems)),
      carriedPouch: JSON.parse(JSON.stringify(p.safePouch)),
    });
  }

  private hasLineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    if (!this.raidMap) return true;
    for (const w of this.raidMap.walls) {
      if (!w.blocksSight) continue;
      if (segmentIntersectsSegment(ax, az, bx, bz, w.x1, w.z1, w.x2, w.z2).hit) return false;
    }
    for (const d of this.raidMap.doors) {
      if (d.open) continue;
      const dx1 = d.horizontal ? d.x - d.width / 2 : d.x;
      const dz1 = d.horizontal ? d.z : d.z - d.width / 2;
      const dx2 = d.horizontal ? d.x + d.width / 2 : d.x;
      const dz2 = d.horizontal ? d.z : d.z + d.width / 2;
      if (segmentIntersectsSegment(ax, az, bx, bz, dx1, dz1, dx2, dz2).hit) return false;
    }
    for (const pr of this.raidMap.props) {
      if (!pr.blocksSight) continue;
      const cp = closestPointOnSegment(pr.x, pr.z, ax, az, bx, bz);
      if (Math.hypot(cp.x - pr.x, cp.z - pr.z) < Math.min(pr.w, pr.d) * 0.45) return false;
    }
    return true;
  }

  private stepEnemyAI(e: SimEnemy, dt: number) {
    if (e.stunTimer > 0) {
      e.stunTimer -= dt;
      e.vx = 0;
      e.vz = 0;
      return;
    }
    if (e.fireCooldown > 0) e.fireCooldown -= dt;
    if (e.alertMemorySec > 0) e.alertMemorySec -= dt;

    const sightRange = e.archetype === 'sniper' ? 44 : e.archetype === 'enforcer' ? 32 : 26;
    let targetX = 0;
    let targetZ = 0;
    let hasVisibleTarget = false;
    let bestDist = sightRange;

    // Look for nearest visible player (or rival enemy if rival_raider)
    for (const p of this.players.values()) {
      if (p.dead || p.extracted || p.downed) continue;
      const dist = Math.hypot(p.x - e.x, p.z - e.z);
      if (dist < bestDist && this.hasLineOfSight(e.x, e.z, p.x, p.z)) {
        bestDist = dist;
        targetX = p.x;
        targetZ = p.z;
        hasVisibleTarget = true;
      }
    }
    if (!hasVisibleTarget && e.archetype === 'rival_raider') {
      for (const other of this.enemies) {
        if (other.id === e.id || other.hp <= 0) continue;
        const dist = Math.hypot(other.x - e.x, other.z - e.z);
        if (dist < 22 && this.hasLineOfSight(e.x, e.z, other.x, other.z)) {
          bestDist = dist;
          targetX = other.x;
          targetZ = other.z;
          hasVisibleTarget = true;
        }
      }
    }

    if (hasVisibleTarget) {
      e.alertState = 'combat';
      e.alertX = targetX;
      e.alertZ = targetZ;
      e.alertMemorySec = 14;
      e.aimAngle = Math.atan2(targetZ - e.z, targetX - e.x);

      // Tactical strafing & preferred engagement distance
      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeSign *= -1;
        e.strafeTimer = 1.4 + Math.random() * 1.6;
      }
      const preferredDist = e.archetype === 'sniper' ? 24 : e.archetype === 'scav' ? 10 : 14;
      const forward = bestDist > preferredDist + 3 ? 1 : bestDist < preferredDist - 3 ? -0.6 : 0;
      const speed = e.archetype === 'enforcer' || e.archetype === 'rival_raider' ? 3.5 : 2.9;
      const perpAngle = e.aimAngle + (Math.PI / 2) * e.strafeSign;
      e.vx = Math.cos(e.aimAngle) * forward * speed + Math.cos(perpAngle) * speed * 0.55;
      e.vz = Math.sin(e.aimAngle) * forward * speed + Math.sin(perpAngle) * speed * 0.55;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      this.resolveRaidCollisions(e, 0.46);

      // Fire weapon!
      if (e.fireCooldown <= 0) {
        const wDef = ITEMS[e.weaponId]?.weapon;
        if (wDef) {
          const aiSpread = ((wDef.spreadDeg + 3.2) * Math.PI) / 180;
          const sx = e.x + Math.cos(e.aimAngle) * 0.6;
          const sz = e.z + Math.sin(e.aimAngle) * 0.6;
          for (let pel = 0; pel < wDef.pelletCount; pel++) {
            const ang = e.aimAngle + (Math.random() - 0.5) * aiSpread;
            this.castBullet(
              e.id,
              false,
              sx,
              sz,
              sx + Math.cos(ang) * wDef.range,
              sz + Math.sin(ang) * wDef.range,
              Math.round(wDef.damage * 0.68),
              wDef.armorPen,
              wDef.caliber,
              Boolean(wDef.suppressedDefault)
            );
          }
          e.fireCooldown = e.archetype === 'sniper' ? 2.1 : e.archetype === 'warden_boss' ? 0.16 : 0.42 + Math.random() * 0.45;
          this.emitSound(sx, sz, wDef.noiseRadius * 0.8, 'gunshot');
        }
      }
    } else if (e.alertMemorySec > 0) {
      // Advance toward last heard/seen contact
      const dx = e.alertX - e.x;
      const dz = e.alertZ - e.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.8) {
        const ang = Math.atan2(dz, dx);
        e.aimAngle = ang;
        e.vx = Math.cos(ang) * 2.8;
        e.vz = Math.sin(ang) * 2.8;
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        this.resolveRaidCollisions(e, 0.46);
      } else {
        e.alertMemorySec = 0;
      }
    } else {
      // Idle patrol
      e.alertState = e.archetype === 'rival_raider' ? 'looting' : 'idle';
      const dx = e.patrolTargetX - e.x;
      const dz = e.patrolTargetZ - e.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.5 || this.tickCount % 180 === 0) {
        const rad = e.archetype === 'rival_raider' ? 28 : 13;
        e.patrolTargetX = e.homeX + (Math.random() - 0.5) * rad * 2;
        e.patrolTargetZ = e.homeZ + (Math.random() - 0.5) * rad * 2;
      } else {
        const ang = Math.atan2(dz, dx);
        e.aimAngle = ang;
        e.vx = Math.cos(ang) * 1.65;
        e.vz = Math.sin(ang) * 1.65;
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        this.resolveRaidCollisions(e, 0.46);
      }
    }
  }

  private resolveRaidCollisions(ent: { x: number; z: number }, radius: number) {
    if (!this.raidMap) return;
    const half = this.raidMap.size / 2 - 2.6;
    ent.x = Math.max(-half, Math.min(half, ent.x));
    ent.z = Math.max(-half, Math.min(half, ent.z));

    for (const w of this.raidMap.walls) {
      const cp = closestPointOnSegment(ent.x, ent.z, w.x1, w.z1, w.x2, w.z2);
      const minD = radius + w.thickness * 0.5;
      const dx = ent.x - cp.x;
      const dz = ent.z - cp.z;
      const dist = Math.hypot(dx, dz);
      if (dist < minD) {
        if (dist > 1e-4) {
          ent.x = cp.x + (dx / dist) * minD;
          ent.z = cp.z + (dz / dist) * minD;
        } else {
          ent.x += minD;
        }
      }
    }

    for (const d of this.raidMap.doors) {
      if (d.open) continue;
      const dx1 = d.horizontal ? d.x - d.width / 2 : d.x;
      const dz1 = d.horizontal ? d.z : d.z - d.width / 2;
      const dx2 = d.horizontal ? d.x + d.width / 2 : d.x;
      const dz2 = d.horizontal ? d.z : d.z + d.width / 2;
      const cp = closestPointOnSegment(ent.x, ent.z, dx1, dz1, dx2, dz2);
      const minD = radius + 0.16;
      const dx = ent.x - cp.x;
      const dz = ent.z - cp.z;
      const dist = Math.hypot(dx, dz);
      if (dist < minD && dist > 1e-4) {
        ent.x = cp.x + (dx / dist) * minD;
        ent.z = cp.z + (dz / dist) * minD;
      }
    }

    for (const pr of this.raidMap.props) {
      if (!pr.collides) continue;
      const cos = Math.cos(-pr.rotY);
      const sin = Math.sin(-pr.rotY);
      const lx = (ent.x - pr.x) * cos - (ent.z - pr.z) * sin;
      const lz = (ent.x - pr.x) * sin + (ent.z - pr.z) * cos;
      const hw = pr.w / 2;
      const hd = pr.d / 2;
      const cx = Math.max(-hw, Math.min(hw, lx));
      const cz = Math.max(-hd, Math.min(hd, lz));
      const dlx = lx - cx;
      const dlz = lz - cz;
      const dist = Math.hypot(dlx, dlz);
      if (dist < radius && dist > 1e-4) {
        const pushX = cx + (dlx / dist) * radius;
        const pushZ = cz + (dlz / dist) * radius;
        const rcos = Math.cos(pr.rotY);
        const rsin = Math.sin(pr.rotY);
        ent.x = pr.x + pushX * rcos - pushZ * rsin;
        ent.z = pr.z + pushX * rsin + pushZ * rcos;
      }
    }
  }

  public buildSnapshot(): RaidSnapshot {
    const actors: ActorNetState[] = [];
    for (const p of this.players.values()) {
      const wInst = this.getActiveWeaponInst(p);
      const wStats = getEffectiveWeaponStats(wInst);
      const armorInst = p.equipment.armor;
      const armorMax = armorInst ? ITEMS[armorInst.itemId]?.gear?.maxDurability || 0 : 0;
      actors.push({
        id: p.id,
        name: p.appearance.callsign,
        isPlayer: true,
        x: Number(p.x.toFixed(2)),
        z: Number(p.z.toFixed(2)),
        vx: Number(p.vx.toFixed(2)),
        vz: Number(p.vz.toFixed(2)),
        aimAngle: Number(p.aimAngle.toFixed(3)),
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        armorDurability: Math.round(armorInst?.durability ?? 0),
        maxArmor: armorMax,
        stamina: Math.round(p.stamina),
        bleeding: p.bleeding,
        downed: p.downed,
        reviveProgress: Math.round(p.reviveProgress),
        dead: p.dead,
        extracted: p.extracted,
        sprinting: p.sprinting,
        reloading: p.reloadTimer > 0,
        flashlightOn: p.flashlightOn,
        activeSlot: p.activeSlot,
        weaponId: wInst?.itemId || 'pm_makarov',
        ammoInMag: wInst?.ammoInMag ?? 0,
        reserveAmmo: wStats ? this.countReserveAmmo(p, wStats.caliber) : 0,
        appearance: p.appearance,
        helmetId: p.equipment.helmet?.itemId || null,
        armorId: p.equipment.armor?.itemId || null,
        backpackId: p.equipment.backpack?.itemId || null,
        extractProgress: Number(p.extractProgress.toFixed(2)),
      });
    }

    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      actors.push({
        id: e.id,
        name: e.name,
        isPlayer: false,
        archetype: e.archetype,
        x: Number(e.x.toFixed(2)),
        z: Number(e.z.toFixed(2)),
        vx: Number(e.vx.toFixed(2)),
        vz: Number(e.vz.toFixed(2)),
        aimAngle: Number(e.aimAngle.toFixed(3)),
        hp: Math.round(e.hp),
        maxHp: e.maxHp,
        armorDurability: Math.round(e.armorDurability),
        maxArmor: e.maxArmor,
        stamina: 100,
        bleeding: false,
        downed: false,
        reviveProgress: 0,
        dead: false,
        extracted: false,
        sprinting: false,
        reloading: false,
        flashlightOn: e.flashlightOn,
        activeSlot: 1,
        weaponId: e.weaponId,
        ammoInMag: 30,
        reserveAmmo: 90,
        appearance: {
          callsign: e.name,
          skinTone: '#b88c6e',
          camoId:
            e.archetype === 'enforcer' || e.archetype === 'warden_boss'
              ? 'night_raid'
              : e.archetype === 'rival_raider'
              ? 'crimson_syndicate'
              : 'olive_ranger',
          maskStyle: e.archetype === 'scav' ? 'none' : e.archetype === 'warden_boss' ? 'visor' : 'balaclava',
          tattooId: 'none',
          weaponCamoId: 'gunmetal',
        },
        helmetId:
          e.archetype === 'warden_boss'
            ? 'helm_altyn'
            : e.archetype === 'enforcer' || e.archetype === 'rival_raider'
            ? 'helm_opscore'
            : e.archetype === 'patrol'
            ? 'helm_ssh68'
            : null,
        armorId:
          e.archetype === 'warden_boss'
            ? 'armor_bastion'
            : e.archetype === 'enforcer'
            ? 'armor_redut'
            : e.archetype === 'rival_raider'
            ? 'armor_corsair'
            : 'armor_light_vest',
        backpackId: e.archetype === 'rival_raider' ? 'bag_ataka' : null,
        alertState: e.alertState,
        extractProgress: 0,
      });
    }

    return {
      tick: this.tickCount,
      mode: this.mode,
      districtId: this.districtId,
      timeLeftSec: Math.ceil(this.timeLeftSec),
      alarmActive: this.alarmActive,
      alarmTimerSec: Math.ceil(this.alarmTimerSec),
      actors,
      containers: this.raidMap
        ? this.raidMap.containers.map((c) => ({
            id: c.id,
            locked: c.locked,
            searched: c.searched,
            hackProgress: Math.round(c.hackProgress),
            hackingByPlayerId: c.hackingByPlayerId,
            sweetSpotCenter: c.sweetSpotCenter,
            itemCount: c.items.length,
          }))
        : [],
      doors: this.raidMap
        ? this.raidMap.doors.map((d) => ({ id: d.id, open: d.open, lockedTier: d.lockedTier }))
        : [],
      grenades: this.grenades,
      rangeTargets: this.mode === 'hideout' ? this.rangeTargets : undefined,
      events: this.pendingEvents,
      sounds: this.pendingSounds,
      feed: [...this.feed],
    };
  }
}

export function updateContractMetricsOnRaidEnd(
  contracts: Array<{ contractId: string; progress: number; completed: boolean; claimed: boolean }>,
  outcome: 'extracted' | 'kia' | 'mia_timeout',
  kills: number,
  safesCracked: number
) {
  for (const cp of contracts) {
    if (cp.completed) continue;
    const def = FIXER_CONTRACTS.find((f) => f.id === cp.contractId);
    if (!def) continue;
    if (def.metric === 'extract_count' && outcome === 'extracted') {
      cp.progress += 1;
    } else if (def.metric === 'kills') {
      cp.progress += kills;
    } else if (def.metric === 'safes_cracked') {
      cp.progress += safesCracked;
    }
    if (cp.progress >= def.targetCount) {
      cp.progress = def.targetCount;
      cp.completed = true;
    }
  }
}
