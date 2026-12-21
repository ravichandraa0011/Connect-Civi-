import crypto from 'node:crypto';
import express from 'express';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  cities,
  engineerProfiles,
  hireRequests,
  messages,
  reviewReplies,
  reviewReports,
  reviews,
  users,
} from '../db/schema.ts';
import {
  type AuthedRequest,
  requireAuth,
  requireRole,
  requireVerifiedEmail,
} from '../lib/auth-server.ts';
import {
  canLeaveReview,
  canTransitionHireRequest,
  canViewContactDetails,
  type HireRequestStatus,
} from '../lib/domain.ts';
import {
  recalculateAllRankings,
  recalculateEngineerPublishingAndScore,
  writeAuditLog,
} from '../lib/recalculate.ts';
import {
  hireRequestSchema,
  messageSchema,
  reviewReplySchema,
  reviewReportSchema,
  reviewSchema,
} from '../lib/validators.ts';
import { z } from 'zod';

const router = express.Router();

// Create hire request (Clients only, or non-self)
router.post(
  '/',
  requireAuth,
  requireRole('CLIENT'),
  requireVerifiedEmail,
  async (req: AuthedRequest, res) => {
    try {
      const parsed = hireRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid hire request.' });
        return;
      }

      const [engineer] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.slug, parsed.data.engineerSlug));

      if (!engineer || !engineer.isPublished) {
        res.status(404).json({ error: 'Engineer not found.' });
        return;
      }

      if (engineer.userId === req.authUser!.id) {
        res.status(403).json({ error: 'You cannot send a hire request to yourself.' });
        return;
      }

      const [city] = await db.select().from(cities).where(eq(cities.id, parsed.data.cityId));
      if (!city) {
        res.status(400).json({ error: 'Selected city was not found.' });
        return;
      }

      const id = crypto.randomUUID();
      const now = new Date();
      const desiredDate = new Date(parsed.data.desiredStartDate);
      const minAllowedStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      if (desiredDate < minAllowedStart) {
        res.status(400).json({ error: 'Desired start date cannot be in the past.' });
        return;
      }

      const expiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

      await db.insert(hireRequests).values({
        id,
        clientId: req.authUser!.id,
        engineerId: engineer.id,
        projectType: parsed.data.projectType,
        cityId: city.id,
        propertyAddress: parsed.data.propertyAddress,
        budgetMin: parsed.data.budgetMin,
        budgetMax: parsed.data.budgetMax,
        desiredStartDate: new Date(parsed.data.desiredStartDate),
        description: parsed.data.description,
        status: 'PENDING',
        expiresAt,
      });

      res.status(201).json({ id, message: 'Hire request sent.' });
    } catch (err) {
      console.error('POST /api/requests failed:', err);
      res.status(500).json({ error: 'Unable to send hire request.' });
    }
  }
);

// List user's requests (client or engineer), newest first
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const authUser = req.authUser!;
    let engineerProfileId: string | null = null;
    if (authUser.role === 'ENGINEER') {
      const [prof] = await db
        .select({ id: engineerProfiles.id })
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, authUser.id));
      engineerProfileId = prof?.id ?? null;
    }

    const condition = engineerProfileId
      ? or(
          eq(hireRequests.clientId, authUser.id),
          eq(hireRequests.engineerId, engineerProfileId)
        )
      : eq(hireRequests.clientId, authUser.id);

    const rows = await db
      .select({
        id: hireRequests.id,
        clientId: hireRequests.clientId,
        engineerId: hireRequests.engineerId,
        projectType: hireRequests.projectType,
        budgetMin: hireRequests.budgetMin,
        budgetMax: hireRequests.budgetMax,
        desiredStartDate: hireRequests.desiredStartDate,
        status: hireRequests.status,
        createdAt: hireRequests.createdAt,
        cityName: cities.name,
        engineerSlug: engineerProfiles.slug,
        engineerUserId: engineerProfiles.userId,
      })
      .from(hireRequests)
      .innerJoin(cities, eq(hireRequests.cityId, cities.id))
      .innerJoin(engineerProfiles, eq(hireRequests.engineerId, engineerProfiles.id))
      .where(condition)
      .orderBy(desc(hireRequests.createdAt));

    const userIds = Array.from(
      new Set(rows.flatMap((r) => [r.clientId, r.engineerUserId]))
    );
    const nameMap = new Map<string, string>();
    if (userIds.length > 0) {
      const userRows = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, userIds));
      for (const u of userRows) {
        nameMap.set(u.id, u.fullName);
      }
    }

    res.json({
      requests: rows.map((r) => ({
        ...r,
        clientName: nameMap.get(r.clientId) ?? 'Client',
        engineerName: nameMap.get(r.engineerUserId) ?? 'Engineer',
        viewerRole: r.clientId === authUser.id ? 'CLIENT' : 'ENGINEER',
      })),
    });
  } catch (err) {
    console.error('GET /api/requests failed:', err);
    res.status(500).json({ error: 'Unable to load hire requests.' });
  }
});

// Get request detail (strictly client or engineer on that request; 404 otherwise)
router.get('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const authUser = req.authUser!;
    const [row] = await db
      .select()
      .from(hireRequests)
      .where(eq(hireRequests.id, req.params.id));

    if (!row) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }

    const [engineer] = await db
      .select()
      .from(engineerProfiles)
      .where(eq(engineerProfiles.id, row.engineerId));

    const isClient = row.clientId === authUser.id;
    const isEngineer = engineer?.userId === authUser.id;

    if (!isClient && !isEngineer) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }

    const userSelect = {
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
    };

    const [clientRows, engineerUserRows, cityRows, thread, existingReviewRows] = await Promise.all([
      db.select(userSelect).from(users).where(eq(users.id, row.clientId)),
      engineer
        ? db.select(userSelect).from(users).where(eq(users.id, engineer.userId))
        : Promise.resolve([]),
      db.select().from(cities).where(eq(cities.id, row.cityId)),
      db
        .select({
          id: messages.id,
          senderId: messages.senderId,
          body: messages.body,
          createdAt: messages.createdAt,
          senderName: users.fullName,
        })
        .from(messages)
        .innerJoin(users, eq(messages.senderId, users.id))
        .where(eq(messages.requestId, row.id))
        .orderBy(asc(messages.createdAt)),
      db.select().from(reviews).where(eq(reviews.requestId, row.id)),
    ]);

    const clientUser = clientRows[0];
    const engineerUser = engineerUserRows[0];
    const city = cityRows[0];
    const existingReview = existingReviewRows[0];

    const showContact = canViewContactDetails(row.status as HireRequestStatus);

    res.json({
      request: {
        id: row.id,
        projectType: row.projectType,
        cityName: city?.name ?? '',
        budgetMin: row.budgetMin,
        budgetMax: row.budgetMax,
        desiredStartDate: row.desiredStartDate,
        description: row.description,
        status: row.status,
        statusReason: row.statusReason,
        expiresAt: row.expiresAt,
        acceptedAt: row.acceptedAt,
        completedAt: row.completedAt,
        clientConfirmedCompletion: row.clientConfirmedCompletion,
        engineerConfirmedCompletion: row.engineerConfirmedCompletion,
        createdAt: row.createdAt,
        viewerRole: isClient ? 'CLIENT' : 'ENGINEER',
        propertyAddress: showContact || isClient ? row.propertyAddress : null,
        client: {
          fullName: clientUser?.fullName ?? 'Client',
          email: showContact ? clientUser?.email ?? null : null,
          phone: showContact ? clientUser?.phone ?? null : null,
        },
        engineer: {
          fullName: engineerUser?.fullName ?? 'Engineer',
          slug: engineer?.slug ?? '',
          email: showContact ? engineerUser?.email ?? null : null,
          phone: showContact ? engineerUser?.phone ?? null : null,
        },
        canViewContactDetails: showContact,
        canLeaveReview:
          isClient && canLeaveReview(row.status as HireRequestStatus, Boolean(existingReview)),
      },
      messages: thread,
      review: existingReview ?? null,
    });
  } catch (err) {
    console.error('GET /api/requests/:id failed:', err);
    res.status(500).json({ error: 'Unable to load hire request.' });
  }
});

// Status transitions
router.post('/:id/action', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      action: z.enum([
        'ACCEPT',
        'DECLINE',
        'WITHDRAW',
        'START',
        'CONFIRM_COMPLETE',
        'CANCEL',
      ]),
      reason: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request action.' });
      return;
    }

    const [row] = await db
      .select()
      .from(hireRequests)
      .where(eq(hireRequests.id, req.params.id));

    if (!row) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }

    const [engineer] = await db
      .select()
      .from(engineerProfiles)
      .where(eq(engineerProfiles.id, row.engineerId));

    const isClient = row.clientId === req.authUser!.id;
    const isEngineer = engineer?.userId === req.authUser!.id;
    if (!isClient && !isEngineer) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }

    const actorRole = isClient ? 'CLIENT' : 'ENGINEER';
    if (
      !canTransitionHireRequest(
        row.status as HireRequestStatus,
        parsed.data.action,
        actorRole
      )
    ) {
      res.status(400).json({ error: 'This action is not allowed for the current status.' });
      return;
    }

    const now = new Date();
    if (row.status === 'PENDING' && row.expiresAt && row.expiresAt < now) {
      await db
        .update(hireRequests)
        .set({ status: 'EXPIRED', updatedAt: now })
        .where(eq(hireRequests.id, row.id));
      res.status(400).json({ error: 'This hire request has expired.' });
      return;
    }

    if (
      (parsed.data.action === 'DECLINE' || parsed.data.action === 'CANCEL') &&
      (!parsed.data.reason || parsed.data.reason.length < 5)
    ) {
      res.status(400).json({ error: 'Provide a brief reason (at least 5 characters).' });
      return;
    }

    if (parsed.data.action === 'ACCEPT') {
      await db
        .update(hireRequests)
        .set({ status: 'ACCEPTED', acceptedAt: now, updatedAt: now })
        .where(eq(hireRequests.id, row.id));
    } else if (parsed.data.action === 'DECLINE') {
      await db
        .update(hireRequests)
        .set({ status: 'DECLINED', statusReason: parsed.data.reason, updatedAt: now })
        .where(eq(hireRequests.id, row.id));
    } else if (parsed.data.action === 'WITHDRAW') {
      await db
        .update(hireRequests)
        .set({ status: 'WITHDRAWN', updatedAt: now })
        .where(eq(hireRequests.id, row.id));
    } else if (parsed.data.action === 'START') {
      await db
        .update(hireRequests)
        .set({ status: 'IN_PROGRESS', updatedAt: now })
        .where(eq(hireRequests.id, row.id));
    } else if (parsed.data.action === 'CANCEL') {
      await db
        .update(hireRequests)
        .set({ status: 'CANCELLED', statusReason: parsed.data.reason, updatedAt: now })
        .where(eq(hireRequests.id, row.id));
    } else if (parsed.data.action === 'CONFIRM_COMPLETE') {
      const nextClient = isClient ? true : row.clientConfirmedCompletion;
      const nextEngineer = isEngineer ? true : row.engineerConfirmedCompletion;
      const bothConfirmed = nextClient && nextEngineer;

      await db
        .update(hireRequests)
        .set({
          clientConfirmedCompletion: nextClient,
          engineerConfirmedCompletion: nextEngineer,
          status: bothConfirmed ? 'COMPLETED' : row.status,
          completedAt: bothConfirmed ? now : row.completedAt,
          updatedAt: now,
        })
        .where(eq(hireRequests.id, row.id));

      if (bothConfirmed) {
        await recalculateEngineerPublishingAndScore(row.engineerId);
        await recalculateAllRankings();
      }
    }

    res.json({ message: 'Request updated.' });
  } catch (err) {
    console.error('POST /api/requests/:id/action failed:', err);
    res.status(500).json({ error: 'Unable to update request.' });
  }
});

// Message thread (allowed after acceptance)
router.post(
  '/:id/messages',
  requireAuth,
  requireVerifiedEmail,
  async (req: AuthedRequest, res) => {
    try {
      const parsed = messageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
        return;
      }

      const [row] = await db
        .select()
        .from(hireRequests)
        .where(eq(hireRequests.id, req.params.id));

      if (!row) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }

      const [engineer] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.id, row.engineerId));

      const isParticipant =
        row.clientId === req.authUser!.id || engineer?.userId === req.authUser!.id;
      if (!isParticipant) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }

      if (!canViewContactDetails(row.status as HireRequestStatus)) {
        res.status(403).json({ error: 'Messaging becomes available after the engineer accepts the request.' });
        return;
      }

      await db.insert(messages).values({
        id: crypto.randomUUID(),
        requestId: row.id,
        senderId: req.authUser!.id,
        body: parsed.data.body,
      });

      res.status(201).json({ message: 'Message sent.' });
    } catch (err) {
      console.error('POST /api/requests/:id/messages failed:', err);
      res.status(500).json({ error: 'Unable to send message.' });
    }
  }
);

// Leave a review (client, after COMPLETED, one per request)
router.post(
  '/:id/review',
  requireAuth,
  requireRole('CLIENT'),
  requireVerifiedEmail,
  async (req: AuthedRequest, res) => {
    try {
      const parsed = reviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review.' });
        return;
      }

      const [row] = await db
        .select()
        .from(hireRequests)
        .where(eq(hireRequests.id, req.params.id));
      if (!row || row.clientId !== req.authUser!.id) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }

      const [existing] = await db
        .select({ id: reviews.id })
        .from(reviews)
        .where(eq(reviews.requestId, row.id));

      if (!canLeaveReview(row.status as HireRequestStatus, Boolean(existing))) {
        res.status(400).json({ error: 'A review can only be submitted once after completion.' });
        return;
      }

      const reviewId = crypto.randomUUID();
      await db.insert(reviews).values({
        id: reviewId,
        requestId: row.id,
        clientId: req.authUser!.id,
        engineerId: row.engineerId,
        rating: parsed.data.rating,
        text: parsed.data.text ?? null,
        visibility: 'VISIBLE',
      });

      await recalculateEngineerPublishingAndScore(row.engineerId);
      await recalculateAllRankings();

      res.status(201).json({ id: reviewId, message: 'Review published.' });
    } catch (err) {
      console.error('POST /api/requests/:id/review failed:', err);
      res.status(500).json({ error: 'Unable to submit review.' });
    }
  }
);

// Engineer reply to review
router.post(
  '/reviews/:reviewId/reply',
  requireAuth,
  requireRole('ENGINEER'),
  requireVerifiedEmail,
  async (req: AuthedRequest, res) => {
    try {
      const parsed = reviewReplySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reply.' });
        return;
      }

      const [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));
      if (!profile) {
        res.status(403).json({ error: 'Engineer profile not found.' });
        return;
      }

      const [review] = await db
        .select()
        .from(reviews)
        .where(eq(reviews.id, req.params.reviewId));
      if (!review || review.engineerId !== profile.id) {
        res.status(404).json({ error: 'Review not found.' });
        return;
      }

      await db
        .insert(reviewReplies)
        .values({
          id: crypto.randomUUID(),
          reviewId: review.id,
          engineerId: profile.id,
          text: parsed.data.text,
        })
        .onConflictDoUpdate({
          target: reviewReplies.reviewId,
          set: { text: parsed.data.text, updatedAt: new Date() },
        });

      res.status(201).json({ message: 'Reply saved.' });
    } catch (err) {
      console.error('POST /api/requests/reviews/:reviewId/reply failed:', err);
      res.status(500).json({ error: 'Unable to save reply.' });
    }
  }
);

// Report a review
router.post(
  '/reviews/:reviewId/report',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const parsed = reviewReportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report.' });
        return;
      }

      const [review] = await db
        .select()
        .from(reviews)
        .where(eq(reviews.id, req.params.reviewId));
      if (!review) {
        res.status(404).json({ error: 'Review not found.' });
        return;
      }

      await db
        .insert(reviewReports)
        .values({
          id: crypto.randomUUID(),
          reviewId: review.id,
          reporterId: req.authUser!.id,
          reason: parsed.data.reason,
          status: 'OPEN',
        })
        .onConflictDoNothing();

      await writeAuditLog({
        actorId: req.authUser!.id,
        action: 'REVIEW_REPORTED',
        targetType: 'Review',
        targetId: review.id,
        reason: parsed.data.reason,
      });

      res.status(201).json({ message: 'Report submitted for moderation.' });
    } catch (err) {
      console.error('POST /api/requests/reviews/:reviewId/report failed:', err);
      res.status(500).json({ error: 'Unable to submit report.' });
    }
  }
);

export default router;
