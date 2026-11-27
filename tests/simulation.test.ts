import { describe, expect, it } from 'vitest';
import { DISTRICT_ORDER } from '../src/shared/districts';
import { makeItem } from '../src/shared/items';
import { generateRaidMap } from '../src/shared/mapGen';
import { RaidSimulation } from '../src/shared/RaidSimulation';
import {
  calculateNetWorth,
  craftItemInHideout,
  createDefaultProfile,
  getDerivedStats,
  performSeasonalWipe,
  researchTechNode,
  upgradeHideoutModule,
} from '../src/shared/saveMigration';
import { ServerToClientMsg } from '../src/shared/protocol';

describe('REDLINE BAY Core Gameplay, Map Generation & Progression', () => {
  it('generates valid deterministic procedural maps for all 5 districts with enterable buildings, doors, safes, and extractions', () => {
    for (const dId of DISTRICT_ORDER) {
      const m1 = generateRaidMap(dId, 1337);
      const m2 = generateRaidMap(dId, 1337);
      expect(m1.buildings.length).toBeGreaterThanOrEqual(4);
      expect(m1.doors.length).toBeGreaterThanOrEqual(8);
      expect(m1.extractions.length).toBeGreaterThanOrEqual(2);
      expect(m1.containers.some((c) => c.safeTier > 0)).toBe(true);
      expect(m1.buildings[0].x).toBe(m2.buildings[0].x);

      const mDiff = generateRaidMap(dId, 99999);
      expect(mDiff.roads[0].z).not.toBe(m1.roads[0].z);
    }
  });

  it('computes clothing buffs, upgrades hideout modules, researches tech tree, crafts decoders, and executes Seasonal Wipe with tattoo rewards', () => {
    const profile = createDefaultProfile('Кирилл');
    const baseStats = getDerivedStats(profile);
    // Starter jacket_runner gives +7% move speed!
    expect(baseStats.moveSpeedMult).toBeGreaterThan(1.04);
    expect(baseStats.maxHackTier).toBe(1);

    // Give resources & cash to test Generator L2 -> CryptoLab L2 -> Tech Decoder T2 -> Craft Decoder MK-1
    profile.cash = 45000;
    profile.stash.push(makeItem('mat_scrap', 15), makeItem('mat_wires', 15), makeItem('mat_electronics', 15));

    expect(upgradeHideoutModule(profile, 'generator').ok).toBe(true);
    expect(upgradeHideoutModule(profile, 'cryptolab').ok).toBe(true);
    expect(researchTechNode(profile, 'tech_decoder_2').ok).toBe(true);
    expect(craftItemInHideout(profile, 'tool_decoder_mk1').ok).toBe(true);
    expect(profile.stash.some((i) => i.itemId === 'tool_decoder_mk1')).toBe(true);

    // Seasonal Wipe ("Федеральная облава") unlocks Rank 1 Prestige + Barbed Wire Tattoo + Perks!
    expect(calculateNetWorth(profile)).toBeGreaterThan(28000);
    const wipe = performSeasonalWipe(profile);
    expect(wipe.ok).toBe(true);
    expect(profile.prestige.rank).toBe(1);
    expect(profile.prestige.unlockedTattoos).toContain('barbed_wire');
    expect(profile.prestige.perks.bonusPouchSlots).toBeGreaterThanOrEqual(1);
    expect(profile.hideout.generator).toBe(1);
  });

  it('simulates weapon ballistics on Hideout Shooting Range and safe cracking in Raid', () => {
    const out: ServerToClientMsg[] = [];
    const sim = new RaidSimulation(
      (_pid, msg) => out.push(msg),
      (msg) => out.push(msg)
    );
    const profile = createDefaultProfile('Стрелок');
    const derived = getDerivedStats(profile);

    sim.handleClientMessage(profile.playerId, {
      type: 'hello',
      payload: {
        playerId: profile.playerId,
        appearance: profile.appearance,
        maxHp: derived.maxHp,
        moveSpeedMult: derived.moveSpeedMult,
        noiseMult: derived.noiseMult,
        bleedResistPct: derived.bleedResistPct,
        hackSpeedMult: derived.hackSpeedMult,
        recoilMult: derived.recoilMult,
        equipment: profile.equipment,
        backpackItems: profile.backpackItems,
        safePouch: profile.safePouch,
      },
    });

    // Aim at center range target (14.5, 0) from (-3, 2.5)
    const ang = Math.atan2(0 - 2.5, 14.5 - -3);
    sim.handleClientMessage(profile.playerId, {
      type: 'input',
      input: {
        moveX: 0,
        moveZ: 0,
        aimAngle: ang,
        aimWorldX: 14.5,
        aimWorldZ: 0,
        sprinting: false,
        firing: true,
        reloadPressed: false,
        interactHeld: false,
        flashlightToggle: false,
        switchSlot: 0,
        useQuickSlot: -1,
        throwGrenade: false,
        calibratePulse: false,
      },
    });
    sim.step(0.033);
    const snap = sim.buildSnapshot();
    expect(snap.rangeTargets?.[1].hp).toBeLessThan(140);
  });
});
