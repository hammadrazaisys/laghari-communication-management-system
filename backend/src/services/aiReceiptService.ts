import https from 'node:https';
import Joi from 'joi';
import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext, resolveOperationalBranch } from '../middleware/auth.js';

function sanitizeErr(input: unknown): string {
  return String(input ?? '')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED]');
}

function isTransientNetworkCode(code?: string): boolean {
  return Boolean(
    code &&
      [
        'ECONNRESET',
        'ETIMEDOUT',
        'EAI_AGAIN',
        'EPIPE',
        'ENETUNREACH',
        'EHOSTUNREACH',
        'ECONNREFUSED',
        'UND_ERR_CONNECT_TIMEOUT',
        'UND_ERR_SOCKET',
      ].includes(code)
  );
}

function postGeminiJson(
  urlStr: string,
  payload: string,
  timeoutMs: number
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
        // Fail over quickly from stalled IPv6 routes to IPv4 instead of stalling 10s+
        autoSelectFamily: true,
        autoSelectFamilyAttemptTimeout: 400,
      } as https.RequestOptions,
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
        res.on('error', reject);
      }
    );

    const timer = setTimeout(() => {
      const timeoutErr = new Error('Gemini request timed out');
      timeoutErr.name = 'AbortError';
      req.destroy(timeoutErr);
    }, timeoutMs);

    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    req.on('close', () => clearTimeout(timer));
    req.write(payload);
    req.end();
  });
}

function parseGeminiJsonPayload(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new SyntaxError('Empty model text response');
  }
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(unfenced) as Record<string, unknown>;
}

const extractedReceiptSchema = Joi.object({
  providerName: Joi.string().trim().min(1).max(100).required(),
  serviceType: Joi.string().valid('SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE').default('SEND_MONEY'),
  direction: Joi.string().valid('OUTBOUND', 'INBOUND').default('OUTBOUND'),
  principalAmount: Joi.number().positive().required(),
  serviceCharge: Joi.number().min(0).default(0),
  providerRef: Joi.string().trim().max(80).allow(null, '').optional(),
  senderName: Joi.string().trim().max(120).allow(null, '').optional(),
  senderPhone: Joi.string().trim().max(30).allow(null, '').optional(),
  recipientName: Joi.string().trim().max(120).allow(null, '').optional(),
  recipientPhone: Joi.string().trim().max(30).allow(null, '').optional(),
  confidence: Joi.number().min(0).max(1).default(0),
  uncertainFields: Joi.array().items(Joi.string()).default([]),
});

const extractedEasyLoadSchema = Joi.object({
  networkName: Joi.string().trim().min(1).max(60).required(),
  saleType: Joi.string().valid('LOAD', 'PACKAGE').default('LOAD'),
  packageName: Joi.string().trim().max(120).allow(null, '').optional(),
  customerPhone: Joi.string().trim().max(30).allow(null, '').optional(),
  loadAmount: Joi.number().positive().required(),
  customerPaid: Joi.number().min(0).allow(null).optional(),
  providerRef: Joi.string().trim().max(80).allow(null, '').optional(),
  confidence: Joi.number().min(0).max(1).default(0),
  uncertainFields: Joi.array().items(Joi.string()).default([]),
});

function parseLooseNumberField(obj: Record<string, unknown>, key: string): void {
  if (typeof obj[key] === 'string') {
    const cleaned = (obj[key] as string).replace(/,/g, '').replace(/[^\d.-]/g, '');
    if (cleaned !== '' && !Number.isNaN(Number(cleaned))) {
      obj[key] = Number(cleaned);
    }
  }
}

async function callGeminiModel(params: {
  model: string;
  apiKey: string;
  prompt: string;
  mimeType: string;
  base64Content: string;
}): Promise<{
  rawExtracted: Record<string, unknown>;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}> {
  const { model, apiKey, prompt, mimeType, base64Content } = params;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = JSON.stringify({
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Content,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: 1024,
      ...(model.startsWith('gemini-2.5-') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  });

  let resp: { status: number; body: string } | null = null;
  let lastErr: any = null;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      resp = await postGeminiJson(url, payload, 12000);
      if (resp.status >= 500 && resp.status < 600 && attempt < maxAttempts) {
        console.warn(`[aiReceiptService] Transient Gemini HTTP ${resp.status} on attempt ${attempt}, retrying`);
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      lastErr = null;
      break;
    } catch (err: any) {
      lastErr = err;
      const errCode = err?.code || err?.cause?.code;
      const isTimeout = err?.name === 'AbortError';
      console.error(
        `[aiReceiptService] Gemini transport error attempt=${attempt}/${maxAttempts} name=${sanitizeErr(err?.name)} code=${sanitizeErr(errCode)} msg=${sanitizeErr(err?.message)}`
      );
      if (attempt < maxAttempts && (isTimeout || isTransientNetworkCode(errCode) || !errCode)) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      break;
    }
  }

  if (lastErr || !resp) {
    if (lastErr?.name === 'AbortError') {
      throw new AppError(504, 'AI receipt scanner timed out. Please retry or use manual entry.', 'AI_TIMEOUT');
    }
    throw new AppError(502, 'Could not reach the AI receipt scanner service. Please retry or use manual entry.', 'AI_NETWORK_ERROR');
  }

  if (resp.status === 429) {
    throw new AppError(429, 'AI receipt scanner rate limit exceeded. Please use manual entry.', 'AI_RATE_LIMITED');
  }
  if (resp.status < 200 || resp.status >= 300) {
    console.error(`[aiReceiptService] Gemini HTTP ${resp.status} model=${model}`);
    throw new AppError(502, 'AI receipt scanner provider error. Please retry or use manual entry.', 'AI_PROVIDER_ERROR');
  }

  let json: any;
  try {
    json = JSON.parse(resp.body);
  } catch (err: any) {
    console.error(`[aiReceiptService] Outer Gemini JSON parse failed len=${resp.body.length} msg=${sanitizeErr(err?.message)}`);
    throw new AppError(502, 'AI returned an unreadable receipt response. Please retry or use manual entry.', 'AI_PARSE_ERROR');
  }

  const candidate = json?.candidates?.[0];
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const text = parts
    .filter((p: any) => !p?.thought && typeof p?.text === 'string')
    .map((p: any) => p.text)
    .join('')
    .trim();

  let rawExtracted: Record<string, unknown>;
  try {
    rawExtracted = parseGeminiJsonPayload(text);
  } catch (err: any) {
    console.error(
      `[aiReceiptService] Candidate JSON parse failed model=${model} finish=${sanitizeErr(candidate?.finishReason)} parts=${parts.length} textLen=${text.length} msg=${sanitizeErr(err?.message)}`
    );
    throw new AppError(502, 'AI returned an unreadable receipt response. Please retry or use manual entry.', 'AI_PARSE_ERROR');
  }

  const inputTokens = json?.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = json?.usageMetadata?.candidatesTokenCount ?? 0;
  const totalTokens = json?.usageMetadata?.totalTokenCount ?? inputTokens + outputTokens;

  return { rawExtracted, inputTokens, outputTokens, totalTokens };
}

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
      const geminiRes = await callGeminiModel({
        model,
        apiKey,
        prompt:
          'Extract Pakistani mobile wallet/bank receipt fields as JSON: providerName, serviceType (SEND_MONEY|CASH_OUT|OTHER_SERVICE), direction (OUTBOUND|INBOUND), principalAmount (number), serviceCharge (number), providerRef (string|null), senderName (string|null), senderPhone (string|null), recipientName (string|null), recipientPhone (string|null), confidence (0-1), uncertainFields (string[]). Never invent missing values.',
        mimeType: data.mimeType,
        base64Content: data.base64Content,
      });
      rawExtracted = geminiRes.rawExtracted;
      inputTokens = geminiRes.inputTokens;
      outputTokens = geminiRes.outputTokens;
      totalTokens = geminiRes.totalTokens;
    }

    if (typeof rawExtracted.serviceType === 'string') {
      rawExtracted.serviceType = rawExtracted.serviceType.trim().toUpperCase().replace(/\s+/g, '_');
    }
    if (typeof rawExtracted.direction === 'string') {
      rawExtracted.direction = rawExtracted.direction.trim().toUpperCase();
    }
    for (const numField of ['principalAmount', 'serviceCharge', 'confidence'] as const) {
      parseLooseNumberField(rawExtracted, numField);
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
          senderName: normalized.senderName || null,
          senderPhone: normalized.senderPhone || null,
          recipientName: normalized.recipientName || null,
          recipientPhone: normalized.recipientPhone || null,
          status: 'DRAFT',
          aiExtractionId: ext.id,
        },
      });

      return { extraction: ext, draft, normalized };
    });

    return extraction;
  },

  async extractEasyLoadReceipt(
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
      rawExtracted = { ...data.mockOverride };
    } else if (!apiKey) {
      if (process.env.NODE_ENV !== 'test') {
        throw new AppError(503, 'AI receipt scanner is not configured (GEMINI_API_KEY missing). Please use manual entry.', 'AI_UNAVAILABLE');
      }
      rawExtracted = {
        networkName: 'Jazz',
        saleType: 'LOAD',
        packageName: null,
        customerPhone: null,
        loadAmount: 500,
        customerPaid: null,
        providerRef: null,
        confidence: 0.4,
        uncertainFields: ['customerPhone', 'providerRef', 'customerPaid'],
      };
    } else {
      const geminiRes = await callGeminiModel({
        model,
        apiKey,
        prompt:
          'Extract Pakistani mobile Easy Load / airtime recharge / telecom package receipt fields as JSON: networkName (string, e.g. Jazz|Zong|Telenor|Ufone|SCOM|Onic; null if not a telecom recharge receipt), saleType (LOAD|PACKAGE), packageName (string|null), customerPhone (string|null, digits only if visible e.g. 03001234567), loadAmount (number, face/recharge amount; null if missing or unreadable), customerPaid (number|null, only if a distinct charged/selling price is explicitly shown, otherwise null), providerRef (string|null, transaction/reference ID), confidence (0-1), uncertainFields (string[]). Never invent missing values. If this is not a telecom Easy Load/package receipt, return networkName: null, loadAmount: null, confidence: 0.',
        mimeType: data.mimeType,
        base64Content: data.base64Content,
      });
      rawExtracted = geminiRes.rawExtracted;
      inputTokens = geminiRes.inputTokens;
      outputTokens = geminiRes.outputTokens;
      totalTokens = geminiRes.totalTokens;
    }

    if (typeof rawExtracted.saleType === 'string') {
      rawExtracted.saleType = rawExtracted.saleType.trim().toUpperCase();
    }
    if (typeof rawExtracted.customerPhone === 'string') {
      const digits = rawExtracted.customerPhone.replace(/\D/g, '');
      rawExtracted.customerPhone = digits || null;
    }
    for (const numField of ['loadAmount', 'customerPaid', 'confidence'] as const) {
      parseLooseNumberField(rawExtracted, numField);
    }

    const { error, value: normalized } = extractedEasyLoadSchema.validate(rawExtracted, {
      abortEarly: false,
      stripUnknown: true,
    });
    if (error) {
      throw new AppError(
        422,
        'Could not verify Easy Load network or amount from this image. Please upload a clear Easy Load receipt or enter manually.',
        'AI_INVALID_EXTRACTION'
      );
    }

    const durationMs = Date.now() - startMs;

    // Metadata only — NEVER creates EasyLoadTransaction or mutates balances/stock!
    const result = await prisma.$transaction(async (tx) => {
      const extraction = await tx.aIReceiptExtraction.create({
        data: {
          branchId,
          userId: auth.userId,
          fileName: data.fileName,
          mimeType: data.mimeType,
          fileSize: data.fileSize,
          extractedJson: { mode: 'EASY_LOAD_RECEIPT', ...normalized },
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

      return { extraction, normalized };
    });

    return result;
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
