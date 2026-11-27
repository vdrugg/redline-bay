import { DISTRICTS } from '../../shared/districts';
import { getEffectiveWeaponStats, ITEMS } from '../../shared/items';
import {
  ActorNetState,
  GeneratedRaidMap,
  PlayerProfile,
  RaidSnapshot,
} from '../../shared/types';
import { HideoutTab } from './HideoutUI';
import { renderItemSvg } from './ItemIcons';

export interface RaidDebriefData {
  outcome: 'extracted' | 'kia' | 'mia_timeout';
  kills: number;
  safesCracked: number;
  lootValue: number;
  xpGained: number;
}

export class RaidHUD {
  private mounted = false;
  private minimapCanvas: HTMLCanvasElement | null = null;

  public mount(
    hostEl: HTMLElement,
    callbacks: {
      onOpenHideoutTab: (tab: HideoutTab) => void;
      onOpenInventory: () => void;
      onOpenSettings: () => void;
      onLeaveToMenu: () => void;
    }
  ) {
    hostEl.innerHTML = `
      <div class="hud-layer">
        <!-- Top Left: Location, Timer, Network & Combat Feed -->
        <div class="hud-top-left">
          <div class="hud-loc-bar">
            <span id="hud-loc-name" class="loc-title">УБЕЖИЩЕ КОРДОНА</span>
            <span id="hud-timer" class="loc-timer"></span>
            <span id="hud-net-tag" class="net-tag">СОЛО</span>
          </div>
          <div id="hud-alarm-banner" class="alarm-banner hidden">
            СИРЕНА ХРАНИЛИЩА АКТИВНА — ПРИБЫЛА ГРУППА ОБР!
          </div>
          <div id="hud-telemetry" class="telemetry-strip"></div>
          <div id="hud-feed" class="combat-feed"></div>
        </div>

        <!-- Top Right: Base Quick Actions OR Raid Minimap -->
        <div class="hud-top-right">
          <div class="hud-quick-toolbar" id="hud-toolbar">
            <button class="hud-tool-btn accent" data-open-htab="raids" id="btn-hud-raids">В РЕЙД</button>
            <button class="hud-tool-btn" data-open-htab="modules" id="btn-hud-mods">ЦЕХА БАЗЫ</button>
            <button class="hud-tool-btn" data-open-htab="tech" id="btn-hud-tech">ИЗУЧЕНИЯ</button>
            <button class="hud-tool-btn" data-open-htab="craft" id="btn-hud-craft">ВЕРСТАК</button>
            <button class="hud-tool-btn" data-open-htab="prestige" id="btn-hud-wipe">ТАТУ / ВАЙП</button>
            <button class="hud-tool-btn" id="btn-hud-inv">ИНВЕНТАРЬ [TAB]</button>
            <button class="hud-tool-btn" id="btn-hud-settings" title="Настройки графики и звука">НАСТРОЙКИ</button>
            <button class="hud-tool-btn subtle" id="btn-hud-menu" title="В главное меню">МЕНЮ</button>
          </div>

          <div id="hud-minimap-wrap" class="minimap-box hidden">
            <canvas id="hud-minimap" width="186" height="186"></canvas>
            <div class="minimap-legend">ЗЕЛЁНЫЙ — ВЫХОД · СИНИЙ — НАПАРНИК</div>
          </div>
        </div>

        <!-- Center Interaction / Safe Calibration / Extraction Widgets -->
        <div class="hud-center-prompts">
          <div id="hud-hack-widget" class="hack-widget hidden">
            <div class="hack-head">
              <span id="hack-title">ДЕШИФРОВКА СЕЙФА...</span>
              <span id="hack-pct">0%</span>
            </div>
            <div class="hack-track">
              <div id="hack-sweet" class="hack-sweet-zone"></div>
              <div id="hack-fill" class="hack-fill-bar"></div>
            </div>
            <div class="hack-hint">Нажми <strong>[ПРОБЕЛ]</strong> в золотой зоне для бесшумного рывка +24%!</div>
          </div>

          <div id="hud-extract-widget" class="extract-widget hidden">
            <div>ЭВАКУАЦИЯ ИЗ СЕКТОРА — ДЕРЖИ ПЕРИМЕТР</div>
            <div class="extract-bar"><div id="extract-fill"></div></div>
          </div>

          <div id="hud-prompt-pill" class="prompt-pill hidden"></div>
        </div>

        <!-- Bottom Left: Vitals & Quick Med Belt -->
        <div class="hud-bottom-left">
          <div class="vitals-card">
            <div class="vital-row">
              <span>ЗДОРОВЬЕ</span>
              <strong id="vit-hp-txt">100 / 100</strong>
            </div>
            <div class="bar-track hp"><div id="vit-hp-bar"></div></div>

            <div class="vital-row">
              <span>БРОНЕПЛИТА</span>
              <strong id="vit-arm-txt">0 / 0</strong>
            </div>
            <div class="bar-track armor"><div id="vit-arm-bar"></div></div>

            <div class="vital-row">
              <span>ВЫНОСЛИВОСТЬ</span>
              <strong id="vit-stm-txt">100%</strong>
            </div>
            <div class="bar-track stamina"><div id="vit-stm-bar"></div></div>

            <div id="vit-flags" class="vital-flags"></div>
          </div>

          <div id="hud-quick-belt" class="hud-belt"></div>
        </div>

        <!-- Bottom Right: Active Weapon & Ammo -->
        <div class="hud-bottom-right">
          <div class="weapon-hud-card" id="hud-weap-1"></div>
          <div class="weapon-hud-card secondary" id="hud-weap-2"></div>
        </div>
      </div>
    `;

    this.mounted = true;
    this.minimapCanvas = hostEl.querySelector('#hud-minimap');

    hostEl.querySelectorAll<HTMLButtonElement>('[data-open-htab]').forEach((b) => {
      b.addEventListener('click', () => callbacks.onOpenHideoutTab(b.dataset.openHtab as HideoutTab));
    });
    hostEl.querySelector('#btn-hud-inv')?.addEventListener('click', callbacks.onOpenInventory);
    hostEl.querySelector('#btn-hud-settings')?.addEventListener('click', callbacks.onOpenSettings);
    hostEl.querySelector('#btn-hud-menu')?.addEventListener('click', callbacks.onLeaveToMenu);
  }

  public unmount(hostEl: HTMLElement) {
    this.mounted = false;
    this.minimapCanvas = null;
    hostEl.innerHTML = '';
  }

  public update(
    snapshot: RaidSnapshot | null,
    profile: PlayerProfile,
    localPlayerId: string,
    raidMap: GeneratedRaidMap | null,
    promptText: string | null,
    telemetryText: string,
    netLabel: string
  ) {
    if (!this.mounted || !snapshot) return;

    const inRaid = snapshot.mode === 'raid';
    const local = snapshot.actors.find((a) => a.id === localPlayerId) || snapshot.actors[0];

    const locEl = document.getElementById('hud-loc-name');
    const timerEl = document.getElementById('hud-timer');
    const netEl = document.getElementById('hud-net-tag');
    const telEl = document.getElementById('hud-telemetry');
    const alarmEl = document.getElementById('hud-alarm-banner');

    if (locEl) {
      locEl.textContent =
        inRaid && snapshot.districtId
          ? DISTRICTS[snapshot.districtId].name.toUpperCase()
          : `УБЕЖИЩЕ · ${profile.cash.toLocaleString('ru-RU')} ₽`;
    }
    if (timerEl) {
      if (inRaid) {
        const m = Math.floor(snapshot.timeLeftSec / 60);
        const s = snapshot.timeLeftSec % 60;
        timerEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      } else {
        timerEl.textContent = '';
      }
    }
    if (netEl) netEl.textContent = netLabel;
    if (telEl) telEl.textContent = telemetryText;
    if (alarmEl) alarmEl.classList.toggle('hidden', !snapshot.alarmActive);

    // Hide hideout-only buttons when inside Raid
    for (const id of ['btn-hud-raids', 'btn-hud-mods', 'btn-hud-tech', 'btn-hud-craft', 'btn-hud-wipe']) {
      document.getElementById(id)?.classList.toggle('hidden', inRaid);
    }
    document.getElementById('hud-minimap-wrap')?.classList.toggle('hidden', !inRaid);

    // Feed
    const feedEl = document.getElementById('hud-feed');
    if (feedEl) {
      feedEl.innerHTML = snapshot.feed.slice(0, 4).map((f) => `<div class="feed-line">${f}</div>`).join('');
    }

    if (!local) return;

    // Vitals
    const hpTxt = document.getElementById('vit-hp-txt');
    const hpBar = document.getElementById('vit-hp-bar');
    const armTxt = document.getElementById('vit-arm-txt');
    const armBar = document.getElementById('vit-arm-bar');
    const stmTxt = document.getElementById('vit-stm-txt');
    const stmBar = document.getElementById('vit-stm-bar');
    const flagsEl = document.getElementById('vit-flags');

    if (hpTxt) hpTxt.textContent = `${local.hp} / ${local.maxHp}`;
    if (hpBar) hpBar.style.width = `${Math.max(0, Math.min(100, (local.hp / local.maxHp) * 100))}%`;
    if (armTxt) armTxt.textContent = `${local.armorDurability} / ${local.maxArmor}`;
    if (armBar) armBar.style.width = `${local.maxArmor > 0 ? (local.armorDurability / local.maxArmor) * 100 : 0}%`;
    if (stmTxt) stmTxt.textContent = `${local.stamina}%`;
    if (stmBar) stmBar.style.width = `${local.stamina}%`;
    if (flagsEl) {
      const tags: string[] = [];
      if (local.bleeding) tags.push('<span class="flag-bleed">КРОВОТЕЧЕНИЕ — ИСПОЛЬЗУЙ БИНТ [4]</span>');
      if (local.downed) tags.push('<span class="flag-bleed">ТЯЖЕЛО РАНЕН — ЖДИ НАПАРНИКА [E]</span>');
      tags.push(`<span>[F] Фонарь: ${local.flashlightOn ? 'ВКЛ' : 'ВЫКЛ'}</span>`);
      tags.push(`<span>[G] Граната</span>`);
      flagsEl.innerHTML = tags.join(' ');
    }

    // Quick Belt
    const beltEl = document.getElementById('hud-quick-belt');
    if (beltEl) {
      beltEl.innerHTML = ([0, 1, 2] as const)
        .map((idx) => {
          const inst = profile.equipment.quick[idx];
          const def = inst ? ITEMS[inst.itemId] : null;
          return `
            <div class="belt-cell ${inst ? 'filled' : ''}">
              <span class="b-key">[${idx + 4}]</span>
              ${inst && def ? `${renderItemSvg(inst.itemId, 28)}<span>×${inst.count}</span>` : '<span class="b-empty">—</span>'}
            </div>
          `;
        })
        .join('');
    }

    // Weapons Bottom-Right
    const renderWeapCard = (elId: string, slotNum: 1 | 2) => {
      const el = document.getElementById(elId);
      if (!el) return;
      const inst = slotNum === 1 ? profile.equipment.primary1 : profile.equipment.primary2;
      const def = inst ? ITEMS[inst.itemId] : null;
      const active = local.activeSlot === slotNum;
      el.classList.toggle('active', active);
      if (!inst || !def?.weapon) {
        el.innerHTML = `<div class="wc-top"><span>[${slotNum}] СЛОТ</span></div><div class="wc-empty">Не экипировано</div>`;
        return;
      }
      const eff = getEffectiveWeaponStats(inst);
      const mag = active ? local.ammoInMag : inst.ammoInMag ?? 0;
      const res = active ? local.reserveAmmo : '—';
      el.innerHTML = `
        <div class="wc-top">
          <span>[${slotNum}] ${def.shortName}</span>
          <span>${def.weapon.caliber}</span>
        </div>
        <div class="wc-body">
          ${renderItemSvg(inst.itemId, 42)}
          <div class="wc-ammo">${local.reloading && active ? 'ПЕРЕЗАРЯДКА...' : `${mag} <small>/ ${inRaid ? res : '∞'}</small>`}</div>
        </div>
        ${eff?.suppressed ? `<div class="wc-mod-tag">ПБС Бесшумный</div>` : ''}
      `;
    };
    renderWeapCard('hud-weap-1', 1);
    renderWeapCard('hud-weap-2', 2);

    // Safe Hacking Calibration Bar
    const hackCont = snapshot.containers.find((c) => c.hackingByPlayerId === localPlayerId && c.locked);
    const hackWidget = document.getElementById('hud-hack-widget');
    if (hackWidget) {
      hackWidget.classList.toggle('hidden', !hackCont);
      if (hackCont) {
        const pctEl = document.getElementById('hack-pct');
        const fillEl = document.getElementById('hack-fill');
        const sweetEl = document.getElementById('hack-sweet');
        if (pctEl) pctEl.textContent = `${hackCont.hackProgress}%`;
        if (fillEl) fillEl.style.width = `${hackCont.hackProgress}%`;
        if (sweetEl) {
          sweetEl.style.left = `${Math.max(5, (hackCont.sweetSpotCenter - 0.11) * 100)}%`;
          sweetEl.style.width = `22%`;
        }
      }
    }

    // Extraction Progress Bar
    const extWidget = document.getElementById('hud-extract-widget');
    if (extWidget) {
      extWidget.classList.toggle('hidden', local.extractProgress <= 0.01);
      const extFill = document.getElementById('extract-fill');
      if (extFill) extFill.style.width = `${Math.round(local.extractProgress * 100)}%`;
    }

    // Context Prompt Pill
    const promptEl = document.getElementById('hud-prompt-pill');
    if (promptEl) {
      promptEl.classList.toggle('hidden', !promptText || Boolean(hackCont));
      if (promptText) promptEl.innerHTML = promptText;
    }

    // Tactical Minimap in Raid
    if (inRaid && raidMap && this.minimapCanvas) {
      this.drawMinimap(this.minimapCanvas, raidMap, snapshot.actors, local);
    }
  }

  private drawMinimap(
    canvas: HTMLCanvasElement,
    map: GeneratedRaidMap,
    actors: ActorNetState[],
    local: ActorNetState
  ) {
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = '#0e1318';
    ctx.fillRect(0, 0, W, H);

    const scale = W / map.size;
    const toPx = (wx: number) => W / 2 + wx * scale;
    const toPz = (wz: number) => H / 2 + wz * scale;

    // Roads
    ctx.fillStyle = '#1c242c';
    for (const r of map.roads) {
      ctx.fillRect(toPx(r.x - r.w / 2), toPz(r.z - r.d / 2), r.w * scale, r.d * scale);
    }

    // Buildings
    ctx.fillStyle = '#28323d';
    ctx.strokeStyle = '#4e5d6c';
    ctx.lineWidth = 1;
    for (const b of map.buildings) {
      const bx = toPx(b.x - b.w / 2);
      const bz = toPz(b.z - b.d / 2);
      ctx.fillRect(bx, bz, b.w * scale, b.d * scale);
      ctx.strokeRect(bx, bz, b.w * scale, b.d * scale);
    }

    // Locked Safes (amber dots)
    for (const c of map.containers) {
      if (c.safeTier > 0) {
        ctx.fillStyle = '#e09f3e';
        ctx.fillRect(toPx(c.x) - 2, toPz(c.z) - 2, 4, 4);
      }
    }

    // Extraction Zones (emerald circles)
    for (const ext of map.extractions) {
      ctx.strokeStyle = '#52c478';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(toPx(ext.x), toPz(ext.z), Math.max(5, ext.radius * scale), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Co-op teammates (cyan) & Local player (white arrow)
    for (const a of actors) {
      if (!a.isPlayer || a.dead || a.extracted) continue;
      const ax = toPx(a.x);
      const az = toPz(a.z);
      ctx.fillStyle = a.id === local.id ? '#ffffff' : '#5bc0eb';
      ctx.beginPath();
      ctx.arc(ax, az, a.id === local.id ? 3.6 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  public renderDebriefModal(
    hostEl: HTMLElement,
    data: RaidDebriefData,
    onContinueToBase: () => void
  ) {
    const won = data.outcome === 'extracted';
    const title =
      data.outcome === 'extracted'
        ? 'ЭВАКУАЦИЯ УСПЕШНО ЗАВЕРШЕНА'
        : data.outcome === 'mia_timeout'
        ? 'ПРОПАЛ БЕЗ ВЕСТИ — ВРЕМЯ РЕЙДА ИСТЕКЛО'
        : 'ОПЕРАТИВНИК ПАЛ В БОЮ';

    hostEl.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-window debrief-window ${won ? 'won' : 'lost'}">
          <div class="modal-kicker">ОТЧЁТ ПО ОПЕРАЦИИ В СЕКТОРЕ</div>
          <h2 class="debrief-title">${title}</h2>
          <p class="debrief-sub">
            ${
              won
                ? 'Весь добытый лут, оружие и трофеи доставлены на базу. Открой Инвентарь [Tab], чтобы разгрузить рюкзак в Схрон.'
                : 'Рейдовая экипировка утеряна в секторе, но ценные предметы в Защищённом подсумке и твой Схрон на базе полностью сохранены.'
            }
          </p>
          <div class="debrief-stats">
            <div><span>Ликвидировано угроз</span><strong>${data.kills}</strong></div>
            <div><span>Вскрыто сейфов</span><strong>${data.safesCracked}</strong></div>
            <div><span>Оценка вынесенного</span><strong>${data.lootValue.toLocaleString('ru-RU')} ₽</strong></div>
            <div><span>Получено опыта</span><strong>+${data.xpGained} XP</strong></div>
          </div>
          <button class="btn-launch-primary" id="btn-debrief-return">ВЕРНУТЬСЯ В УБЕЖИЩЕ</button>
        </div>
      </div>
    `;

    hostEl.querySelector('#btn-debrief-return')?.addEventListener('click', () => {
      hostEl.innerHTML = '';
      onContinueToBase();
    });
  }
}
