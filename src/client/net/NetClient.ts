import {
  ClientToServerMsg,
  PlayerSyncGearPayload,
  ServerToClientMsg,
} from '../../shared/protocol';
import { RaidSimulation } from '../../shared/RaidSimulation';

type ServerMsgHandler = (msg: ServerToClientMsg) => void;

export class GameNetClient {
  private mode: 'none' | 'local_solo' | 'lan_ws' = 'none';
  private localSim: RaidSimulation | null = null;
  private localTimer: number | null = null;
  private ws: WebSocket | null = null;
  private handlers = new Set<ServerMsgHandler>();
  private localPlayerId = '';
  public pingMs = 0;
  private pingTimer: number | null = null;
  public connectedAddress = 'SOLO';

  public onMessage(fn: ServerMsgHandler): () => void {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }

  private emit(msg: ServerToClientMsg) {
    for (const h of this.handlers) h(msg);
  }

  public startSolo(payload: PlayerSyncGearPayload) {
    this.disconnect();
    this.mode = 'local_solo';
    this.localPlayerId = payload.playerId;
    this.connectedAddress = 'ЛОКАЛЬНО (СОЛО)';
    this.pingMs = 1;

    this.localSim = new RaidSimulation(
      (_pid, msg) => this.emit(msg),
      (msg) => this.emit(msg)
    );
    this.localSim.handleClientMessage(payload.playerId, { type: 'hello', payload });
    this.emit({
      type: 'welcome',
      assignedPlayerId: payload.playerId,
      hostName: payload.appearance.callsign,
      mode: 'hideout',
      raidMap: null,
    });
    this.emit({
      type: 'lobby_roster',
      players: [{ id: payload.playerId, callsign: payload.appearance.callsign, prestigeRank: 0, ready: true }],
    });

    let last = performance.now();
    this.localTimer = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      this.localSim?.step(dt);
    }, 33);
  }

  public async connectLan(
    address: string,
    payload: PlayerSyncGearPayload
  ): Promise<{ ok: boolean; error?: string }> {
    this.disconnect();
    const normalized = address.includes(':') ? address : `${address}:7777`;
    const url = normalized.startsWith('ws://') ? normalized : `ws://${normalized}`;

    return new Promise((resolve) => {
      let settled = false;
      const socket = new WebSocket(url);
      this.ws = socket;
      this.mode = 'lan_ws';
      this.localPlayerId = payload.playerId;
      this.connectedAddress = normalized;

      const failTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          resolve({ ok: false, error: `Таймаут подключения к ${normalized}. Проверьте Wi-Fi / брандмауэр.` });
        }
      }, 4500);

      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'hello', payload } satisfies ClientToServerMsg));
        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'ping', clientTs: performance.now() });
        }, 1500);
      };

      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerToClientMsg;
          if (msg.type === 'welcome' && !settled) {
            settled = true;
            clearTimeout(failTimeout);
            resolve({ ok: true });
          }
          if (msg.type === 'pong') {
            this.pingMs = Math.max(1, Math.round(performance.now() - msg.clientTs));
            return;
          }
          this.emit(msg);
        } catch {}
      };

      socket.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(failTimeout);
          this.disconnect();
          resolve({ ok: false, error: `Не удалось подключиться к ${normalized}.` });
        }
      };

      socket.onclose = () => {
        if (!settled) {
          settled = true;
          clearTimeout(failTimeout);
          resolve({ ok: false, error: 'Соединение закрыто сервером.' });
        }
      };
    });
  }

  public send(msg: ClientToServerMsg) {
    if (this.mode === 'local_solo' && this.localSim) {
      this.localSim.handleClientMessage(this.localPlayerId, msg);
    } else if (this.mode === 'lan_ws' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public disconnect() {
    if (this.localTimer !== null) {
      clearInterval(this.localTimer);
      this.localTimer = null;
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.localSim = null;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.mode = 'none';
  }

  public isLanConnected(): boolean {
    return this.mode === 'lan_ws' && this.ws?.readyState === WebSocket.OPEN;
  }
}

export const netClient = new GameNetClient();
