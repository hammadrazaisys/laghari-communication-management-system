import Joi from 'joi';

export const updateBusinessSettingsSchema = Joi.object({
  businessName: Joi.string().trim().min(1).max(160).optional(),
  tagline: Joi.string().trim().allow('', null).max(240).optional(),
  phone: Joi.string().trim().allow('').max(40).optional(),
  email: Joi.string().trim().allow('').max(120).optional(),
  address: Joi.string().trim().allow('').max(300).optional(),
  city: Joi.string().trim().allow('').max(100).optional(),
  logoUrl: Joi.string().trim().allow('', null).max(500).optional(),
  primaryColor: Joi.string().trim().max(20).optional(),
  secondaryColor: Joi.string().trim().max(20).optional(),
  receiptBusinessName: Joi.string().trim().allow('', null).max(160).optional(),
  receiptPhone: Joi.string().trim().allow('', null).max(40).optional(),
  receiptAddress: Joi.string().trim().allow('', null).max(300).optional(),
  receiptFooter: Joi.string().trim().allow('').max(300).optional(),
  currencySymbol: Joi.string().trim().min(1).max(10).optional(),
  currencyCode: Joi.string().trim().min(1).max(10).optional(),
  supportPhone: Joi.string().trim().allow('').max(40).optional(),
  supportEmail: Joi.string().trim().allow('').max(120).optional(),
})
  .min(1)
  .unknown(false);
