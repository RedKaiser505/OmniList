import { useMemo, useState } from 'react';
import {
  Check,
  Crosshair,
  Heart,
  Layers,
  LayoutGrid,
  List as ListIcon,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  getCategoryMeta,
  LIST_STATUS_LABELS,
  RELEASE_STATUS_LABELS,
  type ListStatus,
  type MediaCategoryDef,
  type MediaEntry,
  type MediaType,
  type ReleaseStatus,
  type UserListItem,
} from '../types.ts';
import { MediaCover } from './MediaCover.tsx';

interface BrowseViewProps {
  categories: MediaCategoryDef[];
  focusedCategory: MediaCategoryDef | null;
  media: MediaEntry[];
  userList: Record<string, UserListItem>;
  searchRef: React.RefObject<HTMLInputElement | null>;
  onSelectEntry: (id: string) => void;
  onQuickListUpdate: (mediaId: string, status: ListStatus) => void;
  onOpenImport: () => void;
  onOpenCreate: () => void;
  onOpenManageCategories: () => void;
  onSetFocusedType: (typeId: string | null) => void;
}

type SortKey = 'trending' | 'score' | 'newest' | 'title';
type ViewMode = 'grid' | 'table';

export function BrowseView({
  categories,
  focusedCategory,
  media,
  userList,
  searchRef,
  onSelectEntry,
  onQuickListUpdate,
  onOpenImport,
  onOpenCreate,
  onOpenManageCategories,
  onSetFocusedType,
}: BrowseViewProps) {
  const [medium, setMedium] = useState<MediaType | 'all'>('all');
  const [subFormat, setSubFormat] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ReleaseStatus | 'all'>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('trending');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [openQuickMenuId, setOpenQuickMenuId] = useState<string | null>(null);

  const effectiveMedium: MediaType | 'all' = focusedCategory ? focusedCategory.id : medium;

  const baseScopedMedia = useMemo(() => {
    if (effectiveMedium === 'all') return media;
    return media.filter((m) => m.type === effectiveMedium);
  }, [media, effectiveMedium]);

  // When focused on one medium, expose Format/Origin sub-tabs
  const focusedSubFilters = useMemo(() => {
    if (!focusedCategory) return [];
    const counts = new Map<string, number>();
    for (const item of baseScopedMedia) {
      if (item.format) counts.set(item.format, (counts.get(item.format) ?? 0) + 1);
      if (item.origin) counts.set(item.origin, (counts.get(item.origin) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [focusedCategory, baseScopedMedia]);

  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    for (const item of baseScopedMedia) {
      for (const g of item.genres) set.add(g);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [baseScopedMedia]);

  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (const item of baseScopedMedia) {
      if (item.year) set.add(item.year);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [baseScopedMedia]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = baseScopedMedia.filter((item) => {
      if (focusedCategory && subFormat !== 'all') {
        if (item.format !== subFormat && item.origin !== subFormat) return false;
      }
      if (genre !== 'all' && !item.genres.includes(genre)) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (yearFilter !== 'all' && String(item.year ?? '') !== yearFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.nativeTitle || ''} ${item.creator} ${item.origin || ''} ${item.genres.join(' ')} ${item.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'score') return b.meanScore - a.meanScore;
      if (sortBy === 'newest') return (b.year ?? 0) - (a.year ?? 0) || b.createdAt.localeCompare(a.createdAt);
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      return b.popularity - a.popularity || b.meanScore - a.meanScore;
    });
  }, [baseScopedMedia, focusedCategory, subFormat, genre, statusFilter, yearFilter, query, sortBy]);

  const hasActiveFilters =
    (!focusedCategory && medium !== 'all') ||
    subFormat !== 'all' ||
    genre !== 'all' ||
    statusFilter !== 'all' ||
    yearFilter !== 'all' ||
    query.trim() !== '';

  const resetFilters = () => {
    if (!focusedCategory) setMedium('all');
    setSubFormat('all');
    setQuery('');
    setGenre('all');
    setStatusFilter('all');
    setYearFilter('all');
  };

  const spotlight = filtered[0] ?? baseScopedMedia[0];
  const scopedTrackedCount = useMemo(() => {
    if (!focusedCategory) return Object.keys(userList).length;
    const ids = new Set(baseScopedMedia.map((m) => m.id));
    return Object.keys(userList).filter((id) => ids.has(id)).length;
  }, [focusedCategory, baseScopedMedia, userList]);

  const scopedMeanScore = useMemo(() => {
    if (!baseScopedMedia.length) return 0;
    return Math.round(
      baseScopedMedia.reduce((acc, m) => acc + m.meanScore, 0) / baseScopedMedia.length
    );
  }, [baseScopedMedia]);

  const selectedTabCategory =
    !focusedCategory && medium !== 'all' ? getCategoryMeta(categories, medium) : null;

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <section className="mb-6 flex flex-col gap-4 border-b border-[#1E2B3A] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5] sm:text-3xl text-balance">
            {focusedCategory
              ? `Dedicated ${focusedCategory.label} Database`
              : 'Universal Media Database'}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#8BA0B2]">
            {focusedCategory
              ? `Focused ${focusedCategory.label.toLowerCase()} workspace—tracking ${focusedCategory.defaultUnit.toLowerCase()}, formats, and imports tailored exclusively for ${focusedCategory.plural.toLowerCase()}.`
              : 'Track anime, donghua, dramas, manhwa, games, films, books, or any custom medium in your own database—with live API imports and URL scraping.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-[#8BA0B2]">
          <div>
            <span className="font-mono text-base font-semibold text-[#EDF1F5] tabular-nums">
              {baseScopedMedia.length}
            </span>
            <span className="ml-1.5">
              {focusedCategory ? `${focusedCategory.plural} Indexed` : 'Catalog Entries'}
            </span>
          </div>
          <span aria-hidden="true" className="text-[#27384B]">/</span>
          <div>
            <span className="font-mono text-base font-semibold text-[#EDF1F5] tabular-nums">
              {scopedTrackedCount}
            </span>
            <span className="ml-1.5">On Your List</span>
          </div>
          <span aria-hidden="true" className="text-[#27384B]">/</span>
          <div>
            <span className="font-mono text-base font-semibold text-[var(--accent)] tabular-nums">
              {scopedMeanScore}%
            </span>
            <span className="ml-1.5">Mean Score</span>
          </div>
          <button
            type="button"
            onClick={onOpenImport}
            className="rounded-md border border-[#27384B] bg-[#151F2E] px-3 py-1.5 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {focusedCategory ? `Import ${focusedCategory.label}` : 'Import via API / URL'}
          </button>
        </div>
      </section>

      {/* Switcher Row: All-Medium Tabs OR Dedicated Format/Origin Tabs when Focused */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {focusedCategory ? (
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-1"
            role="tablist"
            aria-label={`Filter ${focusedCategory.plural} by format or origin`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={subFormat === 'all'}
              onClick={() => setSubFormat('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subFormat === 'all'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                  : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
              }`}
            >
              All {focusedCategory.plural}
              <span
                className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                  subFormat === 'all' ? 'opacity-80' : 'text-[#63788B]'
                }`}
              >
                {baseScopedMedia.length}
              </span>
            </button>
            {focusedSubFilters.map(([label, count]) => {
              const active = subFormat === label;
              return (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSubFormat(label)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-1"
            role="tablist"
            aria-label="Filter by media type"
          >
            <button
              type="button"
              role="tab"
              aria-selected={medium === 'all'}
              onClick={() => {
                setMedium('all');
                setGenre('all');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                medium === 'all'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                  : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
              }`}
            >
              All Media
              <span
                className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                  medium === 'all' ? 'opacity-80' : 'text-[#63788B]'
                }`}
              >
                {media.length}
              </span>
            </button>

            {categories.map((cat) => {
              const active = medium === cat.id;
              const count = media.filter((m) => m.type === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setMedium(cat.id);
                    setGenre('all');
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                      : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
                  }`}
                >
                  {cat.plural}
                  <span
                    className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                      active ? 'opacity-80' : 'text-[#63788B]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {focusedCategory ? (
            <button
              type="button"
              onClick={() => {
                onSetFocusedType(null);
                setSubFormat('all');
                setMedium('all');
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>All Media Mode</span>
            </button>
          ) : selectedTabCategory ? (
            <button
              type="button"
              onClick={() => {
                setSubFormat('all');
                onSetFocusedType(selectedTabCategory.id);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Go All-In: {selectedTabCategory.label}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onOpenManageCategories}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2B3A] bg-[#151F2E] px-3 py-1.5 text-xs font-medium text-[#8BA0B2] hover:border-[var(--accent)] hover:text-[#EDF1F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Custom Mediums</span>
          </button>

          <div className="inline-flex rounded-md border border-[#1E2B3A] bg-[#151F2E] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Cover grid view"
              className={`rounded p-1.5 transition-colors cursor-pointer ${
                viewMode === 'grid' ? 'bg-[#223247] text-[var(--accent)]' : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Compact table view"
              className={`rounded p-1.5 transition-colors cursor-pointer ${
                viewMode === 'table' ? 'bg-[#223247] text-[var(--accent)]' : 'text-[#8BA0B2] hover:text-[#EDF1F5]'
              }`}
            >
              <ListIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="mb-6 grid grid-cols-1 gap-3 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-3.5 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative lg:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              focusedCategory
                ? `Search ${focusedCategory.plural.toLowerCase()}, studio, origin, or tag (press /)`
                : 'Search title, origin, studio, genre, or tag (press /)'
            }
            className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2 pl-9 pr-8 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[var(--accent)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6E859B] hover:text-[#EDF1F5] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Filter by genre"
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">All Genres</option>
            {availableGenres.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Filter by release year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">All Years</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Filter by release status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ReleaseStatus | 'all')}
            className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">Any Status</option>
            {Object.entries(RELEASE_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 lg:col-span-2">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#6E859B]" />
          <select
            aria-label="Sort entries"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="trending">Popular</option>
            <option value="score">Highest Rated</option>
            <option value="newest">Newest Year</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>
      </div>

      {/* Results Strip */}
      <div className="mb-4 flex items-center justify-between text-xs text-[#8BA0B2]">
        <span>
          Showing <strong className="font-mono text-[#EDF1F5] tabular-nums">{filtered.length}</strong>{' '}
          {focusedCategory ? focusedCategory.plural.toLowerCase() : 'entries'}
          {spotlight && !hasActiveFilters ? ` · Highlighting ${spotlight.title}` : ''}
        </span>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            Reset all filters
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-[#1E2B3A] bg-[#151F2E] px-6 py-16 text-center">
          <p className="font-display text-lg font-semibold text-[#EDF1F5]">
            No matching {focusedCategory ? focusedCategory.plural.toLowerCase() : 'entries'} in your database
          </p>
          <p className="mt-1.5 max-w-md text-sm text-[#8BA0B2]">
            Adjust your filters or pull this title directly from external APIs, scrape its webpage, or create a custom entry.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-md border border-[#283B50] px-4 py-2 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] cursor-pointer"
              >
                Clear Filters
              </button>
            )}
            <button
              type="button"
              onClick={onOpenImport}
              className="rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 cursor-pointer"
            >
              {focusedCategory ? `Import ${focusedCategory.label}` : 'Search External APIs'}
            </button>
            <button
              type="button"
              onClick={onOpenCreate}
              className="rounded-md border border-[#283B50] px-4 py-2 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] cursor-pointer"
            >
              Add Custom Entry
            </button>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {filtered.map((entry) => {
            const listItem = userList[entry.id];
            const meta = getCategoryMeta(categories, entry.type);
            const quickOpen = openQuickMenuId === entry.id;
            return (
              <article key={entry.id} className="group relative flex flex-col">
                <div className="relative aspect-[3/4] w-full overflow-hidden rounded-md border border-[#1E2B3A] bg-[#151F2E]">
                  <button
                    type="button"
                    onClick={() => onSelectEntry(entry.id)}
                    className="block h-full w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    <MediaCover
                      entry={entry}
                      categories={categories}
                      className="transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#08101A]/90 via-[#08101A]/35 to-transparent" />
                  </button>

                  {listItem && (
                    <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded bg-[#08101A]/85 px-2 py-0.5 text-[11px] font-medium text-[#EDF1F5] backdrop-blur-sm">
                      {listItem.favorite && <Heart className="h-3 w-3 fill-[#E85D75] text-[#E85D75]" />}
                      <span>
                        {listItem.status === 'CURRENT' ? meta.currentVerb : LIST_STATUS_LABELS[listItem.status]}
                      </span>
                    </div>
                  )}

                  <div className="pointer-events-none absolute bottom-2 left-2.5 font-mono text-xs font-semibold text-[#EDF1F5] tabular-nums">
                    {entry.meanScore}%
                  </div>

                  <div className="absolute bottom-2 right-2">
                    <button
                      type="button"
                      aria-label={`Quick track ${entry.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenQuickMenuId(quickOpen ? null : entry.id);
                      }}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
                        listItem
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'bg-[#08101A]/85 text-[#EDF1F5] opacity-90 hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]'
                      }`}
                    >
                      {listItem ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    </button>

                    {quickOpen && (
                      <div
                        className="absolute bottom-9 right-0 z-30 w-40 rounded-md border border-[#243447] bg-[#151F2E] py-1 shadow-xl"
                        onMouseLeave={() => setOpenQuickMenuId(null)}
                      >
                        {(Object.keys(LIST_STATUS_LABELS) as ListStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickListUpdate(entry.id, st);
                              setOpenQuickMenuId(null);
                            }}
                            className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-[#1E2B3A] cursor-pointer ${
                              listItem?.status === st ? 'text-[var(--accent)] font-semibold' : 'text-[#EDF1F5]'
                            }`}
                          >
                            <span>{st === 'CURRENT' ? meta.currentVerb : LIST_STATUS_LABELS[st]}</span>
                            {listItem?.status === st && <Check className="h-3 w-3" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectEntry(entry.id)}
                  className="mt-2.5 text-left cursor-pointer"
                >
                  <h2 className="text-sm font-semibold leading-snug text-[#EDF1F5] group-hover:text-[var(--accent)] transition-colors line-clamp-2">
                    {entry.title}
                  </h2>
                  <p className="mt-1 text-xs text-[#8BA0B2] truncate">
                    <span>{focusedCategory ? entry.format : meta.label}</span>
                    {focusedCategory && entry.origin ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{entry.origin}</span>
                      </>
                    ) : null}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">{entry.year ?? 'TBA'}</span>
                    {entry.unitsTotal ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {entry.unitsTotal} {entry.unitLabel.toLowerCase()}
                        </span>
                      </>
                    ) : null}
                  </p>
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#1E2B3A] bg-[#151F2E]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#1E2B3A] text-xs font-medium text-[#8BA0B2]">
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">{focusedCategory ? 'Format' : 'Medium'}</th>
                <th className="px-4 py-3">Origin</th>
                <th className="px-4 py-3">Creator / Studio</th>
                <th className="px-4 py-3 text-right">Year</th>
                <th className="px-4 py-3 text-right">Score</th>
                <th className="px-4 py-3 text-right">My Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C2836]">
              {filtered.map((entry) => {
                const listItem = userList[entry.id];
                const meta = getCategoryMeta(categories, entry.type);
                return (
                  <tr
                    key={entry.id}
                    onClick={() => onSelectEntry(entry.id)}
                    className="hover:bg-[#1A2738] transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-8 shrink-0 overflow-hidden rounded border border-[#243447]">
                          <MediaCover entry={entry} categories={categories} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-[#EDF1F5] truncate">{entry.title}</p>
                          <p className="text-xs text-[#7D93A8] truncate">{entry.format}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#B7C6D4] whitespace-nowrap">
                      {focusedCategory ? entry.format : meta.label}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#8BA0B2] whitespace-nowrap">{entry.origin || '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-[#8BA0B2] max-w-[180px] truncate">{entry.creator}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-[#8BA0B2] tabular-nums">
                      {entry.year ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-[var(--accent)] tabular-nums">
                      {entry.meanScore}%
                    </td>
                    <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <select
                        aria-label={`Set list status for ${entry.title}`}
                        value={listItem?.status ?? ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            onQuickListUpdate(entry.id, e.target.value as ListStatus);
                          }
                        }}
                        className="rounded border border-[#243447] bg-[#0B1622] px-2 py-1 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
                      >
                        <option value="">+ Add</option>
                        {(Object.keys(LIST_STATUS_LABELS) as ListStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {st === 'CURRENT' ? meta.currentVerb : LIST_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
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
