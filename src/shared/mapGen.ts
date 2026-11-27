import { DISTRICTS } from './districts';
import { ITEMS, makeItem } from './items';
import {
  BuildingFootprint,
  BuildingKind,
  ContainerKind,
  DistrictId,
  DoorEntity,
  EnemyArchetype,
  ExtractionZone,
  GeneratedRaidMap,
  ItemInstance,
  LootContainerEntity,
  MapProp,
  RoadStrip,
  WallSegment,
} from './types';

export class SeededRng {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  chance(prob: number): boolean {
    return this.next() < prob;
  }
}

function rollContainerLoot(
  rng: SeededRng,
  kind: ContainerKind,
  riskTier: number
): ItemInstance[] {
  const out: ItemInstance[] = [];

  const pushRoll = (pool: string[], countMin = 1, countMax = 1) => {
    const id = rng.pick(pool);
    if (!ITEMS[id]) return;
    const cnt = rng.int(countMin, countMax);
    out.push(makeItem(id, cnt));
  };

  if (kind === 'wooden_crate') {
    pushRoll(['mat_scrap', 'mat_wires', 'ammo_9x19', 'ammo_12g', 'med_bandage'], 1, 3);
    if (rng.chance(0.55)) pushRoll(['mat_gunparts', 'mat_medchem', 'loot_cash_bundle'], 1, 2);
  } else if (kind === 'med_cabinet') {
    pushRoll(['med_bandage', 'med_ai2', 'mat_medchem'], 1, 2);
    if (rng.chance(0.45 + riskTier * 0.08)) pushRoll(['med_ifak', 'med_adrenaline'], 1, 1);
  } else if (kind === 'jacket_rack') {
    pushRoll(['loot_cash_bundle', 'tool_lockpick', 'jacket_runner', 'pants_cargo', 'helm_beanie'], 1, 1);
    if (rng.chance(0.3 + riskTier * 0.07)) pushRoll(['loot_gold_watch', 'jacket_gorka', 'bag_berkut'], 1, 1);
  } else if (kind === 'server_rack') {
    pushRoll(['mat_electronics', 'mat_wires'], 1, 3);
    if (rng.chance(0.32 + riskTier * 0.1)) pushRoll(['loot_crypto_ledger', 'tool_decoder_mk1', 'loot_encrypted_drive'], 1, 1);
  } else if (kind === 'weapon_case') {
    const weapPool =
      riskTier <= 1
        ? ['pm_makarov', 'mp133_tactical', 'glock_shadow']
        : riskTier === 2
        ? ['glock_shadow', 'pp19_vityaz', 'aks74u']
        : riskTier === 3
        ? ['aks74u', 'ak105_zenit', 'saiga12_storm', 'mp7_cordon']
        : ['ak105_zenit', 'hk416_syndicate', 'svds_phantom', 'mp7_cordon'];
    pushRoll(weapPool, 1, 1);
    pushRoll(['ammo_9x19', 'ammo_545x39', 'ammo_12g', 'ammo_556x45'], 24, 48);
    if (rng.chance(0.5)) pushRoll(['att_okp7', 'att_laser_perst', 'att_suppressor', 'att_pso4x', 'att_ext_mag'], 1, 1);
  } else if (kind === 'safe_t1') {
    pushRoll(['loot_cash_bundle'], 1, 2);
    pushRoll(['loot_gold_watch', 'mat_electronics', 'glock_shadow', 'med_ifak'], 1, 1);
  } else if (kind === 'safe_t2') {
    pushRoll(['loot_cash_bundle'], 2, 3);
    pushRoll(['loot_gold_watch', 'loot_crypto_ledger', 'pp19_vityaz', 'armor_corsair', 'mat_kevlar'], 1, 1);
    if (rng.chance(0.55)) pushRoll(['mat_thermite', 'att_suppressor'], 1, 1);
  } else if (kind === 'safe_t3') {
    pushRoll(['loot_cash_bundle'], 2, 4);
    pushRoll(['loot_encrypted_drive', 'loot_crypto_ledger', 'ak105_zenit', 'hk416_syndicate', 'armor_redut'], 1, 1);
    pushRoll(['mat_thermite', 'med_adrenaline'], 1, 2);
  } else if (kind === 'safe_t4') {
    out.push(makeItem('loot_quartz_core', 1));
    pushRoll(['hk416_syndicate', 'svds_phantom', 'pkp_pecheneg', 'armor_bastion', 'helm_altyn'], 1, 1);
    pushRoll(['loot_encrypted_drive', 'loot_cash_bundle'], 2, 3);
  }

  return out;
}

export function generateRaidMap(districtId: DistrictId, explicitSeed?: number): GeneratedRaidMap {
  const def = DISTRICTS[districtId];
  const seed = explicitSeed ?? Math.floor(Math.random() * 0x7fffffff);
  const rng = new SeededRng(seed);
  const S = def.mapSize;
  const half = S / 2;

  const roads: RoadStrip[] = [];
  const buildings: BuildingFootprint[] = [];
  const walls: WallSegment[] = [];
  const doors: DoorEntity[] = [];
  const props: MapProp[] = [];
  const containers: LootContainerEntity[] = [];

  let wallSeq = 1;
  let doorSeq = 1;
  let propSeq = 1;
  let contSeq = 1;

  // Perimeter security walls with gates
  const borderPad = 2;
  const minB = -half + borderPad;
  const maxB = half - borderPad;
  walls.push(
    { id: `w_${wallSeq++}`, x1: minB, z1: minB, x2: maxB, z2: minB, height: 3.6, thickness: 0.7, material: 'concrete', blocksSight: true, blocksBullets: true },
    { id: `w_${wallSeq++}`, x1: minB, z1: maxB, x2: maxB, z2: maxB, height: 3.6, thickness: 0.7, material: 'concrete', blocksSight: true, blocksBullets: true },
    { id: `w_${wallSeq++}`, x1: minB, z1: minB, x2: minB, z2: maxB, height: 3.6, thickness: 0.7, material: 'concrete', blocksSight: true, blocksBullets: true },
    { id: `w_${wallSeq++}`, x1: maxB, z1: minB, x2: maxB, z2: maxB, height: 3.6, thickness: 0.7, material: 'concrete', blocksSight: true, blocksBullets: true }
  );

  // Main cross avenues (slightly offset per seed for organic district feel)
  const mainRoadZ = rng.range(-8, 8);
  const mainRoadX = rng.range(-9, 9);
  const roadW = 10.5;

  roads.push(
    { x: 0, z: mainRoadZ, w: S - 6, d: roadW, axis: 'x' },
    { x: mainRoadX, z: 0, w: roadW, d: S - 6, axis: 'z' }
  );

  // Streetlamps along main roads
  for (let rx = -half + 14; rx <= half - 14; rx += 22) {
    if (Math.abs(rx - mainRoadX) < 8) continue;
    props.push({
      id: `pr_${propSeq++}`,
      kind: 'street_lamp',
      x: rx,
      z: mainRoadZ - roadW * 0.58,
      w: 0.5,
      d: 0.5,
      h: 5.4,
      rotY: 0,
      colorVariant: 0,
      collides: true,
      blocksSight: false,
    });
    props.push({
      id: `pr_${propSeq++}`,
      kind: 'street_lamp',
      x: rx + 6,
      z: mainRoadZ + roadW * 0.58,
      w: 0.5,
      d: 0.5,
      h: 5.4,
      rotY: Math.PI,
      colorVariant: 0,
      collides: true,
      blocksSight: false,
    });
  }

  // Vehicles & roadblocks on streets
  const vehiclePositions = [
    { x: mainRoadX - 18, z: mainRoadZ + rng.range(-2.2, 2.2), rot: rng.range(-0.18, 0.18) },
    { x: mainRoadX + 22, z: mainRoadZ + rng.range(-2.2, 2.2), rot: Math.PI + rng.range(-0.2, 0.2) },
    { x: mainRoadX + rng.range(-2, 2), z: mainRoadZ - 24, rot: Math.PI / 2 + rng.range(-0.15, 0.15) },
    { x: mainRoadX + rng.range(-2, 2), z: mainRoadZ + 25, rot: -Math.PI / 2 + rng.range(-0.15, 0.15) },
  ];
  for (const vp of vehiclePositions) {
    const vKind =
      districtId === 'central_bank'
        ? rng.pick(['armored_van', 'police_car', 'sedan'] as const)
        : districtId === 'quartz_facility'
        ? rng.pick(['armored_van', 'police_car'] as const)
        : rng.pick(['sedan', 'police_car', 'armored_van'] as const);
    props.push({
      id: `pr_${propSeq++}`,
      kind: vKind,
      x: vp.x,
      z: vp.z,
      w: 4.6,
      d: 2.2,
      h: 1.9,
      rotY: vp.rot,
      colorVariant: rng.int(0, 3),
      collides: true,
      blocksSight: false,
    });
    // Concrete barrier near vehicle for tactical cover
    if (rng.chance(0.75)) {
      props.push({
        id: `pr_${propSeq++}`,
        kind: 'concrete_barrier',
        x: vp.x + Math.cos(vp.rot + 1.57) * 3.4,
        z: vp.z + Math.sin(vp.rot + 1.57) * 3.4,
        w: 2.8,
        d: 0.7,
        h: 1.15,
        rotY: vp.rot,
        colorVariant: 0,
        collides: true,
        blocksSight: false,
      });
    }
  }

  // Helper to construct a detailed enterable building with doorways, windows, interior partition & safes
  const addBuilding = (
    bIndex: number,
    cx: number,
    cz: number,
    bw: number,
    bd: number,
    kind: BuildingKind,
    title: string,
    hasVaultRoom: boolean,
    vaultSafeTier: 0 | 1 | 2 | 3 | 4
  ) => {
    const bId = `bld_${bIndex}`;
    const wallMat =
      kind === 'bank' || kind === 'lab'
        ? 'concrete'
        : kind === 'warehouse'
        ? 'steel'
        : 'brick';
    const floorMat =
      kind === 'bank'
        ? 'marble'
        : kind === 'lab'
        ? 'lab_floor'
        : kind === 'motel' || kind === 'office'
        ? 'wood_plank'
        : 'concrete_tile';
    const bHeight = kind === 'bank' || kind === 'lab' ? 4.2 : 3.6;

    buildings.push({
      id: bId,
      kind,
      name: title,
      x: cx,
      z: cz,
      w: bw,
      d: bd,
      height: bHeight,
      floorMaterial: floorMat,
    });

    const left = cx - bw / 2;
    const right = cx + bw / 2;
    const top = cz - bd / 2;
    const bottom = cz + bd / 2;
    const doorW = 2.4;

    // Front door facing main road (top or bottom depending on cz vs mainRoadZ)
    const frontIsTop = cz > mainRoadZ;
    const frontZ = frontIsTop ? top : bottom;
    const backZ = frontIsTop ? bottom : top;
    const frontDoorX = cx + rng.range(-bw * 0.18, bw * 0.18);

    // Front wall split around doorway + side window segment
    walls.push(
      { id: `w_${wallSeq++}`, x1: left, z1: frontZ, x2: frontDoorX - doorW / 2, z2: frontZ, height: bHeight, thickness: 0.38, material: wallMat, blocksSight: true, blocksBullets: true, buildingId: bId },
      { id: `w_${wallSeq++}`, x1: frontDoorX + doorW / 2, z1: frontZ, x2: right, z2: frontZ, height: bHeight, thickness: 0.38, material: wallMat, blocksSight: true, blocksBullets: true, buildingId: bId }
    );
    doors.push({
      id: `dr_${doorSeq++}`,
      x: frontDoorX,
      z: frontZ,
      width: doorW,
      horizontal: true,
      open: rng.chance(0.3),
      lockedTier: 0,
      buildingId: bId,
    });

    // Back wall with a secondary side exit door or window
    const backDoorX = cx - rng.range(-bw * 0.2, bw * 0.2);
    walls.push(
      { id: `w_${wallSeq++}`, x1: left, z1: backZ, x2: backDoorX - doorW / 2, z2: backZ, height: bHeight, thickness: 0.38, material: wallMat, blocksSight: true, blocksBullets: true, buildingId: bId },
      { id: `w_${wallSeq++}`, x1: backDoorX + doorW / 2, z1: backZ, x2: right, z2: backZ, height: bHeight, thickness: 0.38, material: wallMat, blocksSight: true, blocksBullets: true, buildingId: bId }
    );
    doors.push({
      id: `dr_${doorSeq++}`,
      x: backDoorX,
      z: backZ,
      width: doorW,
      horizontal: true,
      open: false,
      lockedTier: hasVaultRoom && def.riskTier >= 3 && rng.chance(0.45) ? 1 : 0,
      buildingId: bId,
    });

    // Left & Right walls (with glass window middle section on offices/motels/banks!)
    const addSideWall = (wx: number, allowWindow: boolean) => {
      if (allowWindow && bd >= 14) {
        const winHalf = 2.1;
        walls.push(
          { id: `w_${wallSeq++}`, x1: wx, z1: top, x2: wx, z2: cz - winHalf, height: bHeight, thickness: 0.38, material: wallMat, blocksSight: true, blocksBullets: true, buildingId: bId },
          { id: `w_${wallSeq++}`, x1: wx, z1: cz - winHalf, x2: wx, z2: cz + winHalf, height: bHeight, thickness: 0.24, material: 'glass_wall', blocksSight: false, blocksBullets: true, buildingId: bId },
          { id: `w_${wallSeq++}`, x1: wx, z1: cz + winHalf, x2: wx, z2: bottom, height: bHeight, thickness: 0.38, material: wallMat, blocksSight: true, blocksBullets: true, buildingId: bId }
        );
      } else {
        walls.push({
          id: `w_${wallSeq++}`,
          x1: wx,
          z1: top,
          x2: wx,
          z2: bottom,
          height: bHeight,
          thickness: 0.38,
          material: wallMat,
          blocksSight: true,
          blocksBullets: true,
          buildingId: bId,
        });
      }
    };
    addSideWall(left, kind !== 'warehouse');
    addSideWall(right, kind !== 'warehouse');

    // Interior partition creating 2 rooms if large enough
    if (bw >= 15) {
      const partX = cx + (hasVaultRoom ? bw * 0.12 : 0);
      const innerDoorZ = cz + rng.range(-bd * 0.18, bd * 0.18);
      walls.push(
        { id: `w_${wallSeq++}`, x1: partX, z1: top + 0.3, x2: partX, z2: innerDoorZ - doorW / 2, height: bHeight - 0.1, thickness: 0.3, material: hasVaultRoom ? 'steel' : 'concrete', blocksSight: true, blocksBullets: true, buildingId: bId },
        { id: `w_${wallSeq++}`, x1: partX, z1: innerDoorZ + doorW / 2, x2: partX, z2: bottom - 0.3, height: bHeight - 0.1, thickness: 0.3, material: hasVaultRoom ? 'steel' : 'concrete', blocksSight: true, blocksBullets: true, buildingId: bId }
      );
      doors.push({
        id: `dr_${doorSeq++}`,
        x: partX,
        z: innerDoorZ,
        width: doorW,
        horizontal: false,
        open: !hasVaultRoom,
        lockedTier: hasVaultRoom ? (Math.min(3, Math.max(1, vaultSafeTier - 1)) as 0 | 1 | 2 | 3) : 0,
        buildingId: bId,
      });

      // Furnishings in main hall (left side)
      props.push({
        id: `pr_${propSeq++}`,
        kind: 'desk',
        x: (left + partX) / 2,
        z: cz - bd * 0.22,
        w: 2.2,
        d: 1.0,
        h: 0.85,
        rotY: 0,
        colorVariant: 0,
        collides: true,
        blocksSight: false,
        buildingId: bId,
      });

      // Vault / Safe inside right room!
      if (vaultSafeTier > 0) {
        const sKind = `safe_t${vaultSafeTier}` as ContainerKind;
        const safeNames = ['', 'Механический сейф Т1', 'Электронный сейф Т2', 'Банковское хранилище Т3', 'Биометрический бункер Т4'];
        containers.push({
          id: `cnt_${contSeq++}`,
          kind: sKind,
          label: safeNames[vaultSafeTier],
          x: right - 1.6,
          z: cz,
          rotY: -Math.PI / 2,
          safeTier: vaultSafeTier,
          locked: true,
          alarmArmed: vaultSafeTier >= 2,
          searched: false,
          hackProgress: 0,
          hackingByPlayerId: null,
          sweetSpotCenter: Number(rng.range(0.32, 0.68).toFixed(2)),
          items: rollContainerLoot(rng, sKind, def.riskTier),
          buildingId: bId,
        });
      }
    }

    // Standard loot containers inside the building
    const roomContainers: ContainerKind[] =
      kind === 'bank'
        ? ['server_rack', 'weapon_case', 'jacket_rack']
        : kind === 'lab'
        ? ['med_cabinet', 'server_rack', 'weapon_case']
        : kind === 'motel'
        ? ['med_cabinet', 'jacket_rack', 'wooden_crate']
        : ['wooden_crate', 'weapon_case', 'jacket_rack'];

    const cCount = rng.int(2, 3);
    for (let i = 0; i < cCount; i++) {
      const cKind = roomContainers[i % roomContainers.length];
      const cxPos = i === 0 ? left + 1.5 : i === 1 ? left + 3.6 : right - 1.6;
      const czPos = i === 0 ? top + 1.6 : bottom - 1.6;
      const labels: Record<ContainerKind, string> = {
        wooden_crate: 'Промышленный ящик',
        weapon_case: 'Оружейный кофр',
        med_cabinet: 'Медшкаф',
        jacket_rack: 'Вешалка экипировки',
        server_rack: 'Серверная стойка',
        safe_t1: 'Сейф Т1',
        safe_t2: 'Сейф Т2',
        safe_t3: 'Сейф Т3',
        safe_t4: 'Сейф Т4',
        corpse: 'Останки бойца',
      };
      containers.push({
        id: `cnt_${contSeq++}`,
        kind: cKind,
        label: labels[cKind],
        x: cxPos,
        z: czPos,
        rotY: i === 0 ? 0 : Math.PI,
        safeTier: 0,
        locked: false,
        alarmArmed: false,
        searched: false,
        hackProgress: 100,
        hackingByPlayerId: null,
        sweetSpotCenter: 0.5,
        items: rollContainerLoot(rng, cKind, def.riskTier),
        buildingId: bId,
      });
    }
  };

  // Place 4 quadrant main complexes + 1–2 outposts!
  const quadrants = [
    { qx: (minB + mainRoadX - roadW / 2) / 2, qz: (minB + mainRoadZ - roadW / 2) / 2, tag: 'NW' },
    { qx: (maxB + mainRoadX + roadW / 2) / 2, qz: (minB + mainRoadZ - roadW / 2) / 2, tag: 'NE' },
    { qx: (minB + mainRoadX - roadW / 2) / 2, qz: (maxB + mainRoadZ + roadW / 2) / 2, tag: 'SW' }, // Player Insertion near SW edge!
    { qx: (maxB + mainRoadX + roadW / 2) / 2, qz: (maxB + mainRoadZ + roadW / 2) / 2, tag: 'SE' },
  ];

  const districtBuildingTemplates: Record<DistrictId, Array<{ kind: BuildingKind; title: string }>> = {
    south_docks: [
      { kind: 'warehouse', title: 'Ангар Судоремонта №1' },
      { kind: 'office', title: 'Диспетчерская Пирса' },
      { kind: 'garage', title: 'Рембокс Грузчиков' },
      { kind: 'warehouse', title: 'Склад Металлопроката' },
    ],
    sunset_motel: [
      { kind: 'motel', title: 'Мотель «Прибой» — Корпус А' },
      { kind: 'office', title: 'Ломбард и Аптека' },
      { kind: 'garage', title: 'Автосервис «Волна»' },
      { kind: 'motel', title: 'Администрация Мотеля' },
    ],
    harbor_terminal: [
      { kind: 'warehouse', title: 'Таможенный Терминал Б-4' },
      { kind: 'office', title: 'Операторская Кранов' },
      { kind: 'security_post', title: 'КПП Портовой Охраны' },
      { kind: 'warehouse', title: 'Контрабандный Пакгауз' },
    ],
    central_bank: [
      { kind: 'bank', title: 'Центральный Резерв-Банк' },
      { kind: 'office', title: 'Деловой Центр «Меркурий»' },
      { kind: 'security_post', title: 'Штаб Инкассации' },
      { kind: 'office', title: 'Брокерская Контора' },
    ],
    quartz_facility: [
      { kind: 'lab', title: 'Лаборатория Изотопов «Кварц»' },
      { kind: 'lab', title: 'Чистый Сектор Биотеха' },
      { kind: 'security_post', title: 'Казарма Гарнизона' },
      { kind: 'warehouse', title: 'Хранилище Реакторов' },
    ],
  };

  const templates = districtBuildingTemplates[districtId];
  quadrants.forEach((q, idx) => {
    const tpl = templates[idx % templates.length];
    const bw = idx === 0 ? 22 : rng.int(16, 20);
    const bd = idx === 0 ? 16 : rng.int(13, 16);
    // Keep SW building offset slightly north/east so SW corner spawn has clear yard
    const bx = q.tag === 'SW' ? q.qx + 4 : q.qx + rng.range(-3, 3);
    const bz = q.tag === 'SW' ? q.qz - 5 : q.qz + rng.range(-3, 3);

    const safeTier =
      idx === 0
        ? def.maxSafeTier
        : idx === 1 || idx === 3
        ? (Math.max(1, def.maxSafeTier - 1) as 1 | 2 | 3 | 4)
        : 0;
    addBuilding(idx + 1, bx, bz, bw, bd, tpl.kind, tpl.title, safeTier > 0, safeTier);

    // Exterior props in each quadrant yard (shipping containers, trees, sandbags, crates)
    for (let p = 0; p < 4; p++) {
      const px = q.qx + (p % 2 === 0 ? -13 : 13) + rng.range(-2.5, 2.5);
      const pz = q.qz + (p < 2 ? -11 : 11) + rng.range(-2.5, 2.5);
      // Avoid overlapping building footprint
      if (Math.abs(px - bx) < bw / 2 + 4 && Math.abs(pz - bz) < bd / 2 + 4) continue;
      if (Math.abs(px) > half - 6 || Math.abs(pz) > half - 6) continue;

      if (districtId === 'harbor_terminal' || districtId === 'south_docks' || rng.chance(0.45)) {
        props.push({
          id: `pr_${propSeq++}`,
          kind: 'shipping_container',
          x: px,
          z: pz,
          w: 6.0,
          d: 2.5,
          h: 2.7,
          rotY: rng.chance(0.5) ? 0 : Math.PI / 2,
          colorVariant: rng.int(0, 4),
          collides: true,
          blocksSight: true,
        });
      } else {
        props.push({
          id: `pr_${propSeq++}`,
          kind: rng.chance(0.6) ? 'pine_tree' : 'sandbags',
          x: px,
          z: pz,
          w: 2.2,
          d: 2.2,
          h: 4.5,
          rotY: rng.range(0, Math.PI * 2),
          colorVariant: rng.int(0, 2),
          collides: true,
          blocksSight: false,
        });
      }
    }
  });

  // Player co-op spawns in SW insertion corner
  const spawnBaseX = minB + 7;
  const spawnBaseZ = maxB - 7;
  const playerSpawns = [
    { x: spawnBaseX, z: spawnBaseZ },
    { x: spawnBaseX + 2.6, z: spawnBaseZ - 0.8 },
    { x: spawnBaseX + 1.2, z: spawnBaseZ - 2.6 },
    { x: spawnBaseX + 3.8, z: spawnBaseZ - 2.4 },
  ];

  // Extraction zones on opposite sides (NE & NW/SE)
  const extractions: ExtractionZone[] = [
    {
      id: 'ext_north_east',
      name: districtId === 'harbor_terminal' ? 'Катер Контрабандистов (СВ)' : 'Бронефургон Эвакуации (СВ)',
      x: maxB - 7,
      z: minB + 7,
      radius: 4.8,
      holdSec: 5.5,
    },
    {
      id: 'ext_south_east',
      name: 'Резервный Шлюз Кордона (ЮВ)',
      x: maxB - 7,
      z: maxB - 8,
      radius: 4.5,
      holdSec: 6.5,
    },
  ];

  // Enemy spawns scaled to District Risk Tier!
  const enemySpawns: GeneratedRaidMap['enemySpawns'] = [];
  const totalEnemies = 7 + def.riskTier * 3;
  for (let i = 0; i < totalEnemies; i++) {
    let ex = rng.range(minB + 8, maxB - 8);
    let ez = rng.range(minB + 8, maxB - 8);
    // Keep away from immediate SW player spawn!
    if (Math.hypot(ex - spawnBaseX, ez - spawnBaseZ) < 26) {
      ex = -ex;
      ez = -ez;
    }
    // Nudge out of solid walls/props if inside a building wall
    let archetype: EnemyArchetype = 'scav';
    if (i === 0 && districtId === 'quartz_facility') {
      archetype = 'warden_boss';
      ex = buildings[0].x - 3;
      ez = buildings[0].z;
    } else if (i === 1) {
      archetype = 'rival_raider';
    } else if (def.riskTier >= 3 && i % 5 === 0) {
      archetype = 'sniper';
    } else if (def.riskTier >= 3 && i % 3 === 0) {
      archetype = 'enforcer';
    } else if (def.riskTier >= 2 && i % 2 === 0) {
      archetype = 'patrol';
    }
    enemySpawns.push({ x: ex, z: ez, archetype });
  }

  return {
    seed,
    districtId,
    size: S,
    roads,
    buildings,
    walls,
    doors,
    props,
    containers,
    extractions,
    playerSpawns,
    enemySpawns,
  };
}
