import { contextBridge, ipcRenderer } from 'electron';
import { DisplayMode, PlayerProfile } from '../shared/types';

contextBridge.exposeInMainWorld('redlineAPI', {
  isElectron: true,
  getNetworkInfo: () => ipcRenderer.invoke('redline:get-network-info'),
  launchMainGame: () => ipcRenderer.invoke('redline:launch-main-game'),
  closeWindow: () => ipcRenderer.invoke('redline:close-window'),
  setDisplayMode: (mode: DisplayMode) => ipcRenderer.invoke('redline:set-display-mode', mode),
  loadProfile: () => ipcRenderer.invoke('redline:load-profile'),
  saveProfile: (profile: PlayerProfile) => ipcRenderer.invoke('redline:save-profile', profile),
  startLanHost: (port: number, hostName: string) =>
    ipcRenderer.invoke('redline:start-lan-host', port, hostName),
  stopLanHost: () => ipcRenderer.invoke('redline:stop-lan-host'),
  updateLanHostMeta: (meta: { playerCount: number; mode: 'hideout' | 'raid'; districtId: string | null }) =>
    ipcRenderer.invoke('redline:update-lan-meta', meta),
  scanLanLobbies: () => ipcRenderer.invoke('redline:scan-lan-lobbies'),
});
