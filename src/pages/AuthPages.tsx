import React, { useEffect, useState } from 'react';
import { useAuth, type AuthUser } from '../context/AuthContext.tsx';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import {
  AvatarPresetPicker,
  FormInput,
  FormSelect,
  LoadingState,
  PRESET_AVATARS,
  PrimaryButton,
  SecondaryButton,
} from '../components/UiPrimitives.tsx';

export function LoginPage() {
  const { setSession, signInWithGoogle } = useAuth();
  const { searchParams, navigate } = useRouter();
  const nextUrl = searchParams.get('next') || '/account';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{
    adminClaimed: boolean;
    requiresEnvPasscode: boolean;
  } | null>(null);

  useEffect(() => {
    fetch('/api/auth/admin-bootstrap-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setAdminStatus(data);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Email or password is incorrect.');
        return;
      }
      setSession(data.token, data.user);
      navigate(nextUrl.startsWith('/') ? nextUrl : '/account', true);
    } catch {
      setError('Unable to reach the sign-in service. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      navigate(nextUrl.startsWith('/') ? nextUrl : '/account', true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[460px] space-y-6 py-4 md:py-8">
      <div>
        <div className="section-kicker">Directory Access</div>
        <h1 className="heading-page mt-1.5 text-text">Sign in</h1>
      </div>

      <form
        onSubmit={handleSubmit}
        className="surface-card space-y-5 p-6 md:p-8"
      >
        {error && (
          <p role="alert" className="text-[14px] text-danger">
            {error}
          </p>
        )}

        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-[13px] font-semibold text-text">
            Email
          </label>
          <FormInput
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="login-password" className="mb-1.5 block text-[13px] font-semibold text-text">
            Password
          </label>
          <FormInput
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>

        <div className="flex flex-col gap-3 pt-1">
          <PrimaryButton type="submit" disabled={submitting} className="w-full">
            {submitting ? 'Signing in' : 'Sign in'}
          </PrimaryButton>

          <button
            type="button"
            onClick={async () => {
              setError(null);
              setSubmitting(true);
              try {
                const res = await fetch('/api/auth/demo-client-login', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ clientId: 'demo-client-1' }),
                });
                const data = await res.json();
                if (!res.ok || !data.token || !data.user) {
                  setError(data.error || 'Unable to sign in as demo client.');
                  return;
                }
                setSession(data.token, data.user);
                navigate(nextUrl.startsWith('/') ? nextUrl : '/account', true);
              } catch {
                setError('Network error while signing in.');
              } finally {
                setSubmitting(false);
              }
            }}
            disabled={submitting}
            className="min-h-[44px] w-full rounded-[4px] border border-accent/40 bg-accent/10 px-4 text-[14px] font-semibold text-accent hover:bg-accent/20 cursor-pointer transition-colors"
          >
            Quick Sign in as Demo Client (Claire Morgan)
          </button>

          <SecondaryButton onClick={handleGoogle} disabled={submitting} className="w-full">
            Continue with Google
          </SecondaryButton>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider pt-4 text-[13px]">
          <AppLink href="/reset-password" className="inline-flex min-h-[44px] items-center font-medium text-accent hover:text-accent-hover">
            Reset password
          </AppLink>
          <AppLink href="/signup" className="inline-flex min-h-[44px] items-center font-medium text-accent hover:text-accent-hover">
            Create an account
          </AppLink>
        </div>
      </form>

      {adminStatus && !adminStatus.adminClaimed && (
        <div className="surface-card p-5 text-[13px] text-text-2">
          First-time setup:{' '}
          <AppLink href="/admin/setup" className="font-semibold text-accent hover:text-accent-hover">
            Claim administrator account
          </AppLink>
        </div>
      )}
    </div>
  );
}

export function SignupPage() {
  const { setSession } = useAuth();
  const { navigate } = useRouter();

  const [role, setRole] = useState<'CLIENT' | 'ENGINEER'>('CLIENT');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string>(PRESET_AVATARS[4].url);
  const [primaryCityId, setPrimaryCityId] = useState('');
  const [cities, setCities] = useState<Array<{ id: string; name: string }>>([]);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch('/api/locations')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.cities) {
          setCities(data.cities);
          if (data.cities[0]) {
            setPrimaryCityId(data.cities[0].id);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role,
          fullName,
          email,
          password,
          avatarUrl,
          primaryCityId: role === 'ENGINEER' ? primaryCityId || undefined : undefined,
          termsAccepted,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Unable to create account.');
        return;
      }
      setSession(data.token, data.user);
      navigate(role === 'ENGINEER' ? '/account/engineer/profile' : '/account', true);
    } catch {
      setError('Unable to create account right now. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[560px] space-y-6 py-4 md:py-8">
      <div className="space-y-1.5">
        <div className="section-kicker">Registry Enrollment</div>
        <h1 className="heading-page text-text">Create an account</h1>
        <p className="text-[15px] leading-relaxed text-text-2">
          Clients can browse and send hire requests worldwide. Civil engineers can publish a verified profile anywhere in the world.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="surface-card space-y-5 p-6 md:p-8"
      >
        {error && (
          <p role="alert" className="text-[14px] text-danger">
            {error}
          </p>
        )}

        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold text-text">Account type</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-h-[44px] items-center gap-2.5 rounded-[4px] border border-border bg-bg px-3.5 py-2.5 text-[14px] font-medium cursor-pointer hover:border-accent/50">
              <input
                type="radio"
                name="role"
                value="CLIENT"
                checked={role === 'CLIENT'}
                onChange={() => {
                  setRole('CLIENT');
                  setAvatarUrl(PRESET_AVATARS[4].url);
                }}
              />
              Client (Customer)
            </label>
            <label className="flex min-h-[44px] items-center gap-2.5 rounded-[4px] border border-border bg-bg px-3.5 py-2.5 text-[14px] font-medium cursor-pointer hover:border-accent/50">
              <input
                type="radio"
                name="role"
                value="ENGINEER"
                checked={role === 'ENGINEER'}
                onChange={() => {
                  setRole('ENGINEER');
                  setAvatarUrl(PRESET_AVATARS[0].url);
                }}
              />
              Civil engineer
            </label>
          </div>
        </fieldset>

        <div>
          <span className="mb-2 block text-[13px] font-semibold text-text">
            Profile picture (you can also upload a custom photo in Account settings)
          </span>
          <AvatarPresetPicker value={avatarUrl} onChange={setAvatarUrl} />
        </div>

        <div>
          <label htmlFor="signup-name" className="mb-1.5 block text-[13px] font-semibold text-text">
            Full name
          </label>
          <FormInput
            id="signup-name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="signup-email" className="mb-1.5 block text-[13px] font-semibold text-text">
            Email
          </label>
          <FormInput
            id="signup-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        {role === 'ENGINEER' && cities.length > 0 && (
          <div>
            <label htmlFor="signup-city" className="mb-1.5 block text-[13px] font-semibold text-text">
              Primary city (global directory location)
            </label>
            <FormSelect
              id="signup-city"
              value={primaryCityId}
              onChange={(e) => setPrimaryCityId(e.target.value)}
            >
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </FormSelect>
            <p className="mt-2 text-[12px] leading-relaxed text-text-2">
              After creating your account, submit your engineering license and at least 1 built project (or 5 home design concepts if new) to appear in public search and maps.
            </p>
          </div>
        )}

        <div>
          <label htmlFor="signup-password" className="mb-1.5 block text-[13px] font-semibold text-text">
            Password (at least 10 characters, without your email)
          </label>
          <FormInput
            id="signup-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={10}
            required
          />
        </div>

        <label className="flex items-start gap-2.5 text-[13px] text-text leading-relaxed">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="mt-1"
            required
          />
          <span>
            I agree to the{' '}
            <AppLink href="/terms" className="font-medium text-accent underline">
              terms
            </AppLink>{' '}
            and{' '}
            <AppLink href="/privacy" className="font-medium text-accent underline">
              privacy policy
            </AppLink>
            .
          </span>
        </label>

        <PrimaryButton type="submit" disabled={submitting} className="w-full">
          {submitting ? 'Creating account' : 'Create account'}
        </PrimaryButton>
      </form>
    </div>
  );
}

export function ResetPasswordRequestPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/auth/reset-password/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to send reset link.');
        return;
      }
      setMessage(
        data.message || 'If an account exists for this email, a reset link has been sent.'
      );
    } catch {
      setError('Unable to reach the reset service right now. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[460px] space-y-6 py-4 md:py-8">
      <div>
        <div className="section-kicker">Account Recovery</div>
        <h1 className="heading-page mt-1.5 text-text">Reset password</h1>
      </div>
      <form
        onSubmit={handleSubmit}
        className="surface-card space-y-5 p-6 md:p-8"
      >
        {error && (
          <p role="alert" className="text-[14px] text-danger">
            {error}
          </p>
        )}
        {message && <p className="text-[15px] text-text">{message}</p>}
        <div>
          <label htmlFor="reset-email" className="mb-1.5 block text-[13px] font-semibold text-text">
            Account email
          </label>
          <FormInput
            id="reset-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <PrimaryButton type="submit" disabled={submitting} className="w-full">
          {submitting ? 'Sending' : 'Send reset link'}
        </PrimaryButton>
      </form>
    </div>
  );
}

export function ResetPasswordConfirmPage({ token }: { token: string }) {
  const { navigate } = useRouter();
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/reset-password/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to reset password.');
        return;
      }
      setMessage(data.message || 'Password updated.');
      setTimeout(() => navigate('/login'), 1200);
    } catch {
      setError('Unable to reach the reset service right now. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[460px] space-y-6 py-4 md:py-8">
      <div>
        <div className="section-kicker">Account Recovery</div>
        <h1 className="heading-page mt-1.5 text-text">Set new password</h1>
      </div>
      <form
        onSubmit={handleSubmit}
        className="surface-card space-y-5 p-6 md:p-8"
      >
        {error && (
          <p role="alert" className="text-[15px] text-danger">
            {error}
          </p>
        )}
        {message && <p className="text-[15px] text-success">{message}</p>}
        <div>
          <label htmlFor="new-password" className="mb-1.5 block text-[13px] font-semibold text-text">
            New password
          </label>
          <FormInput
            id="new-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={10}
            required
          />
        </div>
        <PrimaryButton type="submit" disabled={submitting} className="w-full">
          {submitting ? 'Updating' : 'Update password'}
        </PrimaryButton>
      </form>
    </div>
  );
}

export function VerifyEmailPage() {
  const { searchParams } = useRouter();
  const { refreshUser } = useAuth();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Verification link is missing.');
      return;
    }
    fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = (await res.json()) as { message?: string; error?: string };
        if (!res.ok) throw new Error(data.error || 'Verification failed.');
        setStatus('done');
        setMessage(data.message || 'Email verified.');
        await refreshUser();
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Verification failed.');
      });
  }, [token]);

  return (
    <div className="mx-auto max-w-[480px] space-y-5 py-4 md:py-8">
      <div>
        <div className="section-kicker">Account Security</div>
        <h1 className="heading-page mt-1.5 text-text">Email verification</h1>
      </div>
      {status === 'loading' ? (
        <LoadingState label="Verifying link" />
      ) : (
        <div className="surface-card p-6 md:p-8 space-y-4">
          <p className={status === 'done' ? 'text-success' : 'text-danger'}>{message}</p>
          <AppLink
            href="/account"
            className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-bg px-4 text-[14px] font-semibold text-accent hover:border-accent"
          >
            Continue to account
          </AppLink>
        </div>
      )}
    </div>
  );
}

export function AdminSetupPage() {
  const { setSession } = useAuth();
  const { navigate } = useRouter();
  const [status, setStatus] = useState<{
    adminClaimed: boolean;
    requiresEnvPasscode: boolean;
  } | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch('/api/auth/admin-bootstrap-status')
      .then((res) => res.json())
      .then((d) => setStatus(d))
      .catch(() => {});
  }, []);

  if (!status) return <LoadingState />;
  if (status.adminClaimed) {
    return (
      <div className="surface-card mx-auto max-w-[460px] space-y-4 p-7 md:p-8">
        <div className="section-kicker">Administrator Setup</div>
        <h1 className="heading-section text-text">Administrator setup locked</h1>
        <p className="text-[15px] leading-relaxed text-text-2">
          An administrator account is already active. Sign in through the regular login form.
        </p>
        <AppLink
          href="/login"
          className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-bg px-4 text-[14px] font-semibold text-accent hover:border-accent"
        >
          Go to sign in
        </AppLink>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/admin-bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password, passcode }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Unable to claim administrator account.');
        return;
      }
      setSession(data.token, data.user);
      navigate('/admin/verifications', true);
    } catch {
      setError('Unable to reach the setup service. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[460px] space-y-6 py-4 md:py-8">
      <div>
        <div className="section-kicker">First-Time Registry Setup</div>
        <h1 className="heading-page mt-1.5 text-text">
          Claim administrator account
        </h1>
      </div>
      <form
        onSubmit={handleSubmit}
        className="surface-card space-y-5 p-6 md:p-8"
      >
        {error && (
          <p role="alert" className="text-[15px] text-danger">
            {error}
          </p>
        )}
        <div>
          <label htmlFor="admin-name" className="mb-1.5 block text-[13px] font-semibold text-text">
            Full name
          </label>
          <FormInput
            id="admin-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="admin-email" className="mb-1.5 block text-[13px] font-semibold text-text">
            Email
          </label>
          <FormInput
            id="admin-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="admin-password" className="mb-1.5 block text-[13px] font-semibold text-text">
            Password (at least 10 characters)
          </label>
          <FormInput
            id="admin-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={10}
            required
          />
        </div>
        {status.requiresEnvPasscode && (
          <div>
            <label htmlFor="admin-passcode" className="mb-1.5 block text-[13px] font-semibold text-text">
              Bootstrap passcode
            </label>
            <FormInput
              id="admin-passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              required
            />
          </div>
        )}
        <PrimaryButton type="submit" disabled={submitting} className="w-full">
          {submitting ? 'Claiming' : 'Claim administrator account'}
        </PrimaryButton>
      </form>
    </div>
  );
}

export function LegalPage({ title }: { title: string }) {
  const isPrivacy = title.toLowerCase().includes('privacy');
  return (
    <article className="surface-card mx-auto max-w-[780px] space-y-8 p-7 md:p-10">
      <header className="space-y-2 border-b border-divider pb-5">
        <div className="section-kicker">Registry Policy</div>
        <h1 className="heading-page text-text">
          {title}
        </h1>
        <p className="text-[14px] text-text-2">
          Connect Civi · Practitioner &amp; Client Registry Governance
        </p>
      </header>

      {isPrivacy ? (
        <div className="space-y-6 text-[15px] leading-relaxed text-text">
          <section className="space-y-2">
            <h2 className="font-display text-[19px] font-semibold text-text">1. Information collected</h2>
            <p className="text-text-2">
              We store account identity records (name, verified email address, optional phone), practitioner credential filings (license number, issuing authority, license document uploads, city coordinates), project portfolio media, and hire-request correspondence.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-[19px] font-semibold text-text">2. License &amp; contact privacy</h2>
            <p className="text-text-2">
              Uploaded licensing documents are accessible solely to directory administrators for credential verification and audit review. Client property addresses and direct phone/email contact details remain hidden until the selected practitioner formally accepts a hire request.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-[19px] font-semibold text-text">3. Public directory &amp; account deletion</h2>
            <p className="text-text-2">
              Published engineer profiles display city-level coordinates, verified credentials, built or residential portfolios, and client reviews. Clients and practitioners may deactivate or delete their accounts at any time from Account Settings.
            </p>
          </section>
        </div>
      ) : (
        <div className="space-y-6 text-[15px] leading-relaxed text-text">
          <section className="space-y-2">
            <h2 className="font-display text-[19px] font-semibold text-text">1. Credential verification</h2>
            <p className="text-text-2">
              Practitioners listed as Verified must hold an active civil or structural engineering license issued by a recognized statutory board or engineering council. Submission of altered or falsified documents results in permanent account suspension.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-[19px] font-semibold text-text">2. Portfolio &amp; 3D structural submissions</h2>
            <p className="text-text-2">
              Engineers may publish completed built projects or, for newly licensed practitioners, a minimum of five residential home design concepts. Interactive 3D structural assemblies and AI concept tools are provided for architectural inspection and do not replace stamped construction drawings.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-[19px] font-semibold text-text">3. Engagements &amp; client reviews</h2>
            <p className="text-text-2">
              All hire requests, scope agreements, and fee arrangements occur directly between clients and licensed engineers. Verified client reviews may only be submitted after both parties confirm completion of an active hire request.
            </p>
          </section>
        </div>
      )}
    </article>
  );
}
