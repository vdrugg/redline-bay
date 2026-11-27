import {
  CharacterAppearance,
  DistrictId,
  GeneratedRaidMap,
  ItemInstance,
  PlayerEquipment,
  RaidSnapshot,
} from './types';

export const DEFAULT_LAN_PORT = 7777;
export const DEFAULT_UDP_DISCOVERY_PORT = 7778;

export interface DiscoveredLanLobby {
  hostIp: string;
  port: number;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  mode: 'hideout' | 'raid';
  districtId: DistrictId | null;
  lastSeenMs: number;
}

export interface PlayerSyncGearPayload {
  playerId: string;
  appearance: CharacterAppearance;
  maxHp: number;
  moveSpeedMult: number;
  noiseMult: number;
  bleedResistPct: number;
  hackSpeedMult: number;
  recoilMult: number;
  equipment: PlayerEquipment;
  backpackItems: ItemInstance[];
  safePouch: ItemInstance[];
}

export interface PlayerInputCmd {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  aimAngle: number;
  aimWorldX: number;
  aimWorldZ: number;
  sprinting: boolean;
  firing: boolean;
  reloadPressed: boolean;
  interactHeld: boolean;
  flashlightToggle: boolean;
  switchSlot: 0 | 1 | 2;
  useQuickSlot: -1 | 0 | 1 | 2;
  throwGrenade: boolean;
  calibratePulse: boolean; // spacebar/click pulse during safe cracking!
}

export type ClientToServerMsg =
  | { type: 'hello'; payload: PlayerSyncGearPayload }
  | { type: 'sync_gear'; payload: PlayerSyncGearPayload }
  | { type: 'input'; input: PlayerInputCmd }
  | { type: 'start_raid'; districtId: DistrictId; seed?: number }
  | { type: 'return_hideout' }
  | { type: 'take_container_item'; containerId: string; itemUid: string; toPouch?: boolean }
  | { type: 'drop_item'; item: ItemInstance }
  | { type: 'ping'; clientTs: number };

export type ServerToClientMsg =
  | {
      type: 'welcome';
      assignedPlayerId: string;
      hostName: string;
      mode: 'hideout' | 'raid';
      raidMap: GeneratedRaidMap | null;
    }
  | {
      type: 'lobby_roster';
      players: Array<{ id: string; callsign: string; prestigeRank: number; ready: boolean }>;
    }
  | {
      type: 'raid_started';
      districtId: DistrictId;
      raidMap: GeneratedRaidMap;
    }
  | {
      type: 'hideout_entered';
    }
  | {
      type: 'snapshot';
      snapshot: RaidSnapshot;
    }
  | {
      type: 'container_contents';
      containerId: string;
      label: string;
      items: ItemInstance[];
    }
  | {
      type: 'loot_granted';
      item: ItemInstance;
      toPouch: boolean;
    }
  | {
      type: 'raid_ended';
      playerId: string;
      outcome: 'extracted' | 'kia' | 'mia_timeout';
      kills: number;
      safesCracked: number;
      lootValue: number;
      xpGained: number;
      carriedEquipment: PlayerEquipment;
      carriedBackpack: ItemInstance[];
      carriedPouch: ItemInstance[];
    }
  | {
      type: 'pong';
      clientTs: number;
    };
