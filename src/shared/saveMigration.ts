import {
  CAMO_CATALOG,
  CRAFT_RECIPES,
  FIXER_CONTRACTS,
  HIDEOUT_MODULES,
  MASK_UNLOCK_RANK,
  TATTOO_CATALOG,
  TECH_TREE,
  WEAPON_CAMOS,
  WIPE_MIN_NET_WORTH,
} from './hideoutData';
import { ITEMS, makeItem } from './items';
import {
  EquipSlotKey,
  HideoutModuleId,
  ItemInstance,
  MaskStyle,
  PlayerProfile,
} from './types';

export interface DerivedPlayerStats {
  maxHp: number;
  armorClass: number;
  armorDurability: number;
  maxArmorDurability: number;
  moveSpeedMult: number;
  noiseMult: number;
  bleedResistPct: number;
  backpackCapacity: number;
  safePouchCapacity: number;
  stashCapacity: number;
  maxCarryWeightKg: number;
  currentWeightKg: number;
  hackSpeedMult: number;
  recoilMult: number;
  maxHackTier: number;
}

export function createStarterLoadout(bonusCash = 0, bonusPouch = 0) {
  const makarov = makeItem('pm_makarov', 1);
  const bandageQuick = makeItem('med_bandage', 2);
  const ai2Quick = makeItem('med_ai2', 2);

  const equipment = {
    primary1: makarov,
    primary2: null,
    helmet: makeItem('helm_beanie', 1),
    armor: makeItem('armor_light_vest', 1),
    jacket: makeItem('jacket_runner', 1),
    pants: makeItem('pants_cargo', 1),
    backpack: makeItem('bag_sling', 1),
    tool: makeItem('tool_lockpick', 1),
    quick: [bandageQuick, ai2Quick, null] as [ItemInstance | null, ItemInstance | null, ItemInstance | null],
  };

  const backpackItems: ItemInstance[] = [
    makeItem('ammo_9x19', 60),
  ];

  const safePouch: ItemInstance[] = [
    makeItem('med_ifak', 1),
  ];

  const stash: ItemInstance[] = [
    makeItem('mp133_tactical', 1),
    makeItem('ammo_12g', 28),
    makeItem('ammo_9x19', 90),
    makeItem('helm_ssh68', 1),
    makeItem('med_bandage', 3),
    makeItem('gren_flash', 1),
    makeItem('mat_scrap', 5),
    makeItem('mat_wires', 4),
    makeItem('mat_gunparts', 2),
    makeItem('mat_medchem', 2),
  ];

  return {
    cash: 3600 + bonusCash,
    equipment,
    backpackItems,
    safePouch,
    stash,
    bonusPouch,
  };
}

export function createDefaultProfile(callsign = 'Оперативник'): PlayerProfile {
  const starter = createStarterLoadout(0, 0);
  return {
    version: 1,
    playerId: `plr_${Math.random().toString(36).slice(2, 10)}`,
    appearance: {
      callsign,
      skinTone: '#c89b7b',
      camoId: 'urban_slate',
      maskStyle: 'balaclava',
      tattooId: 'none',
      weaponCamoId: 'gunmetal',
    },
    cash: starter.cash,
    xp: 0,
    level: 1,
    equipment: starter.equipment,
    backpackItems: starter.backpackItems,
    safePouch: starter.safePouch,
    stash: starter.stash,
    hideout: {
      generator: 1,
      workbench: 1,
      cryptolab: 1,
      armory: 1,
      medbay: 1,
      stash: 1,
    },
    researchedNodes: ['tech_lock_1', 'tech_weap_1', 'tech_armor_1', 'tech_med_1'],
    contracts: FIXER_CONTRACTS.map((c) => ({
      contractId: c.id,
      progress: 0,
      completed: false,
      claimed: false,
    })),
    prestige: {
      rank: 0,
      totalWipes: 0,
      authorityPoints: 0,
      lifetimeExtractedValue: 0,
      lifetimeRaidsWon: 0,
      unlockedTattoos: ['none'],
      unlockedCamos: ['urban_slate', 'olive_ranger'],
      unlockedWeaponCamos: ['gunmetal', 'desert_tan'],
      unlockedMasks: ['none', 'balaclava'],
      perks: {
        bonusPouchSlots: 0,
        hackSpeedPct: 0,
        traderBonusPct: 0,
        startingCashBonus: 0,
      },
    },
    stats: {
      raidsEntered: 0,
      raidsExtracted: 0,
      kills: 0,
      safesCracked: 0,
      bossesKilled: 0,
    },
  };
}

export function migrateProfile(raw: unknown): PlayerProfile {
  const fallback = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return fallback;
  const src = raw as Partial<PlayerProfile>;
  const merged: PlayerProfile = {
    ...fallback,
    ...src,
    appearance: { ...fallback.appearance, ...(src.appearance || {}) },
    hideout: { ...fallback.hideout, ...(src.hideout || {}) },
    prestige: {
      ...fallback.prestige,
      ...(src.prestige || {}),
      perks: { ...fallback.prestige.perks, ...(src.prestige?.perks || {}) },
    },
    stats: { ...fallback.stats, ...(src.stats || {}) },
  };
  // Ensure contracts list includes all defined contracts
  const existingMap = new Map((merged.contracts || []).map((c) => [c.contractId, c]));
  merged.contracts = FIXER_CONTRACTS.map((def) => existingMap.get(def.id) || {
    contractId: def.id,
    progress: 0,
    completed: false,
    claimed: false,
  });
  merged.level = Math.max(1, Math.floor(1 + Math.sqrt(merged.xp / 280)));
  return merged;
}

export function getDerivedStats(profile: PlayerProfile): DerivedPlayerStats {
  const medLevel = profile.hideout.medbay || 1;
  const cryptoLevel = profile.hideout.cryptolab || 1;
  const stashLevel = profile.hideout.stash || 1;

  let maxHp = 100 + (medLevel - 1) * 10;
  let armorClass = 0;
  let armorDurability = 0;
  let maxArmorDurability = 0;
  let moveSpeedPct = 0;
  let noiseMult = 1.0;
  let bleedResistPct = 0;
  let backpackCapacity = 6; // base pockets
  let maxCarryWeightKg = 22;
  let hackSpeedPct = (cryptoLevel - 1) * 8 + profile.prestige.perks.hackSpeedPct;
  let recoilControlPct = 0;
  let currentWeightKg = 0;

  const equipKeys: EquipSlotKey[] = [
    'primary1',
    'primary2',
    'helmet',
    'armor',
    'jacket',
    'pants',
    'backpack',
    'tool',
  ];

  for (const key of equipKeys) {
    const inst = profile.equipment[key];
    if (!inst) continue;
    const def = ITEMS[inst.itemId];
    if (!def) continue;
    currentWeightKg += def.weightKg * inst.count;
    if (def.gear) {
      if (def.gear.moveSpeedPct) moveSpeedPct += def.gear.moveSpeedPct;
      if (def.gear.noiseMult) noiseMult *= def.gear.noiseMult;
      if (def.gear.bleedResistPct) bleedResistPct += def.gear.bleedResistPct;
      if (def.gear.backpackSlots) backpackCapacity += def.gear.backpackSlots;
      if (def.gear.carryWeightKg) maxCarryWeightKg += def.gear.carryWeightKg;
      if (def.gear.hackSpeedPct) hackSpeedPct += def.gear.hackSpeedPct;
      if (def.gear.recoilControlPct) recoilControlPct += def.gear.recoilControlPct;
      if (key === 'armor' && def.gear.armorClass) {
        armorClass = Math.max(armorClass, def.gear.armorClass);
        maxArmorDurability += def.gear.maxDurability || 50;
        armorDurability += inst.durability ?? def.gear.maxDurability ?? 50;
      }
      if (key === 'helmet' && def.gear.armorClass) {
        armorClass = Math.max(armorClass, Math.ceil((armorClass + def.gear.armorClass) / 2));
        maxArmorDurability += Math.round((def.gear.maxDurability || 30) * 0.45);
        armorDurability += Math.round((inst.durability ?? def.gear.maxDurability ?? 30) * 0.45);
      }
    }
  }

  for (const q of profile.equipment.quick) {
    if (!q) continue;
    const def = ITEMS[q.itemId];
    if (def) currentWeightKg += def.weightKg * q.count;
  }
  for (const b of profile.backpackItems) {
    const def = ITEMS[b.itemId];
    if (def) currentWeightKg += def.weightKg * b.count;
  }
  for (const s of profile.safePouch) {
    const def = ITEMS[s.itemId];
    if (def) currentWeightKg += def.weightKg * s.count;
  }

  if (currentWeightKg > maxCarryWeightKg) {
    const overRatio = Math.min(1, (currentWeightKg - maxCarryWeightKg) / 18);
    moveSpeedPct -= Math.round(overRatio * 28);
  }

  const stashSlotsByLevel = [36, 52, 72, 96];
  const pouchSlotsByLevel = [2, 3, 4, 5];
  const stashCapacity = stashSlotsByLevel[Math.min(3, stashLevel - 1)];
  const safePouchCapacity = Math.min(
    8,
    pouchSlotsByLevel[Math.min(3, stashLevel - 1)] + profile.prestige.perks.bonusPouchSlots
  );

  const toolDef = profile.equipment.tool ? ITEMS[profile.equipment.tool.itemId]?.tool : undefined;
  const maxHackTier = toolDef ? toolDef.hackTier : 0;
  const toolSpeed = toolDef ? toolDef.hackSpeedMult : 1.0;

  return {
    maxHp,
    armorClass,
    armorDurability,
    maxArmorDurability,
    moveSpeedMult: Math.max(0.62, Math.min(1.38, 1 + moveSpeedPct / 100)),
    noiseMult: Math.max(0.42, Math.min(1.35, noiseMult)),
    bleedResistPct: Math.min(85, bleedResistPct),
    backpackCapacity,
    safePouchCapacity,
    stashCapacity,
    maxCarryWeightKg,
    currentWeightKg: Math.round(currentWeightKg * 10) / 10,
    hackSpeedMult: toolSpeed * (1 + hackSpeedPct / 100),
    recoilMult: Math.max(0.55, 1 - recoilControlPct / 100),
    maxHackTier,
  };
}

export function calculateNetWorth(profile: PlayerProfile): number {
  let sum = profile.cash;
  const addInst = (inst: ItemInstance | null) => {
    if (!inst) return;
    const def = ITEMS[inst.itemId];
    if (!def) return;
    sum += def.value * inst.count;
    if (inst.attachments) {
      for (const attId of Object.values(inst.attachments)) {
        if (attId && ITEMS[attId]) sum += ITEMS[attId].value;
      }
    }
  };
  addInst(profile.equipment.primary1);
  addInst(profile.equipment.primary2);
  addInst(profile.equipment.helmet);
  addInst(profile.equipment.armor);
  addInst(profile.equipment.jacket);
  addInst(profile.equipment.pants);
  addInst(profile.equipment.backpack);
  addInst(profile.equipment.tool);
  profile.equipment.quick.forEach(addInst);
  profile.backpackItems.forEach(addInst);
  profile.safePouch.forEach(addInst);
  profile.stash.forEach(addInst);

  // Add 50% of invested hideout cash
  for (const [modId, lvl] of Object.entries(profile.hideout) as Array<[HideoutModuleId, number]>) {
    const modDef = HIDEOUT_MODULES[modId];
    for (const u of modDef.levels) {
      if (u.level <= lvl) sum += Math.round(u.cashCost * 0.6);
    }
  }
  return sum;
}

export function addItemToList(
  list: ItemInstance[],
  capacity: number,
  incoming: ItemInstance
): boolean {
  const def = ITEMS[incoming.itemId];
  if (!def) return false;
  if (def.maxStack > 1) {
    for (const existing of list) {
      if (existing.itemId === incoming.itemId && existing.count < def.maxStack) {
        const space = def.maxStack - existing.count;
        const take = Math.min(space, incoming.count);
        existing.count += take;
        incoming.count -= take;
        if (incoming.count <= 0) return true;
      }
    }
  }
  while (incoming.count > 0) {
    if (list.length >= capacity) return false;
    const chunk = Math.min(def.maxStack, incoming.count);
    const copy: ItemInstance = {
      ...incoming,
      uid: incoming.count === chunk ? incoming.uid : makeItem(incoming.itemId, chunk).uid,
      count: chunk,
    };
    list.push(copy);
    incoming.count -= chunk;
  }
  return true;
}

export function countMaterialInStash(profile: PlayerProfile, itemId: string): number {
  let total = 0;
  for (const s of profile.stash) {
    if (s.itemId === itemId) total += s.count;
  }
  return total;
}

export function consumeMaterialFromStash(profile: PlayerProfile, itemId: string, needed: number): boolean {
  if (countMaterialInStash(profile, itemId) < needed) return false;
  let rem = needed;
  for (let i = profile.stash.length - 1; i >= 0 && rem > 0; i--) {
    const it = profile.stash[i];
    if (it.itemId !== itemId) continue;
    const take = Math.min(it.count, rem);
    it.count -= take;
    rem -= take;
    if (it.count <= 0) profile.stash.splice(i, 1);
  }
  return true;
}

export function upgradeHideoutModule(
  profile: PlayerProfile,
  moduleId: HideoutModuleId
): { ok: boolean; reason?: string } {
  const currentLvl = profile.hideout[moduleId] || 1;
  const modDef = HIDEOUT_MODULES[moduleId];
  const next = modDef.levels.find((l) => l.level === currentLvl + 1);
  if (!next) return { ok: false, reason: 'Модуль уже улучшен до максимума.' };
  if (next.requiresGeneratorLevel && profile.hideout.generator < next.requiresGeneratorLevel) {
    return { ok: false, reason: `Требуется Дизель-Энергоузел Ур.${next.requiresGeneratorLevel}.` };
  }
  if (profile.cash < next.cashCost) {
    return { ok: false, reason: 'Недостаточно средств для модернизации.' };
  }
  for (const m of next.materials) {
    if (countMaterialInStash(profile, m.itemId) < m.count) {
      return { ok: false, reason: `Не хватает ресурса в схроне: ${ITEMS[m.itemId]?.shortName || m.itemId}.` };
    }
  }
  profile.cash -= next.cashCost;
  for (const m of next.materials) {
    consumeMaterialFromStash(profile, m.itemId, m.count);
  }
  profile.hideout[moduleId] = next.level;
  profile.xp += 180 * next.level;
  profile.level = Math.max(1, Math.floor(1 + Math.sqrt(profile.xp / 280)));
  return { ok: true };
}

export function researchTechNode(
  profile: PlayerProfile,
  nodeId: string
): { ok: boolean; reason?: string } {
  if (profile.researchedNodes.includes(nodeId)) {
    return { ok: false, reason: 'Технология уже изучена.' };
  }
  const node = TECH_TREE.find((n) => n.id === nodeId);
  if (!node) return { ok: false, reason: 'Неизвестный узел.' };
  for (const req of node.requiresNodeIds) {
    if (!profile.researchedNodes.includes(req)) {
      return { ok: false, reason: 'Сначала изучите предыдущее звено ветки.' };
    }
  }
  if (node.requiresModule && profile.hideout[node.requiresModule.id] < node.requiresModule.level) {
    const mName = HIDEOUT_MODULES[node.requiresModule.id].name;
    return { ok: false, reason: `Требуется «${mName}» Ур.${node.requiresModule.level}.` };
  }
  if (profile.cash < node.cashCost) {
    return { ok: false, reason: 'Недостаточно средств на исследование.' };
  }
  for (const m of node.materials) {
    if (countMaterialInStash(profile, m.itemId) < m.count) {
      return { ok: false, reason: `В схроне не хватает: ${ITEMS[m.itemId]?.shortName || m.itemId}.` };
    }
  }
  profile.cash -= node.cashCost;
  for (const m of node.materials) {
    consumeMaterialFromStash(profile, m.itemId, m.count);
  }
  profile.researchedNodes.push(nodeId);
  profile.xp += 160 * node.tier;
  profile.level = Math.max(1, Math.floor(1 + Math.sqrt(profile.xp / 280)));
  return { ok: true };
}

export function isRecipeUnlocked(profile: PlayerProfile, recipeId: string): boolean {
  for (const nodeId of profile.researchedNodes) {
    const node = TECH_TREE.find((n) => n.id === nodeId);
    if (node?.unlocksRecipes.includes(recipeId)) return true;
  }
  return false;
}

export function craftItemInHideout(
  profile: PlayerProfile,
  recipeId: string
): { ok: boolean; reason?: string } {
  const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, reason: 'Рецепт не найден.' };
  if (!isRecipeUnlocked(profile, recipeId)) {
    return { ok: false, reason: 'Чертёж ещё не изучен в Лаборатории.' };
  }
  const genDiscount = [0, 0, 0.05, 0.1, 0.18][profile.hideout.generator] || 0;
  const finalCash = Math.round(recipe.cashCost * (1 - genDiscount));
  if (profile.cash < finalCash) {
    return { ok: false, reason: 'Недостаточно средств.' };
  }
  for (const ing of recipe.ingredients) {
    if (countMaterialInStash(profile, ing.itemId) < ing.count) {
      return { ok: false, reason: `Не хватает в схроне: ${ITEMS[ing.itemId]?.shortName || ing.itemId}.` };
    }
  }
  const stats = getDerivedStats(profile);
  const crafted = makeItem(recipe.outputItemId, recipe.outputCount);
  if (!addItemToList(profile.stash, stats.stashCapacity, crafted)) {
    return { ok: false, reason: 'Схрон базы переполнен!' };
  }
  profile.cash -= finalCash;
  for (const ing of recipe.ingredients) {
    consumeMaterialFromStash(profile, ing.itemId, ing.count);
  }
  profile.xp += 45;
  profile.level = Math.max(1, Math.floor(1 + Math.sqrt(profile.xp / 280)));
  return { ok: true };
}

export function applyRaidDeathPenalty(profile: PlayerProfile): void {
  // Lose carried gear & backpack items, keep Safe Pouch, Stash, Cash & Cosmetics!
  profile.equipment.primary1 = null;
  profile.equipment.primary2 = null;
  profile.equipment.helmet = null;
  profile.equipment.armor = null;
  profile.equipment.jacket = null;
  profile.equipment.pants = null;
  profile.equipment.backpack = null;
  profile.equipment.tool = null;
  profile.equipment.quick = [null, null, null];
  profile.backpackItems = [];

  // Emergency fallback kit if player has zero weapons left anywhere so they never get soft-locked!
  const hasAnyWeaponInStash = profile.stash.some((s) => ITEMS[s.itemId]?.category === 'weapon');
  if (!hasAnyWeaponInStash) {
    profile.equipment.primary1 = makeItem('pm_makarov', 1);
    profile.backpackItems.push(makeItem('ammo_9x19', 36));
    profile.equipment.quick[0] = makeItem('med_bandage', 2);
  }
}

export function performSeasonalWipe(
  profile: PlayerProfile
): { ok: boolean; reason?: string; newRank?: number; unlockedSummary?: string[] } {
  const netWorth = calculateNetWorth(profile);
  if (netWorth < WIPE_MIN_NET_WORTH) {
    return {
      ok: false,
      reason: `Для запуска Сезонного Вайпа («Федеральной облавы») капитал базы должен достичь ${WIPE_MIN_NET_WORTH.toLocaleString('ru-RU')} ₽ (сейчас ${netWorth.toLocaleString('ru-RU')} ₽).`,
    };
  }

  const nextRank = profile.prestige.rank + 1;
  const authorityGain = Math.max(100, Math.round(netWorth / 250));
  const unlockedSummary: string[] = [];

  profile.prestige.rank = nextRank;
  profile.prestige.totalWipes += 1;
  profile.prestige.authorityPoints += authorityGain;

  for (const t of TATTOO_CATALOG) {
    if (t.unlockRank <= nextRank && !profile.prestige.unlockedTattoos.includes(t.id)) {
      profile.prestige.unlockedTattoos.push(t.id);
      unlockedSummary.push(`Татуировка: «${t.name}»`);
      profile.appearance.tattooId = t.id;
    }
  }
  for (const c of CAMO_CATALOG) {
    if (c.unlockRank <= nextRank && !profile.prestige.unlockedCamos.includes(c.id)) {
      profile.prestige.unlockedCamos.push(c.id);
      unlockedSummary.push(`Форма: «${c.name}»`);
      profile.appearance.camoId = c.id;
    }
  }
  for (const wc of WEAPON_CAMOS) {
    if (wc.unlockRank <= nextRank && !profile.prestige.unlockedWeaponCamos.includes(wc.id)) {
      profile.prestige.unlockedWeaponCamos.push(wc.id);
      unlockedSummary.push(`Оружейный скин: «${wc.name}»`);
      profile.appearance.weaponCamoId = wc.id;
    }
  }
  for (const [mask, req] of Object.entries(MASK_UNLOCK_RANK) as Array<[MaskStyle, number]>) {
    if (req <= nextRank && !profile.prestige.unlockedMasks.includes(mask)) {
      profile.prestige.unlockedMasks.push(mask);
      unlockedSummary.push(`Маска оперативника: ${mask.toUpperCase()}`);
    }
  }

  profile.prestige.perks.bonusPouchSlots = Math.min(3, Math.floor((nextRank + 1) / 2));
  profile.prestige.perks.hackSpeedPct = Math.min(35, nextRank * 7);
  profile.prestige.perks.traderBonusPct = Math.min(30, nextRank * 6);
  profile.prestige.perks.startingCashBonus = nextRank * 1800;

  // Reset progression while keeping Prestige & Cosmetics!
  const starter = createStarterLoadout(
    profile.prestige.perks.startingCashBonus,
    profile.prestige.perks.bonusPouchSlots
  );
  profile.cash = starter.cash;
  profile.xp = 0;
  profile.level = 1;
  profile.equipment = starter.equipment;
  profile.backpackItems = starter.backpackItems;
  profile.safePouch = starter.safePouch;
  profile.stash = starter.stash;
  profile.hideout = {
    generator: 1,
    workbench: 1,
    cryptolab: 1,
    armory: 1,
    medbay: 1,
    stash: 1,
  };
  profile.researchedNodes = ['tech_lock_1', 'tech_weap_1', 'tech_armor_1', 'tech_med_1'];
  profile.contracts = FIXER_CONTRACTS.map((c) => ({
    contractId: c.id,
    progress: 0,
    completed: false,
    claimed: false,
  }));

  return { ok: true, newRank: nextRank, unlockedSummary };
}
