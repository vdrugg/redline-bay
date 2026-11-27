import './ui/styles.css';
import { PlayerSyncGearPayload, ServerToClientMsg } from '../shared/protocol';
import { updateContractMetricsOnRaidEnd } from '../shared/RaidSimulation';
import {
  applyRaidDeathPenalty,
  createDefaultProfile,
  getDerivedStats,
  migrateProfile,
} from '../shared/saveMigration';
import {
  DistrictId,
  GeneratedRaidMap,
  PlayerProfile,
  RaidSnapshot,
} from '../shared/types';
import { soundEngine } from './audio/SoundEngine';
import { netClient } from './net/NetClient';
import { HIDEOUT_STATIONS, WorldRenderer } from './render/WorldRenderer';
import { settingsStore } from './settings/SettingsManager';
import { HideoutModal, HideoutTab } from './ui/HideoutUI';
import { ActiveLootContext, InventoryModal } from './ui/InventoryModal';
import { MainMenuUI } from './ui/MainMenuUI';
import { RaidHUD } from './ui/RaidHUD';
import { SettingsModal } from './ui/SettingsModal';

const LOCAL_SAVE_KEY = 'redline_bay_profile_v1';

class RedlineBayApp {
  private canvasWrap = document.getElementById('canvas-wrap')!;
  private uiRoot = document.getElementById('ui-root')!;
  private hudRoot = document.createElement('div');
  private modalRoot = document.createElement('div');

  private profile!: PlayerProfile;
  private world!: WorldRenderer;
  private mainMenu = new MainMenuUI();
  private hud = new RaidHUD();
  private settingsModal = new SettingsModal();
  private invModal = new InventoryModal();
  private hideoutModal = new HideoutModal();

  private appState: 'menu' | 'hideout' | 'raid' = 'menu';
  private activeOverlay: 'none' | 'inventory' | 'hideout' | 'settings' | 'debrief' = 'none';
  private latestSnapshot: RaidSnapshot | null = null;
  private activeRaidMap: GeneratedRaidMap | null = null;
  private activeLootCtx: ActiveLootContext | null = null;

  // Input state
  private keysDown = new Set<string>();
  private mouseNdcX = 0;
  private mouseNdcY = 0;
  private mouseLeftDown = false;
  private pendingReload = false;
  private pendingFlashlight = false;
  private pendingSwitchSlot: 0 | 1 | 2 = 0;
  private pendingQuickSlot: -1 | 0 | 1 | 2 = -1;
  private pendingGrenade = false;
  private pendingCalibratePulse = false;

  // Frame timing & telemetry
  private lastFrameTime = performance.now();
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private frameMs = 16.6;

  public async boot() {
    this.uiRoot.appendChild(this.hudRoot);
    this.uiRoot.appendChild(this.modalRoot);

    this.profile = await this.loadProfile();
    this.world = new WorldRenderer(this.canvasWrap, settingsStore.get());

    settingsStore.subscribe((next) => {
      this.world.applySettings(next, this.profile);
    });

    netClient.onMessage((msg) => this.handleServerMessage(msg));
    this.bindInputListeners();

    this.enterMainMenu();
    requestAnimationFrame((ts) => this.frameLoop(ts));
  }

  private async loadProfile(): Promise<PlayerProfile> {
    if (window.redlineAPI?.loadProfile) {
      const disk = await window.redlineAPI.loadProfile();
      if (disk) return migrateProfile(disk);
    }
    try {
      const raw = localStorage.getItem(LOCAL_SAVE_KEY);
      if (raw) return migrateProfile(JSON.parse(raw));
    } catch {}
    return createDefaultProfile();
  }

  private saveProfile() {
    try {
      localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(this.profile));
    } catch {}
    if (window.redlineAPI?.saveProfile) {
      window.redlineAPI.saveProfile(this.profile).catch(() => {});
    }
  }

  private buildSyncPayload(): PlayerSyncGearPayload {
    const derived = getDerivedStats(this.profile);
    return {
      playerId: this.profile.playerId,
      appearance: this.profile.appearance,
      maxHp: derived.maxHp,
      moveSpeedMult: derived.moveSpeedMult,
      noiseMult: derived.noiseMult,
      bleedResistPct: derived.bleedResistPct,
      hackSpeedMult: derived.hackSpeedMult,
      recoilMult: derived.recoilMult,
      equipment: this.profile.equipment,
      backpackItems: this.profile.backpackItems,
      safePouch: this.profile.safePouch,
    };
  }

  public enterMainMenu() {
    netClient.disconnect();
    if (window.redlineAPI?.stopLanHost) {
      window.redlineAPI.stopLanHost().catch(() => {});
    }
    this.appState = 'menu';
    this.activeOverlay = 'none';
    this.latestSnapshot = null;
    this.activeRaidMap = null;
    this.hud.unmount(this.hudRoot);
    this.modalRoot.innerHTML = '';

    this.world.buildMenuDiorama(this.profile);
    this.renderMainMenu();
  }

  private renderMainMenu() {
    this.mainMenu.render(this.hudRoot, this.profile, {
      onPlaySolo: () => {
        soundEngine.startAmbientLoop();
        netClient.startSolo(this.buildSyncPayload());
        this.transitionToHideoutScene();
      },
      onHostLan: async () => {
        soundEngine.startAmbientLoop();
        if (window.redlineAPI?.startLanHost) {
          const hostRes = await window.redlineAPI.startLanHost(7777, this.profile.appearance.callsign);
          if (!hostRes.ok) return hostRes;
          const joinRes = await netClient.connectLan(`127.0.0.1:${hostRes.port}`, this.buildSyncPayload());
          if (!joinRes.ok) return { ok: false, ips: hostRes.ips, port: hostRes.port, error: joinRes.error };
          this.transitionToHideoutScene();
          return hostRes;
        } else {
          // Browser fallback: run local solo session
          netClient.startSolo(this.buildSyncPayload());
          this.transitionToHideoutScene();
          return { ok: true, ips: ['127.0.0.1'], port: 7777 };
        }
      },
      onJoinLan: async (addr: string) => {
        soundEngine.startAmbientLoop();
        const res = await netClient.connectLan(addr, this.buildSyncPayload());
        if (res.ok) {
          if (this.activeRaidMap) {
            this.transitionToRaidScene(this.activeRaidMap);
          } else {
            this.transitionToHideoutScene();
          }
        }
        return res;
      },
      onOpenCustomize: () => {
        this.activeOverlay = 'hideout';
        this.hideoutModal.activeTab = 'prestige';
        this.openHideoutOverlay('prestige');
      },
      onOpenSettings: () => this.openSettingsOverlay(),
      onQuit: () => {
        if (window.redlineAPI?.closeWindow) window.redlineAPI.closeWindow();
      },
    });
  }

  private transitionToHideoutScene() {
    this.appState = 'hideout';
    this.activeOverlay = 'none';
    this.activeRaidMap = null;
    this.activeLootCtx = null;
    this.modalRoot.innerHTML = '';

    this.world.buildHideoutWorld(this.profile);
    this.mountHud();
  }

  private transitionToRaidScene(map: GeneratedRaidMap) {
    this.appState = 'raid';
    this.activeOverlay = 'none';
    this.activeRaidMap = map;
    this.activeLootCtx = null;
    this.modalRoot.innerHTML = '';

    this.profile.stats.raidsEntered += 1;
    this.saveProfile();

    this.world.buildRaidWorld(map);
    this.mountHud();
  }

  private mountHud() {
    this.hud.mount(this.hudRoot, {
      onOpenHideoutTab: (tab) => this.openHideoutOverlay(tab),
      onOpenInventory: () => this.toggleInventoryOverlay(),
      onOpenSettings: () => this.openSettingsOverlay(),
      onLeaveToMenu: () => this.enterMainMenu(),
    });
  }

  public openSettingsOverlay() {
    this.activeOverlay = 'settings';
    this.settingsModal.render(this.modalRoot, () => {
      this.activeOverlay = 'none';
    });
  }

  public openHideoutOverlay(tab: HideoutTab) {
    if (this.appState === 'raid') return;
    this.activeOverlay = 'hideout';
    this.hideoutModal.activeTab = tab;
    this.hideoutModal.render(
      this.modalRoot,
      this.profile,
      (rebuild3D) => {
        this.saveProfile();
        netClient.send({ type: 'sync_gear', payload: this.buildSyncPayload() });
        if (rebuild3D && this.appState === 'hideout') {
          this.world.buildHideoutWorld(this.profile);
        }
      },
      (districtId: DistrictId) => {
        this.activeOverlay = 'none';
        netClient.send({ type: 'sync_gear', payload: this.buildSyncPayload() });
        netClient.send({ type: 'start_raid', districtId });
      },
      () => {
        this.activeOverlay = 'none';
        if (this.appState === 'menu') {
          this.world.buildMenuDiorama(this.profile);
          this.renderMainMenu();
        }
      }
    );
  }

  public toggleInventoryOverlay() {
    if (this.appState === 'menu') return;
    if (this.activeOverlay === 'inventory') {
      this.invModal.close(this.modalRoot);
      this.activeOverlay = 'none';
      this.activeLootCtx = null;
      return;
    }

    this.activeOverlay = 'inventory';
    this.invModal.render(
      this.modalRoot,
      this.profile,
      this.appState === 'raid',
      this.activeLootCtx,
      () => {
        this.saveProfile();
        netClient.send({ type: 'sync_gear', payload: this.buildSyncPayload() });
      },
      (droppedItem) => {
        netClient.send({ type: 'drop_item', item: droppedItem });
      },
      () => {
        this.activeOverlay = 'none';
        this.activeLootCtx = null;
      }
    );
  }

  private handleServerMessage(msg: ServerToClientMsg) {
    if (msg.type === 'welcome') {
      if (msg.mode === 'raid' && msg.raidMap) {
        this.transitionToRaidScene(msg.raidMap);
      }
      return;
    }

    if (msg.type === 'raid_started') {
      this.transitionToRaidScene(msg.raidMap);
      return;
    }

    if (msg.type === 'hideout_entered') {
      if (this.activeOverlay !== 'debrief') {
        this.transitionToHideoutScene();
      }
      return;
    }

    if (msg.type === 'snapshot') {
      this.latestSnapshot = msg.snapshot;
      const localActor = msg.snapshot.actors.find((a) => a.id === this.profile.playerId);
      this.world.consumeSnapshotEvents(msg.snapshot.events, msg.snapshot.sounds, localActor);
      return;
    }

    if (msg.type === 'container_contents') {
      this.activeLootCtx = {
        containerId: msg.containerId,
        label: msg.label,
        items: msg.items,
        onTakeItem: (itemUid, toPouch) => {
          netClient.send({
            type: 'take_container_item',
            containerId: msg.containerId,
            itemUid,
            toPouch,
          });
        },
      };
      if (this.activeOverlay !== 'inventory') {
        this.toggleInventoryOverlay();
      } else {
        this.invModal.render(
          this.modalRoot,
          this.profile,
          true,
          this.activeLootCtx,
          () => this.saveProfile(),
          (it) => netClient.send({ type: 'drop_item', item: it }),
          () => {
            this.activeOverlay = 'none';
            this.activeLootCtx = null;
          }
        );
      }
      return;
    }

    if (msg.type === 'loot_granted') {
      if (msg.toPouch) {
        this.profile.safePouch.push(msg.item);
      } else {
        this.profile.backpackItems.push(msg.item);
      }
      this.saveProfile();
      return;
    }

    if (msg.type === 'raid_ended' && msg.playerId === this.profile.playerId) {
      if (this.activeOverlay === 'inventory') {
        this.invModal.close(this.modalRoot);
      }
      this.activeOverlay = 'debrief';

      if (msg.outcome === 'extracted') {
        this.profile.equipment = msg.carriedEquipment;
        this.profile.backpackItems = msg.carriedBackpack;
        this.profile.safePouch = msg.carriedPouch;
        this.profile.stats.raidsExtracted += 1;
        this.profile.prestige.lifetimeRaidsWon += 1;
        this.profile.prestige.lifetimeExtractedValue += msg.lootValue;
      } else {
        this.profile.safePouch = msg.carriedPouch;
        applyRaidDeathPenalty(this.profile);
      }

      this.profile.stats.kills += msg.kills;
      this.profile.stats.safesCracked += msg.safesCracked;
      this.profile.xp += msg.xpGained;
      this.profile.level = Math.max(1, Math.floor(1 + Math.sqrt(this.profile.xp / 280)));

      updateContractMetricsOnRaidEnd(
        this.profile.contracts,
        msg.outcome,
        msg.kills,
        msg.safesCracked
      );
      this.saveProfile();

      this.hud.renderDebriefModal(
        this.modalRoot,
        {
          outcome: msg.outcome,
          kills: msg.kills,
          safesCracked: msg.safesCracked,
          lootValue: msg.lootValue,
          xpGained: msg.xpGained,
        },
        () => {
          this.activeOverlay = 'none';
          netClient.send({ type: 'sync_gear', payload: this.buildSyncPayload() });
          netClient.send({ type: 'return_hideout' });
          this.transitionToHideoutScene();
        }
      );
    }
  }

  private bindInputListeners() {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      const kb = settingsStore.get().keybinds;
      if (e.code === kb.inventory) {
        e.preventDefault();
        this.toggleInventoryOverlay();
        return;
      }
      if (e.code === 'Escape') {
        if (this.activeOverlay === 'inventory') {
          this.invModal.close(this.modalRoot);
          this.activeOverlay = 'none';
        } else if (this.activeOverlay === 'hideout') {
          this.hideoutModal.close(this.modalRoot);
          this.activeOverlay = 'none';
        } else if (this.activeOverlay === 'settings') {
          this.modalRoot.innerHTML = '';
          this.activeOverlay = 'none';
        } else if (this.appState !== 'menu') {
          this.openSettingsOverlay();
        }
        return;
      }

      this.keysDown.add(e.code);

      if (this.activeOverlay !== 'none') return;

      if (e.code === kb.reload) this.pendingReload = true;
      if (e.code === kb.flashlight) this.pendingFlashlight = true;
      if (e.code === 'Digit1') this.pendingSwitchSlot = 1;
      if (e.code === 'Digit2') this.pendingSwitchSlot = 2;
      if (e.code === kb.quick4) this.pendingQuickSlot = 0;
      if (e.code === kb.quick5) this.pendingQuickSlot = 1;
      if (e.code === kb.quick6) this.pendingQuickSlot = 2;
      if (e.code === kb.grenade) this.pendingGrenade = true;
      if (e.code === 'Space') {
        e.preventDefault();
        this.pendingCalibratePulse = true;
      }

      // Hideout station proximity interaction on [E]
      if (e.code === kb.interact && this.appState === 'hideout' && this.latestSnapshot) {
        const local = this.latestSnapshot.actors.find((a) => a.id === this.profile.playerId);
        if (local) {
          for (const st of HIDEOUT_STATIONS) {
            if (Math.hypot(local.x - st.x, local.z - st.z) <= st.radius) {
              if (st.id === 'raid_map') this.openHideoutOverlay('raids');
              else if (st.id === 'stash') this.toggleInventoryOverlay();
              else if (st.id === 'workbench') this.openHideoutOverlay('craft');
              else if (st.id === 'cryptolab') this.openHideoutOverlay('tech');
              else this.openHideoutOverlay('modules');
              break;
            }
          }
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('pointermove', (e) => {
      this.mouseNdcX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseNdcY = -(e.clientY / window.innerHeight) * 2 + 1;
    });

    this.canvasWrap.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && this.activeOverlay === 'none') {
        this.mouseLeftDown = true;
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) this.mouseLeftDown = false;
    });
  }

  private computeProximityPrompt(): string | null {
    if (!this.latestSnapshot) return null;
    const local = this.latestSnapshot.actors.find((a) => a.id === this.profile.playerId);
    if (!local) return null;

    if (this.appState === 'hideout') {
      for (const st of HIDEOUT_STATIONS) {
        if (Math.hypot(local.x - st.x, local.z - st.z) <= st.radius) {
          return st.label;
        }
      }
      if (local.x > 4.6) {
        return 'ОГНЕВОЙ РУБЕЖ СТРЕЛЬБИЩА — ЛКМ для отстрела мишеней';
      }
      return null;
    }

    if (this.appState === 'raid' && this.activeRaidMap) {
      // Teammate revive prompt
      for (const a of this.latestSnapshot.actors) {
        if (a.isPlayer && a.id !== local.id && a.downed && Math.hypot(a.x - local.x, a.z - local.z) <= 2.5) {
          return `Удерживай <strong>[E]</strong> — Поднять раненого ${a.name} (${a.reviveProgress}%)`;
        }
      }
      // Door prompt
      for (const d of this.activeRaidMap.doors) {
        if (Math.hypot(d.x - local.x, d.z - local.z) <= 2.35) {
          const sd = this.latestSnapshot.doors.find((x) => x.id === d.id);
          const locked = sd ? sd.lockedTier : d.lockedTier;
          return locked > 0
            ? `Нажми <strong>[E]</strong> — Вскрыть гермодверь (Т${locked})`
            : `Нажми <strong>[E]</strong> — ${sd?.open ? 'Закрыть' : 'Открыть'} дверь`;
        }
      }
      // Container / Safe prompt
      for (const c of this.activeRaidMap.containers) {
        if (Math.hypot(c.x - local.x, c.z - local.z) <= 2.65) {
          const sc = this.latestSnapshot.containers.find((x) => x.id === c.id);
          if (sc?.locked) {
            return `Зажми <strong>[E]</strong> — Вскрыть «${c.label}» (нужен прибор Т${c.safeTier}+)`;
          }
          return `Нажми <strong>[E]</strong> — Обыскать «${c.label}»`;
        }
      }
    }
    return null;
  }

  private frameLoop(now: number) {
    requestAnimationFrame((ts) => this.frameLoop(ts));

    const settings = settingsStore.get();
    const minFrameInterval = settings.fpsCap > 0 ? 1000 / settings.fpsCap : 0;
    const elapsedMs = now - this.lastFrameTime;
    if (minFrameInterval > 0 && elapsedMs < minFrameInterval - 0.5) {
      return;
    }

    const dt = Math.min(0.06, elapsedMs / 1000);
    this.lastFrameTime = now;

    // Telemetry calculation (ignore scene-load spikes > 220ms)
    if (elapsedMs < 220) {
      this.fpsAccum += elapsedMs;
      this.fpsFrames += 1;
      if (this.fpsAccum >= 400) {
        this.currentFps = Math.round((this.fpsFrames * 1000) / this.fpsAccum);
        this.frameMs = Number((this.fpsAccum / this.fpsFrames).toFixed(1));
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }
    }

    if (this.appState === 'menu') {
      this.world.updateMenuFrame(dt, this.profile);
      return;
    }

    // Send local player input command
    const localActor = this.latestSnapshot?.actors.find((a) => a.id === this.profile.playerId);
    if (localActor && this.activeOverlay === 'none') {
      const kb = settings.keybinds;
      const moveX = (this.keysDown.has(kb.moveRight) ? 1 : 0) - (this.keysDown.has(kb.moveLeft) ? 1 : 0);
      const moveZ = (this.keysDown.has(kb.moveDown) ? 1 : 0) - (this.keysDown.has(kb.moveUp) ? 1 : 0);
      const aimWorld = this.world.screenToWorldGround(this.mouseNdcX, this.mouseNdcY);
      const aimAngle = Math.atan2(aimWorld.z - localActor.z, aimWorld.x - localActor.x);

      netClient.send({
        type: 'input',
        input: {
          moveX,
          moveZ,
          aimAngle,
          aimWorldX: aimWorld.x,
          aimWorldZ: aimWorld.z,
          sprinting: this.keysDown.has(kb.sprint),
          firing: this.mouseLeftDown,
          reloadPressed: this.pendingReload,
          interactHeld: this.keysDown.has(kb.interact),
          flashlightToggle: this.pendingFlashlight,
          switchSlot: this.pendingSwitchSlot,
          useQuickSlot: this.pendingQuickSlot,
          throwGrenade: this.pendingGrenade,
          calibratePulse: this.pendingCalibratePulse,
        },
      });
    } else if (localActor) {
      // Stop movement when UI modal is open
      netClient.send({
        type: 'input',
        input: {
          moveX: 0,
          moveZ: 0,
          aimAngle: localActor.aimAngle,
          aimWorldX: localActor.x + 1,
          aimWorldZ: localActor.z,
          sprinting: false,
          firing: false,
          reloadPressed: false,
          interactHeld: false,
          flashlightToggle: false,
          switchSlot: 0,
          useQuickSlot: -1,
          throwGrenade: false,
          calibratePulse: false,
        },
      });
    }

    this.pendingReload = false;
    this.pendingFlashlight = false;
    this.pendingSwitchSlot = 0;
    this.pendingQuickSlot = -1;
    this.pendingGrenade = false;
    this.pendingCalibratePulse = false;

    this.world.updateWorldFrame(
      dt,
      this.latestSnapshot,
      this.profile.playerId,
      this.mouseNdcX,
      this.mouseNdcY
    );

    const telemetryStr = settings.showTelemetry
      ? `${this.currentFps} FPS · ${this.frameMs} мс · DrawCalls: ${this.world.pipeline.getDrawCalls()} · Ping: ${netClient.pingMs} мс · ${settings.preset.toUpperCase()}`
      : '';

    this.hud.update(
      this.latestSnapshot,
      this.profile,
      this.profile.playerId,
      this.activeRaidMap,
      this.computeProximityPrompt(),
      telemetryStr,
      netClient.connectedAddress
    );
  }

  // Automation / Visual QA helper API
  public installQaBridge() {
    (window as unknown as Record<string, unknown>).__REDLINE_QA__ = {
      enterHideout: () => {
        netClient.startSolo(this.buildSyncPayload());
        this.transitionToHideoutScene();
      },
      startRaid: (districtId: DistrictId, seed = 424242) => {
        if (this.appState === 'menu') {
          netClient.startSolo(this.buildSyncPayload());
          this.transitionToHideoutScene();
        }
        netClient.send({ type: 'start_raid', districtId, seed });
      },
      openInventory: () => {
        if (this.activeOverlay !== 'inventory') this.toggleInventoryOverlay();
      },
      openHideoutTab: (tab: HideoutTab) => this.openHideoutOverlay(tab),
      openSettings: () => this.openSettingsOverlay(),
      closeModals: () => {
        this.invModal.close(this.modalRoot);
        this.hideoutModal.close(this.modalRoot);
        this.modalRoot.innerHTML = '';
        this.activeOverlay = 'none';
      },
      setPreset: (preset: 'minimal' | 'medium' | 'high' | 'ultra') => {
        settingsStore.applyPreset(preset);
      },
    };
  }
}

const app = new RedlineBayApp();
app.boot().then(() => app.installQaBridge());
