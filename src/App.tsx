import React, { Suspense, lazy } from 'react';
import { MotionConfig } from 'motion/react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AppLink, RouterProvider, useRouter } from './context/RouterContext.tsx';
import { Layout } from './components/Layout.tsx';
import { LoadingState } from './components/UiPrimitives.tsx';
import { HomePage } from './pages/HomePage.tsx';

const BrowsePage = lazy(() =>
  import('./pages/BrowsePage.tsx').then((m) => ({ default: m.BrowsePage }))
);
const MapPage = lazy(() =>
  import('./pages/MapPage.tsx').then((m) => ({ default: m.MapPage }))
);
const RankingsPage = lazy(() =>
  import('./pages/RankingsPage.tsx').then((m) => ({ default: m.RankingsPage }))
);
const Studio3DPage = lazy(() =>
  import('./pages/Studio3DPage.tsx').then((m) => ({ default: m.Studio3DPage }))
);
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage.tsx').then((m) => ({ default: m.AssistantPage }))
);
const EngineerProfilePage = lazy(() =>
  import('./pages/EngineerProfilePage.tsx').then((m) => ({ default: m.EngineerProfilePage }))
);
const ProjectDetailPage = lazy(() =>
  import('./pages/EngineerProfilePage.tsx').then((m) => ({ default: m.ProjectDetailPage }))
);
const AdminSetupPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.AdminSetupPage }))
);
const LegalPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.LegalPage }))
);
const LoginPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.LoginPage }))
);
const ResetPasswordConfirmPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.ResetPasswordConfirmPage }))
);
const ResetPasswordRequestPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.ResetPasswordRequestPage }))
);
const SignupPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.SignupPage }))
);
const VerifyEmailPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.VerifyEmailPage }))
);
const ClientAccountPage = lazy(() =>
  import('./pages/AccountPages.tsx').then((m) => ({ default: m.ClientAccountPage }))
);
const EngineerProfileEditPage = lazy(() =>
  import('./pages/AccountPages.tsx').then((m) => ({ default: m.EngineerProfileEditPage }))
);
const EngineerProjectFormPage = lazy(() =>
  import('./pages/AccountPages.tsx').then((m) => ({ default: m.EngineerProjectFormPage }))
);
const EngineerProjectsPage = lazy(() =>
  import('./pages/AccountPages.tsx').then((m) => ({ default: m.EngineerProjectsPage }))
);
const EngineerVerificationPage = lazy(() =>
  import('./pages/AccountPages.tsx').then((m) => ({ default: m.EngineerVerificationPage }))
);
const AdminAuditPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.AdminAuditPage }))
);
const AdminModerationPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.AdminModerationPage }))
);
const AdminVerificationDetailPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.AdminVerificationDetailPage }))
);
const AdminVerificationsPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.AdminVerificationsPage }))
);
const HireEngineerPage = lazy(() =>
  import('./pages/RequestsPages.tsx').then((m) => ({ default: m.HireEngineerPage }))
);
const RequestDetailPage = lazy(() =>
  import('./pages/RequestsPages.tsx').then((m) => ({ default: m.RequestDetailPage }))
);
const RequestsListPage = lazy(() =>
  import('./pages/RequestsPages.tsx').then((m) => ({ default: m.RequestsListPage }))
);

function RequireAuth({
  roles,
  children,
}: {
  roles?: Array<'CLIENT' | 'ENGINEER' | 'ADMIN'>;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const { pathname, searchParams } = useRouter();

  if (loading) return <LoadingState />;

  if (!user) {
    const qs = searchParams.toString();
    const nextTarget = qs ? `${pathname}?${qs}` : pathname;
    return (
      <div className="surface-card mx-auto max-w-[460px] space-y-5 p-7 md:p-8">
        <div className="space-y-2">
          <div className="section-kicker">Account Required</div>
          <h1 className="heading-section">Sign in required</h1>
          <p className="text-[15px] leading-relaxed text-text-2">
            Sign in to open this page.
          </p>
        </div>
        <AppLink
          href={`/login?next=${encodeURIComponent(nextTarget)}`}
          className="inline-flex min-h-[44px] items-center rounded-[4px] bg-accent px-5 text-[14px] font-medium text-surface hover:bg-accent-hover transition-colors"
        >
          Go to sign in
        </AppLink>
      </div>
    );
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="surface-card mx-auto max-w-[520px] space-y-4 p-7 md:p-8">
        <div className="section-kicker">Restricted</div>
        <h1 className="heading-section">Access restricted</h1>
        <p className="text-[15px] leading-relaxed text-text-2">Your account role does not have access to this page.</p>
        <AppLink
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-surface px-5 text-[14px] font-medium text-text hover:bg-bg"
        >
          Return home
        </AppLink>
      </div>
    );
  }

  return <>{children}</>;
}

function AccountRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState />;
  if (!user) {
    return (
      <RequireAuth>
        <div />
      </RequireAuth>
    );
  }
  if (user.role === 'ENGINEER') return <EngineerProfileEditPage />;
  if (user.role === 'ADMIN') return <AdminVerificationsPage />;
  return <ClientAccountPage />;
}

function AppRoutes() {
  const { pathname } = useRouter();
  const segments = pathname.split('/').filter(Boolean);

  if (pathname === '/' || segments.length === 0) {
    return <HomePage />;
  }

  if (segments[0] === 'browse') {
    return (
      <BrowsePage
        countrySlug={segments[1]}
        regionSlug={segments[2]}
        citySlug={segments[3]}
      />
    );
  }

  if (pathname === '/map') {
    return <MapPage />;
  }

  if (pathname === '/rankings') {
    return <RankingsPage />;
  }

  if (pathname === '/studio') {
    return <Studio3DPage />;
  }

  if (pathname === '/assistant') {
    return <AssistantPage />;
  }

  if (segments[0] === 'engineers' && segments.length === 2) {
    return <EngineerProfilePage slug={segments[1]} />;
  }

  if (segments[0] === 'engineers' && segments[2] === 'projects' && segments.length === 4) {
    return <ProjectDetailPage slug={segments[1]} projectId={segments[3]} />;
  }

  if (segments[0] === 'hire' && segments.length === 2) {
    return (
      <RequireAuth roles={['CLIENT']}>
        <HireEngineerPage engineerSlug={segments[1]} />
      </RequireAuth>
    );
  }

  if (pathname === '/requests') {
    return (
      <RequireAuth roles={['CLIENT', 'ENGINEER']}>
        <RequestsListPage />
      </RequireAuth>
    );
  }

  if (segments[0] === 'requests' && segments.length === 2) {
    return (
      <RequireAuth roles={['CLIENT', 'ENGINEER']}>
        <RequestDetailPage requestId={segments[1]} />
      </RequireAuth>
    );
  }

  if (pathname === '/account') {
    return <AccountRedirect />;
  }

  if (pathname === '/account/engineer/profile') {
    return (
      <RequireAuth roles={['ENGINEER']}>
        <EngineerProfileEditPage />
      </RequireAuth>
    );
  }

  if (pathname === '/account/engineer/verification') {
    return (
      <RequireAuth roles={['ENGINEER']}>
        <EngineerVerificationPage />
      </RequireAuth>
    );
  }

  if (pathname === '/account/engineer/projects') {
    return (
      <RequireAuth roles={['ENGINEER']}>
        <EngineerProjectsPage />
      </RequireAuth>
    );
  }

  if (pathname === '/account/engineer/projects/new') {
    return (
      <RequireAuth roles={['ENGINEER']}>
        <EngineerProjectFormPage />
      </RequireAuth>
    );
  }

  if (
    segments[0] === 'account' &&
    segments[1] === 'engineer' &&
    segments[2] === 'projects' &&
    segments[4] === 'edit' &&
    segments.length === 5
  ) {
    return (
      <RequireAuth roles={['ENGINEER']}>
        <EngineerProjectFormPage projectId={segments[3]} />
      </RequireAuth>
    );
  }

  if (pathname === '/admin/setup') {
    return <AdminSetupPage />;
  }

  if (pathname === '/admin/verifications') {
    return (
      <RequireAuth roles={['ADMIN']}>
        <AdminVerificationsPage />
      </RequireAuth>
    );
  }

  if (segments[0] === 'admin' && segments[1] === 'verifications' && segments.length === 3) {
    return (
      <RequireAuth roles={['ADMIN']}>
        <AdminVerificationDetailPage engineerId={segments[2]} />
      </RequireAuth>
    );
  }

  if (pathname === '/admin/moderation') {
    return (
      <RequireAuth roles={['ADMIN']}>
        <AdminModerationPage />
      </RequireAuth>
    );
  }

  if (pathname === '/admin/audit') {
    return (
      <RequireAuth roles={['ADMIN']}>
        <AdminAuditPage />
      </RequireAuth>
    );
  }

  if (pathname === '/login') {
    return <LoginPage />;
  }

  if (pathname === '/signup') {
    return <SignupPage />;
  }

  if (pathname === '/verify-email') {
    return <VerifyEmailPage />;
  }

  if (pathname === '/reset-password') {
    return <ResetPasswordRequestPage />;
  }

  if (segments[0] === 'reset-password' && segments.length === 2) {
    return <ResetPasswordConfirmPage token={segments[1]} />;
  }

  if (pathname === '/terms') {
    return <LegalPage title="Terms of Service" />;
  }

  if (pathname === '/privacy') {
    return <LegalPage title="Privacy Policy" />;
  }

  return (
    <div className="surface-card mx-auto max-w-[520px] space-y-4 p-7 md:p-8">
      <div className="section-kicker">404</div>
      <h1 className="heading-section">Page not found</h1>
      <p className="text-[15px] leading-relaxed text-text-2">The requested directory page was not found.</p>
      <AppLink
        href="/"
        className="inline-flex min-h-[44px] items-center rounded-[4px] bg-accent px-5 text-[14px] font-medium text-surface hover:bg-accent-hover"
      >
        Return home
      </AppLink>
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <RouterProvider>
          <Layout>
            <Suspense fallback={<LoadingState label="Loading page..." />}>
              <AppRoutes />
            </Suspense>
          </Layout>
        </RouterProvider>
      </AuthProvider>
    </MotionConfig>
  );
}
