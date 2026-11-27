import { HideoutModuleId, MaskStyle } from './types';

export interface HideoutModuleUpgrade {
  level: number;
  title: string;
  bonusText: string;
  cashCost: number;
  materials: Array<{ itemId: string; count: number }>;
  requiresGeneratorLevel?: number;
}

export interface HideoutModuleDef {
  id: HideoutModuleId;
  name: string;
  subtitle: string;
  levels: HideoutModuleUpgrade[];
}

export const HIDEOUT_MODULES: Record<HideoutModuleId, HideoutModuleDef> = {
  generator: {
    id: 'generator',
    name: 'Дизель-Энергоузел',
    subtitle: 'Питает станки, освещение бункера и электронику стрельбища',
    levels: [
      { level: 1, title: 'Резервный генератор 5 кВт', bonusText: 'Базовое питание убежища и тира', cashCost: 0, materials: [] },
      {
        level: 2,
        title: 'Стабилизатор напряжения',
        bonusText: 'Открывает 2 уровень всех цехов · −5% стоимость крафта',
        cashCost: 3500,
        materials: [
          { itemId: 'mat_scrap', count: 4 },
          { itemId: 'mat_wires', count: 4 },
        ],
      },
      {
        level: 3,
        title: 'Промышленный турбодизель',
        bonusText: 'Открывает 3 уровень цехов · −10% стоимость крафта',
        cashCost: 9500,
        materials: [
          { itemId: 'mat_scrap', count: 8 },
          { itemId: 'mat_wires', count: 6 },
          { itemId: 'mat_electronics', count: 3 },
        ],
      },
      {
        level: 4,
        title: 'Автономная подстанция «Кварц»',
        bonusText: 'Полная мощность 4 уровня · −18% стоимость крафта',
        cashCost: 22000,
        materials: [
          { itemId: 'mat_electronics', count: 6 },
          { itemId: 'mat_thermite', count: 2 },
          { itemId: 'loot_quartz_core', count: 1 },
        ],
      },
    ],
  },
  workbench: {
    id: 'workbench',
    name: 'Оружейная Мастерская и Тир',
    subtitle: 'Сборка стволов, боеприпасов, прицелов и глушителей',
    levels: [
      { level: 1, title: 'Слесарный тисочный стол', bonusText: 'Сборка базовых патронов, ПМ-9, МР-133 и ОКП-7', cashCost: 0, materials: [] },
      {
        level: 2,
        title: 'Фрезерный оружейный пост',
        bonusText: 'Доступ к ПП «Витязь», АКС-74У, глушителям и ЛЦУ',
        cashCost: 4200,
        requiresGeneratorLevel: 2,
        materials: [
          { itemId: 'mat_scrap', count: 5 },
          { itemId: 'mat_gunparts', count: 3 },
        ],
      },
      {
        level: 3,
        title: 'Токарно-баллистический стенд',
        bonusText: 'Доступ к АК-105, MP7A2, Сайге-12 и оптике 4×',
        cashCost: 11500,
        requiresGeneratorLevel: 3,
        materials: [
          { itemId: 'mat_gunparts', count: 6 },
          { itemId: 'mat_electronics', count: 3 },
        ],
      },
      {
        level: 4,
        title: 'Спеццех Синдиката',
        bonusText: 'Сборка HK416D, СВД-С «Призрак» и бронебойных серий',
        cashCost: 24000,
        requiresGeneratorLevel: 4,
        materials: [
          { itemId: 'mat_gunparts', count: 10 },
          { itemId: 'mat_thermite', count: 3 },
        ],
      },
    ],
  },
  cryptolab: {
    id: 'cryptolab',
    name: 'Лаборатория Дешифровки',
    subtitle: 'Изучение замков, сборка декодеров, терморезаков и ключей хранилищ',
    levels: [
      { level: 1, title: 'Паяльная станция взломщика', bonusText: 'Производство титановых отмычек Т1', cashCost: 0, materials: [] },
      {
        level: 2,
        title: 'Осциллограф и перехватчик частот',
        bonusText: 'Открывает Частотный декодер МК-1 (Т2) · +8% скорость взлома',
        cashCost: 4800,
        requiresGeneratorLevel: 2,
        materials: [
          { itemId: 'mat_wires', count: 5 },
          { itemId: 'mat_electronics', count: 3 },
        ],
      },
      {
        level: 3,
        title: 'Стенд термитной резки и криптоанализа',
        bonusText: 'Открывает Терморезак Т3 · +16% скорость взлома сейфов',
        cashCost: 12800,
        requiresGeneratorLevel: 3,
        materials: [
          { itemId: 'mat_electronics', count: 6 },
          { itemId: 'mat_thermite', count: 2 },
        ],
      },
      {
        level: 4,
        title: 'Квантовый терминал «Омега»',
        bonusText: 'Сборка биометрического ключа МК-3 (Т4) · +25% скорость взлома',
        cashCost: 26500,
        requiresGeneratorLevel: 4,
        materials: [
          { itemId: 'mat_electronics', count: 8 },
          { itemId: 'loot_encrypted_drive', count: 1 },
        ],
      },
    ],
  },
  armory: {
    id: 'armory',
    name: 'Швейно-Броневой Цех',
    subtitle: 'Пошив тактической одежды с баффами, рюкзаков и бронежилетов',
    levels: [
      { level: 1, title: 'Пошивочный стол', bonusText: 'Ремонт брони, пошив куртки курьера и сумки Скаут', cashCost: 0, materials: [] },
      {
        level: 2,
        title: 'Арамидный пресс',
        bonusText: 'Пошив «Корсара» Кл.4, куртки взломщика и рюкзака Беркут',
        cashCost: 4400,
        requiresGeneratorLevel: 2,
        materials: [
          { itemId: 'mat_scrap', count: 4 },
          { itemId: 'mat_kevlar', count: 2 },
        ],
      },
      {
        level: 3,
        title: 'Линия композитных плит',
        bonusText: 'Пошив «Редута» Кл.5, Crye G3, стелс-парки и баула Атака-2',
        cashCost: 12200,
        requiresGeneratorLevel: 3,
        materials: [
          { itemId: 'mat_kevlar', count: 5 },
          { itemId: 'mat_scrap', count: 6 },
        ],
      },
      {
        level: 4,
        title: 'Экспериментальный бронестенд',
        bonusText: 'Доступ к комплексу «Бастион» Кл.6, «Алтыну» и кофру Титан',
        cashCost: 25000,
        requiresGeneratorLevel: 4,
        materials: [
          { itemId: 'mat_kevlar', count: 9 },
          { itemId: 'mat_thermite', count: 2 },
        ],
      },
    ],
  },
  medbay: {
    id: 'medbay',
    name: 'Медблок и Химлаборатория',
    subtitle: 'Восстановление после рейдов, синтез аптечек IFAK и боевых стимуляторов',
    levels: [
      { level: 1, title: 'Полевой перевязочный пункт', bonusText: 'Крафт бинтов ИПП и аптечек АИ-2', cashCost: 0, materials: [] },
      {
        level: 2,
        title: 'Хирургический модуль',
        bonusText: '+10 макс. HP оперативника · Крафт тактических IFAK',
        cashCost: 3900,
        requiresGeneratorLevel: 2,
        materials: [
          { itemId: 'mat_medchem', count: 4 },
          { itemId: 'mat_wires', count: 3 },
        ],
      },
      {
        level: 3,
        title: 'Центрифуга стимуляторов',
        bonusText: '+20 макс. HP оперативника · Синтез инъекторов «Адреналин-С»',
        cashCost: 10500,
        requiresGeneratorLevel: 3,
        materials: [
          { itemId: 'mat_medchem', count: 7 },
          { itemId: 'mat_electronics', count: 3 },
        ],
      },
      {
        level: 4,
        title: 'Реанимационный комплекс',
        bonusText: '+30 макс. HP и +20% скорость поднятия раненого напарника',
        cashCost: 21000,
        requiresGeneratorLevel: 4,
        materials: [
          { itemId: 'mat_medchem', count: 10 },
          { itemId: 'loot_crypto_ledger', count: 1 },
        ],
      },
    ],
  },
  stash: {
    id: 'stash',
    name: 'Схрон и Защищённый Контейнер',
    subtitle: 'Вместимость склада базы и невыпадающего подсумка',
    levels: [
      { level: 1, title: 'Железный шкаф (36 ячеек)', bonusText: 'Схрон: 36 слотов · Защищённый кейс: 2 слота', cashCost: 0, materials: [] },
      {
        level: 2,
        title: 'Оружейные стеллажи (52 ячейки)',
        bonusText: 'Схрон: 52 слота · Защищённый кейс: 3 слота',
        cashCost: 5000,
        materials: [
          { itemId: 'mat_scrap', count: 6 },
          { itemId: 'mat_wires', count: 3 },
        ],
      },
      {
        level: 3,
        title: 'Гермохранилище (72 ячейки)',
        bonusText: 'Схрон: 72 слота · Защищённый кейс: 4 слота',
        cashCost: 13500,
        requiresGeneratorLevel: 2,
        materials: [
          { itemId: 'mat_scrap', count: 10 },
          { itemId: 'mat_electronics', count: 4 },
        ],
      },
      {
        level: 4,
        title: 'Бункерный депозитарий (96 ячеек)',
        bonusText: 'Схрон: 96 слотов · Защищённый кейс: 5 слотов',
        cashCost: 27000,
        requiresGeneratorLevel: 3,
        materials: [
          { itemId: 'mat_kevlar', count: 5 },
          { itemId: 'loot_encrypted_drive', count: 1 },
        ],
      },
    ],
  },
};

export interface TechNodeDef {
  id: string;
  branch: 'infiltration' | 'ordnance' | 'ballistics_armor' | 'biotech';
  tier: 1 | 2 | 3 | 4;
  title: string;
  description: string;
  requiresNodeIds: string[];
  requiresModule?: { id: HideoutModuleId; level: number };
  cashCost: number;
  materials: Array<{ itemId: string; count: number }>;
  unlocksRecipes: string[];
}

export const TECH_TREE: TechNodeDef[] = [
  // Branch 1: Infiltration & Safes
  {
    id: 'tech_lock_1',
    branch: 'infiltration',
    tier: 1,
    title: 'Штифтовая механика',
    description: 'Базовый допуск к изготовлению титановых отмычек Т1 и вскрытию складских сейфов.',
    requiresNodeIds: [],
    cashCost: 0,
    materials: [],
    unlocksRecipes: ['tool_lockpick'],
  },
  {
    id: 'tech_decoder_2',
    branch: 'infiltration',
    tier: 2,
    title: 'Перехват ПИН-частот',
    description: 'Разблокирует сборку Частотного декодера МК-1 для электронных сейфов 2 класса.',
    requiresNodeIds: ['tech_lock_1'],
    requiresModule: { id: 'cryptolab', level: 2 },
    cashCost: 3400,
    materials: [{ itemId: 'mat_electronics', count: 2 }, { itemId: 'mat_wires', count: 3 }],
    unlocksRecipes: ['tool_decoder_mk1', 'jacket_hacker'],
  },
  {
    id: 'tech_thermal_3',
    branch: 'infiltration',
    tier: 3,
    title: 'Направленная термитная резка',
    description: 'Открывает производство Термитного резака «Искра» Т3 для банковских хранилищ.',
    requiresNodeIds: ['tech_decoder_2'],
    requiresModule: { id: 'cryptolab', level: 3 },
    cashCost: 8800,
    materials: [{ itemId: 'mat_thermite', count: 2 }, { itemId: 'mat_electronics', count: 4 }],
    unlocksRecipes: ['tool_thermal_lance'],
  },
  {
    id: 'tech_omega_4',
    branch: 'infiltration',
    tier: 4,
    title: 'Эмуляция биометрии «Омега»',
    description: 'Финальное звено взлома: Крипто-ключ МК-3 для секретных бункеров 4 уровня.',
    requiresNodeIds: ['tech_thermal_3'],
    requiresModule: { id: 'cryptolab', level: 4 },
    cashCost: 19500,
    materials: [{ itemId: 'loot_crypto_ledger', count: 1 }, { itemId: 'mat_electronics', count: 6 }],
    unlocksRecipes: ['tool_biometric_mk3'],
  },

  // Branch 2: Weapons & Optics
  {
    id: 'tech_weap_1',
    branch: 'ordnance',
    tier: 1,
    title: 'Гражданская конверсия стволов',
    description: 'Сборка ПМ-9, МР-133, коллиматора ОКП-7 и базовых калибров 9×19 и 12/70.',
    requiresNodeIds: [],
    cashCost: 0,
    materials: [],
    unlocksRecipes: ['pm_makarov', 'mp133_tactical', 'att_okp7', 'ammo_9x19', 'ammo_12g'],
  },
  {
    id: 'tech_weap_2',
    branch: 'ordnance',
    tier: 2,
    title: 'Автоматика ближнего боя',
    description: 'Открывает Glock-19C, ПП «Витязь», АКС-74У, ЛЦУ «Перст» и глушитель ТГП-А.',
    requiresNodeIds: ['tech_weap_1'],
    requiresModule: { id: 'workbench', level: 2 },
    cashCost: 4100,
    materials: [{ itemId: 'mat_gunparts', count: 3 }, { itemId: 'mat_scrap', count: 4 }],
    unlocksRecipes: ['glock_shadow', 'pp19_vityaz', 'aks74u', 'att_laser_perst', 'att_suppressor', 'ammo_545x39'],
  },
  {
    id: 'tech_weap_3',
    branch: 'ordnance',
    tier: 3,
    title: 'Штурмовой арсенал Синдиката',
    description: 'Чертежи АК-105 «Зенит», MP7A2, Сайги-12К, оптики 4× и штурмовых магазинов.',
    requiresNodeIds: ['tech_weap_2'],
    requiresModule: { id: 'workbench', level: 3 },
    cashCost: 10200,
    materials: [{ itemId: 'mat_gunparts', count: 6 }, { itemId: 'mat_electronics', count: 2 }],
    unlocksRecipes: ['ak105_zenit', 'mp7_cordon', 'saiga12_storm', 'att_pso4x', 'att_ext_mag', 'ammo_45acp'],
  },
  {
    id: 'tech_weap_4',
    branch: 'ordnance',
    tier: 4,
    title: 'Спецвооружение «Калибр-Макс»',
    description: 'Допуск к сборке HK416D, снайперской СВД-С «Призрак» и патронов 5.56 / 7.62 СНБ.',
    requiresNodeIds: ['tech_weap_3'],
    requiresModule: { id: 'workbench', level: 4 },
    cashCost: 21500,
    materials: [{ itemId: 'mat_gunparts', count: 9 }, { itemId: 'mat_thermite', count: 2 }],
    unlocksRecipes: ['hk416_syndicate', 'svds_phantom', 'ammo_556x45', 'ammo_762x51'],
  },

  // Branch 3: Armor & Tactical Clothing
  {
    id: 'tech_armor_1',
    branch: 'ballistics_armor',
    tier: 1,
    title: 'Полевая экипировка',
    description: 'Пошив ветровки курьера, брюк карго, жилета 6Б2 и сумки «Скаут».',
    requiresNodeIds: [],
    cashCost: 0,
    materials: [],
    unlocksRecipes: ['jacket_runner', 'pants_cargo', 'armor_light_vest', 'bag_sling', 'helm_ssh68'],
  },
  {
    id: 'tech_armor_2',
    branch: 'ballistics_armor',
    tier: 2,
    title: 'Керамические бронепанели Кл.4',
    description: 'Пошив плитоносца «Корсар-М», «Горки-4» и штурмового ранца «Беркут».',
    requiresNodeIds: ['tech_armor_1'],
    requiresModule: { id: 'armory', level: 2 },
    cashCost: 4300,
    materials: [{ itemId: 'mat_kevlar', count: 3 }, { itemId: 'mat_scrap', count: 3 }],
    unlocksRecipes: ['armor_corsair', 'jacket_gorka', 'bag_berkut'],
  },
  {
    id: 'tech_armor_3',
    branch: 'ballistics_armor',
    tier: 3,
    title: 'Маскировка и защита Кл.5',
    description: 'Открывает «Редут-Т5», шлем Ops-Core, стелс-парку, брюки Crye G3 и баул «Атака-2».',
    requiresNodeIds: ['tech_armor_2'],
    requiresModule: { id: 'armory', level: 3 },
    cashCost: 11000,
    materials: [{ itemId: 'mat_kevlar', count: 6 }, { itemId: 'mat_electronics', count: 2 }],
    unlocksRecipes: ['armor_redut', 'helm_opscore', 'jacket_ghost', 'pants_crye', 'bag_ataka'],
  },
  {
    id: 'tech_armor_4',
    branch: 'ballistics_armor',
    tier: 4,
    title: 'Штурмовой монолит Кл.6',
    description: 'Комплекс «Бастион» Кл.6, титановый «Алтын», брюки «Кевлар-Про» и кофр «Титан».',
    requiresNodeIds: ['tech_armor_3'],
    requiresModule: { id: 'armory', level: 4 },
    cashCost: 23000,
    materials: [{ itemId: 'mat_kevlar', count: 9 }, { itemId: 'mat_thermite', count: 2 }],
    unlocksRecipes: ['armor_bastion', 'helm_altyn', 'pants_kevlar', 'bag_titan'],
  },

  // Branch 4: Meds & Throwables
  {
    id: 'tech_med_1',
    branch: 'biotech',
    tier: 1,
    title: 'Первая помощь в бою',
    description: 'Стерильные бинты ИПП и базовые аптечки АИ-2.',
    requiresNodeIds: [],
    cashCost: 0,
    materials: [],
    unlocksRecipes: ['med_bandage', 'med_ai2'],
  },
  {
    id: 'tech_med_2',
    branch: 'biotech',
    tier: 2,
    title: 'Тактическая гемостатика и спецсредства',
    description: 'Производство аптечек IFAK и светошумовых гранат «Заря-3».',
    requiresNodeIds: ['tech_med_1'],
    requiresModule: { id: 'medbay', level: 2 },
    cashCost: 3200,
    materials: [{ itemId: 'mat_medchem', count: 3 }, { itemId: 'mat_scrap', count: 2 }],
    unlocksRecipes: ['med_ifak', 'gren_flash'],
  },
  {
    id: 'tech_med_3',
    branch: 'biotech',
    tier: 3,
    title: 'Боевая фармакология и осколки',
    description: 'Синтез автоинъекторов «Адреналин-С» и снаряжение гранат Ф-1.',
    requiresNodeIds: ['tech_med_2'],
    requiresModule: { id: 'medbay', level: 3 },
    cashCost: 8400,
    materials: [{ itemId: 'mat_medchem', count: 5 }, { itemId: 'mat_thermite', count: 1 }],
    unlocksRecipes: ['med_adrenaline', 'gren_frag'],
  },
];

export interface CraftRecipe {
  id: string;
  outputItemId: string;
  outputCount: number;
  cashCost: number;
  ingredients: Array<{ itemId: string; count: number }>;
}

export const CRAFT_RECIPES: CraftRecipe[] = [
  // Tools
  { id: 'tool_lockpick', outputItemId: 'tool_lockpick', outputCount: 1, cashCost: 450, ingredients: [{ itemId: 'mat_scrap', count: 2 }] },
  { id: 'tool_decoder_mk1', outputItemId: 'tool_decoder_mk1', outputCount: 1, cashCost: 1400, ingredients: [{ itemId: 'mat_electronics', count: 2 }, { itemId: 'mat_wires', count: 2 }] },
  { id: 'tool_thermal_lance', outputItemId: 'tool_thermal_lance', outputCount: 1, cashCost: 3200, ingredients: [{ itemId: 'mat_thermite', count: 2 }, { itemId: 'mat_scrap', count: 3 }] },
  { id: 'tool_biometric_mk3', outputItemId: 'tool_biometric_mk3', outputCount: 1, cashCost: 6800, ingredients: [{ itemId: 'mat_electronics', count: 4 }, { itemId: 'loot_crypto_ledger', count: 1 }] },

  // Weapons & Attachments
  { id: 'pm_makarov', outputItemId: 'pm_makarov', outputCount: 1, cashCost: 700, ingredients: [{ itemId: 'mat_scrap', count: 2 }] },
  { id: 'mp133_tactical', outputItemId: 'mp133_tactical', outputCount: 1, cashCost: 1600, ingredients: [{ itemId: 'mat_scrap', count: 3 }, { itemId: 'mat_gunparts', count: 1 }] },
  { id: 'glock_shadow', outputItemId: 'glock_shadow', outputCount: 1, cashCost: 1400, ingredients: [{ itemId: 'mat_gunparts', count: 2 }] },
  { id: 'pp19_vityaz', outputItemId: 'pp19_vityaz', outputCount: 1, cashCost: 2100, ingredients: [{ itemId: 'mat_gunparts', count: 2 }, { itemId: 'mat_scrap', count: 3 }] },
  { id: 'aks74u', outputItemId: 'aks74u', outputCount: 1, cashCost: 2600, ingredients: [{ itemId: 'mat_gunparts', count: 3 }, { itemId: 'mat_scrap', count: 3 }] },
  { id: 'ak105_zenit', outputItemId: 'ak105_zenit', outputCount: 1, cashCost: 4800, ingredients: [{ itemId: 'mat_gunparts', count: 5 }, { itemId: 'mat_scrap', count: 4 }] },
  { id: 'mp7_cordon', outputItemId: 'mp7_cordon', outputCount: 1, cashCost: 4400, ingredients: [{ itemId: 'mat_gunparts', count: 4 }, { itemId: 'mat_electronics', count: 1 }] },
  { id: 'saiga12_storm', outputItemId: 'saiga12_storm', outputCount: 1, cashCost: 4000, ingredients: [{ itemId: 'mat_gunparts', count: 4 }, { itemId: 'mat_scrap', count: 4 }] },
  { id: 'hk416_syndicate', outputItemId: 'hk416_syndicate', outputCount: 1, cashCost: 8200, ingredients: [{ itemId: 'mat_gunparts', count: 7 }, { itemId: 'mat_thermite', count: 1 }] },
  { id: 'svds_phantom', outputItemId: 'svds_phantom', outputCount: 1, cashCost: 9800, ingredients: [{ itemId: 'mat_gunparts', count: 8 }, { itemId: 'mat_electronics', count: 2 }] },
  { id: 'att_okp7', outputItemId: 'att_okp7', outputCount: 1, cashCost: 900, ingredients: [{ itemId: 'mat_wires', count: 2 }, { itemId: 'mat_scrap', count: 1 }] },
  { id: 'att_laser_perst', outputItemId: 'att_laser_perst', outputCount: 1, cashCost: 1100, ingredients: [{ itemId: 'mat_electronics', count: 1 }, { itemId: 'mat_wires', count: 2 }] },
  { id: 'att_suppressor', outputItemId: 'att_suppressor', outputCount: 1, cashCost: 2200, ingredients: [{ itemId: 'mat_scrap', count: 3 }, { itemId: 'mat_gunparts', count: 2 }] },
  { id: 'att_pso4x', outputItemId: 'att_pso4x', outputCount: 1, cashCost: 2000, ingredients: [{ itemId: 'mat_electronics', count: 1 }, { itemId: 'mat_gunparts', count: 2 }] },
  { id: 'att_ext_mag', outputItemId: 'att_ext_mag', outputCount: 1, cashCost: 1500, ingredients: [{ itemId: 'mat_scrap', count: 2 }, { itemId: 'mat_gunparts', count: 1 }] },

  // Ammo Packs
  { id: 'ammo_9x19', outputItemId: 'ammo_9x19', outputCount: 45, cashCost: 350, ingredients: [{ itemId: 'mat_scrap', count: 1 }] },
  { id: 'ammo_12g', outputItemId: 'ammo_12g', outputCount: 24, cashCost: 420, ingredients: [{ itemId: 'mat_scrap', count: 1 }] },
  { id: 'ammo_545x39', outputItemId: 'ammo_545x39', outputCount: 45, cashCost: 650, ingredients: [{ itemId: 'mat_scrap', count: 2 }] },
  { id: 'ammo_45acp', outputItemId: 'ammo_45acp', outputCount: 45, cashCost: 620, ingredients: [{ itemId: 'mat_scrap', count: 2 }] },
  { id: 'ammo_556x45', outputItemId: 'ammo_556x45', outputCount: 45, cashCost: 900, ingredients: [{ itemId: 'mat_scrap', count: 2 }, { itemId: 'mat_thermite', count: 1 }] },
  { id: 'ammo_762x51', outputItemId: 'ammo_762x51', outputCount: 25, cashCost: 950, ingredients: [{ itemId: 'mat_scrap', count: 2 }, { itemId: 'mat_thermite', count: 1 }] },

  // Gear & Clothing
  { id: 'jacket_runner', outputItemId: 'jacket_runner', outputCount: 1, cashCost: 850, ingredients: [{ itemId: 'mat_wires', count: 1 }] },
  { id: 'jacket_hacker', outputItemId: 'jacket_hacker', outputCount: 1, cashCost: 1900, ingredients: [{ itemId: 'mat_wires', count: 3 }, { itemId: 'mat_electronics', count: 1 }] },
  { id: 'jacket_gorka', outputItemId: 'jacket_gorka', outputCount: 1, cashCost: 1700, ingredients: [{ itemId: 'mat_kevlar', count: 1 }, { itemId: 'mat_scrap', count: 2 }] },
  { id: 'jacket_ghost', outputItemId: 'jacket_ghost', outputCount: 1, cashCost: 3400, ingredients: [{ itemId: 'mat_kevlar', count: 2 }, { itemId: 'mat_electronics', count: 1 }] },
  { id: 'pants_cargo', outputItemId: 'pants_cargo', outputCount: 1, cashCost: 700, ingredients: [{ itemId: 'mat_scrap', count: 1 }] },
  { id: 'pants_crye', outputItemId: 'pants_crye', outputCount: 1, cashCost: 2400, ingredients: [{ itemId: 'mat_kevlar', count: 2 }] },
  { id: 'pants_kevlar', outputItemId: 'pants_kevlar', outputCount: 1, cashCost: 3900, ingredients: [{ itemId: 'mat_kevlar', count: 4 }] },
  { id: 'helm_ssh68', outputItemId: 'helm_ssh68', outputCount: 1, cashCost: 900, ingredients: [{ itemId: 'mat_scrap', count: 2 }] },
  { id: 'helm_opscore', outputItemId: 'helm_opscore', outputCount: 1, cashCost: 2900, ingredients: [{ itemId: 'mat_kevlar', count: 2 }, { itemId: 'mat_electronics', count: 1 }] },
  { id: 'helm_altyn', outputItemId: 'helm_altyn', outputCount: 1, cashCost: 6200, ingredients: [{ itemId: 'mat_kevlar', count: 4 }, { itemId: 'mat_scrap', count: 4 }] },
  { id: 'armor_light_vest', outputItemId: 'armor_light_vest', outputCount: 1, cashCost: 1100, ingredients: [{ itemId: 'mat_scrap', count: 2 }] },
  { id: 'armor_corsair', outputItemId: 'armor_corsair', outputCount: 1, cashCost: 2700, ingredients: [{ itemId: 'mat_kevlar', count: 2 }, { itemId: 'mat_scrap', count: 2 }] },
  { id: 'armor_redut', outputItemId: 'armor_redut', outputCount: 1, cashCost: 5400, ingredients: [{ itemId: 'mat_kevlar', count: 4 }, { itemId: 'mat_scrap', count: 3 }] },
  { id: 'armor_bastion', outputItemId: 'armor_bastion', outputCount: 1, cashCost: 9800, ingredients: [{ itemId: 'mat_kevlar', count: 6 }, { itemId: 'mat_thermite', count: 2 }] },
  { id: 'bag_sling', outputItemId: 'bag_sling', outputCount: 1, cashCost: 750, ingredients: [{ itemId: 'mat_wires', count: 1 }] },
  { id: 'bag_berkut', outputItemId: 'bag_berkut', outputCount: 1, cashCost: 1800, ingredients: [{ itemId: 'mat_kevlar', count: 1 }, { itemId: 'mat_wires', count: 2 }] },
  { id: 'bag_ataka', outputItemId: 'bag_ataka', outputCount: 1, cashCost: 3900, ingredients: [{ itemId: 'mat_kevlar', count: 3 }, { itemId: 'mat_scrap', count: 2 }] },
  { id: 'bag_titan', outputItemId: 'bag_titan', outputCount: 1, cashCost: 7500, ingredients: [{ itemId: 'mat_kevlar', count: 5 }, { itemId: 'mat_electronics', count: 2 }] },

  // Meds & Grenades
  { id: 'med_bandage', outputItemId: 'med_bandage', outputCount: 2, cashCost: 300, ingredients: [{ itemId: 'mat_medchem', count: 1 }] },
  { id: 'med_ai2', outputItemId: 'med_ai2', outputCount: 2, cashCost: 550, ingredients: [{ itemId: 'mat_medchem', count: 1 }] },
  { id: 'med_ifak', outputItemId: 'med_ifak', outputCount: 1, cashCost: 750, ingredients: [{ itemId: 'mat_medchem', count: 2 }] },
  { id: 'med_adrenaline', outputItemId: 'med_adrenaline', outputCount: 1, cashCost: 1300, ingredients: [{ itemId: 'mat_medchem', count: 2 }, { itemId: 'mat_wires', count: 1 }] },
  { id: 'gren_flash', outputItemId: 'gren_flash', outputCount: 2, cashCost: 900, ingredients: [{ itemId: 'mat_scrap', count: 1 }, { itemId: 'mat_wires', count: 1 }] },
  { id: 'gren_frag', outputItemId: 'gren_frag', outputCount: 2, cashCost: 1200, ingredients: [{ itemId: 'mat_scrap', count: 2 }, { itemId: 'mat_thermite', count: 1 }] },
];

export interface FixerContractDef {
  id: string;
  fixerName: string;
  fixerRole: string;
  title: string;
  description: string;
  metric: 'extract_count' | 'kills' | 'safes_cracked' | 'turn_in_item';
  targetCount: number;
  targetItemId?: string;
  rewardCash: number;
  rewardXp: number;
  rewardItems: Array<{ itemId: string; count: number }>;
}

export const FIXER_CONTRACTS: FixerContractDef[] = [
  {
    id: 'cnt_first_blood',
    fixerName: 'Механик «Седой»',
    fixerRole: 'Куратор Доков',
    title: 'Разведка боем',
    description: 'Соверши успешную эвакуацию из любого сектора живым.',
    metric: 'extract_count',
    targetCount: 1,
    rewardCash: 3500,
    rewardXp: 250,
    rewardItems: [{ itemId: 'med_ifak', count: 2 }, { itemId: 'tool_lockpick', count: 1 }],
  },
  {
    id: 'cnt_clear_lanes',
    fixerName: 'Механик «Седой»',
    fixerRole: 'Куратор Доков',
    title: 'Зачистка периметра',
    description: 'Ликвидируй 6 вооружённых противников в рейдах.',
    metric: 'kills',
    targetCount: 6,
    rewardCash: 5800,
    rewardXp: 450,
    rewardItems: [{ itemId: 'aks74u', count: 1 }, { itemId: 'ammo_545x39', count: 90 }],
  },
  {
    id: 'cnt_safe_cracker',
    fixerName: 'Шифр «Ворона»',
    fixerRole: 'Брокер Данных',
    title: 'Вскрытие ячеек',
    description: 'Взломай 3 любых запертых сейфа в городских секторах.',
    metric: 'safes_cracked',
    targetCount: 3,
    rewardCash: 8500,
    rewardXp: 700,
    rewardItems: [{ itemId: 'tool_decoder_mk1', count: 1 }, { itemId: 'mat_electronics', count: 4 }],
  },
  {
    id: 'cnt_bank_drive',
    fixerName: 'Шифр «Ворона»',
    fixerRole: 'Брокер Данных',
    title: 'Чёрная бухгалтерия',
    description: 'Добудь и передай из схрона Чёрный накопитель Резерв-Банка.',
    metric: 'turn_in_item',
    targetItemId: 'loot_encrypted_drive',
    targetCount: 1,
    rewardCash: 24000,
    rewardXp: 1500,
    rewardItems: [{ itemId: 'hk416_syndicate', count: 1 }, { itemId: 'ammo_556x45', count: 120 }],
  },
  {
    id: 'cnt_quartz_sample',
    fixerName: 'Куратор «Кордон-0»',
    fixerRole: 'Теневой Синдикат',
    title: 'Протокол Кварц',
    description: 'Вынеси из закрытого НИИ и сдай Изотопную ячейку «Кварц-9».',
    metric: 'turn_in_item',
    targetItemId: 'loot_quartz_core',
    targetCount: 1,
    rewardCash: 48000,
    rewardXp: 3000,
    rewardItems: [{ itemId: 'armor_bastion', count: 1 }, { itemId: 'svds_phantom', count: 1 }],
  },
];

export interface CosmeticTattooDef {
  id: string;
  name: string;
  unlockRank: number;
  inkColor: string;
  pattern: 'none' | 'barbed_wire' | 'syndicate_raven' | 'vault_circuit' | 'crimson_serpent' | 'omega_crown';
  description: string;
}

export interface CosmeticCamoDef {
  id: string;
  name: string;
  unlockRank: number;
  primary: string;
  secondary: string;
  accent: string;
}

export const TATTOO_CATALOG: CosmeticTattooDef[] = [
  { id: 'none', name: 'Без татуировок', unlockRank: 0, inkColor: '#000000', pattern: 'none', description: 'Чистая кожа без особых примет.' },
  { id: 'barbed_wire', name: 'Кордонная сталь (Рукав)', unlockRank: 1, inkColor: '#1f2b30', pattern: 'barbed_wire', description: 'Награда за 1-й Сезонный Вайп (Федеральную облаву).' },
  { id: 'syndicate_raven', name: 'Чёрный Ворон Залива', unlockRank: 2, inkColor: '#192229', pattern: 'syndicate_raven', description: 'Метка ветерана 2-го ранга Престижа на предплечьях и шее.' },
  { id: 'vault_circuit', name: 'Схема Медвежатника', unlockRank: 3, inkColor: '#2d4a3e', pattern: 'vault_circuit', description: 'Геометрический контур дешифраторов (3-й ранг Престижа).' },
  { id: 'crimson_serpent', name: 'Красная Линия', unlockRank: 4, inkColor: '#6e2323', pattern: 'crimson_serpent', description: 'Багровая вязь элиты Синдиката (4-й ранг Престижа).' },
  { id: 'omega_crown', name: 'Печать «Омега»', unlockRank: 5, inkColor: '#8c6b2b', pattern: 'omega_crown', description: 'Высший знак 5-го ранга Престижа.' },
];

export const CAMO_CATALOG: CosmeticCamoDef[] = [
  { id: 'urban_slate', name: 'Графит Доков', unlockRank: 0, primary: '#343a40', secondary: '#23272b', accent: '#c98a35' },
  { id: 'olive_ranger', name: 'Тактическая Олива', unlockRank: 0, primary: '#444d3c', secondary: '#2b3226', accent: '#a89f78' },
  { id: 'night_raid', name: 'Ночной Перехват', unlockRank: 1, primary: '#1d2228', secondary: '#121519', accent: '#5a7d9a' },
  { id: 'rust_hound', name: 'Ржавый Пирс (Вайп I)', unlockRank: 1, primary: '#4e3b31', secondary: '#2a211d', accent: '#d47a34' },
  { id: 'arctic_ghost', name: 'Белый Шторм (Вайп II)', unlockRank: 2, primary: '#9aa3a8', secondary: '#525a61', accent: '#2b3036' },
  { id: 'crimson_syndicate', name: 'Кровь Синдиката (Вайп III)', unlockRank: 3, primary: '#2b1d20', secondary: '#171113', accent: '#b83b3b' },
  { id: 'gold_authority', name: 'Авторитет Залива (Вайп IV)', unlockRank: 4, primary: '#22201d', secondary: '#141311', accent: '#d9a441' },
];

export const WEAPON_CAMOS: CosmeticCamoDef[] = [
  { id: 'gunmetal', name: 'Воронёная сталь', unlockRank: 0, primary: '#24282c', secondary: '#171a1d', accent: '#6c757d' },
  { id: 'desert_tan', name: 'Песочный FDE', unlockRank: 0, primary: '#8b795e', secondary: '#2a2825', accent: '#b5a284' },
  { id: 'carbon_copper', name: 'Медный Затвор (Вайп I)', unlockRank: 1, primary: '#202326', secondary: '#151719', accent: '#c87d46' },
  { id: 'emerald_oxide', name: 'Патина Кварца (Вайп II)', unlockRank: 2, primary: '#23332f', secondary: '#161f1d', accent: '#529985' },
  { id: 'royal_brass', name: 'Гравировка Авторитета (Вайп III)', unlockRank: 3, primary: '#1e1d1b', secondary: '#121110', accent: '#dfb15b' },
];

export const MASK_UNLOCK_RANK: Record<MaskStyle, number> = {
  none: 0,
  balaclava: 0,
  respirator: 1,
  skull: 2,
  visor: 3,
};

export const WIPE_MIN_NET_WORTH = 28000;
