import { BusinessSettings } from '../../types/settings';
import { DEFAULT_BUSINESS_SETTINGS } from '../../constants/config';
import { apiRequest } from '../api/apiClient';

interface SettingsApiResponse {
  success: boolean;
  settings: BusinessSettings;
}

class BusinessSettingsService {
  private settings: BusinessSettings = { ...DEFAULT_BUSINESS_SETTINGS };
  private listeners: Set<(settings: BusinessSettings) => void> = new Set();
  private loaded = false;

  public getSettings(): BusinessSettings {
    return { ...this.settings };
  }

  public isLoaded(): boolean {
    return this.loaded;
  }

  public async loadFromServer(): Promise<BusinessSettings> {
    try {
      const response = await apiRequest<SettingsApiResponse>('/settings', { method: 'GET' });
      if (response?.settings) {
        this.settings = { ...DEFAULT_BUSINESS_SETTINGS, ...response.settings };
        this.loaded = true;
        this.notifyListeners();
      }
    } catch {
      // Keep current in-memory settings when unauthenticated or offline
    }
    return this.getSettings();
  }

  public updateSettings(partial: Partial<BusinessSettings>): BusinessSettings {
    this.settings = { ...this.settings, ...partial };
    this.notifyListeners();
    void this.persistUpdate(partial);
    return this.getSettings();
  }

  public async updateSettingsAsync(partial: Partial<BusinessSettings>): Promise<BusinessSettings> {
    const response = await apiRequest<SettingsApiResponse>('/settings', { method: 'PUT', body: partial });
    if (response?.settings) {
      this.settings = { ...DEFAULT_BUSINESS_SETTINGS, ...response.settings };
      this.loaded = true;
      this.notifyListeners();
    }
    return this.getSettings();
  }

  public resetSettings(): BusinessSettings {
    this.settings = { ...DEFAULT_BUSINESS_SETTINGS };
    this.notifyListeners();
    void this.persistReset();
    return this.getSettings();
  }

  public async resetSettingsAsync(): Promise<BusinessSettings> {
    const response = await apiRequest<SettingsApiResponse>('/settings/reset', { method: 'POST', body: {} });
    if (response?.settings) {
      this.settings = { ...DEFAULT_BUSINESS_SETTINGS, ...response.settings };
      this.loaded = true;
      this.notifyListeners();
    }
    return this.getSettings();
  }

  private async persistUpdate(partial: Partial<BusinessSettings>): Promise<void> {
    try {
      const response = await apiRequest<SettingsApiResponse>('/settings', { method: 'PUT', body: partial });
      if (response?.settings) {
        this.settings = { ...DEFAULT_BUSINESS_SETTINGS, ...response.settings };
        this.loaded = true;
        this.notifyListeners();
      }
    } catch (e) {
      console.error('Failed to persist business settings to server', e);
    }
  }

  private async persistReset(): Promise<void> {
    try {
      const response = await apiRequest<SettingsApiResponse>('/settings/reset', { method: 'POST', body: {} });
      if (response?.settings) {
        this.settings = { ...DEFAULT_BUSINESS_SETTINGS, ...response.settings };
        this.loaded = true;
        this.notifyListeners();
      }
    } catch (e) {
      console.error('Failed to reset business settings on server', e);
    }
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
