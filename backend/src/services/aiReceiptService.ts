import Joi from 'joi';
import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext, resolveOperationalBranch } from '../middleware/auth.js';

const extractedReceiptSchema = Joi.object({
  providerName: Joi.string().trim().min(1).max(100).required(),
  serviceType: Joi.string().valid('SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE').default('SEND_MONEY'),
  direction: Joi.string().valid('OUTBOUND', 'INBOUND').default('OUTBOUND'),
  principalAmount: Joi.number().positive().required(),
  serviceCharge: Joi.number().min(0).default(0),
  providerRef: Joi.string().trim().max(80).allow(null, '').optional(),
  senderPhone: Joi.string().trim().max(30).allow(null, '').optional(),
  recipientPhone: Joi.string().trim().max(30).allow(null, '').optional(),
  confidence: Joi.number().min(0).max(1).default(0.5),
  uncertainFields: Joi.array().items(Joi.string()).default([]),
});

export const aiReceiptService = {
  async extractReceipt(
    auth: AuthContext,
    data: {
      branchId: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      base64Content: string;
      mockOverride?: Record<string, unknown>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const startMs = Date.now();
    const model = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
    const apiKey = process.env.GEMINI_API_KEY;

    let rawExtracted: Record<string, unknown>;
    let inputTokens = 0;
    let outputTokens = 0;
    let totalTokens = 0;

    if (data.mockOverride) {
      if (process.env.NODE_ENV === 'production') {
        throw new AppError(403, 'Mock AI extraction is disabled in production.', 'MOCK_DISABLED');
      }
      rawExtracted = data.mockOverride;
    } else if (!apiKey) {
      if (process.env.NODE_ENV !== 'test') {
        throw new AppError(503, 'AI receipt scanner is not configured (GEMINI_API_KEY missing). Please use manual entry.', 'AI_UNAVAILABLE');
      }
      // Deterministic fallback strictly for automated test environment
      rawExtracted = {
        providerName: 'JazzCash',
        serviceType: 'SEND_MONEY',
        direction: 'OUTBOUND',
        principalAmount: 1000,
        serviceCharge: 0,
        providerRef: null,
        confidence: 0.4,
        uncertainFields: ['providerRef', 'serviceCharge'],
      };
    } else {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: 'Extract Pakistani mobile wallet/bank receipt fields as JSON: providerName, serviceType (SEND_MONEY|CASH_OUT|OTHER_SERVICE), direction (OUTBOUND|INBOUND), principalAmount (number), serviceCharge (number), providerRef (string|null), senderPhone (string|null), recipientPhone (string|null), confidence (0-1), uncertainFields (string[]). Never invent missing values.',
                    },
                    {
                      inline_data: {
                        mime_type: data.mimeType,
                        data: data.base64Content,
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                maxOutputTokens: 512,
                ...(model.startsWith('gemini-2.5-') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
              },
            }),
          }
        );

        if (resp.status === 429) {
          throw new AppError(429, 'AI receipt scanner rate limit exceeded. Please use manual entry.', 'AI_RATE_LIMITED');
        }
        if (!resp.ok) {
          throw new AppError(502, 'AI receipt scanner provider error. Please use manual entry.', 'AI_PROVIDER_ERROR');
        }
        const json = (await resp.json()) as any;
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        rawExtracted = JSON.parse(text || '{}');
        inputTokens = json?.usageMetadata?.promptTokenCount ?? 0;
        outputTokens = json?.usageMetadata?.candidatesTokenCount ?? 0;
        totalTokens = json?.usageMetadata?.totalTokenCount ?? inputTokens + outputTokens;
      } catch (err: any) {
        if (err instanceof AppError) throw err;
        if (err?.name === 'AbortError') {
          throw new AppError(504, 'AI receipt scanner timed out. Please use manual entry.', 'AI_TIMEOUT');
        }
        throw new AppError(502, 'Failed to parse AI receipt response.', 'AI_PARSE_ERROR');
      } finally {
        clearTimeout(timeout);
      }
    }

    if (typeof rawExtracted.serviceType === 'string') {
      rawExtracted.serviceType = rawExtracted.serviceType.trim().toUpperCase().replace(/\s+/g, '_');
    }
    if (typeof rawExtracted.direction === 'string') {
      rawExtracted.direction = rawExtracted.direction.trim().toUpperCase();
    }
    for (const numField of ['principalAmount', 'serviceCharge', 'confidence'] as const) {
      if (typeof rawExtracted[numField] === 'string') {
        const cleaned = (rawExtracted[numField] as string).replace(/,/g, '').replace(/[^\d.-]/g, '');
        if (cleaned !== '' && !Number.isNaN(Number(cleaned))) {
          rawExtracted[numField] = Number(cleaned);
        }
      }
    }

    const { error, value: normalized } = extractedReceiptSchema.validate(rawExtracted, {
      abortEarly: false,
      stripUnknown: true,
    });
    if (error) {
      throw new AppError(422, 'Extracted receipt data failed validation. Please review manually.', 'AI_INVALID_EXTRACTION');
    }

    const durationMs = Date.now() - startMs;

    const extraction = await prisma.$transaction(async (tx) => {
      const ext = await tx.aIReceiptExtraction.create({
        data: {
          branchId,
          userId: auth.userId,
          fileName: data.fileName,
          mimeType: data.mimeType,
          fileSize: data.fileSize,
          extractedJson: normalized,
          confidence: normalized.confidence,
          status: 'EXTRACTED',
        },
      });

      await tx.aIUsageLog.create({
        data: {
          branchId,
          userId: auth.userId,
          model,
          inputTokens,
          outputTokens,
          totalTokens,
          durationMs,
          status: 'SUCCESS',
        },
      });

      // Create DRAFT only — never auto-post!
      const draft = await tx.moneyServiceDraft.create({
        data: {
          branchId,
          userId: auth.userId,
          source: 'AI_RECEIPT',
          serviceType: normalized.serviceType,
          direction: normalized.direction,
          principalAmount: normalized.principalAmount,
          serviceCharge: normalized.serviceCharge,
          providerRef: normalized.providerRef || null,
          senderPhone: normalized.senderPhone || null,
          recipientPhone: normalized.recipientPhone || null,
          status: 'DRAFT',
          aiExtractionId: ext.id,
        },
      });

      return { extraction: ext, draft, normalized };
    });

    return extraction;
  },

  async getUsageSummary(auth: AuthContext, branchId?: string) {
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    const logs = await prisma.aIUsageLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const totals = logs.reduce(
      (acc, l) => ({
        requests: acc.requests + 1,
        inputTokens: acc.inputTokens + l.inputTokens,
        outputTokens: acc.outputTokens + l.outputTokens,
        totalTokens: acc.totalTokens + l.totalTokens,
      }),
      { requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 }
    );
    return { totals, logs };
  },
};
