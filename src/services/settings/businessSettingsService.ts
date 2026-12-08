import { BusinessSettings } from '../../types/settings';
import { DEFAULT_BUSINESS_SETTINGS, STORAGE_KEYS } from '../../constants/config';
import { ensureCleanAppDataMigration } from '../storage/appDataPersistence';

class BusinessSettingsService {
  private settings: BusinessSettings;
  private listeners: Set<(settings: BusinessSettings) => void> = new Set();

  constructor() {
    this.settings = this.loadFromStorage();
  }

  private loadFromStorage(): BusinessSettings {
    ensureCleanAppDataMigration();
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.BUSINESS_SETTINGS);
      if (stored) {
        return { ...DEFAULT_BUSINESS_SETTINGS, ...JSON.parse(stored) };
      }
    } catch {
      // Fallback
    }
    return DEFAULT_BUSINESS_SETTINGS;
  }

  public getSettings(): BusinessSettings {
    return { ...this.settings };
  }

  public updateSettings(partial: Partial<BusinessSettings>): BusinessSettings {
    this.settings = { ...this.settings, ...partial };
    try {
      localStorage.setItem(STORAGE_KEYS.BUSINESS_SETTINGS, JSON.stringify(this.settings));
    } catch {
      // Storage unavailable or quota
    }
    this.notifyListeners();
    return this.getSettings();
  }

  public resetSettings(): BusinessSettings {
    this.settings = { ...DEFAULT_BUSINESS_SETTINGS };
    try {
      localStorage.removeItem(STORAGE_KEYS.BUSINESS_SETTINGS);
    } catch {
      // Ignore
    }
    this.notifyListeners();
    return this.getSettings();
  }

  public subscribe(listener: (settings: BusinessSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners() {
    this.listeners.forEach((listener) => {
      try {
        listener(this.getSettings());
      } catch (e) {
        console.error('Error in settings listener', e);
      }
    });
  }
}

export const businessSettingsService = new BusinessSettingsService();
