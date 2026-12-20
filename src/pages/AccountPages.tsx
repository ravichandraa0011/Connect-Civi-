import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import {
  FormInput,
  FormSelect,
  FormTextarea,
  LoadingState,
  PrimaryButton,
  ProjectKindLabel,
  SecondaryButton,
  UserAvatar,
  VerifiedBadge,
} from '../components/UiPrimitives.tsx';
import { SPECIALTIES, SPECIALTY_LABELS, type ProjectKind } from '../lib/domain.ts';
import { ALL_STRUCTURE_IDS, STRUCTURE_SPECS } from '../lib/studio3d.ts';

function AvatarUploadCard() {
  const { user, apiFetch, refreshUser } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!user) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMsg(null);
    setErr(null);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const res = await apiFetch('/api/account/avatar', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setErr(data.error || 'Unable to update profile picture.');
        return;
      }
      await refreshUser();
      setMsg(data.message || 'Profile picture updated.');
    } catch {
      setErr('Unable to upload photo right now.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="surface-card flex flex-wrap items-center justify-between gap-4 p-6 md:p-7">
      <div className="flex items-center gap-4">
        <UserAvatar
          fullName={user.fullName}
          avatarUrl={user.avatarUrl}
          size="lg"
        />
        <div>
          <div className="text-[16px] font-semibold text-text">Profile picture</div>
          <p className="mt-0.5 text-[13px] text-text-2">
            Shown on your directory profile, building posts, and client reviews.
          </p>
          {msg && <p className="mt-1.5 text-[13px] text-success">{msg}</p>}
          {err && <p className="mt-1.5 text-[13px] text-danger">{err}</p>}
        </div>
      </div>

      <label className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-bg px-4 text-[13px] font-semibold text-text hover:border-[#94A3B8] cursor-pointer transition-colors">
        <span>{uploading ? 'Uploading' : 'Upload new photo'}</span>
        <input
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="sr-only"
          disabled={uploading}
        />
      </label>
    </div>
  );
}

export function ClientAccountPage() {
  const { user, apiFetch, refreshUser, logout } = useAuth();
  const { navigate } = useRouter();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      const res = await apiFetch('/api/account/client', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, phone }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to update account.');
        return;
      }
      await refreshUser();
      setMessage('Account saved.');
    } catch {
      setError('Unable to save changes right now.');
    }
  };

  const handleDelete = async () => {
    setError(null);
    try {
      const res = await apiFetch('/api/account/client', { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Unable to delete account.');
        return;
      }
      await logout();
      navigate('/', true);
    } catch {
      setError('Unable to delete account right now.');
    }
  };

  return (
    <div className="mx-auto max-w-[680px] space-y-8 md:space-y-10">
      <div>
        <div className="section-kicker">Account Settings</div>
        <h1 className="heading-page mt-1.5 text-text">Client account</h1>
      </div>

      <AvatarUploadCard />

      <form
        onSubmit={handleSave}
        className="surface-card space-y-5 p-6 md:p-8"
      >
        {message && <p className="text-[14px] text-success">{message}</p>}
        {error && <p className="text-[14px] text-danger">{error}</p>}

        <div>
          <label htmlFor="c-email" className="mb-1.5 block text-[13px] font-semibold text-text">
            Email
          </label>
          <FormInput id="c-email" value={user?.email || ''} disabled />
        </div>

        <div>
          <label htmlFor="c-name" className="mb-1.5 block text-[13px] font-semibold text-text">
            Full name
          </label>
          <FormInput
            id="c-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="c-phone" className="mb-1.5 block text-[13px] font-semibold text-text">
            Phone (optional)
          </label>
          <FormInput
            id="c-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>

        <PrimaryButton type="submit">Save changes</PrimaryButton>
      </form>

      <div className="surface-card p-6 md:p-8 space-y-4">
        <h2 className="font-display text-[20px] font-semibold text-text">Delete account</h2>
        <p className="text-[14px] leading-relaxed text-text-2">
          Deleting your account disables sign-in and removes your active profile.
        </p>
        {!confirmDelete ? (
          <SecondaryButton onClick={() => setConfirmDelete(true)} className="text-danger">
            Delete account
          </SecondaryButton>
        ) : (
          <div className="flex flex-wrap gap-3">
            <SecondaryButton onClick={handleDelete} className="text-danger">
              Confirm deletion
            </SecondaryButton>
            <SecondaryButton onClick={() => setConfirmDelete(false)}>Cancel</SecondaryButton>
          </div>
        )}
      </div>
    </div>
  );
}

function EngineerAccountNav({ active }: { active: 'profile' | 'verification' | 'projects' }) {
  const linkCls = (isActive: boolean) =>
    `min-h-[44px] inline-flex items-center rounded-[4px] border px-4 text-[14px] font-medium transition-colors ${
      isActive
        ? 'border-accent bg-accent text-surface'
        : 'border-border bg-surface text-text hover:bg-bg'
    }`;

  return (
    <div className="flex flex-wrap gap-2.5 border-b border-border pb-4">
      <AppLink href="/account/engineer/profile" className={linkCls(active === 'profile')}>
        Profile
      </AppLink>
      <AppLink href="/account/engineer/verification" className={linkCls(active === 'verification')}>
        License verification
      </AppLink>
      <AppLink href="/account/engineer/projects" className={linkCls(active === 'projects')}>
        Buildings & Home Designs
      </AppLink>
    </div>
  );
}

export function EngineerProfileEditPage() {
  const { apiFetch, refreshUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [cities, setCities] = useState<Array<{ id: string; name: string; regionName: string }>>([]);
  const [fullName, setFullName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [yearsExperience, setYearsExperience] = useState('0');
  const [specialties, setSpecialties] = useState<string[]>(['RESIDENTIAL']);
  const [primaryCityId, setPrimaryCityId] = useState('');
  const [serviceCityIds, setServiceCityIds] = useState<string[]>([]);
  const [slug, setSlug] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch('/api/account/engineer/profile')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load engineer profile.');
        return res.json();
      })
      .then((data) => {
        setCities(data.cities || []);
        setFullName(data.fullName || '');
        if (data.profile) {
          setHeadline(data.profile.headline || '');
          setBio(data.profile.bio || '');
          setYearsExperience(String(data.profile.yearsExperience ?? 0));
          setSpecialties(data.profile.specialties || ['RESIDENTIAL']);
          setPrimaryCityId(data.profile.primaryCityId || '');
          setServiceCityIds(data.profile.serviceCityIds || []);
          setSlug(data.profile.slug || null);
        } else if (data.cities?.[0]) {
          setPrimaryCityId(data.cities[0].id);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load engineer profile.');
      })
      .finally(() => setLoading(false));
  }, [apiFetch]);

  const toggleSpecialty = (sp: string) => {
    setSpecialties((prev) =>
      prev.includes(sp) ? prev.filter((item) => item !== sp) : [...prev, sp]
    );
  };

  const toggleServiceCity = (cid: string) => {
    setServiceCityIds((prev) =>
      prev.includes(cid) ? prev.filter((item) => item !== cid) : [...prev, cid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (specialties.length === 0) {
      setError('Select at least one civil engineering specialty.');
      return;
    }
    try {
      const res = await apiFetch('/api/account/engineer/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          headline,
          bio,
          yearsExperience: Number(yearsExperience),
          specialties,
          primaryCityId,
          serviceCityIds,
        }),
      });
      const data = (await res.json()) as { message?: string; slug?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to save profile.');
        return;
      }
      setSlug(data.slug || slug);
      await refreshUser();
      setMessage(data.message || 'Profile saved.');
    } catch {
      setError('Network error while saving profile.');
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-8 md:space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="section-kicker">Practitioner Console</div>
          <h1 className="heading-page mt-1.5 text-text">Engineer profile</h1>
        </div>
        {slug && (
          <AppLink
            href={`/engineers/${slug}`}
            className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-surface px-4 text-[14px] font-semibold text-accent hover:border-accent"
          >
            View public profile
          </AppLink>
        )}
      </div>

      <EngineerAccountNav active="profile" />

      <div className="max-w-[740px] space-y-6 md:space-y-8">
        <AvatarUploadCard />

        <form
          onSubmit={handleSubmit}
          className="surface-card space-y-5 p-6 md:p-8"
        >
          {message && <p className="text-[14px] text-success">{message}</p>}
          {error && <p className="text-[14px] text-danger">{error}</p>}

          <div>
            <label htmlFor="ep-name" className="mb-1.5 block text-[13px] font-semibold text-text">
              Full name
            </label>
            <FormInput
              id="ep-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="ep-headline" className="mb-1.5 block text-[13px] font-semibold text-text">
              Headline (max 120 characters)
            </label>
            <FormInput
              id="ep-headline"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              maxLength={120}
              required
            />
          </div>

          <div>
            <label htmlFor="ep-bio" className="mb-1.5 block text-[13px] font-semibold text-text">
              Bio (optional, max 1000 characters)
            </label>
            <FormTextarea
              id="ep-bio"
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={1000}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="ep-years" className="mb-1.5 block text-[13px] font-semibold text-text">
                Years of experience
              </label>
              <FormInput
                id="ep-years"
                type="number"
                min={0}
                max={70}
                value={yearsExperience}
                onChange={(e) => setYearsExperience(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="ep-city" className="mb-1.5 block text-[13px] font-semibold text-text">
                Primary city
              </label>
              <FormSelect
                id="ep-city"
                value={primaryCityId}
                onChange={(e) => setPrimaryCityId(e.target.value)}
                required
              >
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.regionName})
                  </option>
                ))}
              </FormSelect>
            </div>
          </div>

          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold text-text">Specialties</legend>
            <div className="flex flex-wrap gap-3">
              {SPECIALTIES.map((sp) => (
                <label key={sp} className="inline-flex min-h-[44px] items-center gap-2 rounded-[4px] border border-border bg-bg px-3 text-[14px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={specialties.includes(sp)}
                    onChange={() => toggleSpecialty(sp)}
                  />
                  {SPECIALTY_LABELS[sp]}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold text-text">Additional service cities</legend>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
              {cities
                .filter((c) => c.id !== primaryCityId)
                .map((c) => (
                  <label key={c.id} className="inline-flex min-h-[40px] items-center gap-2 text-[14px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={serviceCityIds.includes(c.id)}
                      onChange={() => toggleServiceCity(c.id)}
                    />
                    {c.name}
                  </label>
                ))}
            </div>
          </fieldset>

          <PrimaryButton type="submit">Save profile</PrimaryButton>
        </form>
      </div>
    </div>
  );
}

export function EngineerVerificationPage() {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [regions, setRegions] = useState<Array<{ id: string; name: string }>>([]);
  const [status, setStatus] = useState('NOT_SUBMITTED');
  const [rejectReason, setRejectReason] = useState<string | null>(null);
  const [licenseNumber, setLicenseNumber] = useState('');
  const [licenseAuthority, setLicenseAuthority] = useState('');
  const [licenseRegionId, setLicenseRegionId] = useState('');
  const [licenseExpiresAt, setLicenseExpiresAt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = () => {
    setLoading(true);
    setError(null);
    apiFetch('/api/account/engineer/verification')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load verification details.');
        return res.json();
      })
      .then((data) => {
        setRegions(data.regions || []);
        if (data.profile) {
          setStatus(data.profile.verificationStatus || 'NOT_SUBMITTED');
          setRejectReason(data.profile.verificationRejectReason || null);
          setLicenseNumber(data.profile.licenseNumber || '');
          setLicenseAuthority(data.profile.licenseAuthority || '');
          setLicenseRegionId(data.profile.licenseRegionId || data.regions?.[0]?.id || '');
          if (data.profile.licenseExpiresAt) {
            setLicenseExpiresAt(String(data.profile.licenseExpiresAt).slice(0, 10));
          }
        } else if (data.regions?.[0]) {
          setLicenseRegionId(data.regions[0].id);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load verification details.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Select a PDF, JPG, or PNG license file.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('licenseNumber', licenseNumber);
      formData.append('licenseAuthority', licenseAuthority);
      formData.append('licenseRegionId', licenseRegionId);
      formData.append('licenseExpiresAt', licenseExpiresAt);
      formData.append('licenseFile', file);

      const res = await apiFetch('/api/account/engineer/verification', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to submit license.');
        return;
      }
      setMessage(data.message || 'License submitted for review.');
      loadData();
    } catch {
      setError('Network error while uploading license.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-8 md:space-y-10">
      <div>
        <div className="section-kicker">Practitioner Console</div>
        <h1 className="heading-page mt-1.5 text-text">License verification</h1>
      </div>
      <EngineerAccountNav active="verification" />

      <div className="surface-card max-w-[680px] p-6 md:p-7">
        <div className="section-kicker">Current Status</div>
        <div className="mt-2 flex items-center gap-3 text-[16px] font-semibold">
          {status === 'VERIFIED' ? <VerifiedBadge /> : <span>{status}</span>}
        </div>
        {rejectReason && (
          <p className="mt-2 text-[14px] text-danger">Rejection reason: {rejectReason}</p>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="surface-card max-w-[680px] space-y-5 p-6 md:p-8"
      >
        {message && <p className="text-[14px] text-success">{message}</p>}
        {error && <p className="text-[14px] text-danger">{error}</p>}

        <div>
          <label htmlFor="lic-num" className="mb-1.5 block text-[13px] font-semibold text-text">
            License number (4 to 20 characters: letters, digits, dashes)
          </label>
          <FormInput
            id="lic-num"
            value={licenseNumber}
            onChange={(e) => setLicenseNumber(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="lic-auth" className="mb-1.5 block text-[13px] font-semibold text-text">
            Issuing authority
          </label>
          <FormInput
            id="lic-auth"
            value={licenseAuthority}
            onChange={(e) => setLicenseAuthority(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="lic-reg" className="mb-1.5 block text-[13px] font-semibold text-text">
              Licensed region
            </label>
            <FormSelect
              id="lic-reg"
              value={licenseRegionId}
              onChange={(e) => setLicenseRegionId(e.target.value)}
              required
            >
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </FormSelect>
          </div>
          <div>
            <label htmlFor="lic-exp" className="mb-1.5 block text-[13px] font-semibold text-text">
              Expiration date
            </label>
            <FormInput
              id="lic-exp"
              type="date"
              value={licenseExpiresAt}
              onChange={(e) => setLicenseExpiresAt(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="lic-file" className="mb-1.5 block text-[13px] font-semibold text-text">
            License document (PDF, JPG, or PNG, max 10 MB)
          </label>
          <input
            id="lic-file"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-[14px] text-text"
            required
          />
        </div>

        <PrimaryButton type="submit" disabled={submitting}>
          {submitting ? 'Submitting' : 'Submit license'}
        </PrimaryButton>
      </form>
    </div>
  );
}

export function EngineerProjectsPage() {
  const { apiFetch } = useAuth();
  const { navigate } = useRouter();
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<
    Array<{
      id: string;
      kind: ProjectKind;
      title: string;
      year: number;
      cityName: string;
      model3dType: string | null;
      approvalStatus: string;
      rejectReason: string | null;
      photos: Array<{ storageKey: string }>;
    }>
  >([]);
  const [isPublished, setIsPublished] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = () => {
    setLoading(true);
    setError(null);
    apiFetch('/api/account/engineer/projects')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load portfolio items.');
        return res.json();
      })
      .then((data) => {
        setProjects(data.projects || []);
        setIsPublished(Boolean(data.isPublished));
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load portfolio items.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProjects();
  }, []);

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      const res = await apiFetch(`/api/account/engineer/projects/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Unable to delete project post.');
        return;
      }
      loadProjects();
    } catch {
      setError('Network error while deleting project post.');
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-8 md:space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="section-kicker">Practitioner Console</div>
          <h1 className="heading-page mt-1.5 text-text">
            Buildings &amp; Home Designs
          </h1>
        </div>
        <PrimaryButton onClick={() => navigate('/account/engineer/projects/new')}>
          Add project or home design
        </PrimaryButton>
      </div>

      <EngineerAccountNav active="projects" />

      {error && (
        <p role="alert" className="text-[14px] text-danger">
          {error}
        </p>
      )}

      <p className="text-[15px] text-text-2">
        Public directory status:{' '}
        <strong className="text-text">
          {isPublished
            ? 'Published globally'
            : 'Not published yet (requires verified license plus 1 built project or 5 home design photos/concepts)'}
        </strong>
        .
      </p>

      {projects.length === 0 ? (
        <div className="surface-card p-6 md:p-8 text-[15px] text-text-2">
          You have not uploaded any buildings or home design concepts yet.
        </div>
      ) : (
        <div className="space-y-4">
          {projects.map((p) => (
            <div
              key={p.id}
              className="surface-card flex flex-col justify-between gap-4 p-6 md:p-7 md:flex-row md:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ProjectKindLabel kind={p.kind} />
                  <span className="text-[13px] font-medium text-text-2">{p.approvalStatus}</span>
                  <span className="font-mono-tabular text-[13px] text-text-2">
                    {p.year} · {p.cityName}
                  </span>
                  {p.model3dType && (
                    <span className="font-mono-tabular text-[12px] font-semibold text-accent">
                      · 3D: {p.model3dType}
                    </span>
                  )}
                </div>
                <div className="font-display text-[19px] font-semibold text-text">{p.title}</div>
                {p.rejectReason && (
                  <p className="text-[13px] text-danger">Rejection reason: {p.rejectReason}</p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <AppLink
                  href={`/account/engineer/projects/${p.id}/edit`}
                  className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-bg px-4 text-[14px] font-semibold text-accent hover:border-accent"
                >
                  Edit
                </AppLink>
                <SecondaryButton onClick={() => handleDelete(p.id)}>Delete</SecondaryButton>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function EngineerProjectFormPage({ projectId }: { projectId?: string }) {
  const { apiFetch } = useAuth();
  const { navigate } = useRouter();
  const [loading, setLoading] = useState(true);
  const [cities, setCities] = useState<Array<{ id: string; name: string }>>([]);

  const [kind, setKind] = useState<ProjectKind>('BUILT');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectType, setProjectType] = useState('RESIDENTIAL');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [cityId, setCityId] = useState('');
  const [model3dType, setModel3dType] = useState('');
  const [photos, setPhotos] = useState<FileList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch('/api/account/engineer/projects')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load project editor.');
        return res.json();
      })
      .then((data) => {
        const avail = data.availableCities || [];
        setCities(avail);
        if (projectId) {
          const found = (data.projects || []).find((p: { id: string }) => p.id === projectId);
          if (found) {
            setKind(found.kind);
            setTitle(found.title);
            setDescription(found.description);
            setProjectType(found.projectType);
            setYear(String(found.year));
            setCityId(found.cityId);
            setModel3dType(found.model3dType || '');
          }
        } else if (avail[0]) {
          setCityId(avail[0].id);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load project editor.');
      })
      .finally(() => setLoading(false));
  }, [projectId, apiFetch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (projectId) {
        const res = await apiFetch(`/api/account/engineer/projects/${projectId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind,
            title,
            description,
            projectType,
            year: Number(year),
            cityId,
            model3dType: model3dType || null,
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setError(data.error || 'Unable to update project.');
          return;
        }
        navigate('/account/engineer/projects', true);
      } else {
        if (!photos || photos.length === 0) {
          setError('Select between 1 and 20 photos (longest side at least 800 px).');
          return;
        }
        const formData = new FormData();
        formData.append('kind', kind);
        formData.append('title', title);
        formData.append('description', description);
        formData.append('projectType', projectType);
        formData.append('year', year);
        formData.append('cityId', cityId);
        if (model3dType) formData.append('model3dType', model3dType);
        Array.from(photos).forEach((file) => formData.append('photos', file));

        const res = await apiFetch('/api/account/engineer/projects', {
          method: 'POST',
          body: formData,
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setError(data.error || 'Unable to upload project.');
          return;
        }
        navigate('/account/engineer/projects', true);
      }
    } catch {
      setError('Network error while saving project post.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="mx-auto max-w-[700px] space-y-6 md:space-y-8">
      <div>
        <AppLink
          href="/account/engineer/projects"
          className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-accent hover:text-accent-hover"
        >
          Back to projects
        </AppLink>
        <h1 className="heading-page mt-1 text-text">
          {projectId ? 'Edit project post' : 'Add building or home design'}
        </h1>
      </div>

      <form
        onSubmit={handleSubmit}
        className="surface-card space-y-5 p-6 md:p-8"
      >
        {error && <p className="text-[14px] text-danger">{error}</p>}

        {kind === 'SAMPLE_PLAN' && (
          <p className="rounded-[4px] border border-accent/30 bg-accent-tint px-4 py-3 text-[13px] leading-relaxed text-text">
            New engineers without built buildings can upload at least 5 residential home design photos across this gallery to publish in the directory.
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="proj-kind" className="mb-1.5 block text-[13px] font-semibold text-text">
              Post category
            </label>
            <FormSelect
              id="proj-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as ProjectKind)}
            >
              <option value="BUILT">Built structure</option>
              <option value="SAMPLE_PLAN">Home design / sample plan</option>
            </FormSelect>
          </div>
          <div>
            <label htmlFor="proj-type" className="mb-1.5 block text-[13px] font-semibold text-text">
              Specialty
            </label>
            <FormSelect
              id="proj-type"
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
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="proj-title" className="mb-1.5 block text-[13px] font-semibold text-text">
              Title (3 to 120 characters)
            </label>
            <FormInput
              id="proj-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              minLength={3}
              maxLength={120}
              required
            />
          </div>
          <div>
            <label htmlFor="proj-3d" className="mb-1.5 block text-[13px] font-semibold text-text">
              Interactive 3D structural model (optional)
            </label>
            <FormSelect
              id="proj-3d"
              value={model3dType}
              onChange={(e) => setModel3dType(e.target.value)}
            >
              <option value="">None</option>
              {ALL_STRUCTURE_IDS.map((id) => (
                <option key={id} value={id}>
                  {STRUCTURE_SPECS[id].name}
                </option>
              ))}
            </FormSelect>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="proj-year" className="mb-1.5 block text-[13px] font-semibold text-text">
              Year
            </label>
            <FormInput
              id="proj-year"
              type="number"
              min={1950}
              max={new Date().getFullYear()}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="proj-city" className="mb-1.5 block text-[13px] font-semibold text-text">
              City
            </label>
            <FormSelect
              id="proj-city"
              value={cityId}
              onChange={(e) => setCityId(e.target.value)}
              required
            >
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </FormSelect>
          </div>
        </div>

        <div>
          <label htmlFor="proj-desc" className="mb-1.5 block text-[13px] font-semibold text-text">
            Engineering description (20 to 600 characters)
          </label>
          <FormTextarea
            id="proj-desc"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            minLength={20}
            maxLength={600}
            required
          />
        </div>

        {!projectId && (
          <div>
            <label htmlFor="proj-photos" className="mb-1.5 block text-[13px] font-semibold text-text">
              Photos (1 to 20 JPG, PNG, or WEBP files; at least 5 photos recommended for new engineers)
            </label>
            <input
              id="proj-photos"
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={(e) => setPhotos(e.target.files)}
              className="block w-full text-[14px] text-text"
              required
            />
          </div>
        )}

        <PrimaryButton type="submit" disabled={submitting}>
          {submitting ? 'Saving' : projectId ? 'Save changes' : 'Upload post'}
        </PrimaryButton>
      </form>
    </div>
  );
}
