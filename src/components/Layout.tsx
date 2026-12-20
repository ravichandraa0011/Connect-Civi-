import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import { SecondaryButton, UserAvatar } from './UiPrimitives.tsx';
import { FloatingChatbot } from './FloatingChatbot.tsx';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout, apiFetch } = useAuth();
  const { pathname, navigate } = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const isHome = pathname === '/';

  const { scrollYProgress } = useScroll();
  const scrollScaleX = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 32,
    restDelta: 0.001,
  });

  const handleResend = async () => {
    setResending(true);
    setResendMessage(null);
    try {
      const res = await apiFetch('/api/auth/resend-verification', { method: 'POST' });
      const data = (await res.json()) as { message?: string; error?: string };
      setResendMessage(data.message || data.error || 'Verification link sent.');
    } catch {
      setResendMessage('Unable to resend link right now.');
    } finally {
      setResending(false);
    }
  };

  const navLinkClass = (active: boolean) =>
    `relative inline-flex min-h-[44px] items-center px-1 text-[13.5px] font-medium tracking-[0.01em] transition-colors duration-200 whitespace-nowrap shrink-0 ${
      active ? 'text-white' : 'text-slate-300 hover:text-white'
    }`;

  const mobileNavLinkClass = (active: boolean) =>
    `flex min-h-[46px] items-center justify-between border-b border-white/10 px-2 text-[15px] font-medium transition-colors duration-200 ${
      active ? 'text-[#FF7849]' : 'text-slate-200 hover:text-white'
    }`;

  const renderDesktopNavLink = (href: string, active: boolean, label: string) => (
    <AppLink
      href={href}
      aria-current={active ? 'page' : undefined}
      className={navLinkClass(active)}
    >
      <span>{label}</span>
      {active && (
        <motion.span
          layoutId="nav-active-bar"
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-x-0 bottom-[6px] h-[2px] bg-[#E05323]"
        />
      )}
    </AppLink>
  );

  return (
    <div className="min-h-screen bg-bg text-text flex flex-col">
      <header className="sticky top-0 z-40 h-[70px] border-b border-white/10 bg-[#0B111C]/92 text-white backdrop-blur-md">
        <motion.div
          style={{ scaleX: scrollScaleX }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-[2px] origin-left bg-[#E05323]"
        />
        <div className="mx-auto flex h-full max-w-[1320px] items-center justify-between gap-6 px-5 sm:px-6 md:px-10">
          {/* Zone 1: Clean Wordmark */}
          <AppLink
            href="/"
            className="group flex min-h-[44px] items-center gap-3 shrink-0 whitespace-nowrap"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center border border-white/35 font-mono-tabular text-[10px] font-semibold tracking-[0.12em] text-white transition-colors duration-200 group-hover:border-[#E05323] group-hover:bg-[#E05323]">
              CC
            </span>
            <span className="font-display text-[17.5px] sm:text-[18.5px] font-medium tracking-[-0.02em] text-white">
              Connect Civi
            </span>
          </AppLink>

          {/* Zone 2: Pure Typographic Navigation */}
          <nav className="hidden items-center gap-6 lg:flex" aria-label="Main navigation">
            {renderDesktopNavLink('/browse', pathname.startsWith('/browse'), 'Browse')}
            {renderDesktopNavLink('/map', pathname === '/map', 'Global Map')}
            {renderDesktopNavLink('/rankings', pathname === '/rankings', 'Rankings')}
            {renderDesktopNavLink('/studio', pathname === '/studio', '3D Studio')}
            {renderDesktopNavLink('/assistant', pathname === '/assistant', 'AI Studio')}
            {user &&
              user.role !== 'ADMIN' &&
              renderDesktopNavLink('/requests', pathname.startsWith('/requests'), 'Requests')}
            {user &&
              user.role === 'ADMIN' &&
              renderDesktopNavLink('/admin/verifications', pathname.startsWith('/admin'), 'Admin')}
          </nav>

          {/* Zone 3: Single Primary Action or Account */}
          <div className="hidden items-center gap-4 lg:flex shrink-0">
            {user ? (
              <div className="flex items-center gap-3">
                <AppLink
                  href="/account"
                  aria-current={pathname.startsWith('/account') ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] items-center gap-2.5 text-[13.5px] font-medium whitespace-nowrap transition-colors ${
                    pathname.startsWith('/account')
                      ? 'text-white'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  <UserAvatar
                    fullName={user.fullName}
                    avatarUrl={user.avatarUrl}
                    size="xs"
                    className="border-white/25"
                  />
                  <span>{user.fullName.split(' ')[0]}</span>
                </AppLink>
                <button
                  type="button"
                  onClick={() => {
                    void logout().then(() => navigate('/'));
                  }}
                  className="inline-flex min-h-[44px] items-center px-2 text-[13px] font-medium text-slate-400 transition-colors hover:text-white cursor-pointer whitespace-nowrap"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-5">
                <AppLink
                  href="/login"
                  aria-current={pathname === '/login' ? 'page' : undefined}
                  className="inline-flex min-h-[44px] items-center text-[13.5px] font-medium text-slate-300 transition-colors hover:text-white whitespace-nowrap"
                >
                  Sign in
                </AppLink>
                <AppLink
                  href="/signup"
                  aria-current={pathname === '/signup' ? 'page' : undefined}
                  className="inline-flex min-h-[40px] items-center rounded-[4px] bg-accent px-4 text-[13px] font-semibold tracking-[0.01em] text-white transition-colors duration-200 hover:bg-accent-hover whitespace-nowrap"
                >
                  Create account
                </AppLink>
              </div>
            )}
          </div>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[4px] border border-white/20 text-white transition-colors hover:border-white/50 lg:hidden cursor-pointer"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <X size={20} strokeWidth={1.75} /> : <Menu size={20} strokeWidth={1.75} />}
          </button>
        </div>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-b border-white/10 bg-[#0B111C] text-white px-5 lg:hidden"
          >
            <nav className="mx-auto flex max-w-[1320px] flex-col py-4" aria-label="Mobile navigation">
              <AppLink
                href="/browse"
                aria-current={pathname.startsWith('/browse') ? 'page' : undefined}
                className={mobileNavLinkClass(pathname.startsWith('/browse'))}
                onClick={() => setMenuOpen(false)}
              >
                <span>Browse</span>
              </AppLink>
              <AppLink
                href="/map"
                aria-current={pathname === '/map' ? 'page' : undefined}
                className={mobileNavLinkClass(pathname === '/map')}
                onClick={() => setMenuOpen(false)}
              >
                <span>Global Map</span>
              </AppLink>
              <AppLink
                href="/rankings"
                aria-current={pathname === '/rankings' ? 'page' : undefined}
                className={mobileNavLinkClass(pathname === '/rankings')}
                onClick={() => setMenuOpen(false)}
              >
                <span>Rankings</span>
              </AppLink>
              <AppLink
                href="/studio"
                aria-current={pathname === '/studio' ? 'page' : undefined}
                className={mobileNavLinkClass(pathname === '/studio')}
                onClick={() => setMenuOpen(false)}
              >
                <span>3D Studio</span>
              </AppLink>
              <AppLink
                href="/assistant"
                aria-current={pathname === '/assistant' ? 'page' : undefined}
                className={mobileNavLinkClass(pathname === '/assistant')}
                onClick={() => setMenuOpen(false)}
              >
                <span>AI Studio</span>
              </AppLink>
              {user && user.role !== 'ADMIN' && (
                <AppLink
                  href="/requests"
                  aria-current={pathname.startsWith('/requests') ? 'page' : undefined}
                  className={mobileNavLinkClass(pathname.startsWith('/requests'))}
                  onClick={() => setMenuOpen(false)}
                >
                  <span>Requests</span>
                </AppLink>
              )}
              {user && user.role === 'ADMIN' && (
                <AppLink
                  href="/admin/verifications"
                  aria-current={pathname.startsWith('/admin') ? 'page' : undefined}
                  className={mobileNavLinkClass(pathname.startsWith('/admin'))}
                  onClick={() => setMenuOpen(false)}
                >
                  <span>Admin Console</span>
                </AppLink>
              )}
              {user ? (
                <div className="mt-3 flex items-center justify-between pt-2">
                  <AppLink
                    href="/account"
                    className="inline-flex min-h-[44px] items-center gap-2.5 px-2 text-[15px] font-medium text-white"
                    onClick={() => setMenuOpen(false)}
                  >
                    <UserAvatar
                      fullName={user.fullName}
                      avatarUrl={user.avatarUrl}
                      size="xs"
                      className="border-white/25"
                    />
                    <span>Account</span>
                  </AppLink>
                  <button
                    type="button"
                    className="inline-flex min-h-[44px] items-center px-3 text-[14px] font-medium text-slate-300 hover:text-white cursor-pointer"
                    onClick={() => {
                      setMenuOpen(false);
                      void logout().then(() => navigate('/'));
                    }}
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3 pb-2">
                  <AppLink
                    href="/login"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[4px] border border-white/25 px-4 text-[14px] font-medium text-white hover:border-white"
                    onClick={() => setMenuOpen(false)}
                  >
                    Sign in
                  </AppLink>
                  <AppLink
                    href="/signup"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[4px] bg-accent px-4 text-[14px] font-semibold text-white hover:bg-accent-hover"
                    onClick={() => setMenuOpen(false)}
                  >
                    Create account
                  </AppLink>
                </div>
              )}
            </nav>
          </motion.div>
        )}
      </AnimatePresence>

      {user && !user.emailVerified && (
        <div className="border-b border-border bg-accent-tint">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6 md:px-10">
            <p className="text-[14px] text-text">
              Verify your email to send hire requests or publish your engineering portfolio.
              {resendMessage ? ` ${resendMessage}` : ''}
            </p>
            <SecondaryButton onClick={handleResend} disabled={resending}>
              {resending ? 'Sending' : 'Resend link'}
            </SecondaryButton>
          </div>
        </div>
      )}

      {isHome ? (
        <main className="w-full flex-1">
          <motion.div
            key="home"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.div>
        </main>
      ) : (
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-5 py-12 sm:px-6 md:px-10 md:py-16">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.div>
        </main>
      )}

      {/* Monumental Obsidian Editorial Colophon Footer */}
      <footer className="blueprint-grid-dark border-t border-white/10 bg-[#0B111C] text-white">
        <div className="mx-auto max-w-[1320px] px-5 pt-20 pb-16 sm:px-6 md:px-10 md:pt-24 md:pb-20">
          <div className="grid grid-cols-1 gap-12 border-b border-white/12 pb-16 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-6">
              <div className="plate-index text-[#FF7849]">Global Structural Archive</div>
              <h2 className="font-display text-[clamp(2rem,3.8vw,3.35rem)] font-medium leading-[1.06] tracking-[-0.03em] text-white">
                Built to inspect.
                <br />
                Verified to endure.
              </h2>
              <p className="max-w-[44ch] text-[14.5px] leading-relaxed text-slate-300">
                Independent registry connecting project owners and institutions with licensed civil and structural engineers, verified built dossiers, and interactive 3D assemblies.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 lg:col-span-6 lg:justify-items-end">
              <div className="space-y-3">
                <div className="plate-index text-slate-400">Directory</div>
                <ul className="space-y-1 text-[14px] text-slate-200">
                  <li>
                    <AppLink href="/browse" className="inline-flex min-h-[44px] items-center hover:text-white md:min-h-[34px]">
                      Browse engineers
                    </AppLink>
                  </li>
                  <li>
                    <AppLink href="/map" className="inline-flex min-h-[44px] items-center hover:text-white md:min-h-[34px]">
                      Global Map
                    </AppLink>
                  </li>
                  <li>
                    <AppLink href="/rankings" className="inline-flex min-h-[44px] items-center hover:text-white md:min-h-[34px]">
                      Rankings
                    </AppLink>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <div className="plate-index text-slate-400">Instruments</div>
                <ul className="space-y-1 text-[14px] text-slate-200">
                  <li>
                    <AppLink href="/studio" className="inline-flex min-h-[44px] items-center hover:text-white md:min-h-[34px]">
                      3D Studio
                    </AppLink>
                  </li>
                  <li>
                    <AppLink href="/assistant" className="inline-flex min-h-[44px] items-center hover:text-white md:min-h-[34px]">
                      AI Studio
                    </AppLink>
                  </li>
                  <li>
                    <AppLink href="/signup" className="inline-flex min-h-[44px] items-center hover:text-white md:min-h-[34px]">
                      Join Registry
                    </AppLink>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <div className="plate-index text-slate-400">Governance</div>
                <ul className="space-y-1 text-[14px] text-slate-200">
                  <li>
                    <AppLink href="/terms" className="inline-flex min-h-[44px] items-center hover:text-white md:min-h-[34px]">
                      Terms
                    </AppLink>
                  </li>
                  <li>
                    <AppLink href="/privacy" className="inline-flex min-h-[44px] items-center hover:text-white md:min-h-[34px]">
                      Privacy
                    </AppLink>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-[12px] text-slate-400">
            <span className="font-mono-tabular uppercase tracking-[0.14em]">
              Connect Civi · Global Edition
            </span>
            <span className="font-mono-tabular uppercase tracking-[0.14em]">
              18 Structural Assemblies · Licensed Credentials
            </span>
          </div>
        </div>
      </footer>
      <FloatingChatbot />
    </div>
  );
}
