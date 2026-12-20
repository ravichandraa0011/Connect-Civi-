import { z } from 'zod';
import { SPECIALTIES, validatePasswordForEmail } from './domain.ts';
import { ALL_STRUCTURE_IDS } from './studio3d.ts';

export const signupSchema = z
  .object({
    role: z.enum(['CLIENT', 'ENGINEER']),
    fullName: z.string().trim().min(2, 'Enter your full name.').max(100),
    email: z.string().trim().email('Enter a valid email address.').max(200),
    password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
    avatarUrl: z.string().trim().max(300).optional(),
    primaryCityId: z.string().trim().max(120).optional(),
    termsAccepted: z.literal(true, {
      message: 'You must accept the terms and privacy policy.',
    }),
  })
  .superRefine((data, ctx) => {
    const err = validatePasswordForEmail(data.password, data.email);
    if (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err,
        path: ['password'],
      });
    }
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

export const resetPasswordRequestSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
});

export const resetPasswordConfirmSchema = z.object({
  token: z.string().min(16, 'Invalid reset token.'),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
});

export const clientAccountUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(100),
  phone: z
    .string()
    .trim()
    .max(30)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  avatarUrl: z.string().trim().max(300).optional().nullable(),
});

export const engineerProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(100),
  headline: z.string().trim().min(4, 'Enter a headline (at least 4 characters).').max(120),
  bio: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  yearsExperience: z.coerce.number().int().min(0).max(70),
  specialties: z.array(z.enum(SPECIALTIES)).min(1, 'Select at least one specialty.'),
  primaryCityId: z.string().min(1, 'Select a primary city.'),
  serviceCityIds: z.array(z.string()).default([]),
  avatarUrl: z.string().trim().max(300).optional().nullable(),
});

export const licenseSubmissionSchema = z.object({
  licenseNumber: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z0-9-]{4,20}$/,
      'License number must be 4 to 20 characters using letters, digits, or dashes.'
    ),
  licenseAuthority: z.string().trim().min(2, 'Enter the issuing authority.').max(120),
  licenseRegionId: z.string().min(1, 'Select the licensed region.'),
  licenseExpiresAt: z.string().refine((val) => {
    const date = new Date(val);
    if (Number.isNaN(date.getTime())) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return date > today;
  }, 'Expiration date must be in the future.'),
});

export const projectSchema = z.object({
  kind: z.enum(['BUILT', 'SAMPLE_PLAN']),
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(120),
  description: z
    .string()
    .trim()
    .min(20, 'Description must be at least 20 characters.')
    .max(600),
  projectType: z.enum(SPECIALTIES),
  year: z.coerce
    .number()
    .int()
    .min(1950, 'Year must be 1950 or later.')
    .max(new Date().getFullYear(), 'Year cannot be in the future.'),
  cityId: z.string().min(1, 'Select a project city.'),
  model3dType: z
    .union([z.enum(ALL_STRUCTURE_IDS), z.enum(['none', ''])])
    .optional()
    .transform((val) => (val && val !== 'none' ? val : null)),
});

export const hireRequestSchema = z
  .object({
    engineerSlug: z.string().min(1),
    projectType: z.enum(SPECIALTIES),
    cityId: z.string().min(1, 'Select a city.'),
    propertyAddress: z
      .string()
      .trim()
      .min(10, 'Property address must be 10 to 200 characters.')
      .max(200),
    budgetMin: z.coerce.number().int().min(100, 'Minimum budget must be at least $100.'),
    budgetMax: z.coerce.number().int().min(100),
    desiredStartDate: z.string().refine((val) => !Number.isNaN(new Date(val).getTime()), {
      message: 'Enter a valid desired start date.',
    }),
    description: z
      .string()
      .trim()
      .min(20, 'Description must be at least 20 characters.')
      .max(1000),
  })
  .refine((data) => data.budgetMax >= data.budgetMin, {
    message: 'Maximum budget must be at least minimum budget.',
    path: ['budgetMax'],
  });

export const messageSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty.').max(2000),
});

export const reviewSchema = z
  .object({
    rating: z.coerce.number().int().min(1).max(5),
    text: z
      .string()
      .trim()
      .min(10, 'Written feedback must be at least 10 characters.')
      .max(1000, 'Written feedback must be 1000 characters or fewer.'),
  })
  .superRefine((data, ctx) => {
    if ((data.rating === 1 || data.rating === 2) && data.text.length < 30) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Reviews with 1 or 2 stars require at least 30 characters.',
        path: ['text'],
      });
    }
  });

export const reviewReplySchema = z.object({
  text: z.string().trim().min(1, 'Reply cannot be empty.').max(1000),
});

export const reviewReportSchema = z.object({
  reason: z.string().trim().min(10, 'Reason must be at least 10 characters.').max(500),
});

export const reasonRequiredSchema = z.object({
  reason: z.string().trim().min(10, 'Reason must be at least 10 characters.').max(500),
});
