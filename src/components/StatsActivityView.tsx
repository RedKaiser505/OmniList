import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  MEDIA_TYPE_META,
  type ActivityRecord,
  type MediaEntry,
  type MediaType,
  type UserListItem,
} from '../types.ts';

interface StatsViewProps {
  media: MediaEntry[];
  userList: Record<string, UserListItem>;
  onResetDatabase: () => Promise<void>;
}

export function StatsView({ media, userList, onResetDatabase }: StatsViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  const stats = useMemo(() => {
    const tracked = Object.values(userList);
    const scored = tracked.filter((i) => i.score > 0);
    const meanUserScore = scored.length
      ? Math.round(scored.reduce((acc, i) => acc + i.score, 0) / scored.length)
      : 0;
    const totalProgress = tracked.reduce((acc, i) => acc + i.progress, 0);

    const byMedium = (Object.keys(MEDIA_TYPE_META) as MediaType[]).map((type) => {
      const dbCount = media.filter((m) => m.type === type).length;
      const listCount = tracked.filter((l) => {
        const entry = media.find((m) => m.id === l.mediaId);
        return entry?.type === type;
      }).length;
      return { type, label: MEDIA_TYPE_META[type].plural, dbCount, listCount };
    });

    const genreCounts = new Map<string, number>();
    for (const m of media) {
      for (const g of m.genres) {
        genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
      }
    }
    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    return {
      totalCatalog: media.length,
      customEntries: media.filter((m) => m.isCustom).length,
      trackedTotal: tracked.length,
      completedCount: tracked.filter((i) => i.status === 'COMPLETED').length,
      meanUserScore,
      totalProgress,
      byMedium,
      topGenres,
    };
  }, [media, userList]);

  const maxMediumCount = Math.max(1, ...stats.byMedium.map((m) => m.dbCount));
  const maxGenreCount = Math.max(1, ...stats.topGenres.map(([, c]) => c));

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-col gap-4 border-b border-[#1E2B3A] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5]">
            Database & List Analytics
          </h1>
          <p className="mt-1 text-sm text-[#8BA0B2]">
            Breakdown of your persistent media catalog alongside personal consumption metrics.
          </p>
        </div>

        <div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#243447] bg-[#151F2E] px-3.5 py-2 text-xs font-medium text-[#8BA0B2] hover:border-[#E85D75] hover:text-[#E85D75] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Starter Seed</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void onResetDatabase();
                  setConfirmReset(false);
                }}
                className="rounded-md bg-[#E85D75] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Confirm Reset DB
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-md border border-[#243447] px-3 py-2 text-xs text-[#8BA0B2] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <p className="text-xs text-[#8BA0B2]">Total Database Records</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#EDF1F5] tabular-nums">
            {stats.totalCatalog}
          </p>
          <p className="mt-1 text-xs text-[#63788B]">{stats.customEntries} custom or imported</p>
        </div>

        <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <p className="text-xs text-[#8BA0B2]">Tracked on Personal List</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#3DB4F2] tabular-nums">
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
          <p className="text-xs text-[#8BA0B2]">Total Units Logged</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#4CCA51] tabular-nums">
            {stats.totalProgress}
          </p>
          <p className="mt-1 text-xs text-[#63788B]">Episodes, chapters, pages & hours</p>
        </div>
      </div>

      {/* Distribution Grids */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
          <h2 className="font-display text-base font-semibold text-[#EDF1F5] mb-4">
            Catalog & List by Medium
          </h2>
          <div className="space-y-3.5">
            {stats.byMedium.map((row) => (
              <div key={row.type}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#EDF1F5]">{row.label}</span>
                  <span className="font-mono text-[#8BA0B2] tabular-nums">
                    {row.dbCount} in DB · {row.listCount} tracked
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B1622]">
                  <div
                    className="h-full bg-[#3DB4F2]"
                    style={{ width: `${Math.round((row.dbCount / maxMediumCount) * 100)}%` }}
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
                    className="h-full bg-[#68D6D8]"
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

export function ActivityView({ activity, onSelectEntry }: ActivityViewProps) {
  return (
    <div className="mx-auto max-w-[960px] px-4 py-6 sm:px-6">
      <div className="mb-6 border-b border-[#1E2B3A] pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5]">
          Recent Activity
        </h1>
        <p className="mt-1 text-sm text-[#8BA0B2]">
          Chronological feed of database additions, API imports, scrapes, and personal list updates.
        </p>
      </div>

      {activity.length === 0 ? (
        <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] px-6 py-12 text-center text-sm text-[#8BA0B2]">
          No activity recorded yet.
        </div>
      ) : (
        <div className="divide-y divide-[#1E2B3A] rounded-lg border border-[#1E2B3A] bg-[#151F2E]">
          {activity.map((item) => {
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
                    <span className="font-medium text-[#3DB4F2]">{KIND_LABELS[item.kind]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{MEDIA_TYPE_META[item.mediaType]?.label ?? item.mediaType}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectEntry(item.mediaId)}
                    className="mt-0.5 text-left font-medium text-[#EDF1F5] hover:text-[#3DB4F2] cursor-pointer"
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
