import { useMemo, useState } from 'react';
import { Download, Heart, Plus, Search, Trash2 } from 'lucide-react';
import {
  getCategoryMeta,
  LIST_STATUS_LABELS,
  type ListStatus,
  type MediaCategoryDef,
  type MediaEntry,
  type MediaType,
  type UserListItem,
} from '../types.ts';
import { MediaCover } from './MediaCover.tsx';

interface MyListViewProps {
  categories: MediaCategoryDef[];
  focusedCategory: MediaCategoryDef | null;
  media: MediaEntry[];
  userList: Record<string, UserListItem>;
  onSelectEntry: (id: string) => void;
  onSaveListItem: (mediaId: string, patch: Partial<UserListItem>) => Promise<void>;
  onRemoveListItem: (mediaId: string) => Promise<void>;
  onGoBrowse: () => void;
}

type FilterStatus = ListStatus | 'ALL' | 'FAVORITES';

export function MyListView({
  categories,
  focusedCategory,
  media,
  userList,
  onSelectEntry,
  onSaveListItem,
  onRemoveListItem,
  onGoBrowse,
}: MyListViewProps) {
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('ALL');
  const [mediumFilter, setMediumFilter] = useState<MediaType | 'all'>('all');
  const [search, setSearch] = useState('');

  const activeMedium = focusedCategory ? focusedCategory.id : mediumFilter;

  const mediaMap = useMemo(() => {
    const map = new Map<string, MediaEntry>();
    for (const m of media) map.set(m.id, m);
    return map;
  }, [media]);

  const scopedAll = useMemo(() => {
    return Object.values(userList)
      .map((item) => ({ item, entry: mediaMap.get(item.mediaId) }))
      .filter((row): row is { item: UserListItem; entry: MediaEntry } => Boolean(row.entry))
      .filter(({ entry }) => (activeMedium === 'all' ? true : entry.type === activeMedium));
  }, [userList, mediaMap, activeMedium]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedAll
      .filter(({ item, entry }) => {
        if (statusFilter === 'FAVORITES' && !item.favorite) return false;
        if (statusFilter !== 'ALL' && statusFilter !== 'FAVORITES' && item.status !== statusFilter) return false;
        if (q && !`${entry.title} ${entry.creator} ${item.notes}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt));
  }, [scopedAll, statusFilter, search]);

  const counts = useMemo(() => {
    return {
      ALL: scopedAll.length,
      CURRENT: scopedAll.filter(({ item }) => item.status === 'CURRENT').length,
      COMPLETED: scopedAll.filter(({ item }) => item.status === 'COMPLETED').length,
      PLANNING: scopedAll.filter(({ item }) => item.status === 'PLANNING').length,
      PAUSED: scopedAll.filter(({ item }) => item.status === 'PAUSED').length,
      DROPPED: scopedAll.filter(({ item }) => item.status === 'DROPPED').length,
      FAVORITES: scopedAll.filter(({ item }) => item.favorite).length,
    };
  }, [scopedAll]);

  const currentTabLabel = focusedCategory ? focusedCategory.currentVerb : 'In Progress';

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-col gap-4 border-b border-[#1E2B3A] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5]">
            {focusedCategory ? `My ${focusedCategory.label} List` : 'My Tracking List'}
          </h1>
          <p className="mt-1 text-sm text-[#8BA0B2]">
            {focusedCategory
              ? `Track ${focusedCategory.defaultUnit.toLowerCase()}, scores, and personal notes across your ${focusedCategory.plural.toLowerCase()}.`
              : 'Track progress, scores, and personal notes across every medium in your database.'}
          </p>
        </div>

        <a
          href="/api/export"
          download="omnidb-backup.json"
          className="inline-flex items-center gap-2 rounded-md border border-[#243447] bg-[#151F2E] px-3.5 py-2 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Database JSON</span>
        </a>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-1 lg:col-span-8">
          {(
            [
              ['ALL', 'All'],
              ['CURRENT', currentTabLabel],
              ['COMPLETED', 'Completed'],
              ['PLANNING', 'Planning'],
              ['PAUSED', 'Paused'],
              ['DROPPED', 'Dropped'],
              ['FAVORITES', 'Favorites'],
            ] as Array<[FilterStatus, string]>
          ).map(([key, label]) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                    : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
                }`}
              >
                {label}
                <span
                  className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                    active ? 'opacity-80' : 'text-[#63788B]'
                  }`}
                >
                  {counts[key]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 lg:col-span-4">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E859B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={focusedCategory ? `Filter ${focusedCategory.plural.toLowerCase()}...` : 'Filter your list...'}
              className="w-full rounded-md border border-[#243447] bg-[#151F2E] py-2 pl-8 pr-3 text-xs text-[#EDF1F5] placeholder-[#647A90] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          {!focusedCategory && (
            <select
              aria-label="Filter list by medium"
              value={mediumFilter}
              onChange={(e) => setMediumFilter(e.target.value)}
              className="rounded-md border border-[#243447] bg-[#151F2E] px-3 py-2 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="all">All Media</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.plural}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-[#1E2B3A] bg-[#151F2E] px-6 py-16 text-center">
          <p className="font-display text-lg font-semibold text-[#EDF1F5]">
            No tracked {focusedCategory ? focusedCategory.plural.toLowerCase() : 'items'} in this view
          </p>
          <p className="mt-1.5 max-w-md text-sm text-[#8BA0B2]">
            Browse your database and click the + button on any cover to start tracking progress and scores.
          </p>
          <button
            type="button"
            onClick={onGoBrowse}
            className="mt-5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 cursor-pointer"
          >
            Browse Catalog
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#1E2B3A] bg-[#151F2E]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#1E2B3A] text-xs font-medium text-[#8BA0B2]">
                <th className="px-4 py-3">Entry</th>
                <th className="px-4 py-3">{focusedCategory ? 'Format' : 'Medium'}</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Progress</th>
                <th className="px-4 py-3 text-right">Score</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C2836]">
              {rows.map(({ item, entry }) => {
                const meta = getCategoryMeta(categories, entry.type);
                const pct =
                  entry.unitsTotal && entry.unitsTotal > 0
                    ? Math.min(100, Math.round((item.progress / entry.unitsTotal) * 100))
                    : 0;
                return (
                  <tr key={entry.id} className="hover:bg-[#1A2738] transition-colors">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectEntry(entry.id)}
                        className="flex items-center gap-3 text-left cursor-pointer group"
                      >
                        <div className="h-12 w-9 shrink-0 overflow-hidden rounded border border-[#243447]">
                          <MediaCover entry={entry} categories={categories} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-[#EDF1F5] group-hover:text-[var(--accent)] truncate max-w-[260px]">
                            {entry.title}
                          </p>
                          {item.notes ? (
                            <p className="text-xs text-[#7D93A8] truncate max-w-[260px]">{item.notes}</p>
                          ) : (
                            <p className="text-xs text-[#63788B] truncate max-w-[260px]">{entry.creator}</p>
                          )}
                        </div>
                      </button>
                    </td>

                    <td className="px-4 py-3 text-xs text-[#B7C6D4] whitespace-nowrap">
                      {focusedCategory ? entry.format : meta.label}
                    </td>

                    <td className="px-4 py-3">
                      <select
                        aria-label={`Status for ${entry.title}`}
                        value={item.status}
                        onChange={(e) =>
                          void onSaveListItem(entry.id, { status: e.target.value as ListStatus })
                        }
                        className="rounded border border-[#243447] bg-[#0B1622] px-2.5 py-1 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
                      >
                        {(Object.keys(LIST_STATUS_LABELS) as ListStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {st === 'CURRENT' ? meta.currentVerb : LIST_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-28">
                          <div className="flex items-center justify-between font-mono text-xs text-[#EDF1F5] tabular-nums">
                            <span>
                              {item.progress} / {entry.unitsTotal ?? '—'}
                            </span>
                          </div>
                          {entry.unitsTotal ? (
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#0B1622]">
                              <div
                                className="h-full bg-[var(--accent)] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          aria-label={`Increment progress for ${entry.title}`}
                          onClick={() => {
                            const next = item.progress + 1;
                            const capped = entry.unitsTotal ? Math.min(entry.unitsTotal, next) : next;
                            const nextStatus =
                              entry.unitsTotal && capped >= entry.unitsTotal ? 'COMPLETED' : item.status;
                            void onSaveListItem(entry.id, { progress: capped, status: nextStatus });
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded border border-[#243447] bg-[#0B1622] text-[#EDF1F5] hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="px-4 py-3 text-right">
                      <input
                        type="number"
                        aria-label={`Score for ${entry.title}`}
                        min={0}
                        max={100}
                        value={item.score}
                        onChange={(e) => {
                          const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                          void onSaveListItem(entry.id, { score: val });
                        }}
                        className="w-16 rounded border border-[#243447] bg-[#0B1622] px-2 py-1 text-right font-mono text-xs text-[#EDF1F5] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                      />
                    </td>

                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Toggle favorite for ${entry.title}`}
                          onClick={() => void onSaveListItem(entry.id, { favorite: !item.favorite })}
                          className={`flex h-7 w-7 items-center justify-center rounded border transition-colors cursor-pointer ${
                            item.favorite
                              ? 'border-[#E85D75] text-[#E85D75]'
                              : 'border-[#243447] text-[#8BA0B2] hover:text-[#E85D75]'
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${item.favorite ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${entry.title} from list`}
                          onClick={() => void onRemoveListItem(entry.id)}
                          className="flex h-7 w-7 items-center justify-center rounded border border-[#243447] text-[#8BA0B2] hover:border-[#E85D75] hover:text-[#E85D75] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
