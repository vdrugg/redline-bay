import { GameSettings, GraphicsPreset } from '../../shared/types';

const STORAGE_KEY = 'redline_bay_settings_v1';

export const PRESET_CONFIGS: Record<Exclude<GraphicsPreset, 'custom'>, Omit<GameSettings, 'audio' | 'gameplay' | 'keybinds' | 'displayMode' | 'showTelemetry'>> = {
  minimal: {
    preset: 'minimal',
    renderScale: 0.65,
    shadowQuality: 'off',
    antiAliasing: 'off',
    postProcessing: false,
    bloom: false,
    ambientOcclusion: false,
    wetReflections: false,
    textureDetail: 'low',
    particles: 'minimal',
    dynamicLights: false,
    weatherEffects: false,
    fpsCap: 60,
  },
  medium: {
    preset: 'medium',
    renderScale: 0.85,
    shadowQuality: 'low',
    antiAliasing: 'fxaa',
    postProcessing: false,
    bloom: false,
    ambientOcclusion: false,
    wetReflections: false,
    textureDetail: 'medium',
    particles: 'medium',
    dynamicLights: true,
    weatherEffects: true,
    fpsCap: 60,
  },
  high: {
    preset: 'high',
    renderScale: 1.0,
    shadowQuality: 'high',
    antiAliasing: 'fxaa',
    postProcessing: true,
    bloom: true,
    ambientOcclusion: true,
    wetReflections: true,
    textureDetail: 'high',
    particles: 'high',
    dynamicLights: true,
    weatherEffects: true,
    fpsCap: 0,
  },
  ultra: {
    preset: 'ultra',
    renderScale: 1.15,
    shadowQuality: 'ultra',
    antiAliasing: 'smaa',
    postProcessing: true,
    bloom: true,
    ambientOcclusion: true,
    wetReflections: true,
    textureDetail: 'high',
    particles: 'ultra',
    dynamicLights: true,
    weatherEffects: true,
    fpsCap: 0,
  },
};

export function createDefaultSettings(): GameSettings {
  return {
    ...PRESET_CONFIGS.high,
    showTelemetry: true,
    displayMode: 'windowed',
    audio: {
      master: 0.8,
      sfx: 0.85,
      ambient: 0.55,
      ui: 0.7,
    },
    gameplay: {
      screenShake: 0.75,
      cameraLead: 0.65,
      laserColor: '#d9483b',
    },
    keybinds: {
      moveUp: 'KeyW',
      moveDown: 'KeyS',
      moveLeft: 'KeyA',
      moveRight: 'KeyD',
      sprint: 'ShiftLeft',
      reload: 'KeyR',
      interact: 'KeyE',
      flashlight: 'KeyF',
      inventory: 'Tab',
      quick4: 'Digit4',
      quick5: 'Digit5',
      quick6: 'Digit6',
      grenade: 'KeyG',
    },
  };
}

type SettingsListener = (settings: GameSettings) => void;

class SettingsStore {
  private current: GameSettings;
  private listeners = new Set<SettingsListener>();

  constructor() {
    this.current = this.load();
  }

  private load(): GameSettings {
    const def = createDefaultSettings();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        ...def,
        ...parsed,
        audio: { ...def.audio, ...(parsed.audio || {}) },
        gameplay: { ...def.gameplay, ...(parsed.gameplay || {}) },
        keybinds: { ...def.keybinds, ...(parsed.keybinds || {}) },
      };
    } catch {
      return def;
    }
  }

  get(): GameSettings {
    return this.current;
  }

  applyPreset(preset: Exclude<GraphicsPreset, 'custom'>): GameSettings {
    this.current = {
      ...this.current,
      ...PRESET_CONFIGS[preset],
    };
    this.persistAndNotify();
    return this.current;
  }

  update(patch: Partial<GameSettings>): GameSettings {
    const graphicsKeys = [
      'renderScale',
      'shadowQuality',
      'antiAliasing',
      'postProcessing',
      'bloom',
      'ambientOcclusion',
      'wetReflections',
      'textureDetail',
      'particles',
      'dynamicLights',
      'weatherEffects',
    ] as const;

    const touchedGraphics = graphicsKeys.some((k) => k in patch);
    this.current = {
      ...this.current,
      ...patch,
      preset: patch.preset ? patch.preset : touchedGraphics ? 'custom' : this.current.preset,
      audio: patch.audio ? { ...this.current.audio, ...patch.audio } : this.current.audio,
      gameplay: patch.gameplay ? { ...this.current.gameplay, ...patch.gameplay } : this.current.gameplay,
      keybinds: patch.keybinds ? { ...this.current.keybinds, ...patch.keybinds } : this.current.keybinds,
    };
    this.persistAndNotify();
    return this.current;
  }

  resetDefaults(): GameSettings {
    this.current = createDefaultSettings();
    this.persistAndNotify();
    return this.current;
  }

  subscribe(fn: SettingsListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private persistAndNotify() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {
      // ignore storage quota errors
    }
    if (typeof window !== 'undefined' && window.redlineAPI?.setDisplayMode) {
      window.redlineAPI.setDisplayMode(this.current.displayMode).catch(() => {});
    }
    for (const fn of this.listeners) {
      fn(this.current);
    }
  }
}

export const settingsStore = new SettingsStore();
