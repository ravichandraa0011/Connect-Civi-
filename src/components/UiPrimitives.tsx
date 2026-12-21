import React, { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { getInitials, type HireRequestStatus, type ProjectKind } from '../lib/domain.ts';

export const PRESET_AVATARS = [
  {
    label: 'Portrait 1',
    url: '/src/assets/images/portrait_engineer_male_sa_1795582225078.jpg',
  },
  {
    label: 'Portrait 2',
    url: '/src/assets/images/portrait_engineer_female_sa_1795582226456.jpg',
  },
  {
    label: 'Portrait 3',
    url: '/src/assets/images/portrait_engineer_east_asian_1795582226387.jpg',
  },
  {
    label: 'Portrait 4',
    url: '/src/assets/images/portrait_engineer_woman_me_1795582245143.jpg',
  },
  {
    label: 'Portrait 5',
    url: '/src/assets/images/portrait_client_woman_1795582227316.jpg',
  },
] as const;

const MODEL_COVER_POOL: Record<string, string[]> = {
  cable_bridge: [
    '/src/assets/images/hero_cable_bridge_twilight_1797773315197.jpg',
    '/src/assets/images/built_viaduct_bridge_1795582224584.jpg',
  ],
  metro_viaduct: [
    '/src/assets/images/built_viaduct_bridge_1795582224584.jpg',
    '/src/assets/images/hero_cable_bridge_twilight_1797773315197.jpg',
  ],
  flyover_interchange: ['/src/assets/images/built_viaduct_bridge_1795582224584.jpg'],
  steel_truss: ['/src/assets/images/hero_cable_bridge_twilight_1797773315197.jpg'],
  diagrid_tower: [
    '/src/assets/images/built_seismic_tower_1795582224590.jpg',
    '/src/assets/images/feature_timber_diagrid_1797773316068.jpg',
    '/src/assets/images/built_green_campus_1795582266515.jpg',
  ],
  moment_frame: [
    '/src/assets/images/feature_timber_diagrid_1797773316068.jpg',
    '/src/assets/images/built_seismic_tower_1795582224590.jpg',
  ],
  mass_timber: [
    '/src/assets/images/feature_timber_diagrid_1797773316068.jpg',
    '/src/assets/images/home_design_timber_1795582222742.jpg',
  ],
  deep_piles: ['/src/assets/images/built_green_campus_1795582266515.jpg'],
  retention_wall: ['/src/assets/images/feature_tunnel_segmental_1797773315629.jpg'],
  tunnel_bore: ['/src/assets/images/feature_tunnel_segmental_1797773315629.jpg'],
  slope_stabilization: ['/src/assets/images/feature_tunnel_segmental_1797773315629.jpg'],
  marine_berth: ['/src/assets/images/built_water_treatment_1795582225020.jpg'],
  water_clarifier: ['/src/assets/images/built_water_treatment_1795582225020.jpg'],
  reservoir_dam: ['/src/assets/images/built_water_treatment_1795582225020.jpg'],
  foundation_cutaway: ['/src/assets/images/feature_engineering_studio_1797773317624.jpg'],
  home_cantilever: ['/src/assets/images/home_design_cantilever_1795582222170.jpg'],
  home_coastal: ['/src/assets/images/home_design_coastal_1795582223917.jpg'],
  home_duplex: ['/src/assets/images/home_design_duplex_1795582223539.jpg'],
};

const SPECIALTY_COVER_MAP: Record<string, string> = {
  STRUCTURAL: '/src/assets/images/built_seismic_tower_1795582224590.jpg',
  ROADS: '/src/assets/images/built_viaduct_bridge_1795582224584.jpg',
  WATER: '/src/assets/images/built_water_treatment_1795582225020.jpg',
  COMMERCIAL: '/src/assets/images/feature_timber_diagrid_1797773316068.jpg',
  RESIDENTIAL: '/src/assets/images/home_design_cantilever_1795582222170.jpg',
};

function stableHash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function resolveEngineerCoverPhoto(
  coverPhotoUrl?: string | null,
  primaryModel3dType?: string | null,
  specialties?: string[],
  engineerSeed?: string
): string {
  if (coverPhotoUrl) return resolveProjectMediaUrl(coverPhotoUrl);
  if (primaryModel3dType && MODEL_COVER_POOL[primaryModel3dType]) {
    const pool = MODEL_COVER_POOL[primaryModel3dType];
    return pool[engineerSeed ? stableHash(engineerSeed) % pool.length : 0];
  }
  if (specialties) {
    for (const sp of specialties) {
      if (SPECIALTY_COVER_MAP[sp]) return SPECIALTY_COVER_MAP[sp];
    }
  }
  return '/src/assets/images/feature_engineering_studio_1797773317624.jpg';
}

export function ProjectCoverImage({
  src,
  fallbackSrc = '/src/assets/images/feature_engineering_studio_1797773317624.jpg',
  alt,
  className = '',
  loading = 'lazy',
  decoding = 'async',
}: {
  src: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
}) {
  const [currentSrc, setCurrentSrc] = useState(src || fallbackSrc);

  useEffect(() => {
    setCurrentSrc(src || fallbackSrc);
  }, [src, fallbackSrc]);

  return (
    <img
      src={currentSrc}
      alt={alt}
      loading={loading}
      decoding={decoding}
      referrerPolicy="no-referrer"
      onError={() => {
        if (currentSrc !== fallbackSrc) setCurrentSrc(fallbackSrc);
      }}
      className={className}
    />
  );
}

export function resolveProjectMediaUrl(storageKey: string): string {
  if (!storageKey) return '';
  if (
    storageKey.startsWith('/') ||
    storageKey.startsWith('http://') ||
    storageKey.startsWith('https://') ||
    storageKey.startsWith('data:')
  ) {
    return storageKey;
  }
  return `/api/media/projects/${storageKey}`;
}

export function PrimaryButton({
  children,
  className = '',
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] bg-accent px-5 py-2.5 text-[13.5px] font-semibold tracking-[0.01em] text-surface transition-all duration-200 ease-out hover:bg-accent-hover active:scale-[0.985] disabled:opacity-60 cursor-pointer ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  className = '',
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] border border-border bg-surface px-5 py-2.5 text-[13.5px] font-medium text-text transition-all duration-200 ease-out hover:border-text hover:bg-bg active:scale-[0.985] disabled:opacity-60 cursor-pointer ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function TextButton({
  children,
  className = '',
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] px-3 text-[13.5px] font-medium text-accent transition-colors duration-200 hover:bg-accent-tint/70 hover:text-accent-hover disabled:opacity-60 cursor-pointer ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function VerifiedBadge() {
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-success whitespace-nowrap shrink-0">
      <Check size={12} strokeWidth={2.5} aria-hidden="true" />
      Verified
    </span>
  );
}

export function ProjectKindLabel({ kind }: { kind: ProjectKind }) {
  if (kind === 'BUILT') {
    return (
      <span className="inline-flex items-center font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-accent whitespace-nowrap shrink-0">
        Built Structure
      </span>
    );
  }
  return (
    <span className="inline-flex items-center font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-text-2 whitespace-nowrap shrink-0">
      Home Design
    </span>
  );
}

const REQUEST_STATUS_LABELS: Record<HireRequestStatus, string> = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  WITHDRAWN: 'Withdrawn',
  EXPIRED: 'Expired',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export function RequestStatusLabel({ status }: { status: HireRequestStatus | string }) {
  const label = REQUEST_STATUS_LABELS[status as HireRequestStatus] ?? status;
  const colorClass =
    status === 'PENDING'
      ? 'text-warning'
      : status === 'DECLINED' || status === 'CANCELLED'
        ? 'text-danger'
        : 'text-text-2';

  return <span className={`font-mono text-[12px] font-medium uppercase tracking-[0.08em] ${colorClass}`}>{label}</span>;
}

export function InitialsAvatar({
  fullName,
  sizeClass = 'h-[40px] w-[40px] text-[14px]',
}: {
  fullName: string;
  sizeClass?: string;
}) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full border border-border bg-bg font-semibold text-text-2 ${sizeClass}`}
      aria-hidden="true"
    >
      {getInitials(fullName)}
    </div>
  );
}

const AVATAR_SIZE_MAP = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-[12px]',
  md: 'h-11 w-11 text-[13px]',
  lg: 'h-16 w-16 text-[18px]',
  xl: 'h-20 w-20 text-[20px]',
} as const;

export function UserAvatar({
  fullName,
  avatarUrl,
  size = 'md',
  className = '',
  loading = 'lazy',
  decoding = 'async',
}: {
  fullName: string;
  avatarUrl?: string | null;
  size?: keyof typeof AVATAR_SIZE_MAP;
  className?: string;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeClass = AVATAR_SIZE_MAP[size];

  if (!avatarUrl || imgFailed) {
    return <InitialsAvatar fullName={fullName} sizeClass={`${sizeClass} ${className}`} />;
  }

  return (
    <img
      src={avatarUrl}
      alt={fullName}
      loading={loading}
      decoding={decoding}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`shrink-0 rounded-full border border-border bg-bg object-cover object-top ${sizeClass} ${className}`}
    />
  );
}

export function AvatarPresetPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (nextUrl: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {PRESET_AVATARS.map((item) => {
        const selected = value === item.url;
        return (
          <button
            key={item.url}
            type="button"
            onClick={() => onChange(item.url)}
            aria-label={item.label}
            aria-pressed={selected}
            className={`rounded-full p-0.5 transition-all cursor-pointer ${
              selected
                ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface'
                : 'opacity-80 hover:opacity-100'
            }`}
          >
            <img
              src={item.url}
              alt={item.label}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-full border border-border object-cover object-top"
            />
          </button>
        );
      })}
    </div>
  );
}

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-8 font-mono text-[13px] uppercase tracking-[0.12em] text-text-2" role="status">
      <Loader2 size={15} strokeWidth={1.75} className="animate-spin text-accent" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function FormInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const { className = '', ...rest } = props;
  return (
    <input
      className={`h-[44px] w-full rounded-[4px] border border-border bg-surface px-3.5 text-[14.5px] text-text placeholder:text-text-2/60 transition-colors hover:border-text/45 focus:border-accent ${className}`}
      {...rest}
    />
  );
}

export function FormSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { className = '', ...rest } = props;
  return (
    <select
      className={`h-[44px] w-full rounded-[4px] border border-border bg-surface px-3.5 text-[14.5px] text-text transition-colors hover:border-text/45 focus:border-accent ${className}`}
      {...rest}
    />
  );
}

export function FormTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className = '', ...rest } = props;
  return (
    <textarea
      className={`w-full rounded-[4px] border border-border bg-surface p-3.5 text-[14.5px] leading-relaxed text-text placeholder:text-text-2/60 transition-colors hover:border-text/45 focus:border-accent ${className}`}
      {...rest}
    />
  );
}

export function AnimatedCounter({
  value,
  suffix = '',
}: {
  value: number;
  suffix?: string;
}) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(value);
      return;
    }

    let rafId = 0;
    const durationMs = 560;
    const startMs = performance.now();

    const step = (now: number) => {
      const elapsed = Math.max(0, Math.min(1, (now - startMs) / durationMs));
      const eased = 1 - Math.pow(1 - elapsed, 3);
      setDisplay(Math.round(value * eased));
      if (elapsed < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  return (
    <span>
      {display}
      {suffix}
    </span>
  );
}

export function DirectoryGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      aria-label="Loading engineers"
      role="status"
      className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="surface-card overflow-hidden"
        >
          <div className="skeleton-shimmer aspect-[16/10] w-full" />
          <div className="space-y-4 p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="skeleton-shimmer h-10 w-10 rounded-full shrink-0" />
                <div className="space-y-2">
                  <div className="skeleton-shimmer h-3 w-20 rounded-[2px]" />
                  <div className="skeleton-shimmer h-4 w-36 rounded-[2px]" />
                </div>
              </div>
              <div className="skeleton-shimmer h-6 w-10 rounded-[2px]" />
            </div>
            <div className="skeleton-shimmer h-3.5 w-full rounded-[2px]" />
            <div className="skeleton-shimmer h-3.5 w-3/4 rounded-[2px]" />
          </div>
        </div>
      ))}
    </div>
  );
}
