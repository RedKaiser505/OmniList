import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar, type NavTab } from './components/TopBar.tsx';
import { BrowseView } from './components/BrowseView.tsx';
import { MediaDetailView } from './components/MediaDetailView.tsx';
import { MyListView } from './components/MyListView.tsx';
import { ImportScrapeView } from './components/ImportScrapeView.tsx';
import { ActivityView, StatsView } from './components/StatsActivityView.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';
import { EntryEditorModal } from './components/EntryEditorModal.tsx';
import { CategoryManagerModal } from './components/CategoryManagerModal.tsx';
import {
  DEFAULT_CATEGORIES,
  getCategoryMeta,
  type DatabasePayload,
  type ImportCandidate,
  type ListStatus,
  type MediaCategoryDef,
  type MediaDraft,
  type MediaEntry,
  type UserListItem,
} from './types.ts';

const FOCUS_STORAGE_KEY = 'omnidb_focus_type';

function getContrastInk(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#08121c';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? '#08121c' : '#ffffff';
}

function createBlankDraft(
  categories: MediaCategoryDef[],
  focusedCategory: MediaCategoryDef | null
): MediaDraft {
  const first = focusedCategory ?? categories[0] ?? DEFAULT_CATEGORIES[0];
  return {
    title: '',
    nativeTitle: '',
    type: first.id,
    format: first.defaultFormat,
    origin: '',
    status: 'FINISHED',
    year: String(new Date().getFullYear()),
    unitsTotal: '12',
    unitLabel: first.defaultUnit,
    creator: '',
    genres: '',
    tags: '',
    description: '',
    coverImage: '',
    accentColor: first.accentColor,
    meanScore: '82',
    sourceLabel: 'Custom Database Entry',
    externalUrl: '',
  };
}

function candidateToDraft(c: ImportCandidate): MediaDraft {
  return {
    title: c.title,
    nativeTitle: c.nativeTitle ?? '',
    type: c.type,
    format: c.format,
    origin: c.origin ?? '',
    status: c.status,
    year: c.year ? String(c.year) : '',
    unitsTotal: c.unitsTotal ? String(c.unitsTotal) : '',
    unitLabel: c.unitLabel,
    creator: c.creator,
    genres: c.genres.join(', '),
    tags: c.tags.join(', '),
    description: c.description,
    coverImage: c.coverImage,
    accentColor: c.accentColor,
    meanScore: String(c.meanScore),
    sourceLabel: c.source,
    externalUrl: c.externalUrl ?? '',
  };
}

function entryToDraft(e: MediaEntry): MediaDraft {
  return {
    id: e.id,
    title: e.title,
    nativeTitle: e.nativeTitle ?? '',
    type: e.type,
    format: e.format,
    origin: e.origin ?? '',
    status: e.status,
    year: e.year ? String(e.year) : '',
    unitsTotal: e.unitsTotal ? String(e.unitsTotal) : '',
    unitLabel: e.unitLabel,
    creator: e.creator,
    genres: e.genres.join(', '),
    tags: e.tags.join(', '),
    description: e.description,
    coverImage: e.coverImage,
    accentColor: e.accentColor,
    meanScore: String(e.meanScore),
    sourceLabel: e.sourceLabel,
    externalUrl: e.externalUrl ?? '',
  };
}

export default function App() {
  const [db, setDb] = useState<DatabasePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState<NavTab>('browse');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusedType, setFocusedTypeState] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(FOCUS_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [editorState, setEditorState] = useState<{ open: boolean; draft: MediaDraft; isEditing: boolean }>({
    open: false,
    draft: createBlankDraft(DEFAULT_CATEGORIES, null),
    isEditing: false,
  });
  const [toast, setToast] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const categories = db?.categories ?? DEFAULT_CATEGORIES;

  const focusedCategory = useMemo(() => {
    if (!focusedType) return null;
    return categories.find((c) => c.id === focusedType) ?? null;
  }, [focusedType, categories]);

  useEffect(() => {
    const accent = focusedCategory?.accentColor ?? '#3DB4F2';
    document.documentElement.style.setProperty('--accent', accent);
    document.documentElement.style.setProperty('--accent-ink', getContrastInk(accent));
    document.title = focusedCategory
      ? `${focusedCategory.label}List — Dedicated ${focusedCategory.label} Database`
      : 'OmniList — Multipurpose Media Database & Tracker';
  }, [focusedCategory]);

  const setFocusedType = useCallback(
    (typeId: string | null) => {
      setFocusedTypeState(typeId);
      try {
        if (typeId) {
          window.localStorage.setItem(FOCUS_STORAGE_KEY, typeId);
          const cat = categories.find((c) => c.id === typeId);
          if (cat) showToast(`Focused on ${cat.label} mode`);
        } else {
          window.localStorage.removeItem(FOCUS_STORAGE_KEY);
          showToast('Switched to All Media mode');
        }
      } catch {
        // Ignore storage errors
      }
    },
    [categories, showToast]
  );

  const fetchDb = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/api/db');
      if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
      const payload = (await res.json()) as DatabasePayload;
      setDb(payload);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to database.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDb();
  }, [fetchDb]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editorState.open) setEditorState((prev) => ({ ...prev, open: false }));
        if (categoriesModalOpen) setCategoriesModalOpen(false);
        return;
      }
      if (
        e.key === '/' &&
        !editorState.open &&
        !categoriesModalOpen &&
        activeTab === 'browse' &&
        !selectedId &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorState.open, categoriesModalOpen, activeTab, selectedId]);

  const handleNavigate = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectEntry = (id: string) => {
    setSelectedId(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveListItem = async (mediaId: string, patch: Partial<UserListItem>) => {
    const res = await fetch(`/api/list/${encodeURIComponent(mediaId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { db?: DatabasePayload; error?: string };
    if (!res.ok) throw new Error(data.error || 'Failed to save list item');
    if (data.db) setDb(data.db);
    showToast('Tracking list updated');
  };

  const handleQuickListUpdate = (mediaId: string, status: ListStatus) => {
    void handleSaveListItem(mediaId, { status });
  };

  const handleRemoveListItem = async (mediaId: string) => {
    const res = await fetch(`/api/list/${encodeURIComponent(mediaId)}`, { method: 'DELETE' });
    const data = (await res.json()) as { db?: DatabasePayload; error?: string };
    if (!res.ok) throw new Error(data.error || 'Failed to remove item');
    if (data.db) setDb(data.db);
    showToast('Removed from personal list');
  };

  const handleImportDirect = async (candidate: ImportCandidate) => {
    const res = await fetch('/api/media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: candidate.title,
        nativeTitle: candidate.nativeTitle,
        type: candidate.type,
        format: candidate.format,
        origin: candidate.origin,
        status: candidate.status,
        year: candidate.year,
        unitsTotal: candidate.unitsTotal,
        unitLabel: candidate.unitLabel,
        creator: candidate.creator,
        genres: candidate.genres,
        tags: candidate.tags,
        description: candidate.description,
        coverImage: candidate.coverImage,
        accentColor: candidate.accentColor,
        meanScore: candidate.meanScore,
        sourceLabel: candidate.source,
        externalUrl: candidate.externalUrl,
      }),
    });
    const data = (await res.json()) as { entry?: MediaEntry; db?: DatabasePayload; error?: string };
    if (!res.ok) {
      showToast(data.error || 'Import failed');
      return;
    }
    if (data.db) setDb(data.db);
    showToast(`Imported "${candidate.title}" into database`);
  };

  const handleSubmitEditor = async (draft: MediaDraft) => {
    const meta = getCategoryMeta(categories, draft.type);
    const payload = {
      title: draft.title.trim(),
      nativeTitle: draft.nativeTitle.trim() || undefined,
      type: draft.type,
      customTypeName: draft.customTypeName?.trim() || undefined,
      format: draft.format.trim() || meta.defaultFormat,
      origin: draft.origin.trim() || undefined,
      status: draft.status,
      year: draft.year ? Number(draft.year) : null,
      unitsTotal: draft.unitsTotal ? Number(draft.unitsTotal) : null,
      unitLabel: draft.unitLabel.trim() || meta.defaultUnit,
      creator: draft.creator.trim() || 'Independent',
      genres: draft.genres
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean),
      tags: draft.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      description: draft.description.trim(),
      coverImage: draft.coverImage.trim(),
      accentColor: draft.accentColor,
      meanScore: Number(draft.meanScore) || 78,
      sourceLabel: draft.sourceLabel || 'Custom Database Entry',
      externalUrl: draft.externalUrl.trim() || undefined,
    };

    const url = draft.id ? `/api/media/${encodeURIComponent(draft.id)}` : '/api/media';
    const method = draft.id ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { entry?: MediaEntry; db?: DatabasePayload; error?: string };
    if (!res.ok) throw new Error(data.error || 'Save failed');
    if (data.db) setDb(data.db);
    if (data.entry && activeTab !== 'admin') {
      setSelectedId(data.entry.id);
      setActiveTab('browse');
    }
    showToast(draft.id ? 'Database entry updated' : 'Created new database entry');
  };

  const handleDeleteEntry = async (id: string) => {
    const res = await fetch(`/api/media/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = (await res.json()) as { db?: DatabasePayload; error?: string };
    if (!res.ok) return;
    if (data.db) setDb(data.db);
    setSelectedId(null);
    showToast('Entry removed from database');
  };

  const handleCreateCategory = async (cat: {
    label: string;
    plural: string;
    currentVerb: string;
    defaultUnit: string;
    defaultFormat: string;
    accentColor: string;
  }) => {
    const res = await fetch('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cat),
    });
    const data = (await res.json()) as { category?: MediaCategoryDef; db?: DatabasePayload; error?: string };
    if (!res.ok) throw new Error(data.error || 'Failed to add medium');
    if (data.db) setDb(data.db);
    showToast(`Added "${cat.label}" medium`);
  };

  const handleDeleteCategory = async (id: string) => {
    const res = await fetch(`/api/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = (await res.json()) as { db?: DatabasePayload; error?: string };
    if (!res.ok) {
      showToast(data.error || 'Cannot delete medium');
      return;
    }
    if (data.db) setDb(data.db);
    if (focusedType === id) setFocusedType(null);
    showToast('Removed custom medium');
  };

  const selectedEntry = selectedId && db ? db.media.find((m) => m.id === selectedId) ?? null : null;

  return (
    <div className="min-h-screen bg-[#0B1622] text-[#EDF1F5]">
      <TopBar
        activeTab={activeTab}
        focusedCategory={focusedCategory}
        onNavigate={handleNavigate}
        onOpenCreate={() =>
          setEditorState({
            open: true,
            draft: createBlankDraft(categories, focusedCategory),
            isEditing: false,
          })
        }
      />

      <main>
        {loading ? (
          <div className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6">
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 12 }).map((_, idx) => (
                <div key={idx} className="space-y-2">
                  <div className="aspect-[3/4] w-full animate-pulse rounded-md bg-[#151F2E]" />
                  <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#151F2E]" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-[#151F2E]" />
                </div>
              ))}
            </div>
          </div>
        ) : loadError || !db ? (
          <div className="mx-auto max-w-lg px-4 py-20 text-center">
            <p className="font-display text-lg font-semibold text-[#EDF1F5]">
              Database connection unavailable
            </p>
            <p className="mt-1.5 text-sm text-[#8BA0B2]">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchDb()}
              className="mt-5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : selectedEntry ? (
          <MediaDetailView
            categories={categories}
            entry={selectedEntry}
            allMedia={db.media}
            listItem={db.list[selectedEntry.id]}
            onBack={() => setSelectedId(null)}
            onSelectEntry={handleSelectEntry}
            onSaveListItem={handleSaveListItem}
            onRemoveListItem={handleRemoveListItem}
            onEditEntry={(entry) =>
              setEditorState({ open: true, draft: entryToDraft(entry), isEditing: true })
            }
            onDeleteEntry={handleDeleteEntry}
          />
        ) : activeTab === 'browse' ? (
          <BrowseView
            categories={categories}
            focusedCategory={focusedCategory}
            media={db.media}
            userList={db.list}
            searchRef={searchInputRef}
            onSelectEntry={handleSelectEntry}
            onQuickListUpdate={handleQuickListUpdate}
            onOpenImport={() => handleNavigate('import')}
            onOpenCreate={() =>
              setEditorState({
                open: true,
                draft: createBlankDraft(categories, focusedCategory),
                isEditing: false,
              })
            }
            onOpenManageCategories={() => setCategoriesModalOpen(true)}
            onSetFocusedType={setFocusedType}
          />
        ) : activeTab === 'mylist' ? (
          <MyListView
            categories={categories}
            focusedCategory={focusedCategory}
            media={db.media}
            userList={db.list}
            onSelectEntry={handleSelectEntry}
            onSaveListItem={handleSaveListItem}
            onRemoveListItem={handleRemoveListItem}
            onGoBrowse={() => handleNavigate('browse')}
          />
        ) : activeTab === 'import' ? (
          <ImportScrapeView
            categories={categories}
            focusedCategory={focusedCategory}
            existingMedia={db.media}
            onImportDirect={handleImportDirect}
            onCustomizeDraft={(candidate) =>
              setEditorState({ open: true, draft: candidateToDraft(candidate), isEditing: false })
            }
          />
        ) : activeTab === 'stats' ? (
          <StatsView
            categories={categories}
            focusedCategory={focusedCategory}
            media={db.media}
            userList={db.list}
            onOpenAdmin={() => handleNavigate('admin')}
          />
        ) : activeTab === 'admin' ? (
          <AdminPanel
            categories={categories}
            media={db.media}
            userList={db.list}
            activity={db.activity}
            focusedCategory={focusedCategory}
            onRefreshDb={fetchDb}
            onSelectEntry={handleSelectEntry}
            onEditEntry={(entry) =>
              setEditorState({ open: true, draft: entryToDraft(entry), isEditing: true })
            }
            onOpenCreate={() =>
              setEditorState({
                open: true,
                draft: createBlankDraft(categories, focusedCategory),
                isEditing: false,
              })
            }
            onSetFocusedType={setFocusedType}
            onShowToast={showToast}
          />
        ) : (
          <ActivityView
            categories={categories}
            focusedCategory={focusedCategory}
            activity={db.activity}
            onSelectEntry={handleSelectEntry}
          />
        )}
      </main>

      {editorState.open && (
        <EntryEditorModal
          categories={categories}
          initialDraft={editorState.draft}
          isEditing={editorState.isEditing}
          onClose={() => setEditorState((prev) => ({ ...prev, open: false }))}
          onSubmit={handleSubmitEditor}
        />
      )}

      {categoriesModalOpen && db && (
        <CategoryManagerModal
          categories={categories}
          media={db.media}
          onClose={() => setCategoriesModalOpen(false)}
          onCreateCategory={handleCreateCategory}
          onDeleteCategory={handleDeleteCategory}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-md border border-[#243447] bg-[#151F2E] px-4 py-2.5 text-xs font-medium text-[#EDF1F5] shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
