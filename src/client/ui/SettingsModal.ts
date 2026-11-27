import {
  AntiAliasingMode,
  DisplayMode,
  GameSettings,
  GraphicsPreset,
  ParticleDensity,
  ShadowQuality,
  TextureDetail,
} from '../../shared/types';
import { soundEngine } from '../audio/SoundEngine';
import { settingsStore } from '../settings/SettingsManager';

export class SettingsModal {
  private tab: 'graphics' | 'audio' | 'controls' = 'graphics';
  private rebindingKey: keyof GameSettings['keybinds'] | null = null;
  private keyListener: ((e: KeyboardEvent) => void) | null = null;

  public render(hostEl: HTMLElement, onClose: () => void) {
    const s = settingsStore.get();

    const presetCards: Array<{ id: Exclude<GraphicsPreset, 'custom'>; title: string; sub: string }> = [
      { id: 'minimal', title: 'Минимальные', sub: '65% рендер · без теней и пост-эффектов · для слабых ноутбуков' },
      { id: 'medium', title: 'Средние', sub: '85% рендер · тени 512px · FXAA · баланс скорости и света' },
      { id: 'high', title: 'Высокие', sub: '100% PBR · тени 2048px · HDRI-блики · Bloom и частицы' },
      { id: 'ultra', title: 'Ультра', sub: '115% рендер · мягкие тени 4096px · SMAA · максимум деталей' },
    ];

    hostEl.innerHTML = `
      <div class="modal-backdrop" id="settings-backdrop">
        <div class="modal-window modal-lg">
          <header class="modal-header">
            <div>
              <div class="modal-kicker">КОНФИГУРАЦИЯ КЛИЕНТА</div>
              <h2 class="modal-title">НАСТРОЙКИ ИГРЫ</h2>
            </div>
            <div class="header-right">
              <span class="badge-outline">ТЕКУЩИЙ ПРОФИЛЬ: ${s.preset.toUpperCase()}</span>
              <button class="btn-icon-close" id="btn-close-settings">✕</button>
            </div>
          </header>

          <nav class="modal-tabs">
            <button class="tab-btn ${this.tab === 'graphics' ? 'active' : ''}" data-stab="graphics">ГРАФИКА И ПРОИЗВОДИТЕЛЬНОСТЬ</button>
            <button class="tab-btn ${this.tab === 'audio' ? 'active' : ''}" data-stab="audio">ЗВУК И КАМЕРА</button>
            <button class="tab-btn ${this.tab === 'controls' ? 'active' : ''}" data-stab="controls">УПРАВЛЕНИЕ</button>
          </nav>

          <div class="modal-body">
            ${
              this.tab === 'graphics'
                ? `
              <div class="preset-grid-4">
                ${presetCards
                  .map(
                    (p) => `
                  <button class="preset-card ${s.preset === p.id ? 'active' : ''}" data-apply-preset="${p.id}">
                    <div class="preset-card-title">${p.title}</div>
                    <div class="preset-card-sub">${p.sub}</div>
                  </button>
                `
                  )
                  .join('')}
              </div>

              <div class="settings-two-col">
                <div class="setting-row">
                  <div>
                    <div class="setting-label">Масштаб рендера (${Math.round(s.renderScale * 100)}%)</div>
                    <div class="setting-sub">Снижение до 60–75% кратно разгружает видеокарту</div>
                  </div>
                  <input type="range" min="55" max="125" step="5" value="${Math.round(s.renderScale * 100)}" id="inp-render-scale" />
                </div>

                <div class="setting-row">
                  <div>
                    <div class="setting-label">Качество динамических теней</div>
                    <div class="setting-sub">Разрешение карт теней PCF от зданий и фонарей</div>
                  </div>
                  <select id="sel-shadows" class="tactical-select">
                    <option value="off" ${s.shadowQuality === 'off' ? 'selected' : ''}>Выкл (Макс. FPS)</option>
                    <option value="low" ${s.shadowQuality === 'low' ? 'selected' : ''}>Низкие (512px)</option>
                    <option value="medium" ${s.shadowQuality === 'medium' ? 'selected' : ''}>Средние (1024px)</option>
                    <option value="high" ${s.shadowQuality === 'high' ? 'selected' : ''}>Высокие (2048px)</option>
                    <option value="ultra" ${s.shadowQuality === 'ultra' ? 'selected' : ''}>Ультра (4096px)</option>
                  </select>
                </div>

                <div class="setting-row">
                  <div>
                    <div class="setting-label">Сглаживание краёв (Anti-Aliasing)</div>
                    <div class="setting-sub">Убирает лесенки на оружии, контейнерах и крышах</div>
                  </div>
                  <select id="sel-aa" class="tactical-select">
                    <option value="off" ${s.antiAliasing === 'off' ? 'selected' : ''}>Выключено</option>
                    <option value="fxaa" ${s.antiAliasing === 'fxaa' ? 'selected' : ''}>FXAA (Быстрое)</option>
                    <option value="smaa" ${s.antiAliasing === 'smaa' ? 'selected' : ''}>SMAA (Субпиксельное)</option>
                  </select>
                </div>

                <div class="setting-row">
                  <div>
                    <div class="setting-label">Детализация PBR-текстур и рельефа</div>
                    <div class="setting-sub">Генерация карт нормалей кирпича, плитки и стали</div>
                  </div>
                  <select id="sel-tex" class="tactical-select">
                    <option value="low" ${s.textureDetail === 'low' ? 'selected' : ''}>Низкая (Без NormalMap)</option>
                    <option value="medium" ${s.textureDetail === 'medium' ? 'selected' : ''}>Средняя (256px PBR)</option>
                    <option value="high" ${s.textureDetail === 'high' ? 'selected' : ''}>Высокая (512px PBR + Рельеф)</option>
                  </select>
                </div>

                <div class="setting-row">
                  <div>
                    <div class="setting-label">Плотность гильз и частиц</div>
                    <div class="setting-sub">Физика латунных гильз, искры и погодные эффекты</div>
                  </div>
                  <select id="sel-particles" class="tactical-select">
                    <option value="minimal" ${s.particles === 'minimal' ? 'selected' : ''}>Минимум</option>
                    <option value="medium" ${s.particles === 'medium' ? 'selected' : ''}>Средне</option>
                    <option value="high" ${s.particles === 'high' ? 'selected' : ''}>Высоко</option>
                    <option value="ultra" ${s.particles === 'ultra' ? 'selected' : ''}>Максимум</option>
                  </select>
                </div>

                <div class="setting-row">
                  <div>
                    <div class="setting-label">Ограничение частоты кадров</div>
                    <div class="setting-sub">Стабилизация нагрева или разблокированный FPS</div>
                  </div>
                  <select id="sel-fpscap" class="tactical-select">
                    <option value="0" ${s.fpsCap === 0 ? 'selected' : ''}>Без лимита</option>
                    <option value="30" ${s.fpsCap === 30 ? 'selected' : ''}>30 FPS</option>
                    <option value="60" ${s.fpsCap === 60 ? 'selected' : ''}>60 FPS</option>
                    <option value="120" ${s.fpsCap === 120 ? 'selected' : ''}>120 FPS</option>
                    <option value="144" ${s.fpsCap === 144 ? 'selected' : ''}>144 FPS</option>
                  </select>
                </div>

                <label class="setting-row toggle-row">
                  <div>
                    <div class="setting-label">Постобработка и цветокоррекция</div>
                    <div class="setting-sub">Контрастный шейдер и экранная виньетка ранения</div>
                  </div>
                  <input type="checkbox" id="chk-post" ${s.postProcessing ? 'checked' : ''} />
                </label>

                <label class="setting-row toggle-row">
                  <div>
                    <div class="setting-label">Свечение источников (HDR Bloom)</div>
                    <div class="setting-sub">Ореолы от фонарей, вспышек выстрелов и мигалок</div>
                  </div>
                  <input type="checkbox" id="chk-bloom" ${s.bloom ? 'checked' : ''} />
                </label>

                <label class="setting-row toggle-row">
                  <div>
                    <div class="setting-label">Отражения на мокром асфальте</div>
                    <div class="setting-sub">Зеркальные лужи и усиленный HDRI-отблеск металла</div>
                  </div>
                  <input type="checkbox" id="chk-wet" ${s.wetReflections ? 'checked' : ''} />
                </label>

                <label class="setting-row toggle-row">
                  <div>
                    <div class="setting-label">Динамический свет фонаря и комнат</div>
                    <div class="setting-sub">Реальный луч тактического фонаря и свет интерьеров</div>
                  </div>
                  <input type="checkbox" id="chk-dynlights" ${s.dynamicLights ? 'checked' : ''} />
                </label>

                <div class="setting-row">
                  <div>
                    <div class="setting-label">Режим отображения окна</div>
                    <div class="setting-sub">Переключение на лету без перезапуска клиента</div>
                  </div>
                  <select id="sel-display" class="tactical-select">
                    <option value="windowed" ${s.displayMode === 'windowed' ? 'selected' : ''}>Оконный</option>
                    <option value="borderless" ${s.displayMode === 'borderless' ? 'selected' : ''}>Развёрнутый</option>
                    <option value="fullscreen" ${s.displayMode === 'fullscreen' ? 'selected' : ''}>Полный экран</option>
                  </select>
                </div>

                <label class="setting-row toggle-row">
                  <div>
                    <div class="setting-label">Телеметрия FPS / Frame-Time / Ping</div>
                    <div class="setting-sub">Технический монитор в верхнем углу</div>
                  </div>
                  <input type="checkbox" id="chk-telemetry" ${s.showTelemetry ? 'checked' : ''} />
                </label>
              </div>
            `
                : this.tab === 'audio'
                ? `
              <div class="settings-two-col">
                <div class="setting-row">
                  <div><div class="setting-label">Общая громкость (${Math.round(s.audio.master * 100)}%)</div></div>
                  <input type="range" min="0" max="100" value="${Math.round(s.audio.master * 100)}" id="aud-master" />
                </div>
                <div class="setting-row">
                  <div><div class="setting-label">Выстрелы и спецэффекты (${Math.round(s.audio.sfx * 100)}%)</div></div>
                  <input type="range" min="0" max="100" value="${Math.round(s.audio.sfx * 100)}" id="aud-sfx" />
                </div>
                <div class="setting-row">
                  <div><div class="setting-label">Фоновый шум сектора (${Math.round(s.audio.ambient * 100)}%)</div></div>
                  <input type="range" min="0" max="100" value="${Math.round(s.audio.ambient * 100)}" id="aud-ambient" />
                </div>
                <div class="setting-row">
                  <div><div class="setting-label">Звуки интерфейса (${Math.round(s.audio.ui * 100)}%)</div></div>
                  <input type="range" min="0" max="100" value="${Math.round(s.audio.ui * 100)}" id="aud-ui" />
                </div>
                <div class="setting-row">
                  <div>
                    <div class="setting-label">Отдача камеры при стрельбе (${Math.round(s.gameplay.screenShake * 100)}%)</div>
                    <div class="setting-sub">Интенсивность кинетического импульса экрана</div>
                  </div>
                  <input type="range" min="0" max="100" value="${Math.round(s.gameplay.screenShake * 100)}" id="gp-shake" />
                </div>
                <div class="setting-row">
                  <div>
                    <div class="setting-label">Смещение обзора за прицелом (${Math.round(s.gameplay.cameraLead * 100)}%)</div>
                    <div class="setting-sub">Дальность выглядывания камеры в сторону курсора</div>
                  </div>
                  <input type="range" min="0" max="100" value="${Math.round(s.gameplay.cameraLead * 100)}" id="gp-lead" />
                </div>
                <div class="setting-row">
                  <div>
                    <div class="setting-label">Цвет луча ЛЦУ оружия</div>
                  </div>
                  <select id="gp-laser" class="tactical-select">
                    <option value="#d9483b" ${s.gameplay.laserColor === '#d9483b' ? 'selected' : ''}>Красный рубин</option>
                    <option value="#46b868" ${s.gameplay.laserColor === '#46b868' ? 'selected' : ''}>Зелёный тактический</option>
                    <option value="#e09f3e" ${s.gameplay.laserColor === '#e09f3e' ? 'selected' : ''}>Янтарный спектр</option>
                  </select>
                </div>
              </div>
            `
                : `
              <div class="settings-two-col">
                ${(
                  [
                    ['moveUp', 'Движение вперёд'],
                    ['moveDown', 'Движение назад'],
                    ['moveLeft', 'Шаг влево'],
                    ['moveRight', 'Шаг вправо'],
                    ['sprint', 'Рывок (Спринт)'],
                    ['reload', 'Перезарядка магазина'],
                    ['interact', 'Взаимодействие / Взлом / Поднять друга'],
                    ['flashlight', 'Тактический фонарь'],
                    ['inventory', 'Инвентарь и Снаряжение'],
                    ['quick4', 'Быстрый слот медицины 1'],
                    ['quick5', 'Быстрый слот медицины 2'],
                    ['grenade', 'Бросок гранаты'],
                  ] as Array<[keyof GameSettings['keybinds'], string]>
                )
                  .map(
                    ([k, label]) => `
                  <div class="setting-row">
                    <div class="setting-label">${label}</div>
                    <button class="btn-secondary btn-sm" data-rebind="${k}">
                      ${this.rebindingKey === k ? 'НАЖМИ КЛАВИШУ...' : s.keybinds[k]}
                    </button>
                  </div>
                `
                  )
                  .join('')}
              </div>
            `
            }
          </div>

          <footer class="modal-footer">
            <button class="btn-secondary" id="btn-reset-settings">СБРОСИТЬ ПО УМОЛЧАНИЮ</button>
            <button class="btn-primary" id="btn-done-settings">ПРИМЕНИТЬ И ЗАКРЫТЬ</button>
          </footer>
        </div>
      </div>
    `;

    const close = () => {
      if (this.keyListener) {
        window.removeEventListener('keydown', this.keyListener, true);
        this.keyListener = null;
      }
      this.rebindingKey = null;
      hostEl.innerHTML = '';
      onClose();
    };

    hostEl.querySelector('#btn-close-settings')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      close();
    });
    hostEl.querySelector('#btn-done-settings')?.addEventListener('click', () => {
      soundEngine.playUiClick(820);
      close();
    });
    hostEl.querySelector('#btn-reset-settings')?.addEventListener('click', () => {
      soundEngine.playUiClick(520);
      settingsStore.resetDefaults();
      this.render(hostEl, onClose);
    });

    hostEl.querySelectorAll<HTMLButtonElement>('[data-stab]').forEach((b) => {
      b.addEventListener('click', () => {
        soundEngine.playUiClick();
        this.tab = b.dataset.stab as 'graphics' | 'audio' | 'controls';
        this.render(hostEl, onClose);
      });
    });

    hostEl.querySelectorAll<HTMLButtonElement>('[data-apply-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        soundEngine.playUiClick(780);
        settingsStore.applyPreset(b.dataset.applyPreset as Exclude<GraphicsPreset, 'custom'>);
        this.render(hostEl, onClose);
      });
    });

    // Live Graphics bindings
    hostEl.querySelector<HTMLInputElement>('#inp-render-scale')?.addEventListener('change', (e) => {
      settingsStore.update({ renderScale: Number((e.target as HTMLInputElement).value) / 100 });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLSelectElement>('#sel-shadows')?.addEventListener('change', (e) => {
      settingsStore.update({ shadowQuality: (e.target as HTMLSelectElement).value as ShadowQuality });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLSelectElement>('#sel-aa')?.addEventListener('change', (e) => {
      settingsStore.update({ antiAliasing: (e.target as HTMLSelectElement).value as AntiAliasingMode });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLSelectElement>('#sel-tex')?.addEventListener('change', (e) => {
      settingsStore.update({ textureDetail: (e.target as HTMLSelectElement).value as TextureDetail });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLSelectElement>('#sel-particles')?.addEventListener('change', (e) => {
      settingsStore.update({ particles: (e.target as HTMLSelectElement).value as ParticleDensity });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLSelectElement>('#sel-fpscap')?.addEventListener('change', (e) => {
      settingsStore.update({ fpsCap: Number((e.target as HTMLSelectElement).value) as GameSettings['fpsCap'] });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLSelectElement>('#sel-display')?.addEventListener('change', (e) => {
      settingsStore.update({ displayMode: (e.target as HTMLSelectElement).value as DisplayMode });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLInputElement>('#chk-post')?.addEventListener('change', (e) => {
      settingsStore.update({ postProcessing: (e.target as HTMLInputElement).checked });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLInputElement>('#chk-bloom')?.addEventListener('change', (e) => {
      settingsStore.update({ bloom: (e.target as HTMLInputElement).checked });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLInputElement>('#chk-wet')?.addEventListener('change', (e) => {
      settingsStore.update({ wetReflections: (e.target as HTMLInputElement).checked });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLInputElement>('#chk-dynlights')?.addEventListener('change', (e) => {
      settingsStore.update({ dynamicLights: (e.target as HTMLInputElement).checked });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLInputElement>('#chk-telemetry')?.addEventListener('change', (e) => {
      settingsStore.update({ showTelemetry: (e.target as HTMLInputElement).checked });
      this.render(hostEl, onClose);
    });

    // Audio & Gameplay bindings
    const bindAudio = (id: string, field: keyof GameSettings['audio']) => {
      hostEl.querySelector<HTMLInputElement>(id)?.addEventListener('input', (e) => {
        settingsStore.update({
          audio: { ...settingsStore.get().audio, [field]: Number((e.target as HTMLInputElement).value) / 100 },
        });
      });
      hostEl.querySelector<HTMLInputElement>(id)?.addEventListener('change', () => this.render(hostEl, onClose));
    };
    bindAudio('#aud-master', 'master');
    bindAudio('#aud-sfx', 'sfx');
    bindAudio('#aud-ambient', 'ambient');
    bindAudio('#aud-ui', 'ui');

    hostEl.querySelector<HTMLInputElement>('#gp-shake')?.addEventListener('change', (e) => {
      settingsStore.update({
        gameplay: { ...settingsStore.get().gameplay, screenShake: Number((e.target as HTMLInputElement).value) / 100 },
      });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLInputElement>('#gp-lead')?.addEventListener('change', (e) => {
      settingsStore.update({
        gameplay: { ...settingsStore.get().gameplay, cameraLead: Number((e.target as HTMLInputElement).value) / 100 },
      });
      this.render(hostEl, onClose);
    });
    hostEl.querySelector<HTMLSelectElement>('#gp-laser')?.addEventListener('change', (e) => {
      settingsStore.update({
        gameplay: {
          ...settingsStore.get().gameplay,
          laserColor: (e.target as HTMLSelectElement).value as GameSettings['gameplay']['laserColor'],
        },
      });
      this.render(hostEl, onClose);
    });

    // Keybinding capture
    hostEl.querySelectorAll<HTMLButtonElement>('[data-rebind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rebindingKey = btn.dataset.rebind as keyof GameSettings['keybinds'];
        this.render(hostEl, onClose);
        if (this.keyListener) window.removeEventListener('keydown', this.keyListener, true);
        this.keyListener = (ev: KeyboardEvent) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (ev.code !== 'Escape' && this.rebindingKey) {
            settingsStore.update({
              keybinds: { ...settingsStore.get().keybinds, [this.rebindingKey]: ev.code },
            });
          }
          this.rebindingKey = null;
          if (this.keyListener) window.removeEventListener('keydown', this.keyListener, true);
          this.keyListener = null;
          this.render(hostEl, onClose);
        };
        window.addEventListener('keydown', this.keyListener, true);
      });
    });
  }
}
