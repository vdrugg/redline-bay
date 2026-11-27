import { DISTRICT_ORDER, DISTRICTS } from '../../shared/districts';
import {
  CAMO_CATALOG,
  CRAFT_RECIPES,
  FIXER_CONTRACTS,
  HIDEOUT_MODULES,
  MASK_UNLOCK_RANK,
  TATTOO_CATALOG,
  TECH_TREE,
  WEAPON_CAMOS,
  WIPE_MIN_NET_WORTH,
} from '../../shared/hideoutData';
import { ITEMS, makeItem } from '../../shared/items';
import {
  addItemToList,
  calculateNetWorth,
  consumeMaterialFromStash,
  countMaterialInStash,
  craftItemInHideout,
  getDerivedStats,
  isRecipeUnlocked,
  performSeasonalWipe,
  researchTechNode,
  upgradeHideoutModule,
} from '../../shared/saveMigration';
import { DistrictId, HideoutModuleId, MaskStyle, PlayerProfile } from '../../shared/types';
import { soundEngine } from '../audio/SoundEngine';
import { CharacterPreview3D } from '../render/CharacterPreview3D';
import { renderItemSvg } from './ItemIcons';

export type HideoutTab =
  | 'raids'
  | 'modules'
  | 'tech'
  | 'craft'
  | 'contracts'
  | 'prestige';

export class HideoutModal {
  public activeTab: HideoutTab = 'raids';
  private selectedDistrict: DistrictId = 'south_docks';
  private craftFilter: 'all' | 'tool' | 'weapon' | 'gear' | 'med' = 'all';
  private statusBanner: { text: string; ok: boolean } | null = null;
  private preview3D: CharacterPreview3D | null = null;

  public close(hostEl: HTMLElement) {
    if (this.preview3D) {
      this.preview3D.dispose();
      this.preview3D = null;
    }
    hostEl.innerHTML = '';
  }

  public render(
    hostEl: HTMLElement,
    profile: PlayerProfile,
    onMutate: (rebuild3DHideout: boolean) => void,
    onLaunchRaid: (districtId: DistrictId) => void,
    onClose: () => void
  ) {
    if (this.activeTab !== 'prestige' && this.preview3D) {
      this.preview3D.dispose();
      this.preview3D = null;
    }

    const netWorth = calculateNetWorth(profile);
    const selDist = DISTRICTS[this.selectedDistrict];
    const distLocked = profile.level < selDist.unlockLevel;

    hostEl.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-window modal-xl">
          <header class="modal-header">
            <div>
              <div class="modal-kicker">КОМАНДНЫЙ УЗЕЛ УБЕЖИЩА · УР.${profile.level} · ПРЕСТИЖ ${profile.prestige.rank}</div>
              <h2 class="modal-title">УПРАВЛЕНИЕ БАЗОЙ И ВЫЛАЗКАМИ</h2>
            </div>
            <div class="header-right">
              <span class="cash-pill">${profile.cash.toLocaleString('ru-RU')} ₽</span>
              <button class="btn-icon-close" id="btn-close-hideout-modal">✕</button>
            </div>
          </header>

          <nav class="modal-tabs">
            ${(
              [
                ['raids', 'КАРТА СЕКТОРОВ (РЕЙД)'],
                ['modules', 'ЦЕХА БАЗЫ (6)'],
                ['tech', 'ДРЕВО ИЗУЧЕНИЙ'],
                ['craft', 'ВЕРСТАК И СИНТЕЗ'],
                ['contracts', 'СВЯЗНЫЕ'],
                ['prestige', 'ВНЕШНОСТЬ · ТАТУ · ВАЙП'],
              ] as Array<[HideoutTab, string]>
            )
              .map(
                ([id, label]) =>
                  `<button class="tab-btn ${this.activeTab === id ? 'active' : ''}" data-htab="${id}">${label}</button>`
              )
              .join('')}
          </nav>

          ${
            this.statusBanner
              ? `<div class="status-toast ${this.statusBanner.ok ? 'ok' : 'err'}">${this.statusBanner.text}</div>`
              : ''
          }

          <div class="modal-body">
            ${this.renderTabContent(profile, netWorth, distLocked)}
          </div>
        </div>
      </div>
    `;

    if (this.activeTab === 'prestige') {
      const box = hostEl.querySelector('#cust-3d-box') as HTMLElement | null;
      if (box) {
        this.preview3D = new CharacterPreview3D(box);
        this.preview3D.start(() => profile);
      }
    }

    hostEl.querySelector('#btn-close-hideout-modal')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.close(hostEl);
      onClose();
    });

    hostEl.querySelectorAll<HTMLButtonElement>('[data-htab]').forEach((b) => {
      b.addEventListener('click', () => {
        soundEngine.playUiClick();
        this.statusBanner = null;
        this.activeTab = b.dataset.htab as HideoutTab;
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });

    // District selector & Launch Raid
    hostEl.querySelectorAll<HTMLElement>('[data-pick-district]').forEach((el) => {
      el.addEventListener('click', () => {
        soundEngine.playUiClick(720);
        this.selectedDistrict = el.dataset.pickDistrict as DistrictId;
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });

    hostEl.querySelector('#btn-deploy-raid')?.addEventListener('click', () => {
      if (distLocked) return;
      soundEngine.playUiClick(900);
      this.close(hostEl);
      onLaunchRaid(this.selectedDistrict);
    });

    // Upgrade Hideout Module
    hostEl.querySelectorAll<HTMLButtonElement>('[data-upgrade-mod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modId = btn.dataset.upgradeMod as HideoutModuleId;
        const res = upgradeHideoutModule(profile, modId);
        this.statusBanner = {
          text: res.ok ? `Цех «${HIDEOUT_MODULES[modId].name}» модернизирован!` : res.reason || 'Ошибка',
          ok: res.ok,
        };
        soundEngine.playDecoderBeep(res.ok);
        if (res.ok) onMutate(true);
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });

    // Tech Tree Research
    hostEl.querySelectorAll<HTMLButtonElement>('[data-research-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nodeId = btn.dataset.researchNode!;
        const res = researchTechNode(profile, nodeId);
        this.statusBanner = {
          text: res.ok ? 'Технология изучена! Новые чертежи доступны на Верстаке.' : res.reason || 'Ошибка',
          ok: res.ok,
        };
        soundEngine.playDecoderBeep(res.ok);
        if (res.ok) onMutate(false);
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });

    // Craft Filter & Craft Action
    hostEl.querySelectorAll<HTMLButtonElement>('[data-cfilter]').forEach((b) => {
      b.addEventListener('click', () => {
        this.craftFilter = b.dataset.cfilter as typeof this.craftFilter;
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });
    hostEl.querySelectorAll<HTMLButtonElement>('[data-craft-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rId = btn.dataset.craftId!;
        const res = craftItemInHideout(profile, rId);
        const outName = ITEMS[rId]?.name || rId;
        this.statusBanner = {
          text: res.ok ? `Собрано и отправлено в Схрон: «${outName}»!` : res.reason || 'Недостаточно компонентов',
          ok: res.ok,
        };
        soundEngine.playDecoderBeep(res.ok);
        if (res.ok) onMutate(false);
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });

    // Fixer Contracts
    hostEl.querySelectorAll<HTMLButtonElement>('[data-claim-contract]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.claimContract!;
        const def = FIXER_CONTRACTS.find((f) => f.id === cid);
        const st = profile.contracts.find((c) => c.contractId === cid);
        if (!def || !st || st.claimed) return;

        if (def.metric === 'turn_in_item' && def.targetItemId) {
          if (!consumeMaterialFromStash(profile, def.targetItemId, def.targetCount)) {
            this.statusBanner = {
              text: `Положи предмет «${ITEMS[def.targetItemId]?.name}» в Схрон базы для сдачи!`,
              ok: false,
            };
            this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
            return;
          }
          st.completed = true;
        }
        if (!st.completed) return;

        st.claimed = true;
        profile.cash += def.rewardCash;
        profile.xp += def.rewardXp;
        profile.level = Math.max(1, Math.floor(1 + Math.sqrt(profile.xp / 280)));
        const stats = getDerivedStats(profile);
        for (const rw of def.rewardItems) {
          addItemToList(profile.stash, stats.stashCapacity + 8, makeItem(rw.itemId, rw.count));
        }
        this.statusBanner = { text: `Контракт «${def.title}» закрыт! Награда перечислена на счёт и в Схрон.`, ok: true };
        soundEngine.playDecoderBeep(true);
        onMutate(false);
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });

    // Customization & Wipe
    hostEl.querySelector<HTMLInputElement>('#inp-callsign')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).value.trim().slice(0, 18);
      if (val) {
        profile.appearance.callsign = val;
        onMutate(false);
      }
    });
    hostEl.querySelectorAll<HTMLButtonElement>('[data-set-camo]').forEach((b) => {
      b.addEventListener('click', () => {
        profile.appearance.camoId = b.dataset.setCamo!;
        onMutate(false);
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });
    hostEl.querySelectorAll<HTMLButtonElement>('[data-set-wcamo]').forEach((b) => {
      b.addEventListener('click', () => {
        profile.appearance.weaponCamoId = b.dataset.setWcamo!;
        onMutate(false);
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });
    hostEl.querySelectorAll<HTMLButtonElement>('[data-set-tattoo]').forEach((b) => {
      b.addEventListener('click', () => {
        profile.appearance.tattooId = b.dataset.setTattoo!;
        onMutate(false);
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });
    hostEl.querySelectorAll<HTMLButtonElement>('[data-set-mask]').forEach((b) => {
      b.addEventListener('click', () => {
        profile.appearance.maskStyle = b.dataset.setMask as MaskStyle;
        onMutate(false);
        this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
      });
    });
    hostEl.querySelector('#btn-trigger-wipe')?.addEventListener('click', () => {
      const res = performSeasonalWipe(profile);
      if (!res.ok) {
        this.statusBanner = { text: res.reason || 'Недостаточно капитала', ok: false };
      } else {
        this.statusBanner = {
          text: `СЕЗОННЫЙ ВАЙП ПРОВЕДЁН! Ранг Престижа: ${res.newRank}. Открыто: ${(res.unlockedSummary || []).join(', ') || 'бонусы Авторитета'}.`,
          ok: true,
        };
        onMutate(true);
      }
      soundEngine.playDecoderBeep(res.ok);
      this.render(hostEl, profile, onMutate, onLaunchRaid, onClose);
    });
  }

  private renderTabContent(profile: PlayerProfile, netWorth: number, distLocked: boolean): string {
    if (this.activeTab === 'raids') {
      const d = DISTRICTS[this.selectedDistrict];
      return `
        <div class="raid-select-layout">
          <div class="district-list">
            ${DISTRICT_ORDER.map((id) => {
              const def = DISTRICTS[id];
              const locked = profile.level < def.unlockLevel;
              return `
                <button class="district-card ${this.selectedDistrict === id ? 'active' : ''} ${locked ? 'locked' : ''}" data-pick-district="${id}">
                  <div class="dcard-top">
                    <span class="dcard-code">${def.code}</span>
                    <span class="risk-pill risk-${def.riskTier}">${def.riskLabel}</span>
                  </div>
                  <div class="dcard-name">${def.name}</div>
                  <div class="dcard-sub">${locked ? `Требуется Уровень ${def.unlockLevel}` : `Сейфы до Т${def.maxSafeTier} · ${Math.round(def.durationSec / 60)} мин`}</div>
                </button>
              `;
            }).join('')}
          </div>

          <div class="district-briefing">
            <div class="briefing-map-banner">
              <svg viewBox="0 0 620 180" class="tactical-city-svg">
                <rect width="620" height="180" fill="#12171d"/>
                <path d="M0 140 L620 120 L620 180 L0 180 Z" fill="#182634"/>
                <line x1="40" y1="90" x2="580" y2="90" stroke="#2c3947" stroke-width="10"/>
                <line x1="210" y1="15" x2="210" y2="165" stroke="#2c3947" stroke-width="8"/>
                <line x1="420" y1="15" x2="420" y2="165" stroke="#2c3947" stroke-width="8"/>
                <rect x="65" y="30" width="95" height="44" fill="#1f2730" stroke="#4d5b6b"/>
                <rect x="245" y="25" width="130" height="50" fill="#1f2730" stroke="#4d5b6b"/>
                <rect x="455" y="28" width="110" height="46" fill="#1f2730" stroke="#d49b42" stroke-width="1.8"/>
                <circle cx="52" cy="148" r="7" fill="#58b368"/>
                <text x="66" y="152" fill="#9fb0c0" font-size="11">ТОЧКА ВЫСАДКИ ГРУППЫ (ЮЗ)</text>
                <circle cx="565" cy="36" r="8" fill="none" stroke="#58b368" stroke-width="2.5"/>
                <text x="445" y="108" fill="#d49b42" font-size="11">ПРОЦЕДУРНАЯ ГЕНЕРАЦИЯ КВАРТАЛА</text>
              </svg>
            </div>

            <div class="brief-header">
              <div>
                <div class="modal-kicker">${d.code} · КАРТА ГЕНЕРИРУЕТСЯ ЗАНОВО КАЖДЫЙ ВЫЛЕТ</div>
                <h3>${d.name}</h3>
              </div>
              <span class="risk-pill risk-${d.riskTier}">РИСК: ${d.riskLabel}</span>
            </div>

            <p class="brief-desc">${d.summary}</p>

            <div class="brief-specs">
              <div><span>Рекомендуемый комплект:</span><strong>${d.recommendedGear}</strong></div>
              <div><span>Макс. класс хранилищ:</span><strong>Сейфы Т${d.maxSafeTier}</strong></div>
              <div><span>Таймер до блокады:</span><strong>${Math.floor(d.durationSec / 60)} мин 00 сек</strong></div>
            </div>

            <div class="panel-section-title">КЛЮЧЕВЫЕ ТРОФЕИ СЕКТОРА</div>
            <div class="loot-preview-row">
              ${d.lootHighlights
                .map((itemId) => {
                  const it = ITEMS[itemId];
                  return it
                    ? `<div class="loot-chip">${renderItemSvg(itemId, 32)}<span>${it.shortName}</span></div>`
                    : '';
                })
                .join('')}
            </div>

            <div class="brief-actions">
              <button class="btn-launch-primary" id="btn-deploy-raid" ${distLocked ? 'disabled' : ''}>
                ${distLocked ? `ОТКРОЕТСЯ НА УРОВНЕ ${d.unlockLevel}` : 'НАЧАТЬ РЕЙД (СОЛО / LAN-ГРУППА)'}
              </button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeTab === 'modules') {
      return `
        <div class="modules-grid">
          ${(Object.keys(HIDEOUT_MODULES) as HideoutModuleId[])
            .map((id) => {
              const def = HIDEOUT_MODULES[id];
              const curLvl = profile.hideout[id] || 1;
              const curObj = def.levels.find((l) => l.level === curLvl)!;
              const nextObj = def.levels.find((l) => l.level === curLvl + 1);
              return `
                <div class="module-card">
                  <div class="mod-top">
                    <div>
                      <div class="mod-name">${def.name}</div>
                      <div class="mod-sub">${def.subtitle}</div>
                    </div>
                    <span class="lvl-badge">УР. ${curLvl} / 4</span>
                  </div>
                  <div class="mod-current">Сейчас: <strong>${curObj.title}</strong> — ${curObj.bonusText}</div>
                  ${
                    nextObj
                      ? `
                    <div class="mod-next">
                      <div>Следующий уровень: <strong>${nextObj.title}</strong></div>
                      <div class="mod-bonus">${nextObj.bonusText}</div>
                      <div class="req-tags">
                        <span class="${profile.cash >= nextObj.cashCost ? 'ok' : 'lack'}">${nextObj.cashCost.toLocaleString('ru-RU')} ₽</span>
                        ${nextObj.materials
                          .map((m) => {
                            const have = countMaterialInStash(profile, m.itemId);
                            return `<span class="${have >= m.count ? 'ok' : 'lack'}">${ITEMS[m.itemId]?.shortName}: ${have}/${m.count}</span>`;
                          })
                          .join('')}
                      </div>
                      <button class="btn-primary btn-sm" data-upgrade-mod="${id}">МОДЕРНИЗИРОВАТЬ ДО УР.${nextObj.level}</button>
                    </div>
                  `
                      : `<div class="mod-maxed">ЦЕХ ПРОКАЧАН ДО МАКСИМУМА</div>`
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    if (this.activeTab === 'tech') {
      const branches: Array<[typeof TECH_TREE[number]['branch'], string]> = [
        ['infiltration', 'ВЕТКА ВЗЛОМА И ДЕШИФРАТОРОВ (СЕЙФЫ Т1 → Т4)'],
        ['ordnance', 'ВООРУЖЕНИЕ, ПРИЦЕЛЫ И ГЛУШИТЕЛИ'],
        ['ballistics_armor', 'БРОНЕПЛИТЫ, ОДЕЖДА С БАФФАМИ И РЮКЗАКИ'],
        ['biotech', 'ПОЛЕВАЯ МЕДИЦИНА, СТИМУЛЯТОРЫ И ГРАНАТЫ'],
      ];
      return `
        <div class="tech-tracks">
          ${branches
            .map(([bKey, bTitle]) => {
              const nodes = TECH_TREE.filter((n) => n.branch === bKey);
              return `
                <div class="tech-branch-row">
                  <div class="branch-header">${bTitle}</div>
                  <div class="branch-nodes">
                    ${nodes
                      .map((n, idx) => {
                        const unlocked = profile.researchedNodes.includes(n.id);
                        const prevOk = n.requiresNodeIds.every((r) => profile.researchedNodes.includes(r));
                        return `
                          <div class="tech-node ${unlocked ? 'unlocked' : prevOk ? 'available' : 'locked'}">
                            <div class="tn-head">
                              <span class="tn-tier">T${n.tier}</span>
                              <strong>${n.title}</strong>
                            </div>
                            <p>${n.description}</p>
                            ${
                              unlocked
                                ? `<div class="tn-done">ИЗУЧЕНО</div>`
                                : `
                              <div class="req-tags">
                                <span>${n.cashCost.toLocaleString('ru-RU')} ₽</span>
                                ${n.materials
                                  .map(
                                    (m) =>
                                      `<span>${ITEMS[m.itemId]?.shortName} ${countMaterialInStash(profile, m.itemId)}/${m.count}</span>`
                                  )
                                  .join('')}
                              </div>
                              <button class="btn-primary btn-xs" data-research-node="${n.id}" ${!prevOk ? 'disabled' : ''}>ИЗУЧИТЬ</button>
                            `
                            }
                          </div>
                          ${idx < nodes.length - 1 ? `<div class="tech-connector">→</div>` : ''}
                        `;
                      })
                      .join('')}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    if (this.activeTab === 'craft') {
      const genDiscount = [0, 0, 0.05, 0.1, 0.18][profile.hideout.generator] || 0;
      const filtered = CRAFT_RECIPES.filter((r) => {
        if (this.craftFilter === 'all') return true;
        const cat = ITEMS[r.outputItemId]?.category;
        if (this.craftFilter === 'tool') return cat === 'tool';
        if (this.craftFilter === 'weapon') return cat === 'weapon' || cat === 'attachment' || cat === 'ammo';
        if (this.craftFilter === 'gear') return cat === 'helmet' || cat === 'armor' || cat === 'jacket' || cat === 'pants' || cat === 'backpack';
        return cat === 'med' || cat === 'grenade';
      });

      return `
        <div class="craft-filter-bar">
          ${(
            [
              ['all', 'Все чертежи'],
              ['tool', 'Декодеры и Взлом'],
              ['weapon', 'Оружие, Патроны и Обвес'],
              ['gear', 'Одежда и Броня'],
              ['med', 'Медицина и Гранаты'],
            ] as const
          )
            .map(
              ([id, lb]) =>
                `<button class="filter-chip ${this.craftFilter === id ? 'active' : ''}" data-cfilter="${id}">${lb}</button>`
            )
            .join('')}
        </div>
        <div class="craft-grid">
          ${filtered
            .map((r) => {
              const out = ITEMS[r.outputItemId];
              const unlocked = isRecipeUnlocked(profile, r.id);
              const cost = Math.round(r.cashCost * (1 - genDiscount));
              return `
                <div class="craft-card ${unlocked ? '' : 'locked'}">
                  <div class="craft-head">
                    ${renderItemSvg(r.outputItemId, 44)}
                    <div>
                      <div class="craft-title">${out.name} ${r.outputCount > 1 ? `×${r.outputCount}` : ''}</div>
                      <div class="craft-sub">${out.description}</div>
                    </div>
                  </div>
                  <div class="req-tags">
                    <span class="${profile.cash >= cost ? 'ok' : 'lack'}">${cost.toLocaleString('ru-RU')} ₽</span>
                    ${r.ingredients
                      .map((ing) => {
                        const have = countMaterialInStash(profile, ing.itemId);
                        return `<span class="${have >= ing.count ? 'ok' : 'lack'}">${ITEMS[ing.itemId]?.shortName}: ${have}/${ing.count}</span>`;
                      })
                      .join('')}
                  </div>
                  <button class="btn-primary btn-xs" data-craft-id="${r.id}" ${!unlocked ? 'disabled' : ''}>
                    ${unlocked ? 'СОБРАТЬ В СХРОН' : 'ТРЕБУЕТСЯ ИЗУЧЕНИЕ В ТЕХДРЕВЕ'}
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    if (this.activeTab === 'contracts') {
      return `
        <div class="contracts-grid">
          ${FIXER_CONTRACTS.map((def) => {
            const prog = profile.contracts.find((c) => c.contractId === def.id) || {
              progress: 0,
              completed: false,
              claimed: false,
            };
            const haveTurnIn =
              def.metric === 'turn_in_item' && def.targetItemId
                ? countMaterialInStash(profile, def.targetItemId)
                : prog.progress;
            const ready = prog.completed || haveTurnIn >= def.targetCount;

            return `
              <div class="contract-card ${prog.claimed ? 'claimed' : ''}">
                <div class="cnt-fixer">${def.fixerName} · <span>${def.fixerRole}</span></div>
                <div class="cnt-title">${def.title}</div>
                <p class="cnt-desc">${def.description}</p>
                <div class="cnt-prog">Прогресс: <strong>${Math.min(def.targetCount, haveTurnIn)} / ${def.targetCount}</strong></div>
                <div class="cnt-rewards">
                  Награда: <strong>+${def.rewardCash.toLocaleString('ru-RU')} ₽</strong> · +${def.rewardXp} XP ·
                  ${def.rewardItems.map((ri) => `${ITEMS[ri.itemId]?.shortName} ×${ri.count}`).join(', ')}
                </div>
                ${
                  prog.claimed
                    ? `<div class="tn-done">ВЫПОЛНЕНО И ПОЛУЧЕНО</div>`
                    : `<button class="btn-primary btn-sm" data-claim-contract="${def.id}" ${!ready ? 'disabled' : ''}>
                        ${ready ? 'СДАТЬ КОНТРАКТ И ЗАБРАТЬ НАГРАДУ' : 'В ПРОЦЕССЕ ВЫПОЛНЕНИЯ'}
                      </button>`
                }
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    // Prestige, Customization & Seasonal Wipe
    const wipePct = Math.min(100, Math.round((netWorth / WIPE_MIN_NET_WORTH) * 100));
    return `
      <div class="prestige-layout">
        <div class="cust-preview-col">
          <div class="preview-canvas-box" id="cust-3d-box"></div>
          <div class="field-group">
            <label>Позывной в сети (LAN):</label>
            <input type="text" id="inp-callsign" class="tactical-input" value="${profile.appearance.callsign}" maxlength="18" />
          </div>
        </div>

        <div class="cust-options-col">
          <div class="panel-section-title">ТАТУИРОВКИ АВТОРИТЕТА (ОТКРЫВАЮТСЯ ЗА ВАЙПЫ)</div>
          <div class="chip-wrap">
            ${TATTOO_CATALOG.map((t) => {
              const unl = profile.prestige.unlockedTattoos.includes(t.id);
              return `<button class="preset-chip ${profile.appearance.tattooId === t.id ? 'active' : ''}" data-set-tattoo="${t.id}" ${!unl ? 'disabled' : ''}>
                ${t.name} ${!unl ? `(Вайп ${t.unlockRank})` : ''}
              </button>`;
            }).join('')}
          </div>

          <div class="panel-section-title">РАСЦВЕТКА ФОРМЫ БОЙЦА</div>
          <div class="chip-wrap">
            ${CAMO_CATALOG.map((c) => {
              const unl = profile.prestige.unlockedCamos.includes(c.id);
              return `<button class="preset-chip ${profile.appearance.camoId === c.id ? 'active' : ''}" data-set-camo="${c.id}" ${!unl ? 'disabled' : ''}>
                ${c.name} ${!unl ? `(Вайп ${c.unlockRank})` : ''}
              </button>`;
            }).join('')}
          </div>

          <div class="panel-section-title">МАСКА / ШЛЕМОВОЕ ЗАБРАЛО</div>
          <div class="chip-wrap">
            ${(['none', 'balaclava', 'respirator', 'skull', 'visor'] as MaskStyle[])
              .map((m) => {
                const unl = profile.prestige.unlockedMasks.includes(m);
                const labels: Record<MaskStyle, string> = {
                  none: 'Открытое лицо',
                  balaclava: 'Балаклава',
                  respirator: 'Полумаска-фильтр',
                  skull: 'Маска «Череп»',
                  visor: 'Золотой визор',
                };
                return `<button class="preset-chip ${profile.appearance.maskStyle === m ? 'active' : ''}" data-set-mask="${m}" ${!unl ? 'disabled' : ''}>
                  ${labels[m]} ${!unl ? `(Вайп ${MASK_UNLOCK_RANK[m]})` : ''}
                </button>`;
              })
              .join('')}
          </div>

          <div class="panel-section-title">ОРУЖЕЙНОЕ ПОКРЫТИЕ</div>
          <div class="chip-wrap">
            ${WEAPON_CAMOS.map((wc) => {
              const unl = profile.prestige.unlockedWeaponCamos.includes(wc.id);
              return `<button class="preset-chip ${profile.appearance.weaponCamoId === wc.id ? 'active' : ''}" data-set-wcamo="${wc.id}" ${!unl ? 'disabled' : ''}>
                ${wc.name}
              </button>`;
            }).join('')}
          </div>

          <div class="wipe-box">
            <div class="wipe-head">
              <div>
                <div class="modal-kicker">СЕЗОННЫЙ СБРОС ПРОГРЕССА · «ФЕДЕРАЛЬНАЯ ОБЛАВА»</div>
                <h4>ПРЕСТИЖ: РАНГ ${profile.prestige.rank} (АВТОРИТЕТ: ${profile.prestige.authorityPoints})</h4>
              </div>
              <span class="cash-pill">ОЦЕНКА БАЗЫ: ${netWorth.toLocaleString('ru-RU')} ₽</span>
            </div>
            <p class="panel-hint">
              Сбрасывает деньги, склад и уровни цехов, конвертируя накопленное состояние в постоянный ранг Авторитета, уникальные татуировки, камуфляжи и вечные бонусы:
              <strong>+${profile.prestige.perks.bonusPouchSlots} слот подсумка</strong> ·
              <strong>+${profile.prestige.perks.hackSpeedPct}% скорость взлома</strong> ·
              <strong>+${profile.prestige.perks.traderBonusPct}% выкуп лута</strong>.
            </p>
            <div class="wipe-bar"><div style="width:${wipePct}%"></div></div>
            <button class="btn-wipe" id="btn-trigger-wipe" ${netWorth < WIPE_MIN_NET_WORTH ? 'disabled' : ''}>
              ${
                netWorth < WIPE_MIN_NET_WORTH
                  ? `НАКОПИ КАПИТАЛ ${WIPE_MIN_NET_WORTH.toLocaleString('ru-RU')} ₽ ДЛЯ ВАЙПА (${wipePct}%)`
                  : `ПРОВЕСТИ ВАЙП И ПОЛУЧИТЬ РАНГ ПРЕСТИЖА ${profile.prestige.rank + 1}`
              }
            </button>
          </div>
        </div>
      </div>
    `;
  }
}
