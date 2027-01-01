import { useState } from 'react';
import { getCategoryMeta, type MediaCategoryDef, type MediaEntry } from '../types.ts';

interface MediaCoverProps {
  entry: Pick<MediaEntry, 'id' | 'title' | 'nativeTitle' | 'type' | 'format' | 'year' | 'creator' | 'coverImage' | 'accentColor'>;
  categories: MediaCategoryDef[];
  className?: string;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function MediaCover({ entry, categories, className = '' }: MediaCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(entry.coverImage) && !imgFailed;
  const seed = hashSeed(entry.id || entry.title);
  const variant = seed % 3;
  const meta = getCategoryMeta(categories, entry.type);
  const accent = entry.accentColor || meta.accentColor || '#3DB4F2';

  if (showImage) {
    return (
      <img
        src={entry.coverImage}
        alt={`${entry.title} cover artwork`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#131E2B] p-4 select-none ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at 82% 18%, ${accent}26 0%, transparent 56%), linear-gradient(165deg, #162333 0%, #0D1622 100%)`,
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 240 320"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
      >
        {variant === 0 && (
          <>
            <circle cx="180" cy="76" r="56" fill="none" stroke={accent} strokeWidth="1" />
            <circle cx="180" cy="76" r="32" fill="none" stroke={accent} strokeWidth="0.75" strokeDasharray="3 4" />
            <line x1="20" y1="220" x2="220" y2="220" stroke={accent} strokeWidth="0.75" />
          </>
        )}
        {variant === 1 && (
          <>
            <rect x="28" y="34" width="184" height="252" fill="none" stroke={accent} strokeWidth="0.8" />
            <line x1="28" y1="96" x2="212" y2="96" stroke={accent} strokeWidth="0.6" />
            <polygon points="180,150 212,210 148,210" fill="none" stroke={accent} strokeWidth="0.9" />
          </>
        )}
        {variant === 2 && (
          <>
            <path d="M 0 180 Q 120 110 240 190" fill="none" stroke={accent} strokeWidth="1" />
            <path d="M 0 205 Q 120 135 240 215" fill="none" stroke={accent} strokeWidth="0.65" />
            <circle cx="64" cy="82" r="24" fill="none" stroke={accent} strokeWidth="0.9" />
          </>
        )}
      </svg>

      <div className="relative z-10 flex items-center justify-between text-[11px] font-mono text-[#9FB3C8]">
        <span>{meta.label}</span>
        <span>{entry.year ?? '—'}</span>
      </div>

      <div className="relative z-10 my-auto py-3">
        <div className="mb-2 h-[2px] w-7" style={{ backgroundColor: accent }} />
        <p className="font-display text-lg font-semibold leading-snug text-[#EDF1F5] line-clamp-3 text-balance">
          {entry.title}
        </p>
        {entry.nativeTitle && (
          <p className="mt-1 text-xs text-[#8BA0B2] line-clamp-1">{entry.nativeTitle}</p>
        )}
      </div>

      <div className="relative z-10 border-t border-white/10 pt-2.5 text-[11px] text-[#8BA0B2] truncate">
        {entry.creator}
      </div>
    </div>
  );
}
