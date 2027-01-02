import { z } from 'zod';
import { channels, vacancyInput } from './domain';

const link = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .nullable();
export const salaryInput = z
  .object({
    amount: z
      .string()
      .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/)
      .refine((value) => Number(value) > 0),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/),
    period: z.enum(['hour', 'day', 'week', 'month', 'year']),
  })
  .strict();
export const applicationDetails = z
  .object({
    revision: z.number().int().nonnegative(),
    /** The advertisement itself. Only an application that was not sent can change it. */
    vacancy: vacancyInput.strict().optional(),
    level: z.string().trim().max(200).optional(),
    stack: z.string().trim().max(10000).optional(),
    stopConditions: z.string().trim().max(10000).optional(),
    location: z.string().trim().max(5000),
    workMode: z.enum(['unknown', 'remote', 'hybrid', 'office']),
    url: link,
    source: z.string().trim().min(1).max(100).optional(),
    channel: z.enum(channels).nullable().default(null),
    salary: salaryInput.nullable(),
    contacts: z
      .array(
        z
          .object({
            id: z.uuid().optional(),
            name: z.string().trim().min(1).max(200),
            channel: z.string().trim().min(1).max(500),
            link,
          })
          .strict(),
      )
      .max(30),
  })
  .strict();
