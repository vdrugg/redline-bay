import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { AuthoritativeLanServer, scanForLanLobbies } from '../src/server/LanHost';
import { createDefaultProfile, getDerivedStats } from '../src/shared/saveMigration';
import { ServerToClientMsg } from '../src/shared/protocol';

describe('REDLINE BAY LAN Multiplayer & UDP Auto-Discovery', () => {
  it('hosts a 2-player LAN lobby, responds to UDP discovery, and syncs co-op raid deployment', async () => {
    const server = new AuthoritativeLanServer();
    const testPort = 17888;
    await server.start(testPort, 'Хост-Кирилл');

    try {
      // Verify UDP Broadcast discovery works on localhost/LAN
      const lobbies = await scanForLanLobbies(350);
      expect(lobbies.some((l) => l.port === testPort)).toBe(true);

      const connectTestClient = (name: string) =>
        new Promise<{ ws: WebSocket; messages: ServerToClientMsg[]; playerId: string }>((resolve, reject) => {
          const p = createDefaultProfile(name);
          const d = getDerivedStats(p);
          const messages: ServerToClientMsg[] = [];
          const ws = new WebSocket(`ws://127.0.0.1:${testPort}`);

          ws.on('open', () => {
            ws.send(
              JSON.stringify({
                type: 'hello',
                payload: {
                  playerId: p.playerId,
                  appearance: p.appearance,
                  maxHp: d.maxHp,
                  moveSpeedMult: d.moveSpeedMult,
                  noiseMult: d.noiseMult,
                  bleedResistPct: d.bleedResistPct,
                  hackSpeedMult: d.hackSpeedMult,
                  recoilMult: d.recoilMult,
                  equipment: p.equipment,
                  backpackItems: p.backpackItems,
                  safePouch: p.safePouch,
                },
              })
            );
          });

          ws.on('message', (raw) => {
            const msg = JSON.parse(String(raw)) as ServerToClientMsg;
            messages.push(msg);
            if (msg.type === 'welcome') {
              resolve({ ws, messages, playerId: p.playerId });
            }
          });
          ws.on('error', reject);
        });

      const c1 = await connectTestClient('Кирилл');
      const c2 = await connectTestClient('Напарник');

      // Host triggers co-op Raid into South Docks
      c1.ws.send(JSON.stringify({ type: 'start_raid', districtId: 'south_docks', seed: 777 }));

      await new Promise((r) => setTimeout(r, 120));

      expect(c1.messages.some((m) => m.type === 'raid_started')).toBe(true);
      expect(c2.messages.some((m) => m.type === 'raid_started')).toBe(true);

      const snapMsg = [...c2.messages].reverse().find((m) => m.type === 'snapshot');
      expect(snapMsg?.type).toBe('snapshot');
      if (snapMsg?.type === 'snapshot') {
        const playerActors = snapMsg.snapshot.actors.filter((a) => a.isPlayer);
        expect(playerActors.length).toBe(2);
      }

      c1.ws.close();
      c2.ws.close();
    } finally {
      await server.stop();
    }
  });
});
