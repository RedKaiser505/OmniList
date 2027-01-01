import { useMemo } from 'react';
import { Shield } from 'lucide-react';
import {
  getCategoryMeta,
  type ActivityRecord,
  type MediaCategoryDef,
  type MediaEntry,
  type UserListItem,
} from '../types.ts';

interface StatsViewProps {
  categories: MediaCategoryDef[];
  focusedCategory: MediaCategoryDef | null;
  media: MediaEntry[];
  userList: Record<string, UserListItem>;
  onOpenAdmin: () => void;
}

export function StatsView({
  categories,
  focusedCategory,
  media,
  userList,
  onOpenAdmin,
}: StatsViewProps) {

  const stats = useMemo(() => {
    const scopedMedia = focusedCategory
      ? media.filter((m) => m.type === focusedCategory.id)
      : media;
    const scopedIds = new Set(scopedMedia.map((m) => m.id));
    const tracked = Object.values(userList).filter((i) => scopedIds.has(i.mediaId));
    const scored = tracked.filter((i) => i.score > 0);
    const meanUserScore = scored.length
      ? Math.round(scored.reduce((acc, i) => acc + i.score, 0) / scored.length)
      : 0;
    const totalProgress = tracked.reduce((acc, i) => acc + i.progress, 0);

    const byPrimaryBreakdown = focusedCategory
      ? (() => {
          const formatCounts = new Map<string, { dbCount: number; listCount: number }>();
          for (const m of scopedMedia) {
            const key = m.format || 'Standard';
            const prev = formatCounts.get(key) ?? { dbCount: 0, listCount: 0 };
            prev.dbCount += 1;
            if (userList[m.id]) prev.listCount += 1;
            formatCounts.set(key, prev);
          }
          return Array.from(formatCounts.entries()).map(([label, counts]) => ({
            type: label,
            label,
            accent: focusedCategory.accentColor,
            dbCount: counts.dbCount,
            listCount: counts.listCount,
          }));
        })()
      : categories.map((cat) => {
          const dbCount = media.filter((m) => m.type === cat.id).length;
          const listCount = tracked.filter((l) => {
            const entry = media.find((m) => m.id === l.mediaId);
            return entry?.type === cat.id;
          }).length;
          return { type: cat.id, label: cat.plural, accent: cat.accentColor, dbCount, listCount };
        });

    const genreCounts = new Map<string, number>();
    for (const m of scopedMedia) {
      for (const g of m.genres) {
        genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
      }
    }
    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    return {
      totalCatalog: scopedMedia.length,
      customEntries: scopedMedia.filter((m) => m.isCustom).length,
      trackedTotal: tracked.length,
      completedCount: tracked.filter((i) => i.status === 'COMPLETED').length,
      meanUserScore,
      totalProgress,
      byPrimaryBreakdown,
      topGenres,
    };
  }, [categories, focusedCategory, media, userList]);

  const maxPrimaryCount = Math.max(1, ...stats.byPrimaryBreakdown.map((m) => m.dbCount));
  const maxGenreCount = Math.max(1, ...stats.topGenres.map(([, c]) => c));

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-col gap-4 border-b border-[#1E2B3A] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5]">
            {focusedCategory ? `${focusedCategory.label} Analytics` : 'Database & List Analytics'}
          </h1>
          <p className="mt-1 text-sm text-[#8BA0B2]">
            {focusedCategory
              ? `Metrics and genre distribution scoped exclusively to your ${focusedCategory.plural.toLowerCase()} collection.`
              : 'Breakdown of your persistent media catalog alongside personal consumption metrics.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAdmin}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#243447] bg-[#151F2E] px-3.5 py-2 text-xs font-medium text-[#8BA0B2] hover:border-[var(--accent)] hover:text-[#EDF1F5] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Shield className="h-3.5 w-3.5" />
          <span>DB Maintenance in Admin</span>
        </button>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <p className="text-xs text-[#8BA0B2]">
            {focusedCategory ? `${focusedCategory.plural} Indexed` : 'Total Database Records'}
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#EDF1F5] tabular-nums">
            {stats.totalCatalog}
          </p>
          <p className="mt-1 text-xs text-[#63788B]">{stats.customEntries} custom or imported</p>
        </div>

        <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <p className="text-xs text-[#8BA0B2]">Tracked on Personal List</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[var(--accent)] tabular-nums">
            {stats.trackedTotal}
          </p>
          <p className="mt-1 text-xs text-[#63788B]">{stats.completedCount} completed</p>
        </div>

        <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <p className="text-xs text-[#8BA0B2]">Mean Personal Score</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#EDF1F5] tabular-nums">
            {stats.meanUserScore ? `${stats.meanUserScore}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#63788B]">Across scored entries</p>
        </div>

        <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <p className="text-xs text-[#8BA0B2]">
            {focusedCategory ? `${focusedCategory.defaultUnit} Logged` : 'Total Units Logged'}
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#4CCA51] tabular-nums">
            {stats.totalProgress}
          </p>
          <p className="mt-1 text-xs text-[#63788B]">
            {focusedCategory ? `${focusedCategory.plural} progress` : 'Episodes, chapters, pages & hours'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <h2 className="font-display text-base font-semibold text-[#EDF1F5] mb-4">
            {focusedCategory ? `${focusedCategory.label} Format Breakdown` : 'Catalog & List by Medium'}
          </h2>
          <div className="space-y-3.5">
            {stats.byPrimaryBreakdown.map((row) => (
              <div key={row.type}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#EDF1F5]">{row.label}</span>
                  <span className="font-mono text-[#8BA0B2] tabular-nums">
                    {row.dbCount} in DB · {row.listCount} tracked
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B1622]">
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.round((row.dbCount / maxPrimaryCount) * 100)}%`,
                      backgroundColor: row.accent,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <h2 className="font-display text-base font-semibold text-[#EDF1F5] mb-4">
            Top Indexed Genres
          </h2>
          <div className="space-y-3.5">
            {stats.topGenres.map(([genre, count]) => (
              <div key={genre}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#EDF1F5]">{genre}</span>
                  <span className="font-mono text-[#8BA0B2] tabular-nums">{count} entries</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B1622]">
                  <div
                    className="h-full bg-[var(--accent)]"
                    style={{ width: `${Math.round((count / maxGenreCount) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

interface ActivityViewProps {
  categories: MediaCategoryDef[];
  focusedCategory: MediaCategoryDef | null;
  activity: ActivityRecord[];
  onSelectEntry: (id: string) => void;
}

const KIND_LABELS: Record<ActivityRecord['kind'], string> = {
  added_entry: 'Created Entry',
  imported_entry: 'API Import',
  scraped_entry: 'URL Scrape',
  list_update: 'List Update',
  progress: 'Progress',
  favorite: 'Favorite',
};

export function ActivityView({
  categories,
  focusedCategory,
  activity,
  onSelectEntry,
}: ActivityViewProps) {
  const visibleActivity = focusedCategory
    ? activity.filter((a) => a.mediaType === focusedCategory.id)
    : activity;

  return (
    <div className="mx-auto max-w-[960px] px-4 py-6 sm:px-6">
      <div className="mb-6 border-b border-[#1E2B3A] pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5]">
          {focusedCategory ? `Recent ${focusedCategory.label} Activity` : 'Recent Activity'}
        </h1>
        <p className="mt-1 text-sm text-[#8BA0B2]">
          {focusedCategory
            ? `Chronological feed of ${focusedCategory.plural.toLowerCase()} additions, imports, and list updates.`
            : 'Chronological feed of database additions, API imports, scrapes, and personal list updates.'}
        </p>
      </div>

      {visibleActivity.length === 0 ? (
        <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] px-6 py-12 text-center text-sm text-[#8BA0B2]">
          No {focusedCategory ? focusedCategory.label.toLowerCase() : ''} activity recorded yet.
        </div>
      ) : (
        <div className="divide-y divide-[#1E2B3A] rounded-lg border border-[#1E2B3A] bg-[#151F2E]">
          {visibleActivity.map((item) => {
            const formattedDate = new Date(item.createdAt).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <div
                key={item.id}
                className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#8BA0B2]">
                    <span className="font-medium text-[var(--accent)]">{KIND_LABELS[item.kind]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getCategoryMeta(categories, item.mediaType).label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectEntry(item.mediaId)}
                    className="mt-0.5 text-left font-medium text-[#EDF1F5] hover:text-[var(--accent)] cursor-pointer"
                  >
                    {item.mediaTitle}
                  </button>
                  <p className="text-xs text-[#9BB0C4]">{item.summary}</p>
                </div>
                <span className="font-mono text-xs text-[#6E859B] tabular-nums shrink-0">
                  {formattedDate}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
