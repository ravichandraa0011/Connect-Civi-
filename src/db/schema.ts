import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['CLIENT', 'ENGINEER', 'ADMIN']);
export const emailTokenPurposeEnum = pgEnum('email_token_purpose', [
  'VERIFY_EMAIL',
  'RESET_PASSWORD',
]);
export const specialtyEnum = pgEnum('specialty', [
  'RESIDENTIAL',
  'COMMERCIAL',
  'STRUCTURAL',
  'ROADS',
  'WATER',
]);
export const verificationStatusEnum = pgEnum('verification_status', [
  'NOT_SUBMITTED',
  'PENDING',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
]);
export const projectKindEnum = pgEnum('project_kind', ['BUILT', 'SAMPLE_PLAN']);
export const approvalStatusEnum = pgEnum('approval_status', [
  'PENDING',
  'APPROVED',
  'REJECTED',
]);
export const hireRequestStatusEnum = pgEnum('hire_request_status', [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'WITHDRAWN',
  'EXPIRED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
]);
export const reviewVisibilityEnum = pgEnum('review_visibility', ['VISIBLE', 'HIDDEN']);
export const reviewReportStatusEnum = pgEnum('review_report_status', [
  'OPEN',
  'DISMISSED',
  'ACTIONED',
]);

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  role: userRoleEnum('role').notNull().default('CLIENT'),
  fullName: text('full_name').notNull(),
  phone: text('phone'),
  avatarUrl: text('avatar_url'),
  termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }).notNull(),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  failedLoginCount: integer('failed_login_count').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const emailTokens = pgTable(
  'email_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: emailTokenPurposeEnum('purpose').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('email_tokens_user_purpose_created_idx').on(
      table.userId,
      table.purpose,
      table.createdAt
    ),
  ]
);

export const countries = pgTable('countries', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  isoCode: text('iso_code').notNull().unique(),
  slug: text('slug').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const regions = pgTable(
  'regions',
  {
    id: text('id').primaryKey(),
    countryId: text('country_id')
      .notNull()
      .references(() => countries.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('regions_country_slug_idx').on(table.countryId, table.slug)]
);

export const cities = pgTable(
  'cities',
  {
    id: text('id').primaryKey(),
    regionId: text('region_id')
      .notNull()
      .references(() => regions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('cities_region_slug_idx').on(table.regionId, table.slug)]
);

export const engineerProfiles = pgTable(
  'engineer_profiles',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    engineerCode: text('engineer_code'),
    headline: text('headline').notNull(),
    bio: text('bio'),
    yearsExperience: integer('years_experience').notNull().default(0),
    specialties: text('specialties').array().notNull().default([]),
    primaryCityId: text('primary_city_id')
      .notNull()
      .references(() => cities.id),
    publicLatitude: doublePrecision('public_latitude').notNull(),
    publicLongitude: doublePrecision('public_longitude').notNull(),
    licenseNumber: text('license_number').unique(),
    licenseAuthority: text('license_authority'),
    licenseRegionId: text('license_region_id').references(() => regions.id),
    licenseExpiresAt: timestamp('license_expires_at', { withTimezone: true }),
    verificationStatus: verificationStatusEnum('verification_status')
      .notNull()
      .default('NOT_SUBMITTED'),
    verificationRejectReason: text('verification_reject_reason'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    isPublished: boolean('is_published').notNull().default(false),
    score: numeric('score', { precision: 6, scale: 1 }).notNull().default('0.0'),
    scoreYesterday: numeric('score_yesterday', { precision: 6, scale: 1 })
      .notNull()
      .default('0.0'),
    rankCity: integer('rank_city'),
    rankRegion: integer('rank_region'),
    rankCountry: integer('rank_country'),
    rankWorld: integer('rank_world'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('engineer_profiles_published_score_idx').on(table.isPublished, table.score),
    index('engineer_profiles_primary_city_idx').on(table.primaryCityId),
    index('engineer_profiles_verification_status_idx').on(table.verificationStatus),
    index('engineer_profiles_license_region_idx').on(table.licenseRegionId),
  ]
);

export const engineerServiceCities = pgTable(
  'engineer_service_cities',
  {
    engineerId: text('engineer_id')
      .notNull()
      .references(() => engineerProfiles.id, { onDelete: 'cascade' }),
    cityId: text('city_id')
      .notNull()
      .references(() => cities.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.engineerId, table.cityId] }),
    index('engineer_service_cities_city_idx').on(table.cityId),
  ]
);

export const licenseDocuments = pgTable(
  'license_documents',
  {
    id: text('id').primaryKey(),
    engineerId: text('engineer_id')
      .notNull()
      .references(() => engineerProfiles.id, { onDelete: 'cascade' }),
    storageKey: text('storage_key').notNull(),
    mimeType: text('mime_type').notNull(),
    originalFileName: text('original_file_name').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('license_documents_engineer_idx').on(table.engineerId)]
);

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    engineerId: text('engineer_id')
      .notNull()
      .references(() => engineerProfiles.id, { onDelete: 'cascade' }),
    kind: projectKindEnum('kind').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    projectType: specialtyEnum('project_type').notNull(),
    year: integer('year').notNull(),
    cityId: text('city_id')
      .notNull()
      .references(() => cities.id),
    model3dType: text('model_3d_type'),
    approvalStatus: approvalStatusEnum('approval_status').notNull().default('PENDING'),
    rejectReason: text('reject_reason'),
    flags: text('flags').array().notNull().default([]),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('projects_engineer_approval_deleted_idx').on(
      table.engineerId,
      table.approvalStatus,
      table.deletedAt
    ),
    index('projects_approval_deleted_created_idx').on(
      table.approvalStatus,
      table.deletedAt,
      table.createdAt
    ),
    index('projects_city_idx').on(table.cityId),
  ]
);

export const projectPhotos = pgTable(
  'project_photos',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    storageKey: text('storage_key').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    dHash: text('d_hash').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('project_photos_project_sort_idx').on(table.projectId, table.sortOrder)]
);

export const hireRequests = pgTable(
  'hire_requests',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    engineerId: text('engineer_id')
      .notNull()
      .references(() => engineerProfiles.id, { onDelete: 'cascade' }),
    projectType: specialtyEnum('project_type').notNull(),
    cityId: text('city_id')
      .notNull()
      .references(() => cities.id),
    propertyAddress: text('property_address').notNull(),
    budgetMin: integer('budget_min').notNull(),
    budgetMax: integer('budget_max').notNull(),
    desiredStartDate: timestamp('desired_start_date', { withTimezone: true }).notNull(),
    description: text('description').notNull(),
    status: hireRequestStatusEnum('status').notNull().default('PENDING'),
    statusReason: text('status_reason'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    clientConfirmedCompletion: boolean('client_confirmed_completion')
      .notNull()
      .default(false),
    engineerConfirmedCompletion: boolean('engineer_confirmed_completion')
      .notNull()
      .default(false),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('hire_requests_client_created_idx').on(table.clientId, table.createdAt),
    index('hire_requests_engineer_status_idx').on(table.engineerId, table.status),
    index('hire_requests_engineer_created_idx').on(table.engineerId, table.createdAt),
    index('hire_requests_city_idx').on(table.cityId),
  ]
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    requestId: text('request_id')
      .notNull()
      .references(() => hireRequests.id, { onDelete: 'cascade' }),
    senderId: text('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('messages_request_created_idx').on(table.requestId, table.createdAt)]
);

export const reviews = pgTable(
  'reviews',
  {
    id: text('id').primaryKey(),
    requestId: text('request_id')
      .notNull()
      .unique()
      .references(() => hireRequests.id, { onDelete: 'cascade' }),
    clientId: text('client_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    engineerId: text('engineer_id')
      .notNull()
      .references(() => engineerProfiles.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    text: text('text'),
    visibility: reviewVisibilityEnum('visibility').notNull().default('VISIBLE'),
    hiddenReason: text('hidden_reason'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('reviews_engineer_visibility_idx').on(
      table.engineerId,
      table.visibility,
      table.createdAt
    ),
    index('reviews_client_engineer_idx').on(table.clientId, table.engineerId),
  ]
);

export const reviewReplies = pgTable('review_replies', {
  id: text('id').primaryKey(),
  reviewId: text('review_id')
    .notNull()
    .unique()
    .references(() => reviews.id, { onDelete: 'cascade' }),
  engineerId: text('engineer_id')
    .notNull()
    .references(() => engineerProfiles.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const reviewReports = pgTable(
  'review_reports',
  {
    id: text('id').primaryKey(),
    reviewId: text('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    reporterId: text('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    status: reviewReportStatusEnum('status').notNull().default('OPEN'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('review_reports_review_reporter_idx').on(table.reviewId, table.reporterId),
    index('review_reports_status_created_idx').on(table.status, table.createdAt),
  ]
);

export const geocodeCache = pgTable('geocode_cache', {
  id: text('id').primaryKey(),
  queryKey: text('query_key').notNull().unique(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  displayName: text('display_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    reason: text('reason'),
    details: jsonb('details'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_logs_action_created_idx').on(table.action, table.createdAt),
    index('audit_logs_created_idx').on(table.createdAt),
  ]
);

export const usersRelations = relations(users, ({ one, many }) => ({
  engineerProfile: one(engineerProfiles, {
    fields: [users.id],
    references: [engineerProfiles.userId],
  }),
  emailTokens: many(emailTokens),
  clientHireRequests: many(hireRequests),
  messages: many(messages),
  reviews: many(reviews),
}));

export const countriesRelations = relations(countries, ({ many }) => ({
  regions: many(regions),
}));

export const regionsRelations = relations(regions, ({ one, many }) => ({
  country: one(countries, {
    fields: [regions.countryId],
    references: [countries.id],
  }),
  cities: many(cities),
}));

export const citiesRelations = relations(cities, ({ one }) => ({
  region: one(regions, {
    fields: [cities.regionId],
    references: [regions.id],
  }),
}));

export const engineerProfilesRelations = relations(engineerProfiles, ({ one, many }) => ({
  user: one(users, {
    fields: [engineerProfiles.userId],
    references: [users.id],
  }),
  primaryCity: one(cities, {
    fields: [engineerProfiles.primaryCityId],
    references: [cities.id],
  }),
  licenseRegion: one(regions, {
    fields: [engineerProfiles.licenseRegionId],
    references: [regions.id],
  }),
  serviceCities: many(engineerServiceCities),
  licenseDocuments: many(licenseDocuments),
  projects: many(projects),
  hireRequests: many(hireRequests),
  reviews: many(reviews),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  engineer: one(engineerProfiles, {
    fields: [projects.engineerId],
    references: [engineerProfiles.id],
  }),
  city: one(cities, {
    fields: [projects.cityId],
    references: [cities.id],
  }),
  photos: many(projectPhotos),
}));
