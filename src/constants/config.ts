import { APP_DATA_VERSION } from '../services/storage/appDataPersistence';
import { BusinessSettings } from '../types/settings';

/**
 * Application Runtime Configuration
 */

export { APP_DATA_VERSION };

// Interactive launch screen requirement
export const REQUIRE_LAUNCH_TAP = true;

// App Brand Info & Credits
export const APP_NAME = 'Laghari Communication';
export const APP_SUBTITLE = 'Communication Management System';
export const APP_LONG_SUBTITLE = 'Multi-Branch Telecom & Mobile Shop Management System';
export const POWERED_BY_TEXT = 'Powered by iSysware Software Solutions';
export const APP_VERSION = '1.0.0';

// Clean default business settings (zero demo contact/address details)
export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  businessName: 'Laghari Communication',
  tagline: 'Multi-Branch Telecom & Mobile Shop Management System',
  phone: '',
  email: '',
  address: '',
  city: '',
  logoUrl: null,
  primaryColor: '#F97316',
  secondaryColor: '#EA580C',
  receiptBusinessName: 'Laghari Communication',
  receiptPhone: '',
  receiptAddress: '',
  receiptFooter: 'Thank you for your business!',
  currencySymbol: 'Rs',
  currencyCode: 'PKR',
  supportPhone: '',
  supportEmail: '',
};

// Local storage session keys
export const STORAGE_KEYS = {
  APP_DATA_VERSION: 'lc_app_data_version',
  AUTH_SESSION: 'lc_auth_session',
  REMEMBER_ME: 'lc_remember_me',
  ACTIVE_BRANCH: 'lc_active_branch_id',
  BUSINESS_SETTINGS: 'lc_business_settings',
} as const;
