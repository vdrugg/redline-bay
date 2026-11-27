import { ITEMS } from '../../shared/items';
import { ItemRarity } from '../../shared/types';

export const RARITY_COLORS: Record<ItemRarity, string> = {
  common: '#7a848e',
  uncommon: '#5c9c6b',
  rare: '#4f8bc9',
  epic: '#d99b38',
  contraband: '#c9453e',
};

export function renderItemSvg(itemId: string, size = 44): string {
  const def = ITEMS[itemId];
  if (!def) return '';
  const stroke = RARITY_COLORS[def.rarity] || '#9aa4ad';
  const cat = def.category;

  let pathMarkup = '';

  if (cat === 'weapon') {
    const arch = def.weapon?.archetype || 'pistol';
    if (arch === 'pistol') {
      pathMarkup = `
        <path d="M12 22 H44 V30 H26 L22 44 H13 L16 30 H12 Z" fill="#2a3036" stroke="${stroke}" stroke-width="2"/>
        <rect x="16" y="19" width="24" height="3" fill="${stroke}" opacity="0.65"/>
      `;
    } else if (arch === 'smg') {
      pathMarkup = `
        <path d="M8 24 H48 V30 H36 V44 H30 V30 H21 L18 41 H12 L14 30 H8 Z" fill="#282e34" stroke="${stroke}" stroke-width="2"/>
        <rect x="48" y="25.5" width="8" height="3" fill="#8b95a0"/>
      `;
    } else if (arch === 'shotgun') {
      pathMarkup = `
        <path d="M5 27 L14 23 H54 V27 H26 L12 37 L6 34 Z" fill="#2d3136" stroke="${stroke}" stroke-width="2"/>
        <rect x="28" y="28" width="16" height="4" rx="1" fill="#7a5b3e"/>
      `;
    } else if (arch === 'sniper') {
      pathMarkup = `
        <path d="M4 28 L14 24 H58 V27.5 H35 V37 H29 V28 H17 L11 36 H5 Z" fill="#252b30" stroke="${stroke}" stroke-width="1.9"/>
        <rect x="22" y="18" width="18" height="4" rx="1" fill="${stroke}"/>
      `;
    } else {
      // assault / carbine / lmg
      pathMarkup = `
        <path d="M6 25 H50 V30 H35 L38 43 H31 L28 30 H20 L17 40 H11 L13 30 H6 Z" fill="#272d33" stroke="${stroke}" stroke-width="2"/>
        <rect x="50" y="26" width="8" height="2.6" fill="#9aa4ad"/>
        <rect x="23" y="20" width="12" height="3.5" fill="${stroke}" opacity="0.8"/>
      `;
    }
  } else if (cat === 'ammo') {
    pathMarkup = `
      <rect x="15" y="24" width="7" height="19" rx="1" fill="#b88435" stroke="${stroke}" stroke-width="1.5"/>
      <polygon points="15,24 18.5,14 22,24" fill="#d9a441"/>
      <rect x="27" y="24" width="7" height="19" rx="1" fill="#b88435" stroke="${stroke}" stroke-width="1.5"/>
      <polygon points="27,24 30.5,14 34,24" fill="#d9a441"/>
      <rect x="39" y="24" width="7" height="19" rx="1" fill="#b88435" stroke="${stroke}" stroke-width="1.5"/>
      <polygon points="39,24 42.5,14 46,24" fill="#d9a441"/>
    `;
  } else if (cat === 'attachment') {
    pathMarkup = `
      <rect x="14" y="22" width="32" height="16" rx="3" fill="#262c32" stroke="${stroke}" stroke-width="2"/>
      <circle cx="30" cy="30" r="5" fill="none" stroke="#e09f3e" stroke-width="1.8"/>
      <line x1="22" y1="30" x2="38" y2="30" stroke="#e09f3e" stroke-width="1.2"/>
    `;
  } else if (cat === 'helmet') {
    pathMarkup = `
      <path d="M14 36 C14 19, 46 19, 46 36 L42 41 H18 Z" fill="#323934" stroke="${stroke}" stroke-width="2"/>
      <rect x="22" y="30" width="20" height="6" rx="2" fill="#182026" stroke="#7d8b99" stroke-width="1.2"/>
    `;
  } else if (cat === 'armor') {
    pathMarkup = `
      <path d="M18 15 L24 20 H36 L42 15 L46 25 L43 46 H17 L14 25 Z" fill="#2c332e" stroke="${stroke}" stroke-width="2"/>
      <rect x="22" y="26" width="16" height="12" rx="1" fill="#3c443e" stroke="${stroke}" stroke-width="1.2"/>
    `;
  } else if (cat === 'jacket') {
    pathMarkup = `
      <path d="M20 15 H40 L49 28 L43 33 L39 25 V45 H21 V25 L17 33 L11 28 Z" fill="${def.gear?.visualColor || '#323c44'}" stroke="${stroke}" stroke-width="2"/>
      <line x1="30" y1="15" x2="30" y2="45" stroke="#d49b42" stroke-width="1.5"/>
    `;
  } else if (cat === 'pants') {
    pathMarkup = `
      <path d="M19 14 H41 L44 46 H33 L30 28 L27 46 H16 Z" fill="${def.gear?.visualColor || '#35383c'}" stroke="${stroke}" stroke-width="2"/>
    `;
  } else if (cat === 'backpack') {
    pathMarkup = `
      <rect x="17" y="16" width="26" height="30" rx="5" fill="${def.gear?.visualColor || '#3b4238'}" stroke="${stroke}" stroke-width="2"/>
      <rect x="21" y="28" width="18" height="12" rx="2" fill="#252a24" stroke="${stroke}" stroke-width="1.3"/>
      <path d="M24 16 V12 H36 V16" fill="none" stroke="${stroke}" stroke-width="2"/>
    `;
  } else if (cat === 'tool') {
    pathMarkup = `
      <rect x="15" y="16" width="30" height="28" rx="3" fill="#1f272e" stroke="${stroke}" stroke-width="2"/>
      <rect x="19" y="20" width="22" height="10" fill="#13261d" stroke="#58b368" stroke-width="1.2"/>
      <polyline points="20,26 24,22 28,28 33,21 39,26" fill="none" stroke="#58b368" stroke-width="1.6"/>
      <circle cx="23" cy="37" r="2.2" fill="#d9a441"/>
      <circle cx="30" cy="37" r="2.2" fill="#d9a441"/>
      <circle cx="37" cy="37" r="2.2" fill="#d9483b"/>
    `;
  } else if (cat === 'med') {
    pathMarkup = `
      <rect x="15" y="17" width="30" height="26" rx="4" fill="#2b2324" stroke="${stroke}" stroke-width="2"/>
      <path d="M27 23 H33 V27 H37 V33 H33 V37 H27 V33 H23 V27 H27 Z" fill="#d9483b"/>
    `;
  } else if (cat === 'grenade') {
    pathMarkup = `
      <ellipse cx="30" cy="33" rx="10" ry="12" fill="#3a4436" stroke="${stroke}" stroke-width="2"/>
      <rect x="26" y="16" width="8" height="5" fill="#8b95a0"/>
      <circle cx="23" cy="18" r="3.5" fill="none" stroke="#d9a441" stroke-width="1.6"/>
    `;
  } else {
    // High-value loot & materials
    pathMarkup = `
      <polygon points="30,13 46,22 46,38 30,47 14,38 14,22" fill="#252b32" stroke="${stroke}" stroke-width="2"/>
      <circle cx="30" cy="30" r="6" fill="${stroke}" opacity="0.8"/>
    `;
  }

  return `<svg class="item-svg" width="${size}" height="${size}" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg">${pathMarkup}</svg>`;
}
