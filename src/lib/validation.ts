import { z } from 'zod';
import { parseUsdToCents } from './money';

export const usdAmountStringSchema = z
  .string()
  .trim()
  .min(1, 'Amount is required.')
  .transform((val, ctx) => {
    try {
      return parseUsdToCents(val);
    } catch (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err instanceof Error ? err.message : 'Invalid USD amount.',
      });
      return z.NEVER;
    }
  });

export const journalLineInputSchema = z
  .object({
    accountCode: z.string().trim().min(1, 'Account code is required.'),
    side: z.enum(['DEBIT', 'CREDIT']),
    amount: z.union([usdAmountStringSchema, z.number().int().positive()]),
  })
  .strict();

export const createJournalSchema = z
  .object({
    reference: z
      .string()
      .trim()
      .min(2, 'Reference must be at least 2 characters.')
      .max(80, 'Reference must be at most 80 characters.'),
    description: z
      .string()
      .trim()
      .min(2, 'Description must be at least 2 characters.')
      .max(200, 'Description must be at most 200 characters.'),
    lines: z.array(journalLineInputSchema).min(2, 'A journal requires at least two lines.'),
  })
  .strict();

export const simulatePaymentSchema = z
  .object({
    amount: z.union([usdAmountStringSchema, z.number().int().positive()]),
    reference: z
      .string()
      .trim()
      .min(2, 'Payment reference must be at least 2 characters.')
      .max(80, 'Payment reference must be at most 80 characters.'),
    idempotencyKey: z
      .string()
      .trim()
      .min(4, 'Idempotency key must be at least 4 characters.')
      .max(120, 'Idempotency key must be at most 120 characters.'),
    simulateFailureAfterFirstLine: z.boolean().optional().default(false),
  })
  .strict();

export type JournalLineInput = z.infer<typeof journalLineInputSchema>;
export type CreateJournalInput = z.infer<typeof createJournalSchema>;
export type SimulatePaymentInput = z.infer<typeof simulatePaymentSchema>;
