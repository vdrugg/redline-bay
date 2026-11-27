import { getEffectiveWeaponStats, ITEMS } from '../../shared/items';
import { addItemToList, getDerivedStats } from '../../shared/saveMigration';
import { EquipSlotKey, ItemInstance, PlayerProfile } from '../../shared/types';
import { soundEngine } from '../audio/SoundEngine';
import { CharacterPreview3D } from '../render/CharacterPreview3D';
import { RARITY_COLORS, renderItemSvg } from './ItemIcons';

export interface ActiveLootContext {
  containerId: string;
  label: string;
  items: ItemInstance[];
  onTakeItem: (itemUid: string, toPouch: boolean) => void;
}

export class InventoryModal {
  private preview3D: CharacterPreview3D | null = null;
  private stashFilter: 'all' | 'weapon' | 'gear' | 'consumable' | 'loot' = 'all';
  private inspectedItem: ItemInstance | null = null;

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
    inRaid: boolean,
    lootCtx: ActiveLootContext | null,
    onMutateProfile: () => void,
    onDropInRaid: (item: ItemInstance) => void,
    onClose: () => void
  ) {
    const stats = getDerivedStats(profile);

    const renderEquipSlot = (slotKey: EquipSlotKey, label: string, wide = false) => {
      const inst = profile.equipment[slotKey];
      const def = inst ? ITEMS[inst.itemId] : null;
      const borderCol = def ? RARITY_COLORS[def.rarity] : '#2c333c';

      let badge = '';
      if (def?.weapon) {
        const eff = getEffectiveWeaponStats(inst);
        badge = `${inst?.ammoInMag ?? 0}/${eff?.magSize ?? def.weapon.magSize} · ${def.weapon.caliber}`;
      } else if (def?.gear?.armorClass) {
        badge = `Кл.${def.gear.armorClass} · ${inst?.durability ?? def.gear.maxDurability}/${def.gear.maxDurability}`;
      } else if (def?.tool) {
        badge = `Взлом Т${def.tool.hackTier} · ${inst?.durability ?? def.tool.maxUses} исп.`;
      } else if (def?.gear?.moveSpeedPct) {
        badge = `${def.gear.moveSpeedPct > 0 ? '+' : ''}${def.gear.moveSpeedPct}% скор.`;
      } else if (def?.gear?.backpackSlots) {
        badge = `+${def.gear.backpackSlots} ячеек`;
      }

      const attachmentsBar =
        def?.weapon && inst
          ? `<div class="weap-mod-pills">
              ${(['optic', 'muzzle', 'underbarrel', 'mag'] as const)
                .map((ms) => {
                  const attId = inst.attachments?.[ms];
                  const attName = attId ? ITEMS[attId]?.shortName : ms.toUpperCase();
                  return `<span class="mod-pill ${attId ? 'filled' : ''}" data-detach-slot="${slotKey}" data-mod-type="${ms}" title="${attId ? 'Нажми, чтобы снять модуль' : 'Свободный слот обвеса'}">${attName}</span>`;
                })
                .join('')}
            </div>`
          : '';

      return `
        <div class="equip-slot ${wide ? 'wide' : ''} ${inst ? 'occupied' : ''}" style="--slot-accent:${borderCol}" data-equip-slot="${slotKey}">
          <div class="slot-top">
            <span class="slot-caption">${label}</span>
            ${badge ? `<span class="slot-badge">${badge}</span>` : ''}
          </div>
          ${
            inst && def
              ? `
            <div class="slot-content">
              ${renderItemSvg(inst.itemId, wide ? 52 : 42)}
              <div class="slot-meta">
                <div class="slot-item-name">${def.shortName}</div>
                <button class="btn-slot-unequip" data-unequip="${slotKey}">Снять</button>
              </div>
            </div>
            ${attachmentsBar}
          `
              : `<div class="slot-empty">— Свободно —</div>`
          }
        </div>
      `;
    };

    const renderCellGrid = (
      items: ItemInstance[],
      capacity: number,
      sourceTag: 'backpack' | 'pouch' | 'stash' | 'container'
    ) => {
      const cells: string[] = [];
      for (let i = 0; i < capacity; i++) {
        const it = items[i];
        if (!it) {
          cells.push(`<div class="inv-cell empty"></div>`);
          continue;
        }
        const def = ITEMS[it.itemId];
        if (!def) continue;
        const rCol = RARITY_COLORS[def.rarity];
        const countBadge = it.count > 1 ? `×${it.count}` : def.weapon ? `${it.ammoInMag ?? 0}` : '';
        cells.push(`
          <div class="inv-cell filled" style="--rarity:${rCol}" data-cell-source="${sourceTag}" data-cell-uid="${it.uid}">
            <span class="cell-short">${def.shortName}</span>
            ${renderItemSvg(it.itemId, 40)}
            ${countBadge ? `<span class="cell-count">${countBadge}</span>` : ''}
          </div>
        `);
      }
      return `<div class="inv-grid">${cells.join('')}</div>`;
    };

    const filteredStash = profile.stash.filter((it) => {
      if (this.stashFilter === 'all') return true;
      const c = ITEMS[it.itemId]?.category;
      if (this.stashFilter === 'weapon') return c === 'weapon' || c === 'ammo' || c === 'attachment';
      if (this.stashFilter === 'gear') return c === 'helmet' || c === 'armor' || c === 'jacket' || c === 'pants' || c === 'backpack';
      if (this.stashFilter === 'consumable') return c === 'med' || c === 'grenade' || c === 'tool';
      return c === 'loot';
    });

    const inspectDef = this.inspectedItem ? ITEMS[this.inspectedItem.itemId] : null;
    const traderBonus = 1 + profile.prestige.perks.traderBonusPct / 100;
    const sellPrice =
      this.inspectedItem && inspectDef
        ? Math.round(inspectDef.value * this.inspectedItem.count * 0.65 * traderBonus)
        : 0;

    // Build inner layout without destroying 3D preview container if already mounted!
    if (!hostEl.querySelector('#inv-shell')) {
      hostEl.innerHTML = `
        <div class="modal-backdrop" id="inv-shell">
          <div class="inv-window">
            <header class="modal-header">
              <div>
                <div class="modal-kicker">${inRaid ? 'ПОЛЕВОЕ СНАРЯЖЕНИЕ В РЕЙДЕ' : 'АРСЕНАЛ И СХРОН УБЕЖИЩА'}</div>
                <h2 class="modal-title">${profile.appearance.callsign.toUpperCase()} · УР.${profile.level}</h2>
              </div>
              <div class="header-right">
                <span class="cash-pill">${profile.cash.toLocaleString('ru-RU')} ₽</span>
                <button class="btn-icon-close" id="btn-close-inv">✕</button>
              </div>
            </header>
            <div class="inv-columns">
              <aside class="inv-col-preview">
                <div class="preview-canvas-box" id="inv-3d-turntable"></div>
                <div class="preview-hint">Зажми ЛКМ и вращай 3D-модель бойца</div>
                <div class="stats-readout" id="inv-stats-panel"></div>
              </aside>
              <section class="inv-col-equip" id="inv-equip-panel"></section>
              <section class="inv-col-storage" id="inv-storage-panel"></section>
            </div>
          </div>
        </div>
      `;

      const turntableEl = hostEl.querySelector('#inv-3d-turntable') as HTMLElement;
      this.preview3D = new CharacterPreview3D(turntableEl);
      this.preview3D.start(() => profile);

      hostEl.querySelector('#btn-close-inv')?.addEventListener('click', () => {
        soundEngine.playUiClick();
        this.close(hostEl);
        onClose();
      });
    }

    // Update cash header
    const cashEl = hostEl.querySelector('.cash-pill');
    if (cashEl) cashEl.textContent = `${profile.cash.toLocaleString('ru-RU')} ₽`;

    // Update Stats Panel
    const statsPanel = hostEl.querySelector('#inv-stats-panel')!;
    statsPanel.innerHTML = `
      <div class="stat-line"><span>Здоровье</span><strong>${stats.maxHp} HP</strong></div>
      <div class="stat-line"><span>Класс защиты</span><strong>Кл.${stats.armorClass} (${stats.armorDurability})</strong></div>
      <div class="stat-line"><span>Скорость манёвра</span><strong>${Math.round(stats.moveSpeedMult * 100)}%</strong></div>
      <div class="stat-line"><span>Громкость шага</span><strong>${Math.round(stats.noiseMult * 100)}%</strong></div>
      <div class="stat-line"><span>Скорость дешифровки</span><strong>${Math.round(stats.hackSpeedMult * 100)}%</strong></div>
      <div class="stat-line"><span>Нагрузка</span><strong class="${stats.currentWeightKg > stats.maxCarryWeightKg ? 'text-danger' : ''}">${stats.currentWeightKg} / ${stats.maxCarryWeightKg} кг</strong></div>
    `;

    // Update Equipment Panel
    const equipPanel = hostEl.querySelector('#inv-equip-panel')!;
    equipPanel.innerHTML = `
      <div class="panel-section-title">ВООРУЖЕНИЕ И МОДУЛИ</div>
      <div class="equip-weapons-stack">
        ${renderEquipSlot('primary1', 'ОСНОВНОЕ ОРУЖИЕ [1]', true)}
        ${renderEquipSlot('primary2', 'ВТОРОЙ СТВОЛ [2]', true)}
      </div>

      <div class="panel-section-title">ЗАЩИТА, ОДЕЖДА С БАФФАМИ И ПРИБОРЫ</div>
      <div class="equip-armor-grid">
        ${renderEquipSlot('helmet', 'ГОЛОВА / ШЛЕМ')}
        ${renderEquipSlot('armor', 'БРОНЕЖИЛЕТ')}
        ${renderEquipSlot('jacket', 'КУРТКА (БАФФ)')}
        ${renderEquipSlot('pants', 'БРЮКИ (БАФФ)')}
        ${renderEquipSlot('backpack', 'РЮКЗАК')}
        ${renderEquipSlot('tool', 'ВЗЛОМ СЕЙФОВ')}
      </div>

      <div class="panel-section-title">БЫСТРЫЙ ПОЯС МЕДИЦИНЫ [4 · 5 · 6]</div>
      <div class="quick-belt-row">
        ${([0, 1, 2] as const)
          .map((qIdx) => {
            const qi = profile.equipment.quick[qIdx];
            const qd = qi ? ITEMS[qi.itemId] : null;
            return `
              <div class="quick-slot ${qi ? 'filled' : ''}" data-unequip-quick="${qIdx}">
                <span class="q-key">[${qIdx + 4}]</span>
                ${qi && qd ? `${renderItemSvg(qi.itemId, 34)}<span class="q-cnt">${qd.shortName} ×${qi.count}</span>` : '<span class="slot-empty">Пусто</span>'}
              </div>
            `;
          })
          .join('')}
      </div>

      <div class="panel-section-title safe-title">ЗАЩИЩЁННЫЙ ПОДСУМОК (${profile.safePouch.length}/${stats.safePouchCapacity}) — СОХРАНЯЕТСЯ ВСЕГДА</div>
      ${renderCellGrid(profile.safePouch, stats.safePouchCapacity, 'pouch')}
    `;

    // Update Right Storage + Inspector Panel
    const storagePanel = hostEl.querySelector('#inv-storage-panel')!;
    storagePanel.innerHTML = `
      <div class="inspector-bar">
        ${
          this.inspectedItem && inspectDef
            ? `
          <div class="insp-main">
            ${renderItemSvg(this.inspectedItem.itemId, 46)}
            <div class="insp-text">
              <div class="insp-title">${inspectDef.name} <span class="insp-val">${inspectDef.value.toLocaleString('ru-RU')} ₽/шт</span></div>
              <div class="insp-desc">${inspectDef.description}</div>
            </div>
          </div>
          <div class="insp-actions" id="insp-actions-row">
            <button class="btn-primary btn-xs" id="btn-act-equip">Экипировать / Обвес</button>
            <button class="btn-secondary btn-xs" id="btn-act-pouch">В подсумок</button>
            ${
              !inRaid
                ? `<button class="btn-secondary btn-xs" id="btn-act-transfer">Рюкзак ⇄ Схрон</button>
                   <button class="btn-sell btn-xs" id="btn-act-sell">Продать (+${sellPrice.toLocaleString('ru-RU')} ₽)</button>`
                : `<button class="btn-secondary btn-xs" id="btn-act-drop">Сбросить другу на пол</button>`
            }
          </div>
        `
            : `<div class="insp-placeholder">Кликни по любому предмету для действий · Двойной клик или Shift+Клик — быстрый перенос / экипировка</div>`
        }
      </div>

      <div class="panel-section-title">РЕЙДОВЫЙ РЮКЗАК (${profile.backpackItems.length}/${stats.backpackCapacity})</div>
      ${renderCellGrid(profile.backpackItems, stats.backpackCapacity, 'backpack')}

      ${
        inRaid
          ? lootCtx
            ? `
          <div class="loot-header-row">
            <div class="panel-section-title">ОБЫСК: ${lootCtx.label.toUpperCase()} (${lootCtx.items.length})</div>
            <button class="btn-primary btn-xs" id="btn-take-all">ЗАБРАТЬ ВСЁ</button>
          </div>
          ${renderCellGrid(lootCtx.items, Math.max(8, lootCtx.items.length), 'container')}
        `
            : `<div class="raid-loot-hint">Подойди к ящику, вскрытому сейфу или телу врага и нажми <strong>[E]</strong> для обыска.</div>`
          : `
          <div class="stash-header-row">
            <div class="panel-section-title">СХРОН БАЗЫ (${profile.stash.length}/${stats.stashCapacity})</div>
            <div class="stash-filters">
              ${(
                [
                  ['all', 'Все'],
                  ['weapon', 'Оружие'],
                  ['gear', 'Одежда/Броня'],
                  ['consumable', 'Взлом/Мед'],
                  ['loot', 'Ресурсы'],
                ] as const
              )
                .map(
                  ([fid, flabel]) =>
                    `<button class="filter-chip ${this.stashFilter === fid ? 'active' : ''}" data-sfilter="${fid}">${flabel}</button>`
                )
                .join('')}
            </div>
          </div>
          <div class="stash-scroll">
            ${renderCellGrid(filteredStash, Math.max(stats.stashCapacity, filteredStash.length), 'stash')}
          </div>
        `
      }
    `;

    // Helper: remove item by uid from backpack/pouch/stash
    const extractItemFromProfile = (uid: string): { item: ItemInstance; from: 'backpack' | 'pouch' | 'stash' } | null => {
      for (const [list, tag] of [
        [profile.backpackItems, 'backpack'],
        [profile.safePouch, 'pouch'],
        [profile.stash, 'stash'],
      ] as const) {
        if (inRaid && tag === 'stash') continue;
        const idx = list.findIndex((x) => x.uid === uid);
        if (idx >= 0) {
          const [it] = list.splice(idx, 1);
          return { item: it, from: tag };
        }
      }
      return null;
    };

    const trySmartEquip = (uid: string) => {
      const res = extractItemFromProfile(uid);
      if (!res) return;
      const { item, from } = res;
      const def = ITEMS[item.itemId];
      const returnList = from === 'stash' ? profile.stash : from === 'pouch' ? profile.safePouch : profile.backpackItems;
      const returnCap = from === 'stash' ? stats.stashCapacity : from === 'pouch' ? stats.safePouchCapacity : stats.backpackCapacity;

      if (!def) return;

      if (def.category === 'weapon') {
        if (!profile.equipment.primary1) {
          profile.equipment.primary1 = item;
        } else if (!profile.equipment.primary2) {
          profile.equipment.primary2 = item;
        } else {
          const old = profile.equipment.primary1;
          profile.equipment.primary1 = item;
          returnList.push(old);
        }
      } else if (def.category === 'attachment' && def.attachment) {
        const targetGun = profile.equipment.primary1 || profile.equipment.primary2;
        if (targetGun && ITEMS[targetGun.itemId]?.weapon) {
          targetGun.attachments = targetGun.attachments || {};
          const slot = def.attachment.attachSlot;
          const prevAttId = targetGun.attachments[slot];
          targetGun.attachments[slot] = item.itemId;
          if (prevAttId) {
            addItemToList(returnList, returnCap + 4, { uid: `mod_${Date.now()}`, itemId: prevAttId, count: 1 });
          }
        } else {
          returnList.push(item);
        }
      } else if (def.category === 'med' || def.category === 'grenade') {
        const emptyQ = profile.equipment.quick.findIndex((q) => !q);
        if (emptyQ >= 0) {
          profile.equipment.quick[emptyQ] = item;
        } else {
          const old = profile.equipment.quick[0]!;
          profile.equipment.quick[0] = item;
          returnList.push(old);
        }
      } else if (
        def.category === 'helmet' ||
        def.category === 'armor' ||
        def.category === 'jacket' ||
        def.category === 'pants' ||
        def.category === 'backpack' ||
        def.category === 'tool'
      ) {
        const slot = def.category as EquipSlotKey;
        const old = profile.equipment[slot];
        profile.equipment[slot] = item;
        if (old) returnList.push(old);
      } else {
        // Material/Ammo -> toggle between backpack and stash if in hideout
        if (!inRaid) {
          if (from === 'stash') {
            if (!addItemToList(profile.backpackItems, stats.backpackCapacity, item)) profile.stash.push(item);
          } else {
            if (!addItemToList(profile.stash, stats.stashCapacity, item)) returnList.push(item);
          }
        } else {
          returnList.push(item);
        }
      }

      this.inspectedItem = null;
      soundEngine.playUiClick(740);
      onMutateProfile();
      this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
    };

    // Unequip handlers
    hostEl.querySelectorAll<HTMLButtonElement>('[data-unequip]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const slot = btn.dataset.unequip as EquipSlotKey;
        const cur = profile.equipment[slot];
        if (!cur) return;
        const dest = inRaid ? profile.backpackItems : profile.stash;
        const cap = inRaid ? stats.backpackCapacity : stats.stashCapacity;
        if (addItemToList(dest, cap, cur)) {
          profile.equipment[slot] = null;
          soundEngine.playUiClick(560);
          onMutateProfile();
          this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
        }
      });
    });

    // Detach weapon attachment pill
    hostEl.querySelectorAll<HTMLElement>('[data-detach-slot]').forEach((pill) => {
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        const slot = pill.dataset.detachSlot as 'primary1' | 'primary2';
        const modType = pill.dataset.modType as 'optic' | 'muzzle' | 'underbarrel' | 'mag';
        const gun = profile.equipment[slot];
        const attId = gun?.attachments?.[modType];
        if (!gun || !attId) return;
        const dest = inRaid ? profile.backpackItems : profile.stash;
        const cap = inRaid ? stats.backpackCapacity : stats.stashCapacity;
        if (addItemToList(dest, cap, { uid: `att_${Date.now()}`, itemId: attId, count: 1 })) {
          gun.attachments![modType] = null;
          soundEngine.playUiClick(600);
          onMutateProfile();
          this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
        }
      });
    });

    // Quick slot unequip
    hostEl.querySelectorAll<HTMLElement>('[data-unequip-quick]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.unequipQuick) as 0 | 1 | 2;
        const cur = profile.equipment.quick[idx];
        if (!cur) return;
        const dest = inRaid ? profile.backpackItems : profile.stash;
        const cap = inRaid ? stats.backpackCapacity : stats.stashCapacity;
        if (addItemToList(dest, cap, cur)) {
          profile.equipment.quick[idx] = null;
          soundEngine.playUiClick(560);
          onMutateProfile();
          this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
        }
      });
    });

    // Filter tabs
    hostEl.querySelectorAll<HTMLButtonElement>('[data-sfilter]').forEach((b) => {
      b.addEventListener('click', () => {
        this.stashFilter = b.dataset.sfilter as typeof this.stashFilter;
        this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
      });
    });

    // Grid cell clicks & Shift+Click / Double-Click
    hostEl.querySelectorAll<HTMLElement>('[data-cell-uid]').forEach((cell) => {
      const uid = cell.dataset.cellUid!;
      const src = cell.dataset.cellSource as 'backpack' | 'pouch' | 'stash' | 'container';

      cell.addEventListener('click', (ev) => {
        if (src === 'container' && lootCtx) {
          soundEngine.playUiClick(840);
          lootCtx.onTakeItem(uid, ev.shiftKey);
          return;
        }
        if (ev.shiftKey) {
          trySmartEquip(uid);
          return;
        }
        const pool = [...profile.backpackItems, ...profile.safePouch, ...profile.stash];
        this.inspectedItem = pool.find((x) => x.uid === uid) || null;
        soundEngine.playUiClick(650);
        this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
      });

      cell.addEventListener('dblclick', () => {
        if (src === 'container' && lootCtx) {
          lootCtx.onTakeItem(uid, false);
        } else {
          trySmartEquip(uid);
        }
      });
    });

    // Inspector bar buttons
    hostEl.querySelector('#btn-act-equip')?.addEventListener('click', () => {
      if (this.inspectedItem) trySmartEquip(this.inspectedItem.uid);
    });
    hostEl.querySelector('#btn-act-pouch')?.addEventListener('click', () => {
      if (!this.inspectedItem) return;
      const res = extractItemFromProfile(this.inspectedItem.uid);
      if (!res) return;
      if (!addItemToList(profile.safePouch, stats.safePouchCapacity, res.item)) {
        const back = res.from === 'stash' ? profile.stash : profile.backpackItems;
        back.push(res.item);
      }
      this.inspectedItem = null;
      onMutateProfile();
      this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
    });
    hostEl.querySelector('#btn-act-transfer')?.addEventListener('click', () => {
      if (!this.inspectedItem || inRaid) return;
      const res = extractItemFromProfile(this.inspectedItem.uid);
      if (!res) return;
      if (res.from === 'stash') {
        if (!addItemToList(profile.backpackItems, stats.backpackCapacity, res.item)) profile.stash.push(res.item);
      } else {
        if (!addItemToList(profile.stash, stats.stashCapacity, res.item)) profile.backpackItems.push(res.item);
      }
      this.inspectedItem = null;
      soundEngine.playUiClick(700);
      onMutateProfile();
      this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
    });
    hostEl.querySelector('#btn-act-sell')?.addEventListener('click', () => {
      if (!this.inspectedItem || inRaid) return;
      const res = extractItemFromProfile(this.inspectedItem.uid);
      if (!res) return;
      profile.cash += sellPrice;
      this.inspectedItem = null;
      soundEngine.playUiClick(920);
      onMutateProfile();
      this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
    });
    hostEl.querySelector('#btn-act-drop')?.addEventListener('click', () => {
      if (!this.inspectedItem || !inRaid) return;
      const res = extractItemFromProfile(this.inspectedItem.uid);
      if (!res) return;
      this.inspectedItem = null;
      onDropInRaid(res.item);
      onMutateProfile();
      this.render(hostEl, profile, inRaid, lootCtx, onMutateProfile, onDropInRaid, onClose);
    });
    hostEl.querySelector('#btn-take-all')?.addEventListener('click', () => {
      if (!lootCtx) return;
      for (const it of [...lootCtx.items]) {
        lootCtx.onTakeItem(it.uid, false);
      }
    });
  }
}
