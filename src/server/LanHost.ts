import dgram from 'node:dgram';
import os from 'node:os';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ClientToServerMsg,
  DEFAULT_LAN_PORT,
  DEFAULT_UDP_DISCOVERY_PORT,
  DiscoveredLanLobby,
  ServerToClientMsg,
} from '../shared/protocol';
import { RaidSimulation } from '../shared/RaidSimulation';

export function getLocalLanIPs(): string[] {
  const nets = os.networkInterfaces();
  const realIps: string[] = [];
  const fallbackIps: string[] = [];

  for (const [name, list] of Object.entries(nets)) {
    if (!list) continue;
    const lower = name.toLowerCase();
    const isVirtual =
      lower.includes('wsl') ||
      lower.includes('vethernet') ||
      lower.includes('hyper-v') ||
      lower.includes('virtualbox') ||
      lower.includes('vmware') ||
      lower.includes('docker');

    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        if (isVirtual) fallbackIps.push(info.address);
        else realIps.push(info.address);
      }
    }
  }
  return realIps.length > 0 ? realIps : fallbackIps.length > 0 ? fallbackIps : ['127.0.0.1'];
}

export class AuthoritativeLanServer {
  private wss: WebSocketServer | null = null;
  private udpSocket: dgram.Socket | null = null;
  private sim: RaidSimulation;
  private clients = new Map<string, WebSocket>();
  private rosterMeta = new Map<string, { callsign: string; prestigeRank: number }>();
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private hostName = 'Хост';
  private port = DEFAULT_LAN_PORT;

  constructor() {
    this.sim = new RaidSimulation(
      (playerId, msg) => this.sendTo(playerId, msg),
      (msg) => this.broadcast(msg)
    );
  }

  public async start(port = DEFAULT_LAN_PORT, hostName = 'Оперативник'): Promise<{ port: number; ips: string[] }> {
    await this.stop();
    this.port = port;
    this.hostName = hostName;

    this.sim = new RaidSimulation(
      (playerId, msg) => this.sendTo(playerId, msg),
      (msg) => this.broadcast(msg)
    );

    await new Promise<void>((resolve, reject) => {
      const server = new WebSocketServer({ host: '0.0.0.0', port });
      server.once('listening', () => {
        this.wss = server;
        resolve();
      });
      server.once('error', (err) => reject(err));
    });

    this.wss!.on('connection', (ws) => {
      let boundPlayerId: string | null = null;

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw)) as ClientToServerMsg;
          if (msg.type === 'hello') {
            boundPlayerId = msg.payload.playerId;
            this.clients.set(boundPlayerId, ws);
            this.rosterMeta.set(boundPlayerId, {
              callsign: msg.payload.appearance.callsign,
              prestigeRank: 0,
            });
            this.sim.handleClientMessage(boundPlayerId, msg);
            this.sendRaw(ws, {
              type: 'welcome',
              assignedPlayerId: boundPlayerId,
              hostName: this.hostName,
              mode: this.sim.getMode(),
              raidMap: this.sim.getRaidMap(),
            });
            this.broadcastRoster();
            return;
          }
          if (boundPlayerId) {
            this.sim.handleClientMessage(boundPlayerId, msg);
          }
        } catch {
          // ignore malformed packet
        }
      });

      ws.on('close', () => {
        if (boundPlayerId) {
          this.clients.delete(boundPlayerId);
          this.rosterMeta.delete(boundPlayerId);
          this.sim.removePlayer(boundPlayerId);
          this.broadcastRoster();
        }
      });
    });

    // UDP Auto-Discovery responder on port 7778
    try {
      const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      udp.on('message', (buf, rinfo) => {
        const text = buf.toString('utf8');
        if (text === 'REDLINE_BAY_DISCOVER_V1') {
          const reply = JSON.stringify({
            magic: 'REDLINE_BAY_LOBBY_V1',
            port: this.port,
            hostName: this.hostName,
            playerCount: this.clients.size,
            maxPlayers: 4,
            mode: this.sim.getMode(),
            districtId: this.sim.getDistrictId(),
          });
          udp.send(reply, rinfo.port, rinfo.address);
        }
      });
      udp.on('error', () => {});
      udp.bind(DEFAULT_UDP_DISCOVERY_PORT, '0.0.0.0');
      this.udpSocket = udp;
    } catch {
      // Non-fatal if UDP port already in use on same machine
    }

    let last = Date.now();
    this.tickInterval = setInterval(() => {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      this.sim.step(dt);
    }, 33); // ~30 Hz authoritative simulation

    return { port: this.port, ips: getLocalLanIPs() };
  }

  public async stop(): Promise<void> {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    if (this.udpSocket) {
      try {
        this.udpSocket.close();
      } catch {}
      this.udpSocket = null;
    }
    for (const ws of this.clients.values()) {
      try {
        ws.close();
      } catch {}
    }
    this.clients.clear();
    this.rosterMeta.clear();
    if (this.wss) {
      await new Promise<void>((resolve) => this.wss!.close(() => resolve()));
      this.wss = null;
    }
  }

  private broadcastRoster() {
    const players = Array.from(this.rosterMeta.entries()).map(([id, m]) => ({
      id,
      callsign: m.callsign,
      prestigeRank: m.prestigeRank,
      ready: true,
    }));
    this.broadcast({ type: 'lobby_roster', players });
  }

  private sendRaw(ws: WebSocket, msg: ServerToClientMsg) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private sendTo(playerId: string, msg: ServerToClientMsg) {
    const ws = this.clients.get(playerId);
    if (ws) this.sendRaw(ws, msg);
  }

  private broadcast(msg: ServerToClientMsg) {
    const payload = JSON.stringify(msg);
    for (const ws of this.clients.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}

export async function scanForLanLobbies(timeoutMs = 650): Promise<DiscoveredLanLobby[]> {
  return new Promise((resolve) => {
    const found = new Map<string, DiscoveredLanLobby>();
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });

    sock.on('message', (buf, rinfo) => {
      try {
        const parsed = JSON.parse(buf.toString('utf8'));
        if (parsed?.magic === 'REDLINE_BAY_LOBBY_V1') {
          const key = `${rinfo.address}:${parsed.port}`;
          found.set(key, {
            hostIp: rinfo.address,
            port: parsed.port,
            hostName: parsed.hostName || 'Хост',
            playerCount: parsed.playerCount || 1,
            maxPlayers: parsed.maxPlayers || 4,
            mode: parsed.mode || 'hideout',
            districtId: parsed.districtId || null,
            lastSeenMs: Date.now(),
          });
        }
      } catch {}
    });

    sock.on('error', () => {
      try {
        sock.close();
      } catch {}
      resolve(Array.from(found.values()));
    });

    sock.bind(0, () => {
      try {
        sock.setBroadcast(true);
        const probe = Buffer.from('REDLINE_BAY_DISCOVER_V1', 'utf8');
        sock.send(probe, DEFAULT_UDP_DISCOVERY_PORT, '255.255.255.255');
        sock.send(probe, DEFAULT_UDP_DISCOVERY_PORT, '127.0.0.1');
        // Also broadcast on each local subnet .255 for mobile hotspots!
        for (const ip of getLocalLanIPs()) {
          const parts = ip.split('.');
          if (parts.length === 4) {
            parts[3] = '255';
            sock.send(probe, DEFAULT_UDP_DISCOVERY_PORT, parts.join('.'));
          }
        }
      } catch {}
    });

    setTimeout(() => {
      try {
        sock.close();
      } catch {}
      resolve(Array.from(found.values()));
    }, timeoutMs);
  });
}
