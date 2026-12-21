import { prisma } from '../config/prisma.js';

export const DEFAULT_BUSINESS_SETTING = {
  id: 'default',
  businessName: 'Laghari Communication',
  tagline: 'Multi-Branch Telecom & Mobile Shop Management System',
  phone: '',
  email: '',
  address: '',
  city: '',
  logoUrl: null as string | null,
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

export interface UpdateBusinessSettingsInput {
  businessName?: string;
  tagline?: string | null;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  logoUrl?: string | null;
  primaryColor?: string;
  secondaryColor?: string;
  receiptBusinessName?: string | null;
  receiptPhone?: string | null;
  receiptAddress?: string | null;
  receiptFooter?: string;
  currencySymbol?: string;
  currencyCode?: string;
  supportPhone?: string;
  supportEmail?: string;
}

export const settingsService = {
  async get() {
    const existing = await prisma.businessSetting.findUnique({ where: { id: 'default' } });
    if (existing) return existing;
    return prisma.businessSetting.create({ data: { ...DEFAULT_BUSINESS_SETTING } });
  },

  async update(data: UpdateBusinessSettingsInput, actorUserId?: string) {
    return prisma.businessSetting.upsert({
      where: { id: 'default' },
      update: { ...data, updatedByUserId: actorUserId ?? null },
      create: { ...DEFAULT_BUSINESS_SETTING, ...data, updatedByUserId: actorUserId ?? null },
    });
  },

  async reset(actorUserId?: string) {
    return prisma.businessSetting.upsert({
      where: { id: 'default' },
      update: { ...DEFAULT_BUSINESS_SETTING, updatedByUserId: actorUserId ?? null },
      create: { ...DEFAULT_BUSINESS_SETTING, updatedByUserId: actorUserId ?? null },
    });
  },
};
