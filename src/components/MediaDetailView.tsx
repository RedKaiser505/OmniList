import { useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Heart,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  getCategoryMeta,
  LIST_STATUS_LABELS,
  RELEASE_STATUS_LABELS,
  type ListStatus,
  type MediaCategoryDef,
  type MediaEntry,
  type UserListItem,
} from '../types.ts';
import { MediaCover } from './MediaCover.tsx';

interface MediaDetailViewProps {
  categories: MediaCategoryDef[];
  entry: MediaEntry;
  allMedia: MediaEntry[];
  listItem?: UserListItem;
  onBack: () => void;
  onSelectEntry: (id: string) => void;
  onSaveListItem: (mediaId: string, patch: Partial<UserListItem>) => Promise<void>;
  onRemoveListItem: (mediaId: string) => Promise<void>;
  onEditEntry: (entry: MediaEntry) => void;
  onDeleteEntry: (id: string) => Promise<void>;
}

export function MediaDetailView({
  categories,
  entry,
  allMedia,
  listItem,
  onBack,
  onSelectEntry,
  onSaveListItem,
  onRemoveListItem,
  onEditEntry,
  onDeleteEntry,
}: MediaDetailViewProps) {
  const meta = getCategoryMeta(categories, entry.type);
  const [notesDraft, setNotesDraft] = useState(listItem?.notes ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const relatedEntries = (entry.relatedIds ?? [])
    .map((rid) => allMedia.find((m) => m.id === rid))
    .filter((m): m is MediaEntry => Boolean(m));

  const currentStatus: ListStatus = listItem?.status ?? 'PLANNING';
  const progress = listItem?.progress ?? 0;
  const score = listItem?.score ?? 0;
  const favorite = listItem?.favorite ?? false;

  const handleStepProgress = (delta: number) => {
    const next = Math.max(0, progress + delta);
    const capped = entry.unitsTotal ? Math.min(entry.unitsTotal, next) : next;
    const autoStatus: ListStatus =
      entry.unitsTotal && capped >= entry.unitsTotal ? 'COMPLETED' : listItem?.status ?? 'CURRENT';
    void onSaveListItem(entry.id, { progress: capped, status: autoStatus });
  };

  return (
    <div className="pb-16">
      <div
        className="relative h-52 w-full overflow-hidden border-b border-[#1E2B3A] sm:h-64"
        style={{
          background: `radial-gradient(circle at 75% 25%, ${entry.accentColor}30 0%, transparent 55%), linear-gradient(135deg, #101E2E 0%, #09121C 100%)`,
        }}
      >
        {entry.coverImage && (
          <img
            src={entry.coverImage}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-25 blur-sm scale-105"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1622] via-[#0B1622]/55 to-transparent" />

        <div className="relative z-10 mx-auto flex h-full max-w-[1360px] items-start justify-between px-4 pt-5 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#0B1622]/80 px-3 py-1.5 text-xs font-medium text-[#EDF1F5] backdrop-blur-sm hover:border-[#3DB4F2] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Catalog</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEditEntry(entry)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0B1622]/80 px-3 py-1.5 text-xs font-medium text-[#EDF1F5] backdrop-blur-sm hover:border-[#3DB4F2] cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit Entry</span>
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete entry"
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0B1622]/80 px-3 py-1.5 text-xs font-medium text-[#E85D75] backdrop-blur-sm hover:border-[#E85D75] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onDeleteEntry(entry.id)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#E85D75] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <span>Confirm Delete</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1360px] px-4 sm:px-6">
        <div className="-mt-24 relative z-20 grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="md:col-span-3">
            <div className="aspect-[3/4] w-48 overflow-hidden rounded-md border border-[#243447] bg-[#151F2E] shadow-2xl md:w-full">
              <MediaCover entry={entry} categories={categories} />
            </div>

            <div className="mt-4 flex items-center gap-2">
              <select
                aria-label="Tracking status"
                value={listItem ? currentStatus : ''}
                onChange={(e) => {
                  const val = e.target.value as ListStatus | '';
                  if (!val) {
                    void onRemoveListItem(entry.id);
                  } else {
                    void onSaveListItem(entry.id, { status: val });
                  }
                }}
                className="flex-1 rounded-md bg-[#3DB4F2] px-3 py-2 text-xs font-semibold text-[#08121C] focus:outline-none cursor-pointer"
              >
                <option value="">+ Add to My List</option>
                {(Object.keys(LIST_STATUS_LABELS) as ListStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {st === 'CURRENT' ? meta.currentVerb : LIST_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
                onClick={() => void onSaveListItem(entry.id, { favorite: !favorite })}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                  favorite
                    ? 'border-[#E85D75] bg-[#E85D75]/15 text-[#E85D75]'
                    : 'border-[#243447] bg-[#151F2E] text-[#8BA0B2] hover:text-[#E85D75]'
                }`}
              >
                <Heart className={`h-4 w-4 ${favorite ? 'fill-current' : ''}`} />
              </button>
            </div>

            <dl className="mt-6 divide-y divide-[#1E2B3A] rounded-lg border border-[#1E2B3A] bg-[#151F2E] px-4 py-1 text-xs">
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#7D93A8]">Medium</dt>
                <dd className="font-medium text-[#EDF1F5]">{meta.label}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#7D93A8]">Format</dt>
                <dd className="font-medium text-[#EDF1F5]">{entry.format}</dd>
              </div>
              {entry.origin && (
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-[#7D93A8]">Origin</dt>
                  <dd className="font-medium text-[#EDF1F5]">{entry.origin}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#7D93A8]">{entry.unitLabel}</dt>
                <dd className="font-mono text-[#EDF1F5] tabular-nums">{entry.unitsTotal ?? 'Ongoing'}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#7D93A8]">Status</dt>
                <dd className="font-medium text-[#EDF1F5]">{RELEASE_STATUS_LABELS[entry.status]}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#7D93A8]">Release Year</dt>
                <dd className="font-mono text-[#EDF1F5] tabular-nums">{entry.year ?? 'TBA'}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#7D93A8]">Community Score</dt>
                <dd className="font-mono font-semibold text-[#3DB4F2] tabular-nums">{entry.meanScore}%</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#7D93A8]">Creator / Studio</dt>
                <dd className="text-right font-medium text-[#EDF1F5]">{entry.creator}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#7D93A8]">Database Origin</dt>
                <dd className="text-right text-[#B7C6D4]">{entry.sourceLabel}</dd>
              </div>
              {entry.externalUrl && (
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-[#7D93A8]">Reference</dt>
                  <dd>
                    <a
                      href={entry.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#3DB4F2] hover:underline"
                    >
                      <span>Source Link</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <div className="pt-2 md:col-span-9 md:pt-28">
            <div className="mb-1 text-xs text-[#8BA0B2]">
              <span>{meta.label}</span>
              {entry.origin && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{entry.origin}</span>
                </>
              )}
              <span aria-hidden="true"> · </span>
              <span>{entry.creator}</span>
              {entry.year && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">{entry.year}</span>
                </>
              )}
            </div>

            <h1 className="font-display text-3xl font-bold tracking-tight text-[#EDF1F5] sm:text-4xl text-balance">
              {entry.title}
            </h1>
            {entry.nativeTitle && (
              <p className="mt-1 text-sm text-[#8BA0B2]">{entry.nativeTitle}</p>
            )}

            <p className="mt-5 max-w-[70ch] text-[15px] leading-relaxed text-[#C9D6E2]">
              {entry.description}
            </p>

            <div className="mt-5 space-y-1.5 text-xs text-[#8BA0B2]">
              <div>
                <span className="text-[#63788B]">Genres: </span>
                <span className="text-[#EDF1F5]">{entry.genres.join(' · ')}</span>
              </div>
              {entry.tags.length > 0 && (
                <div>
                  <span className="text-[#63788B]">Tags: </span>
                  <span>{entry.tags.join(' · ')}</span>
                </div>
              )}
            </div>

            <section className="mt-8 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2B3A] pb-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#EDF1F5]">Personal Tracking</h2>
                  <p className="text-xs text-[#8BA0B2]">
                    {listItem
                      ? `Currently marked as ${listItem.status === 'CURRENT' ? meta.currentVerb : LIST_STATUS_LABELS[listItem.status]}`
                      : 'Not on your personal list yet — adjust any field below to track it.'}
                  </p>
                </div>
                {listItem && (
                  <button
                    type="button"
                    onClick={() => void onRemoveListItem(entry.id)}
                    className="text-xs text-[#8BA0B2] hover:text-[#E85D75] cursor-pointer"
                  >
                    Remove from list
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-[#8BA0B2] mb-1.5">List Status</label>
                  <select
                    value={currentStatus}
                    onChange={(e) => void onSaveListItem(entry.id, { status: e.target.value as ListStatus })}
                    className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
                  >
                    {(Object.keys(LIST_STATUS_LABELS) as ListStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {st === 'CURRENT' ? meta.currentVerb : LIST_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#8BA0B2] mb-1.5">
                    Progress ({entry.unitLabel})
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleStepProgress(-1)}
                      aria-label="Decrease progress"
                      className="flex h-9 w-9 items-center justify-center rounded-md border border-[#243447] bg-[#0B1622] text-[#EDF1F5] hover:border-[#3DB4F2] cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <div className="flex-1 rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-center font-mono text-sm text-[#EDF1F5] tabular-nums">
                      {progress} / {entry.unitsTotal ?? '—'}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStepProgress(1)}
                      aria-label="Increase progress"
                      className="flex h-9 w-9 items-center justify-center rounded-md border border-[#243447] bg-[#0B1622] text-[#EDF1F5] hover:border-[#3DB4F2] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#8BA0B2] mb-1.5">
                    Your Score (0–100)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={score}
                    onChange={(e) => {
                      const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                      void onSaveListItem(entry.id, { score: val });
                    }}
                    className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 font-mono text-sm text-[#EDF1F5] tabular-nums focus:border-[#3DB4F2] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4">
                <label className="block text-xs font-medium text-[#8BA0B2] mb-1.5">Personal Notes</label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Record thoughts, episode timestamps, or review highlights..."
                    className="flex-1 rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[#3DB4F2] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void onSaveListItem(entry.id, { notes: notesDraft })}
                    className="rounded-md bg-[#223247] px-4 py-2 text-xs font-semibold text-[#EDF1F5] hover:bg-[#3DB4F2] hover:text-[#08121C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Save Note
                  </button>
                </div>
              </div>
            </section>

            {entry.cast && entry.cast.length > 0 && (
              <section className="mt-8">
                <h2 className="font-display text-base font-semibold text-[#EDF1F5] mb-3">
                  Characters & Key Credits
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {entry.cast.map((person) => (
                    <div
                      key={`${person.name}-${person.role}`}
                      className="rounded-md border border-[#1E2B3A] bg-[#151F2E] px-4 py-3"
                    >
                      <p className="text-sm font-medium text-[#EDF1F5]">{person.name}</p>
                      <p className="mt-0.5 text-xs text-[#8BA0B2]">
                        {person.role}
                        {person.note ? ` · ${person.note}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {relatedEntries.length > 0 && (
              <section className="mt-8">
                <h2 className="font-display text-base font-semibold text-[#EDF1F5] mb-3">
                  Related in Database
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {relatedEntries.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onSelectEntry(rel.id)}
                      className="flex items-center gap-3 rounded-md border border-[#1E2B3A] bg-[#151F2E] p-2.5 text-left hover:border-[#3DB4F2] transition-colors cursor-pointer"
                    >
                      <div className="h-16 w-12 shrink-0 overflow-hidden rounded border border-[#243447]">
                        <MediaCover entry={rel} categories={categories} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-[#3DB4F2]">{getCategoryMeta(categories, rel.type).label}</p>
                        <p className="text-sm font-medium text-[#EDF1F5] truncate">{rel.title}</p>
                        <p className="text-xs text-[#8BA0B2] truncate">
                          {rel.year ?? '—'} · {rel.meanScore}%
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
