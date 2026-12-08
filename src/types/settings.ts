export interface BusinessSettings {
  businessName: string;
  tagline?: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  receiptBusinessName?: string;
  receiptPhone?: string;
  receiptAddress?: string;
  receiptFooter: string;
  currencySymbol: string;
  currencyCode: string;
  supportPhone: string;
  supportEmail: string;
}
