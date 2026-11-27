import { DiscoveredLanLobby } from '../shared/protocol';
import { DisplayMode, PlayerProfile } from '../shared/types';

export interface RedlineBridgeAPI {
  isElectron: boolean;
  getNetworkInfo: () => Promise<{ ips: string[]; port: number }>;
  launchMainGame: () => Promise<void>;
  closeWindow: () => Promise<void>;
  setDisplayMode: (mode: DisplayMode) => Promise<void>;
  loadProfile: () => Promise<PlayerProfile | null>;
  saveProfile: (profile: PlayerProfile) => Promise<boolean>;
  startLanHost: (port: number, hostName: string) => Promise<{ ok: boolean; port: number; ips: string[]; error?: string }>;
  stopLanHost: () => Promise<void>;
  updateLanHostMeta: (meta: { playerCount: number; mode: 'hideout' | 'raid'; districtId: string | null }) => Promise<void>;
  scanLanLobbies: () => Promise<DiscoveredLanLobby[]>;
}

declare global {
  interface Window {
    redlineAPI?: RedlineBridgeAPI;
  }
}
