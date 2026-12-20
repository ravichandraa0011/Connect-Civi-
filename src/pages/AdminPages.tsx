import React, { useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import {
  FormInput,
  FormSelect,
  FormTextarea,
  LoadingState,
  PrimaryButton,
  SecondaryButton,
  resolveProjectMediaUrl,
} from '../components/UiPrimitives.tsx';
import { DEFAULT_ENGINEERS_CSV } from '../data/engineers.ts';

function AdminNav({ active }: { active: 'verifications' | 'moderation' | 'audit' }) {
  const linkCls = (isActive: boolean) =>
    `min-h-[44px] inline-flex items-center rounded-[4px] border px-4 text-[14px] font-medium transition-colors ${
      isActive
        ? 'border-accent bg-accent text-surface'
        : 'border-border bg-surface text-text hover:bg-bg'
    }`;
  return (
    <div className="flex flex-wrap gap-2.5 border-b border-border pb-4">
      <AppLink href="/admin/verifications" className={linkCls(active === 'verifications')}>
        Verifications & Bulk Import
      </AppLink>
      <AppLink href="/admin/moderation" className={linkCls(active === 'moderation')}>
        Moderation
      </AppLink>
      <AppLink href="/admin/audit" className={linkCls(active === 'audit')}>
        Audit log
      </AppLink>
    </div>
  );
}

function AdminCsvImportPanel({ onImported }: { onImported: () => void }) {
  const { apiFetch } = useAuth();
  const [format, setFormat] = useState<'csv' | 'json'>('csv');
  const [countryName, setCountryName] = useState('India');
  const [payload, setPayload] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.json')) {
      setFormat('json');
    } else {
      setFormat('csv');
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPayload(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/import-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, countryName, payload }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Import failed.');
        return;
      }
      setMessage(data.message || 'Imported engineer records.');
      onImported();
    } catch {
      setError('Unable to reach import service.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="admin-import-heading"
      className="surface-card p-6 md:p-8 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="section-kicker">Bulk Registry Tools</div>
          <h2 id="admin-import-heading" className="heading-section mt-1.5 text-text">
            Admin-Only CSV / JSON Directory Import
          </h2>
          <p className="mt-1.5 max-w-[65ch] text-[14px] leading-relaxed text-text-2">
            Only administrators can bulk import verified engineer rows into the database. Engineers and clients register individually via Sign Up.
          </p>
        </div>
        <SecondaryButton
          onClick={() => {
            setFormat('csv');
            setCountryName('India');
            setPayload(DEFAULT_ENGINEERS_CSV);
          }}
        >
          Load sample CSV
        </SecondaryButton>
      </div>

      {message && <p className="text-[14px] text-success">{message}</p>}
      {error && <p className="text-[14px] text-danger">{error}</p>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="import-format" className="mb-1.5 block text-[13px] font-semibold text-text">
              Format
            </label>
            <FormSelect
              id="import-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as 'csv' | 'json')}
            >
              <option value="csv">CSV</option>
              <option value="json">JSON</option>
            </FormSelect>
          </div>
          <div>
            <label htmlFor="import-country" className="mb-1.5 block text-[13px] font-semibold text-text">
              Target country
            </label>
            <FormInput
              id="import-country"
              value={countryName}
              onChange={(e) => setCountryName(e.target.value)}
              placeholder="India, United States, United Kingdom..."
              required
            />
          </div>
          <div>
            <label htmlFor="import-file" className="mb-1.5 block text-[13px] font-semibold text-text">
              Upload CSV / JSON file
            </label>
            <label
              htmlFor="import-file"
              className="inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-[4px] border border-border bg-bg px-3.5 text-[13px] font-medium text-text hover:border-[#94A3B8] cursor-pointer"
            >
              <Upload size={14} aria-hidden="true" />
              Choose file
            </label>
            <input
              id="import-file"
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </div>
        </div>

        <div>
          <label htmlFor="import-payload" className="mb-1.5 block text-[13px] font-semibold text-text">
            CSV or JSON data (Engineer_ID, Full_Name, City, State, Phone, Email, Rank_Rating, Experience_Years, Specialization, Notable_Work)
          </label>
          <FormTextarea
            id="import-payload"
            rows={5}
            value={payload}
            onChange={(e) => setPayload(e.target.value)}
            placeholder="Paste CSV rows with headers or JSON array..."
            className="font-mono-tabular text-[13px]"
            required
          />
        </div>

        <PrimaryButton type="submit" disabled={submitting}>
          {submitting ? 'Importing' : 'Import into directory'}
        </PrimaryButton>
      </form>
    </section>
  );
}

export function AdminVerificationsPage() {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<
    Array<{
      id: string;
      fullName: string;
      licenseNumber: string | null;
      regionName: string | null;
      cityName: string;
      updatedAt: string;
    }>
  >([]);
  const [allEngineers, setAllEngineers] = useState<
    Array<{
      id: string;
      fullName: string;
      verificationStatus: string;
      isPublished: boolean;
      licenseNumber: string | null;
      suspendedAt: string | null;
    }>
  >([]);

  const [error, setError] = useState<string | null>(null);

  const loadQueue = () => {
    setLoading(true);
    setError(null);
    apiFetch('/api/admin/verifications')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load verification queue.');
        return res.json();
      })
      .then((data) => {
        setPending(data.pending || []);
        setAllEngineers(data.allEngineers || []);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load verification queue.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadQueue();
  }, [apiFetch]);

  return (
    <div className="space-y-8 md:space-y-10">
      <div>
        <div className="section-kicker">Governance &amp; Audits</div>
        <h1 className="heading-page mt-1.5 text-text">Administrator console</h1>
      </div>
      <AdminNav active="verifications" />

      <AdminCsvImportPanel onImported={loadQueue} />

      {error && (
        <p role="alert" className="text-[14px] text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-10">
          <section className="space-y-4">
            <h2 className="heading-section text-text">
              Pending license review ({pending.length})
            </h2>
            {pending.length === 0 ? (
              <div className="surface-card p-6 text-[15px] text-text-2">No pending license submissions.</div>
            ) : (
              <div className="surface-card p-5 md:p-7">
                <table className="responsive-table w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-divider text-[13px] font-medium text-text-2">
                      <th className="py-2.5 pr-4">Engineer</th>
                      <th className="py-2.5 pr-4">License number</th>
                      <th className="py-2.5 pr-4">Region</th>
                      <th className="py-2.5 text-right">Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pending.map((item) => (
                      <tr key={item.id} className="border-b border-divider last:border-b-0">
                        <td data-label="Engineer" className="py-3.5 pr-4 font-medium">
                          {item.fullName}
                        </td>
                        <td data-label="License number" className="py-3.5 pr-4 font-mono-tabular">
                          {item.licenseNumber || 'Not set'}
                        </td>
                        <td data-label="Region" className="py-3.5 pr-4">
                          {item.regionName || item.cityName}
                        </td>
                        <td data-label="Review" className="py-3.5 text-right">
                          <AppLink
                            href={`/admin/verifications/${item.id}`}
                            className="font-semibold text-accent hover:text-accent-hover"
                          >
                            Inspect
                          </AppLink>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="heading-section text-text">
              All engineer profiles ({allEngineers.length})
            </h2>
            <div className="surface-card p-5 md:p-7">
              <table className="responsive-table w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-divider text-[13px] font-medium text-text-2">
                    <th className="py-2.5 pr-4">Engineer</th>
                    <th className="py-2.5 pr-4">License</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Published</th>
                    <th className="py-2.5 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody>
                  {allEngineers.map((eng) => (
                    <tr key={eng.id} className="border-b border-divider last:border-b-0">
                      <td data-label="Engineer" className="py-3.5 pr-4 font-medium">
                        {eng.fullName}
                      </td>
                      <td data-label="License" className="py-3.5 pr-4 font-mono-tabular">
                        {eng.licenseNumber || 'None'}
                      </td>
                      <td data-label="Status" className="py-3.5 pr-4">
                        {eng.verificationStatus}
                      </td>
                      <td data-label="Published" className="py-3.5 pr-4">
                        {eng.isPublished ? 'Yes' : 'No'}
                      </td>
                      <td data-label="Manage" className="py-3.5 text-right">
                        <AppLink
                          href={`/admin/verifications/${eng.id}`}
                          className="font-semibold text-accent hover:text-accent-hover"
                        >
                          Open
                        </AppLink>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function AdminVerificationDetailPage({ engineerId }: { engineerId: string }) {
  const { apiFetch } = useAuth();
  const { navigate } = useRouter();
  const [loading, setLoading] = useState(true);
  const [engineer, setEngineer] = useState<{
    id: string;
    fullName: string;
    email: string;
    licenseNumber: string | null;
    licenseAuthority: string | null;
    licenseExpiresAt: string | null;
    verificationStatus: string;
    regionName: string | null;
    cityName: string;
    suspendedAt: string | null;
  } | null>(null);
  const [documents, setDocuments] = useState<
    Array<{ id: string; originalFileName: string; mimeType: string; uploadedAt: string }>
  >([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [docUrl, setDocUrl] = useState<string | null>(null);

  const loadData = () => {
    setLoading(true);
    setError(null);
    apiFetch(`/api/admin/verifications/${encodeURIComponent(engineerId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load engineer verification record.');
        return res.json();
      })
      .then((data) => {
        setEngineer(data.engineer || null);
        setDocuments(data.documents || []);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load engineer record.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [engineerId]);

  useEffect(() => {
    return () => {
      if (docUrl) URL.revokeObjectURL(docUrl);
    };
  }, [docUrl]);

  const openDocument = async (docId: string) => {
    setError(null);
    try {
      const res = await apiFetch(`/api/admin/licenses/${docId}/file`);
      if (!res.ok) {
        setError('Unable to load uploaded license file.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setDocUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch {
      setError('Network error while loading license file.');
    }
  };

  const postAction = async (path: string, requiresReason: boolean) => {
    setError(null);
    if (requiresReason && reason.trim().length < 10) {
      setError('Enter a reason of at least 10 characters.');
      return;
    }
    try {
      const res = await apiFetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requiresReason ? { reason } : {}),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Action failed.');
        return;
      }
      setReason('');
      navigate('/admin/verifications', true);
    } catch {
      setError('Network error while submitting moderation decision.');
    }
  };

  if (loading) return <LoadingState />;
  if (!engineer) return <p className="text-[15px] text-danger">{error || 'Engineer record not found.'}</p>;

  return (
    <div className="space-y-8">
      <div>
        <AppLink
          href="/admin/verifications"
          className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-accent hover:text-accent-hover"
        >
          Back to verification queue
        </AppLink>
        <h1 className="heading-page mt-1 text-text">{engineer.fullName}</h1>
      </div>

      <div className="surface-card p-6 md:p-8 space-y-6">
        {error && <p className="text-[14px] text-danger">{error}</p>}
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-2 text-[14px]">
          <div>
            <dt className="text-[12px] font-medium text-text-2">Status</dt>
            <dd className="mt-0.5 font-medium">{engineer.verificationStatus}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium text-text-2">License number</dt>
            <dd className="mt-0.5 font-mono-tabular">{engineer.licenseNumber || 'Not provided'}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium text-text-2">Issuing authority</dt>
            <dd className="mt-0.5">{engineer.licenseAuthority || 'Not provided'}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium text-text-2">Expiration date</dt>
            <dd className="mt-0.5 font-mono-tabular">
              {engineer.licenseExpiresAt
                ? new Date(engineer.licenseExpiresAt).toLocaleDateString()
                : 'Not provided'}
            </dd>
          </div>
        </dl>

        <div className="border-t border-divider pt-4 space-y-3">
          <div className="text-[13px] font-semibold text-text-2">Uploaded license documents</div>
          {documents.length === 0 ? (
            <p className="text-[14px] text-text-2">No license document uploaded yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {documents.map((doc) => (
                <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[14px]">
                    {doc.originalFileName} ({doc.mimeType})
                  </span>
                  <SecondaryButton onClick={() => openDocument(doc.id)}>
                    Preview file
                  </SecondaryButton>
                </li>
              ))}
            </ul>
          )}
          {docUrl && (
            <iframe
              src={docUrl}
              title="License document preview"
              className="mt-3 h-[420px] w-full rounded-[6px] border border-border bg-bg"
            />
          )}
        </div>

        <div className="space-y-4 border-t border-divider pt-5">
          <FormInput
            placeholder="Reason for rejection or suspension (at least 10 characters)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex flex-wrap gap-3">
            <PrimaryButton
              onClick={() => postAction(`/api/admin/verifications/${engineer.id}/approve`, false)}
            >
              Approve license
            </PrimaryButton>
            <SecondaryButton
              onClick={() => postAction(`/api/admin/verifications/${engineer.id}/reject`, true)}
            >
              Reject license
            </SecondaryButton>
            {engineer.suspendedAt ? (
              <SecondaryButton
                onClick={() =>
                  postAction(`/api/admin/verifications/${engineer.id}/unsuspend`, false)
                }
              >
                Unsuspend account
              </SecondaryButton>
            ) : (
              <SecondaryButton
                onClick={() => postAction(`/api/admin/verifications/${engineer.id}/suspend`, true)}
                className="text-danger"
              >
                Suspend account
              </SecondaryButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminModerationPage() {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [pendingProjects, setPendingProjects] = useState<
    Array<{
      id: string;
      engineerName: string;
      title: string;
      description: string;
      kind: string;
      flags: string[];
      photos: Array<{ storageKey: string }>;
    }>
  >([]);
  const [openReports, setOpenReports] = useState<
    Array<{
      reportId: string;
      reason: string;
      reviewId: string;
      rating: number;
      reviewText: string | null;
      reporterName: string;
    }>
  >([]);
  const [scoreAlerts, setScoreAlerts] = useState<
    Array<{ id: string; targetId: string; reason: string | null; createdAt: string }>
  >([]);
  const [rejectReason, setRejectReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadData = () => {
    setLoading(true);
    setError(null);
    apiFetch('/api/admin/moderation')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load moderation queue.');
        return res.json();
      })
      .then((data) => {
        setPendingProjects(data.pendingProjects || []);
        setOpenReports(data.openReports || []);
        setScoreAlerts(data.scoreAlerts || []);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load moderation queue.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const approveProject = async (id: string) => {
    setError(null);
    try {
      const res = await apiFetch(`/api/admin/projects/${id}/approve`, { method: 'POST' });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Unable to approve project.');
        return;
      }
      loadData();
    } catch {
      setError('Network error while approving project.');
    }
  };

  const rejectProject = async (id: string) => {
    setError(null);
    if (rejectReason.trim().length < 10) {
      setError('Enter a rejection reason of at least 10 characters before rejecting.');
      return;
    }
    try {
      const res = await apiFetch(`/api/admin/projects/${id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: rejectReason }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Unable to reject project.');
        return;
      }
      setRejectReason('');
      loadData();
    } catch {
      setError('Network error while rejecting project.');
    }
  };

  const moderateReview = async (reviewId: string, action: 'HIDE' | 'DISMISS_REPORT') => {
    setError(null);
    try {
      const res = await apiFetch(`/api/admin/reviews/${reviewId}/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Unable to moderate review.');
        return;
      }
      loadData();
    } catch {
      setError('Network error while moderating review.');
    }
  };

  return (
    <div className="space-y-8 md:space-y-10">
      <div>
        <div className="section-kicker">Governance &amp; Audits</div>
        <h1 className="heading-page mt-1.5 text-text">Content moderation</h1>
      </div>
      <AdminNav active="moderation" />

      {error && (
        <p role="alert" className="surface-card border-danger/30 px-4 py-3 text-[14px] text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-10">
          <section className="space-y-4">
            <h2 className="heading-section text-text">
              Pending projects ({pendingProjects.length})
            </h2>
            {pendingProjects.length > 0 && (
              <FormInput
                aria-label="Project rejection reason"
                placeholder="Rejection reason if rejecting a project (at least 10 characters)"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            )}
            {pendingProjects.length === 0 ? (
              <div className="surface-card p-6 text-[15px] text-text-2">No pending projects.</div>
            ) : (
              <div className="space-y-4">
                {pendingProjects.map((p) => (
                  <div
                    key={p.id}
                    className="surface-card p-6 md:p-7 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-display text-[19px] font-semibold">
                        {p.title} ({p.kind})
                      </div>
                      <div className="text-[13px] text-text-2">By {p.engineerName}</div>
                    </div>
                    {p.flags.includes('DUPLICATE_PHOTO') && (
                      <div className="text-[13px] font-medium text-warning">
                        Flagged: possible duplicate photo detected
                      </div>
                    )}
                    <p className="text-[14px] leading-relaxed text-text-2">{p.description}</p>
                    <div className="flex flex-wrap gap-3">
                      {p.photos.map((ph) => (
                        <img
                          key={ph.storageKey}
                          src={resolveProjectMediaUrl(ph.storageKey)}
                          alt={p.title}
                          referrerPolicy="no-referrer"
                          className="h-[96px] w-[140px] rounded-[4px] border border-divider object-cover"
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <PrimaryButton onClick={() => approveProject(p.id)}>Approve</PrimaryButton>
                      <SecondaryButton onClick={() => rejectProject(p.id)}>Reject</SecondaryButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="heading-section text-text">
              Reported reviews ({openReports.length})
            </h2>
            {openReports.length === 0 ? (
              <div className="surface-card p-6 text-[15px] text-text-2">No open review reports.</div>
            ) : (
              <div className="space-y-4">
                {openReports.map((rep) => (
                  <div
                    key={rep.reportId}
                    className="surface-card p-6 md:p-7 space-y-3"
                  >
                    <div className="text-[13px] text-text-2">
                      Reported by {rep.reporterName} · Reason: {rep.reason}
                    </div>
                    <p className="text-[15px] leading-relaxed">
                      Rating {rep.rating}/5: {rep.reviewText || 'No text'}
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <SecondaryButton onClick={() => moderateReview(rep.reviewId, 'HIDE')}>
                        Hide review
                      </SecondaryButton>
                      <SecondaryButton
                        onClick={() => moderateReview(rep.reviewId, 'DISMISS_REPORT')}
                      >
                        Dismiss report
                      </SecondaryButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="heading-section text-text">
              Score-change alerts ({scoreAlerts.length})
            </h2>
            {scoreAlerts.length === 0 ? (
              <div className="surface-card p-6 text-[15px] text-text-2">No recent score-change alerts.</div>
            ) : (
              <div className="surface-card p-6 md:p-7 space-y-3">
                {scoreAlerts.map((a) => (
                  <div key={a.id} className="border-b border-divider pb-3 last:border-b-0 last:pb-0 text-[14px]">
                    Profile {a.targetId} · {a.reason} ({new Date(a.createdAt).toLocaleString()})
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export function AdminAuditPage() {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [logs, setLogs] = useState<
    Array<{
      id: string;
      actorEmail: string | null;
      action: string;
      targetType: string;
      targetId: string;
      reason: string | null;
      createdAt: string;
    }>
  >([]);

  const [error, setError] = useState<string | null>(null);

  const loadLogs = () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (actionFilter.trim()) params.set('action', actionFilter.trim());
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    apiFetch(`/api/admin/audit?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load audit log.');
        return res.json();
      })
      .then((data) => setLogs(data.logs || []))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load audit log.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <div className="space-y-8 md:space-y-10">
      <div>
        <div className="section-kicker">Governance &amp; Audits</div>
        <h1 className="heading-page mt-1.5 text-text">Audit log</h1>
      </div>
      <AdminNav active="audit" />
      {error && (
        <p role="alert" className="text-[14px] text-danger">
          {error}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadLogs();
        }}
        className="surface-card grid grid-cols-1 gap-4 p-6 md:grid-cols-4 md:items-end"
      >
        <div>
          <label htmlFor="audit-action" className="mb-1.5 block text-[13px] font-semibold text-text">
            Action
          </label>
          <FormInput
            id="audit-action"
            placeholder="ADMIN_IMPORT_ENGINEERS"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="audit-from" className="mb-1.5 block text-[13px] font-semibold text-text">
            From date
          </label>
          <FormInput
            id="audit-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="audit-to" className="mb-1.5 block text-[13px] font-semibold text-text">
            To date
          </label>
          <FormInput
            id="audit-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
        <PrimaryButton type="submit">Apply filters</PrimaryButton>
      </form>

      {loading ? (
        <LoadingState />
      ) : logs.length === 0 ? (
        <div className="surface-card p-6 text-[15px] text-text-2">No audit entries match those filters.</div>
      ) : (
        <div className="surface-card p-5 md:p-7">
          <table className="responsive-table w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-divider text-[13px] font-medium text-text-2">
                <th className="py-2.5 pr-4">Timestamp</th>
                <th className="py-2.5 pr-4">Actor</th>
                <th className="py-2.5 pr-4">Action</th>
                <th className="py-2.5 pr-4">Target</th>
                <th className="py-2.5">Reason</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((entry) => (
                <tr key={entry.id} className="border-b border-divider last:border-b-0">
                  <td data-label="Timestamp" className="py-3.5 pr-4 font-mono-tabular text-[13px]">
                    {new Date(entry.createdAt).toLocaleString()}
                  </td>
                  <td data-label="Actor" className="py-3.5 pr-4 text-[13px]">
                    {entry.actorEmail || 'System'}
                  </td>
                  <td data-label="Action" className="py-3.5 pr-4 font-medium">
                    {entry.action}
                  </td>
                  <td data-label="Target" className="py-3.5 pr-4 font-mono-tabular text-[13px] text-text-2">
                    {entry.targetType}: {entry.targetId.slice(0, 10)}
                  </td>
                  <td data-label="Reason" className="py-3.5 text-[13px] text-text-2">
                    {entry.reason || '-'}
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
