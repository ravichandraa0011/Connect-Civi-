import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import {
  FormInput,
  FormSelect,
  FormTextarea,
  LoadingState,
  PrimaryButton,
  RequestStatusLabel,
  SecondaryButton,
} from '../components/UiPrimitives.tsx';
import { SPECIALTIES, SPECIALTY_LABELS } from '../lib/domain.ts';

interface ReferenceProject {
  id: string;
  title: string;
  projectType: string;
  cityId: string;
  cityName: string;
  year: number;
}

export function HireEngineerPage({ engineerSlug }: { engineerSlug: string }) {
  const { apiFetch } = useAuth();
  const { navigate, searchParams } = useRouter();
  const initialProjectId = searchParams.get('project') || '';
  const [loading, setLoading] = useState(true);
  const [engineerName, setEngineerName] = useState('');
  const [cities, setCities] = useState<Array<{ id: string; name: string }>>([]);
  const [portfolioProjects, setPortfolioProjects] = useState<ReferenceProject[]>([]);
  const [selectedRefProjectId, setSelectedRefProjectId] = useState<string>(initialProjectId);

  const [projectType, setProjectType] = useState('RESIDENTIAL');
  const [cityId, setCityId] = useState('');
  const [propertyAddress, setPropertyAddress] = useState('');
  const [budgetMin, setBudgetMin] = useState('5000');
  const [budgetMax, setBudgetMax] = useState('12000');
  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultStartIso = new Date(Date.now() + 14 * 86400 * 1000).toISOString().slice(0, 10);
  const [desiredStartDate, setDesiredStartDate] = useState(defaultStartIso);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const applyReferenceProject = (proj: ReferenceProject | null, fallbackCityId: string) => {
    if (!proj) {
      setSelectedRefProjectId('');
      if (fallbackCityId) setCityId(fallbackCityId);
      return;
    }
    setSelectedRefProjectId(proj.id);
    if (proj.projectType) setProjectType(proj.projectType);
    if (proj.cityId) setCityId(proj.cityId);
    setDescription((prev) => {
      const prefix = `Reference project: ${proj.title} (${proj.year}, ${proj.cityName}). `;
      if (!prev.trim() || prev.startsWith('Reference project: ')) {
        const remainder = prev.startsWith('Reference project: ')
          ? prev.replace(/^Reference project: .*?\.\s*/, '')
          : '';
        return `${prefix}${remainder}`;
      }
      return prev;
    });
  };

  useEffect(() => {
    Promise.all([
      fetch(`/api/engineers/${encodeURIComponent(engineerSlug)}`).then(async (r) => {
        if (!r.ok) throw new Error('Engineer profile not found.');
        return r.json();
      }),
      fetch('/api/locations').then(async (r) => {
        if (!r.ok) throw new Error('Unable to load locations.');
        return r.json();
      }),
    ])
      .then(([engData, locData]) => {
        const projectsList: ReferenceProject[] = Array.isArray(engData.projects)
          ? engData.projects
          : [];
        setPortfolioProjects(projectsList);
        setCities(locData.cities || []);

        const primaryCity = engData.engineer?.primaryCityId || '';
        if (engData.engineer) {
          setEngineerName(engData.engineer.fullName);
          setCityId(primaryCity);
          if (engData.engineer.specialties?.[0]) {
            setProjectType(engData.engineer.specialties[0]);
          }
        }

        if (initialProjectId) {
          const matched = projectsList.find((p) => p.id === initialProjectId);
          if (matched) {
            applyReferenceProject(matched, primaryCity);
          }
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load hire request form.');
      })
      .finally(() => setLoading(false));
  }, [engineerSlug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engineerSlug,
          projectType,
          cityId,
          propertyAddress,
          budgetMin: Number(budgetMin),
          budgetMax: Number(budgetMax),
          desiredStartDate,
          description,
        }),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) {
        setError(data.error || 'Unable to send hire request.');
        return;
      }
      navigate(`/requests/${data.id}`, true);
    } catch {
      setError('Network error while sending hire request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="mx-auto max-w-[680px] space-y-6 md:space-y-8">
      <div>
        <AppLink
          href={`/engineers/${engineerSlug}`}
          className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-accent hover:text-accent-hover"
        >
          Back to engineer profile
        </AppLink>
        <div className="section-kicker mt-1">Engagement Inquiry</div>
        <h1 className="heading-page mt-1 text-text">
          Hire request for {engineerName || engineerSlug}
        </h1>
      </div>

      <form
        onSubmit={handleSubmit}
        className="surface-card space-y-5 p-6 md:p-8"
      >
        {error && <p className="text-[15px] text-danger">{error}</p>}

        {portfolioProjects.length > 0 && (
          <div className="border-b border-divider pb-5">
            <label htmlFor="hire-ref-project" className="mb-1.5 block text-[13px] font-semibold text-text">
              Reference portfolio project (optional)
            </label>
            <FormSelect
              id="hire-ref-project"
              value={selectedRefProjectId}
              onChange={(e) => {
                const nextId = e.target.value;
                const matched = portfolioProjects.find((p) => p.id === nextId) ?? null;
                applyReferenceProject(matched, cityId);
              }}
            >
              <option value="">General consultation / custom scope</option>
              {portfolioProjects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.title} ({proj.year} · {proj.cityName})
                </option>
              ))}
            </FormSelect>
            <p className="mt-1.5 text-[12px] text-text-2">
              Selecting a past project automatically sets the discipline, city, and scope reference.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="hire-type" className="mb-1.5 block text-[13px] font-semibold text-text">
              Project type
            </label>
            <FormSelect
              id="hire-type"
              value={projectType}
              onChange={(e) => setProjectType(e.target.value)}
            >
              {SPECIALTIES.map((sp) => (
                <option key={sp} value={sp}>
                  {SPECIALTY_LABELS[sp]}
                </option>
              ))}
            </FormSelect>
          </div>

          <div>
            <label htmlFor="hire-city" className="mb-1.5 block text-[13px] font-semibold text-text">
              Project city
            </label>
            <FormSelect
              id="hire-city"
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
              required
            >
              <option value="">Select city</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </FormSelect>
          </div>
        </div>

        <div>
          <label htmlFor="hire-address" className="mb-1.5 block text-[13px] font-semibold text-text">
            Property address (private until accepted)
          </label>
          <FormInput
            id="hire-address"
            value={propertyAddress}
            onChange={(e) => setPropertyAddress(e.target.value)}
            placeholder="742 Evergreen Terrace, Austin"
            minLength={10}
            maxLength={200}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="hire-bmin" className="mb-1.5 block text-[13px] font-semibold text-text">
              Minimum budget (USD)
            </label>
            <FormInput
              id="hire-bmin"
              type="number"
              min={100}
              value={budgetMin}
              onChange={(e) => setBudgetMin(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="hire-bmax" className="mb-1.5 block text-[13px] font-semibold text-text">
              Maximum budget (USD)
            </label>
            <FormInput
              id="hire-bmax"
              type="number"
              min={100}
              value={budgetMax}
              onChange={(e) => setBudgetMax(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="hire-date" className="mb-1.5 block text-[13px] font-semibold text-text">
              Desired start date
            </label>
            <FormInput
              id="hire-date"
              type="date"
              min={todayIso}
              value={desiredStartDate}
              onChange={(e) => setDesiredStartDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="hire-desc" className="mb-1.5 block text-[13px] font-semibold text-text">
            Scope description (20 to 1000 characters)
          </label>
          <FormTextarea
            id="hire-desc"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            minLength={20}
            maxLength={1000}
            required
          />
        </div>

        <PrimaryButton type="submit" disabled={submitting}>
          {submitting ? 'Sending' : 'Send hire request'}
        </PrimaryButton>
      </form>
    </div>
  );
}

export function RequestsListPage() {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<
    Array<{
      id: string;
      projectType: string;
      budgetMin: number;
      budgetMax: number;
      status: string;
      createdAt: string;
      cityName: string;
      clientName: string;
      engineerName: string;
      viewerRole: 'CLIENT' | 'ENGINEER';
    }>
  >([]);

  useEffect(() => {
    apiFetch('/api/requests')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load hire requests.');
        return res.json();
      })
      .then((data) => setRequests(data.requests || []))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load hire requests.'))
      .finally(() => setLoading(false));
  }, [apiFetch]);

  return (
    <div className="space-y-8 md:space-y-10">
      <div>
        <div className="section-kicker">Client &amp; Practitioner Engagements</div>
        <h1 className="heading-page mt-1.5 text-text">Hire requests</h1>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <p role="alert" className="text-[15px] text-danger">
          {error}
        </p>
      ) : requests.length === 0 ? (
        <div className="surface-card border-dashed p-10 text-center">
          <p className="font-display text-[20px] font-semibold text-text">You have no hire requests yet</p>
          <p className="mx-auto mt-2 max-w-[46ch] text-[14px] leading-relaxed text-text-2">
            Select a verified engineer and reference project to send a consultation or build inquiry.
          </p>
          <AppLink
            href="/browse"
            className="mt-5 inline-flex min-h-[44px] items-center rounded-[12px] bg-accent px-5 text-[14px] font-semibold text-surface hover:bg-accent-hover"
          >
            Browse verified engineers
          </AppLink>
        </div>
      ) : (
        <div className="surface-card p-5 md:p-7">
          <table className="responsive-table w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-divider text-[13px] font-medium text-text-2">
                <th className="py-2.5 pr-4">Counterparty</th>
                <th className="py-2.5 pr-4">Type</th>
                <th className="py-2.5 pr-4">City</th>
                <th className="py-2.5 pr-4">Budget</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((req) => (
                <tr key={req.id} className="border-b border-divider last:border-b-0">
                  <td data-label="Counterparty" className="py-3.5 pr-4 font-medium text-text">
                    {req.viewerRole === 'CLIENT' ? req.engineerName : req.clientName}
                    <div className="text-[13px] font-normal text-text-2">
                      {req.viewerRole === 'CLIENT' ? 'Sent by you' : 'Received as engineer'}
                    </div>
                  </td>
                  <td data-label="Type" className="py-3.5 pr-4">
                    {SPECIALTY_LABELS[req.projectType as keyof typeof SPECIALTY_LABELS] ||
                      req.projectType}
                  </td>
                  <td data-label="City" className="py-3.5 pr-4">
                    {req.cityName}
                  </td>
                  <td data-label="Budget" className="py-3.5 pr-4 tabular-nums">
                    ${req.budgetMin.toLocaleString()} - ${req.budgetMax.toLocaleString()}
                  </td>
                  <td data-label="Status" className="py-3.5 pr-4">
                    <RequestStatusLabel status={req.status} />
                  </td>
                  <td data-label="Details" className="py-3.5 text-right">
                    <AppLink
                      href={`/requests/${req.id}`}
                      className="text-[15px] font-semibold text-accent hover:text-accent-hover"
                    >
                      Open
                    </AppLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function RequestDetailPage({ requestId }: { requestId: string }) {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [detail, setDetail] = useState<{
    request: {
      id: string;
      projectType: string;
      cityName: string;
      budgetMin: number;
      budgetMax: number;
      desiredStartDate: string;
      description: string;
      status: string;
      statusReason: string | null;
      clientConfirmedCompletion: boolean;
      engineerConfirmedCompletion: boolean;
      viewerRole: 'CLIENT' | 'ENGINEER';
      propertyAddress: string | null;
      client: { fullName: string; email: string | null; phone: string | null };
      engineer: { fullName: string; slug: string; email: string | null; phone: string | null };
      canViewContactDetails: boolean;
      canLeaveReview: boolean;
    };
    messages: Array<{ id: string; senderName: string; body: string; createdAt: string }>;
    review: { id: string; rating: number; text: string | null } | null;
  } | null>(null);

  const [reasonText, setReasonText] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [reviewRating, setReviewRating] = useState('5');
  const [reviewText, setReviewText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadDetail = () => {
    setLoading(true);
    setError(null);
    apiFetch(`/api/requests/${encodeURIComponent(requestId)}`)
      .then(async (res) => {
        if (res.status === 404) {
          setNotFound(true);
          return null;
        }
        if (!res.ok) throw new Error('Unable to load hire request.');
        return res.json();
      })
      .then((d) => {
        if (d) setDetail(d);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load hire request.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDetail();
  }, [requestId]);

  const performAction = async (
    action: 'ACCEPT' | 'DECLINE' | 'WITHDRAW' | 'START' | 'CONFIRM_COMPLETE' | 'CANCEL'
  ) => {
    setError(null);
    try {
      const res = await apiFetch(`/api/requests/${encodeURIComponent(requestId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason: reasonText || undefined }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Action failed.');
        return;
      }
      setReasonText('');
      loadDetail();
    } catch {
      setError('Unable to reach server while updating request.');
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch(`/api/requests/${encodeURIComponent(requestId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: msgBody }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to send message.');
        return;
      }
      setMsgBody('');
      loadDetail();
    } catch {
      setError('Unable to send message right now.');
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch(`/api/requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: Number(reviewRating), text: reviewText }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to submit review.');
        return;
      }
      loadDetail();
    } catch {
      setError('Unable to submit review right now.');
    }
  };

  if (loading) return <LoadingState />;
  if (notFound || !detail) {
    return (
      <div className="surface-card max-w-[540px] space-y-4 p-7 md:p-8">
        <div className="section-kicker">Hire Request</div>
        <h1 className="heading-section text-text">Page not found</h1>
        <p className="text-[15px] text-text-2">This hire request is unavailable.</p>
      </div>
    );
  }

  const r = detail.request;

  return (
    <div className="space-y-8 md:space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <AppLink
            href="/requests"
            className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-accent hover:text-accent-hover"
          >
            All requests
          </AppLink>
          <h1 className="heading-page mt-1 text-text">
            {SPECIALTY_LABELS[r.projectType as keyof typeof SPECIALTY_LABELS] || r.projectType}{' '}
            in {r.cityName}
          </h1>
        </div>
        <RequestStatusLabel status={r.status} />
      </div>

      {error && <p className="text-[15px] text-danger">{error}</p>}

      <section className="surface-card p-6 md:p-8 space-y-5">
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-2 text-[15px]">
          <div>
            <dt className="text-[13px] font-medium text-text-2">Client</dt>
            <dd className="mt-0.5 font-medium">{r.client.fullName}</dd>
          </div>
          <div>
            <dt className="text-[13px] font-medium text-text-2">Engineer</dt>
            <dd className="mt-0.5 font-medium">
              <AppLink href={`/engineers/${r.engineer.slug}`} className="text-accent hover:text-accent-hover">
                {r.engineer.fullName}
              </AppLink>
            </dd>
          </div>
          <div>
            <dt className="text-[13px] font-medium text-text-2">Budget range</dt>
            <dd className="mt-0.5 tabular-nums font-medium">
              ${r.budgetMin.toLocaleString()} - ${r.budgetMax.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-[13px] font-medium text-text-2">Desired start date</dt>
            <dd className="mt-0.5 tabular-nums">{new Date(r.desiredStartDate).toLocaleDateString()}</dd>
          </div>
        </dl>

        <div>
          <div className="text-[13px] font-medium text-text-2">Project description</div>
          <p className="mt-1.5 text-[15px] leading-relaxed text-text">{r.description}</p>
        </div>

        {r.statusReason && (
          <div className="text-[15px] text-danger">Reason: {r.statusReason}</div>
        )}

        {r.canViewContactDetails ? (
          <div className="rounded-[14px] border border-divider bg-bg p-4 text-[15px] space-y-1.5">
            <div className="section-kicker">Contact Details</div>
            {r.propertyAddress && <div>Property address: {r.propertyAddress}</div>}
            <div>
              Client: {r.client.fullName} · {r.client.email}
              {r.client.phone ? ` · ${r.client.phone}` : ''}
            </div>
            <div>
              Engineer: {r.engineer.fullName} · {r.engineer.email}
              {r.engineer.phone ? ` · ${r.engineer.phone}` : ''}
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-text-2">
            Direct contact details and messaging become available after the engineer accepts the request.
          </p>
        )}

        <div className="space-y-4 border-t border-divider pt-5">
          {r.status === 'PENDING' && r.viewerRole === 'ENGINEER' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3">
                <PrimaryButton onClick={() => performAction('ACCEPT')}>
                  Accept request
                </PrimaryButton>
                <SecondaryButton onClick={() => performAction('DECLINE')}>
                  Decline request
                </SecondaryButton>
              </div>
              <FormInput
                aria-label="Reason for declining request"
                placeholder="Reason if declining (at least 5 characters)"
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
              />
            </div>
          )}

          {r.status === 'PENDING' && r.viewerRole === 'CLIENT' && (
            <SecondaryButton onClick={() => performAction('WITHDRAW')}>
              Withdraw request
            </SecondaryButton>
          )}

          {(r.status === 'ACCEPTED' || r.status === 'IN_PROGRESS') && (
            <div className="space-y-3">
              <div className="text-[13px] text-text-2">
                Completion confirmations: Client ({r.clientConfirmedCompletion ? 'Confirmed' : 'Pending'}) · Engineer ({r.engineerConfirmedCompletion ? 'Confirmed' : 'Pending'})
              </div>
              <div className="flex flex-wrap gap-3">
                {r.status === 'ACCEPTED' && r.viewerRole === 'ENGINEER' && (
                  <SecondaryButton onClick={() => performAction('START')}>
                    Mark in progress
                  </SecondaryButton>
                )}
                {((r.viewerRole === 'CLIENT' && !r.clientConfirmedCompletion) ||
                  (r.viewerRole === 'ENGINEER' && !r.engineerConfirmedCompletion)) && (
                  <PrimaryButton onClick={() => performAction('CONFIRM_COMPLETE')}>
                    Confirm completion
                  </PrimaryButton>
                )}
                <SecondaryButton onClick={() => performAction('CANCEL')}>
                  Cancel request
                </SecondaryButton>
              </div>
              <FormInput
                aria-label="Reason for cancelling request"
                placeholder="Reason if cancelling (at least 5 characters)"
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
              />
            </div>
          )}
        </div>
      </section>

      {r.canViewContactDetails && (
        <section className="surface-card p-6 md:p-8 space-y-5">
          <h2 className="heading-section text-text">Messages</h2>
          {detail.messages.length === 0 ? (
            <p className="text-[15px] text-text-2">No messages yet.</p>
          ) : (
            <div className="space-y-4">
              {detail.messages.map((m) => (
                <div key={m.id} className="border-b border-divider pb-3 last:border-b-0">
                  <div className="flex justify-between text-[13px] text-text-2">
                    <span className="font-semibold text-text">{m.senderName}</span>
                    <span>{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-text">{m.body}</p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={sendMessage} className="space-y-3 border-t border-divider pt-4">
            <label htmlFor="msg-body" className="block text-[13px] font-semibold text-text">
              New message
            </label>
            <FormTextarea
              id="msg-body"
              rows={3}
              value={msgBody}
              onChange={(e) => setMsgBody(e.target.value)}
              required
            />
            <PrimaryButton type="submit">Send message</PrimaryButton>
          </form>
        </section>
      )}

      {r.canLeaveReview && (
        <section className="surface-card p-6 md:p-8 space-y-5">
          <h2 className="heading-section text-text">Leave a review</h2>
          <form onSubmit={submitReview} className="space-y-4">
            <div>
              <label htmlFor="rev-rating" className="mb-1.5 block text-[13px] font-semibold text-text">
                Rating (1 to 5)
              </label>
              <FormSelect
                id="rev-rating"
                value={reviewRating}
                onChange={(e) => setReviewRating(e.target.value)}
              >
                <option value="5">5 - Excellent</option>
                <option value="4">4 - Good</option>
                <option value="3">3 - Acceptable</option>
                <option value="2">2 - Below expectations (30+ chars required)</option>
                <option value="1">1 - Unsatisfactory (30+ chars required)</option>
              </FormSelect>
            </div>
            <div>
              <label htmlFor="rev-text" className="mb-1.5 block text-[13px] font-semibold text-text">
                Written feedback (at least 10 characters; 30+ for 1–2 stars)
              </label>
              <FormTextarea
                id="rev-text"
                rows={3}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                minLength={Number(reviewRating) <= 2 ? 30 : 10}
                maxLength={1000}
                required
              />
            </div>
            <PrimaryButton type="submit">Submit review</PrimaryButton>
          </form>
        </section>
      )}

      {detail.review && (
        <section className="surface-card p-6 md:p-8">
          <h2 className="heading-section text-text">Submitted review</h2>
          <div className="mt-2.5 tabular-nums text-[15px] font-semibold">
            Rating: {detail.review.rating} / 5
          </div>
          {detail.review.text && <p className="mt-1.5 text-[15px] leading-relaxed text-text-2">{detail.review.text}</p>}
        </section>
      )}
    </div>
  );
}
