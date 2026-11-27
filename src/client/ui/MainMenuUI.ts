import { DiscoveredLanLobby } from '../../shared/protocol';
import { calculateNetWorth } from '../../shared/saveMigration';
import { PlayerProfile } from '../../shared/types';
import { soundEngine } from '../audio/SoundEngine';

export class MainMenuUI {
  private lanModalOpen = false;
  private manualIp = '';
  private lanStatus = '';
  private discovered: DiscoveredLanLobby[] = [];
  private localIps: string[] = ['127.0.0.1'];

  public async render(
    hostEl: HTMLElement,
    profile: PlayerProfile,
    callbacks: {
      onPlaySolo: () => void;
      onHostLan: () => Promise<{ ok: boolean; ips: string[]; port: number; error?: string }>;
      onJoinLan: (addr: string) => Promise<{ ok: boolean; error?: string }>;
      onOpenCustomize: () => void;
      onOpenSettings: () => void;
      onQuit: () => void;
    }
  ) {
    if (window.redlineAPI?.getNetworkInfo) {
      try {
        const info = await window.redlineAPI.getNetworkInfo();
        if (info.ips.length > 0) this.localIps = info.ips;
      } catch {}
    }

    const worth = calculateNetWorth(profile);

    hostEl.innerHTML = `
      <div class="main-menu-screen">
        <div class="menu-left-column">
          <div class="menu-brand-block">
            <div class="menu-kicker">ТАКТИЧЕСКИЙ ЭКСТРАКШЕН · КОРДОН ЗАЛИВА</div>
            <h1 class="menu-logo">REDLINE BAY</h1>
            <p class="menu-tagline">
              Укрепляй бункер, собирай дешифраторы и вскрывай сейфы закрытых районов вдвоём с другом по одной сети.
            </p>
          </div>

          <nav class="menu-nav-stack">
            <button class="menu-btn primary" id="mm-solo">
              <span>ВОЙТИ В УБЕЖИЩЕ (СОЛО)</span>
              <small>Схрон, стрельбище и вылазки в районы</small>
            </button>
            <button class="menu-btn" id="mm-lan">
              <span>КООПЕРАТИВ ПО СЕТИ (WI-FI / ХОТСПОТ)</span>
              <small>Создать лобби или подключиться к другу</small>
            </button>
            <button class="menu-btn" id="mm-cust">
              <span>ОПЕРАТИВНИК · ТАТУ И ПРЕСТИЖ</span>
              <small>Кастомизация внешности и сезонный вайп</small>
            </button>
            <button class="menu-btn" id="mm-settings">
              <span>НАСТРОЙКИ ГРАФИКИ И УПРАВЛЕНИЯ</span>
              <small>От слабых ноутбуков до Ультра PBR</small>
            </button>
            <button class="menu-btn subtle" id="mm-quit">
              <span>РАБОЧИЙ СТОЛ</span>
            </button>
          </nav>

          <div class="menu-profile-card">
            <div>
              <span class="mp-label">ПОЗЫВНОЙ</span>
              <strong>${profile.appearance.callsign} (Ур.${profile.level})</strong>
            </div>
            <div>
              <span class="mp-label">КАПИТАЛ БАЗЫ</span>
              <strong>${worth.toLocaleString('ru-RU')} ₽</strong>
            </div>
            <div>
              <span class="mp-label">ПРЕСТИЖ / ВЫХОДЫ</span>
              <strong>Ранг ${profile.prestige.rank} · ${profile.stats.raidsExtracted} эвак.</strong>
            </div>
          </div>
        </div>

        ${
          this.lanModalOpen
            ? `
          <div class="modal-backdrop">
            <div class="modal-window">
              <header class="modal-header">
                <div>
                  <div class="modal-kicker">ЛОКАЛЬНАЯ СЕТЬ · БЕЗ ИНТЕРНЕТА И СТОРОННИХ СЕРВЕРОВ</div>
                  <h2 class="modal-title">СОВМЕСТНАЯ ИГРА (WI-FI / ТОЧКА ДОСТУПА)</h2>
                </div>
                <button class="btn-icon-close" id="btn-close-lan">✕</button>
              </header>

              <div class="modal-body lan-modal-body">
                <div class="lan-split">
                  <div class="lan-card">
                    <h3>1. СОЗДАТЬ ЛОББИ (ХОСТ)</h3>
                    <p>Поднимает авторитарный сервер на порту <strong>7777</strong>. Твой друг увидит комнату автоматически или зайдёт по твоему адресу:</p>
                    <div class="lan-address-row">
                      <code>${this.localIps[0]}:7777</code>
                      <button class="btn-secondary btn-xs" id="btn-copy-host-ip">Копировать</button>
                    </div>
                    <button class="btn-launch-primary" id="btn-start-host">ЗАПУСТИТЬ СЕРВЕР И ВОЙТИ НА БАЗУ</button>
                  </div>

                  <div class="lan-card">
                    <div class="lan-scan-head">
                      <h3>2. ПОДКЛЮЧИТЬСЯ К ДРУГУ</h3>
                      <button class="btn-secondary btn-xs" id="btn-scan-udp">Поиск в сети (UDP)</button>
                    </div>

                    <div class="discovered-list">
                      ${
                        this.discovered.length > 0
                          ? this.discovered
                              .map(
                                (lob) => `
                            <div class="lobby-row">
                              <div>
                                <strong>Комната: ${lob.hostName}</strong>
                                <div class="lobby-sub">${lob.hostIp}:${lob.port} · Игроков: ${lob.playerCount}/${lob.maxPlayers} · ${lob.mode === 'raid' ? 'В рейде' : 'На базе'}</div>
                              </div>
                              <button class="btn-primary btn-xs" data-join-addr="${lob.hostIp}:${lob.port}">ВОЙТИ</button>
                            </div>
                          `
                              )
                              .join('')
                          : `<div class="empty-scan">Нажми «Поиск в сети» или введи IP друга вручную ниже:</div>`
                      }
                    </div>

                    <div class="manual-join-row">
                      <input type="text" id="inp-join-ip" class="tactical-input" placeholder="Например: 192.168.43.15:7777" value="${this.manualIp}" />
                      <button class="btn-primary" id="btn-join-manual">ПОДКЛЮЧИТЬСЯ</button>
                    </div>
                  </div>
                </div>
                ${this.lanStatus ? `<div class="status-toast err">${this.lanStatus}</div>` : ''}
              </div>
            </div>
          </div>
        `
            : ''
        }
      </div>
    `;

    hostEl.querySelector('#mm-solo')?.addEventListener('click', () => {
      soundEngine.playUiClick(800);
      callbacks.onPlaySolo();
    });
    hostEl.querySelector('#mm-lan')?.addEventListener('click', async () => {
      soundEngine.playUiClick(740);
      this.lanModalOpen = true;
      this.lanStatus = '';
      if (window.redlineAPI?.scanLanLobbies) {
        this.discovered = await window.redlineAPI.scanLanLobbies();
      }
      this.render(hostEl, profile, callbacks);
    });
    hostEl.querySelector('#mm-cust')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      callbacks.onOpenCustomize();
    });
    hostEl.querySelector('#mm-settings')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      callbacks.onOpenSettings();
    });
    hostEl.querySelector('#mm-quit')?.addEventListener('click', () => {
      callbacks.onQuit();
    });

    hostEl.querySelector('#btn-close-lan')?.addEventListener('click', () => {
      this.lanModalOpen = false;
      this.render(hostEl, profile, callbacks);
    });
    hostEl.querySelector('#btn-copy-host-ip')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(`${this.localIps[0]}:7777`);
    });
    hostEl.querySelector('#btn-scan-udp')?.addEventListener('click', async () => {
      soundEngine.playUiClick();
      if (window.redlineAPI?.scanLanLobbies) {
        this.discovered = await window.redlineAPI.scanLanLobbies();
      }
      this.render(hostEl, profile, callbacks);
    });
    hostEl.querySelector('#btn-start-host')?.addEventListener('click', async () => {
      soundEngine.playUiClick(860);
      const res = await callbacks.onHostLan();
      if (!res.ok) {
        this.lanStatus = res.error || 'Ошибка запуска LAN-сервера';
        this.render(hostEl, profile, callbacks);
      } else {
        this.lanModalOpen = false;
      }
    });
    hostEl.querySelectorAll<HTMLButtonElement>('[data-join-addr]').forEach((b) => {
      b.addEventListener('click', async () => {
        const addr = b.dataset.joinAddr!;
        const res = await callbacks.onJoinLan(addr);
        if (!res.ok) {
          this.lanStatus = res.error || 'Не удалось войти';
          this.render(hostEl, profile, callbacks);
        } else {
          this.lanModalOpen = false;
        }
      });
    });
    hostEl.querySelector('#btn-join-manual')?.addEventListener('click', async () => {
      const inp = hostEl.querySelector<HTMLInputElement>('#inp-join-ip');
      this.manualIp = inp?.value.trim() || '127.0.0.1:7777';
      const res = await callbacks.onJoinLan(this.manualIp);
      if (!res.ok) {
        this.lanStatus = res.error || 'Не удалось подключиться';
        this.render(hostEl, profile, callbacks);
      } else {
        this.lanModalOpen = false;
      }
    });
  }
}
