import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { AppLink } from '../context/RouterContext.tsx';
import { SPECIALTY_LABELS } from '../lib/domain.ts';
import {
  STAR_RATING_LABELS,
  computeRatingSummary,
  getMinimumFeedbackLength,
  validateReviewDraft,
} from '../lib/reviews.ts';
import {
  FormSelect,
  FormTextarea,
  PrimaryButton,
  SecondaryButton,
  UserAvatar,
} from './UiPrimitives.tsx';

export interface ProfileReviewItem {
  id: string;
  requestId?: string;
  rating: number;
  text: string | null;
  createdAt: string;
  clientName: string;
  clientAvatarUrl: string | null;
  projectType?: string | null;
  projectTitle?: string | null;
  projectCityName?: string | null;
  projectCompletedAt?: string | null;
  reply: { text: string; createdAt: string } | null;
}

export interface PortfolioProjectOption {
  id: string;
  title: string;
  projectType: string;
  year: number;
  cityName: string;
  kind: string;
}

export interface EligibleCompletedProject {
  requestId: string;
  projectType: string;
  cityName: string;
  description: string;
  completedAt: string | null;
}

export interface ReviewEligibility {
  isAuthenticated: boolean;
  isClient: boolean;
  emailVerified: boolean;
  completedCount: number;
  reviewedCount: number;
  canSubmitDirect?: boolean;
  eligibleProjects: EligibleCompletedProject[];
}

interface EngineerReviewModuleProps {
  engineerName: string;
  engineerSlug: string;
  engineerUserId: string;
  completedHiresCount: number;
  portfolioProjects?: PortfolioProjectOption[];
  initialProjectId?: string | null;
  reviews: ProfileReviewItem[];
  eligibility: ReviewEligibility | null;
  onRefreshProfile: () => void;
}

function StarRow({
  rating,
  size = 15,
}: {
  rating: number;
  size?: number;
}) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => {
        const active = value <= Math.round(rating);
        return (
          <Star
            key={value}
            size={size}
            aria-hidden="true"
            className={active ? 'fill-[#D97706] text-[#D97706]' : 'text-border'}
          />
        );
      })}
    </span>
  );
}

export function EngineerReviewModule({
  engineerName,
  engineerSlug,
  engineerUserId,
  completedHiresCount,
  portfolioProjects = [],
  initialProjectId = null,
  reviews,
  eligibility,
  onRefreshProfile,
}: EngineerReviewModuleProps) {
  const { user, apiFetch, setSession } = useAuth();
  const isOwnEngineerProfile = user?.id === engineerUserId;

  const summary = useMemo(() => computeRatingSummary(reviews), [reviews]);

  const eligibleProjects = eligibility?.eligibleProjects ?? [];
  const [selectedChoice, setSelectedChoice] = useState<string>(() => {
    if (initialProjectId && portfolioProjects.some((p) => p.id === initialProjectId)) {
      return `proj:${initialProjectId}`;
    }
    if (eligibleProjects.length > 0) {
      return `req:${eligibleProjects[0].requestId}`;
    }
    if (portfolioProjects.length > 0) {
      return `proj:${portfolioProjects[0].id}`;
    }
    return 'custom';
  });
  const [projectType, setProjectType] = useState<string>('STRUCTURAL');
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [reviewText, setReviewText] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [loggingInDemoClient, setLoggingInDemoClient] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [reportOpenId, setReportOpenId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (initialProjectId && portfolioProjects.some((p) => p.id === initialProjectId)) {
      setSelectedChoice(`proj:${initialProjectId}`);
      return;
    }
    if (selectedChoice.startsWith('req:')) {
      const reqId = selectedChoice.slice(4);
      if (!eligibleProjects.some((p) => p.requestId === reqId)) {
        if (eligibleProjects.length > 0) {
          setSelectedChoice(`req:${eligibleProjects[0].requestId}`);
        } else if (portfolioProjects.length > 0) {
          setSelectedChoice(`proj:${portfolioProjects[0].id}`);
        } else {
          setSelectedChoice('custom');
        }
      }
    } else if (selectedChoice.startsWith('proj:')) {
      const projId = selectedChoice.slice(5);
      if (!portfolioProjects.some((p) => p.id === projId)) {
        setSelectedChoice(
          eligibleProjects.length > 0
            ? `req:${eligibleProjects[0].requestId}`
            : portfolioProjects.length > 0
              ? `proj:${portfolioProjects[0].id}`
              : 'custom'
        );
      }
    }
  }, [eligibleProjects, portfolioProjects, initialProjectId]);

  const activeRequest = useMemo(() => {
    if (!selectedChoice.startsWith('req:')) return null;
    const reqId = selectedChoice.slice(4);
    return eligibleProjects.find((p) => p.requestId === reqId) ?? null;
  }, [eligibleProjects, selectedChoice]);

  const activePortfolioProject = useMemo(() => {
    if (!selectedChoice.startsWith('proj:')) return null;
    const projId = selectedChoice.slice(5);
    return portfolioProjects.find((p) => p.id === projId) ?? null;
  }, [portfolioProjects, selectedChoice]);

  const displayedStars = hoverRating ?? rating;
  const minFeedbackLength = getMinimumFeedbackLength(rating);
  const currentTextLength = reviewText.trim().length;

  const handleDemoClientLogin = async () => {
    setFormError(null);
    setLoggingInDemoClient(true);
    try {
      const res = await fetch('/api/auth/demo-client-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: 'demo-client-1' }),
      });
      const data = await res.json();
      if (!res.ok || !data.token || !data.user) {
        setFormError(data.error || 'Unable to sign in as demo client.');
        return;
      }
      setSession(data.token, data.user);
      onRefreshProfile();
    } catch {
      setFormError('Network error while signing in.');
    } finally {
      setLoggingInDemoClient(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNotice(null);

    const validationError = validateReviewDraft({
      rating,
      text: reviewText,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSubmittingReview(true);
    try {
      const res = await apiFetch(`/api/engineers/${encodeURIComponent(engineerSlug)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating,
          text: reviewText.trim(),
          projectType:
            activeRequest?.projectType || activePortfolioProject?.projectType || projectType,
          requestId: activeRequest?.requestId || undefined,
          projectId: activePortfolioProject?.id || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setFormError(data.error || 'Unable to publish your review.');
        return;
      }

      setReviewText('');
      setRating(5);
      setSuccessNotice('Your verified project review and star rating have been published.');
      onRefreshProfile();
    } catch {
      setFormError('Unable to reach server while publishing your review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleReplySubmit = async (reviewId: string, e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/requests/reviews/${encodeURIComponent(reviewId)}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: replyText }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setFeedback(data.error || 'Unable to save reply.');
        return;
      }
      setReplyOpenId(null);
      setReplyText('');
      onRefreshProfile();
    } catch {
      setFeedback('Unable to reach server while posting reply.');
    }
  };

  const handleReportSubmit = async (reviewId: string, e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/requests/reviews/${encodeURIComponent(reviewId)}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reportReason }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setFeedback(data.error || 'Unable to submit report.');
        return;
      }
      setReportOpenId(null);
      setReportReason('');
      setFeedback('Report submitted for moderation.');
    } catch {
      setFeedback('Unable to submit report right now.');
    }
  };

  const formatSpecialty = (code?: string | null) => {
    if (!code) return 'Civil Engineering';
    return SPECIALTY_LABELS[code as keyof typeof SPECIALTY_LABELS] || code;
  };

  return (
    <section aria-label="Client reviews" className="space-y-8">
      {/* Rating Overview & Breakdown */}
      <div className="grid grid-cols-1 gap-6 surface-card p-6 md:grid-cols-[240px_1fr] md:p-8">
        <div className="flex flex-col justify-center border-b border-divider pb-5 md:border-b-0 md:border-r md:pb-0 md:pr-6">
          <div className="section-kicker">
            Verified Client Rating
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span className="font-display text-[40px] font-semibold leading-none text-text font-mono-tabular">
              {summary.averageRating !== null ? summary.averageRating.toFixed(1) : '—'}
            </span>
            {summary.averageRating !== null && (
              <span className="text-[14px] text-text-2 font-mono-tabular">/ 5.0</span>
            )}
          </div>
          <div className="mt-2.5">
            <StarRow rating={summary.averageRating ?? 0} size={16} />
          </div>
          <p className="mt-2.5 text-[13px] text-text-2 font-mono-tabular">
            {summary.totalCount} {summary.totalCount === 1 ? 'verified review' : 'verified reviews'} ·{' '}
            {completedHiresCount} completed {completedHiresCount === 1 ? 'hire' : 'hires'}
          </p>
        </div>

        <div className="space-y-2.5" aria-label="Rating breakdown">
          {summary.distribution.map((bucket) => (
            <div key={bucket.star} className="grid grid-cols-[60px_1fr_78px] items-center gap-3 text-[13px]">
              <span className="whitespace-nowrap font-mono-tabular font-medium text-text">
                {bucket.star} {bucket.star === 1 ? 'star' : 'stars'}
              </span>
              <div className="h-2 w-full overflow-hidden rounded-[4px] bg-bg border border-divider">
                <div
                  className="h-full bg-[#D97706] transition-all"
                  style={{ width: `${bucket.pct}%` }}
                />
              </div>
              <span className="whitespace-nowrap text-right font-mono-tabular text-text-2">
                {bucket.count} ({bucket.pct}%)
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Verified Client Review Composer */}
      <div
        data-testid="review-submission-module"
        className="surface-card p-6 md:p-8 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[22px] font-semibold tracking-[-0.015em] text-text">
              Leave a verified client review
            </h2>
            <p className="mt-1 max-w-[65ch] text-[14px] leading-relaxed text-text-2">
              Only verified client accounts with a completed project engagement can submit ratings and feedback.
            </p>
          </div>
        </div>

        {successNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-[4px] border border-success/40 bg-bg px-4 py-3 text-[14px] text-success"
          >
            <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />
            <span>{successNotice}</span>
          </div>
        )}

        {!user ? (
          <div className="space-y-4 border-t border-divider pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[14px] font-medium text-text">
                  Completed a project with {engineerName}?
                </p>
                <p className="mt-0.5 text-[13px] text-text-2">
                  Sign in with your verified client account to select a project and submit star ratings.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDemoClientLogin}
                disabled={loggingInDemoClient}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[4px] bg-accent px-4 text-[13px] font-medium text-surface hover:bg-accent-hover cursor-pointer transition-colors whitespace-nowrap"
              >
                {loggingInDemoClient ? 'Signing in...' : 'Sign in as Demo Client (Claire Morgan)'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[13px]">
              <span className="text-text-2">Or use your account:</span>
              <AppLink
                href={`/login?next=${encodeURIComponent(`/engineers/${engineerSlug}?tab=reviews`)}`}
                className="inline-flex min-h-[44px] sm:min-h-0 items-center font-medium text-accent hover:underline"
              >
                Sign in
              </AppLink>
              <span className="text-text-2">·</span>
              <AppLink
                href="/signup"
                className="inline-flex min-h-[44px] sm:min-h-0 items-center font-medium text-accent hover:underline"
              >
                Create client account
              </AppLink>
            </div>
          </div>
        ) : isOwnEngineerProfile ? (
          <p className="border-t border-divider pt-5 text-[14px] text-text-2">
            Client reviews are collected directly from verified clients after project completion. You can post a professional reply beneath each published review below.
          </p>
        ) : user.role !== 'CLIENT' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-5 text-[14px] text-text-2">
            <span>You are currently signed in as an engineer. Only client accounts can submit client reviews.</span>
            <button
              type="button"
              onClick={handleDemoClientLogin}
              disabled={loggingInDemoClient}
              className="inline-flex min-h-[44px] items-center rounded-[4px] bg-accent px-4 text-[13px] font-medium text-surface hover:bg-accent-hover cursor-pointer"
            >
              Switch to Demo Client
            </button>
          </div>
        ) : (
          <form onSubmit={handleReviewSubmit} className="space-y-4 border-t border-divider pt-4">
            {formError && (
              <p role="alert" className="text-[14px] font-medium text-danger">
                {formError}
              </p>
            )}

            {/* Selectable Project / Engagement */}
            <div className="space-y-2">
              <label htmlFor="review-project-select" className="block text-[13px] font-medium text-text">
                Select project to review
              </label>
              <FormSelect
                id="review-project-select"
                value={selectedChoice}
                onChange={(e) => setSelectedChoice(e.target.value)}
              >
                {eligibleProjects.length > 0 && (
                  <optgroup label="Completed Hire Engagements">
                    {eligibleProjects.map((proj) => (
                      <option key={proj.requestId} value={`req:${proj.requestId}`}>
                        {formatSpecialty(proj.projectType)} · {proj.cityName}
                        {proj.completedAt
                          ? ` (Completed ${new Date(proj.completedAt).toLocaleDateString()})`
                          : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {portfolioProjects.length > 0 && (
                  <optgroup label={`${engineerName}'s Portfolio Projects`}>
                    {portfolioProjects.map((proj) => (
                      <option key={proj.id} value={`proj:${proj.id}`}>
                        {proj.title} ({proj.year} · {proj.cityName})
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="custom">Other project by specialty with {engineerName}</option>
              </FormSelect>

              {selectedChoice === 'custom' && (
                <div className="pt-1">
                  <label htmlFor="review-specialty-select" className="mb-1 block text-[12px] font-medium text-text-2">
                    Project specialty
                  </label>
                  <FormSelect
                    id="review-specialty-select"
                    value={projectType}
                    onChange={(e) => setProjectType(e.target.value)}
                  >
                    <option value="STRUCTURAL">Structural Design &amp; Retrofit</option>
                    <option value="RESIDENTIAL">Residential &amp; Foundation Plans</option>
                    <option value="COMMERCIAL">Commercial &amp; High-Rise Structures</option>
                    <option value="ROADS">Highway, Bridge &amp; Transit Corridors</option>
                    <option value="WATER">Water, Drainage &amp; Coastal Infrastructure</option>
                  </FormSelect>
                </div>
              )}
            </div>

            {/* Interactive 5-Star Rating Picker */}
            <fieldset className="space-y-1.5">
              <legend className="text-[13px] font-medium text-text">Star rating</legend>
              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="radiogroup"
                  aria-label="Star rating from 1 to 5"
                  className="inline-flex items-center gap-1"
                  onMouseLeave={() => setHoverRating(null)}
                >
                  {([1, 2, 3, 4, 5] as const).map((value) => {
                    const filled = value <= displayedStars;
                    const selected = value === rating;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={`Rate ${value} out of 5 stars (${STAR_RATING_LABELS[value]})`}
                        onMouseEnter={() => setHoverRating(value)}
                        onClick={() => setRating(value)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] p-1 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-accent cursor-pointer"
                      >
                        <Star
                          size={24}
                          aria-hidden="true"
                          className={
                            filled
                              ? 'fill-[#D97706] text-[#D97706]'
                              : 'text-border hover:text-[#D97706]/60'
                          }
                        />
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono-tabular text-[13px] font-medium text-text">
                  {displayedStars} / 5 · {STAR_RATING_LABELS[displayedStars as 1 | 2 | 3 | 4 | 5]}
                </span>
              </div>
            </fieldset>

            {/* Written Feedback */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="engineer-review-text" className="text-[13px] font-medium text-text">
                  Written feedback
                </label>
                <span className="font-mono-tabular text-[12px] text-text-2">
                  {currentTextLength} / 1000 characters (min {minFeedbackLength})
                </span>
              </div>
              <FormTextarea
                id="engineer-review-text"
                rows={4}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                minLength={minFeedbackLength}
                maxLength={1000}
                placeholder="Describe technical quality, structural documentation, site responsiveness, and permitting delivery."
                required
              />
            </div>

            <div className="flex items-center justify-end">
              <PrimaryButton type="submit" disabled={submittingReview}>
                {submittingReview ? 'Publishing review...' : 'Publish verified review'}
              </PrimaryButton>
            </div>
          </form>
        )}
      </div>

      {feedback && (
        <p className="rounded-[4px] border border-border bg-surface px-4 py-3 text-[14px] text-text">
          {feedback}
        </p>
      )}

      {/* Existing Verified Reviews Feed */}
      <div className="space-y-5">
        {reviews.length === 0 ? (
          <p className="text-[15px] text-text-2">No client reviews yet.</p>
        ) : (
          reviews.map((rev) => (
            <article
              key={rev.id}
              className="surface-card p-6 md:p-8 space-y-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <UserAvatar
                    fullName={rev.clientName}
                    avatarUrl={rev.clientAvatarUrl}
                    size="sm"
                  />
                  <div>
                    <div className="font-semibold text-text">{rev.clientName}</div>
                    <div className="text-[12px] text-text-2">
                      Verified client
                      {rev.projectTitle
                        ? ` · ${rev.projectTitle}`
                        : rev.projectType || rev.projectCityName
                          ? ` · ${formatSpecialty(rev.projectType)}${rev.projectCityName ? ` in ${rev.projectCityName}` : ''}`
                          : ''}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <div className="flex items-center gap-2">
                    <StarRow rating={rev.rating} size={14} />
                    <span className="font-mono-tabular text-[13px] font-semibold text-text">
                      {rev.rating.toFixed(1)}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-[12px] text-text-2">
                    {new Date(rev.createdAt).toLocaleDateString()}
                  </div>
                </div>
              </div>

              {rev.text && <p className="max-w-[65ch] text-[15px] leading-relaxed text-text">{rev.text}</p>}

              {rev.reply && (
                <div className="mt-2 rounded-[6px] border border-divider bg-bg px-4 py-3 text-[14px] text-text-2">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-text">
                    Engineer reply
                  </div>
                  <p className="mt-1 text-text">{rev.reply.text}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1">
                {isOwnEngineerProfile && !rev.reply && (
                  <button
                    type="button"
                    onClick={() => setReplyOpenId(rev.id)}
                    className="inline-flex min-h-[44px] sm:min-h-[32px] items-center text-[13px] font-medium text-accent hover:text-accent-hover cursor-pointer"
                  >
                    Reply to review
                  </button>
                )}
                {user && user.id !== engineerUserId && (
                  <button
                    type="button"
                    onClick={() => setReportOpenId(rev.id)}
                    className="inline-flex min-h-[44px] sm:min-h-[32px] items-center text-[13px] font-medium text-text-2 hover:text-danger cursor-pointer"
                  >
                    Report review
                  </button>
                )}
              </div>

              {replyOpenId === rev.id && (
                <form onSubmit={(e) => handleReplySubmit(rev.id, e)} className="mt-2 space-y-2">
                  <FormTextarea
                    aria-label="Reply to client review"
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a concise professional reply"
                    required
                  />
                  <div className="flex gap-2">
                    <PrimaryButton type="submit">Post reply</PrimaryButton>
                    <SecondaryButton onClick={() => setReplyOpenId(null)}>Cancel</SecondaryButton>
                  </div>
                </form>
              )}

              {reportOpenId === rev.id && (
                <form onSubmit={(e) => handleReportSubmit(rev.id, e)} className="mt-2 space-y-2">
                  <FormTextarea
                    aria-label="Reason for reporting review"
                    rows={2}
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    placeholder="Describe the issue (at least 10 characters)"
                    required
                  />
                  <div className="flex gap-2">
                    <PrimaryButton type="submit">Submit report</PrimaryButton>
                    <SecondaryButton onClick={() => setReportOpenId(null)}>Cancel</SecondaryButton>
                  </div>
                </form>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
