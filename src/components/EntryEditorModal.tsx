import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import {
  getCategoryMeta,
  RELEASE_STATUS_LABELS,
  type MediaCategoryDef,
  type MediaDraft,
  type ReleaseStatus,
} from '../types.ts';

interface EntryEditorModalProps {
  categories: MediaCategoryDef[];
  initialDraft: MediaDraft;
  isEditing: boolean;
  onClose: () => void;
  onSubmit: (draft: MediaDraft) => Promise<void>;
}

export function EntryEditorModal({
  categories,
  initialDraft,
  isEditing,
  onClose,
  onSubmit,
}: EntryEditorModalProps) {
  const [draft, setDraft] = useState<MediaDraft>(initialDraft);
  const [useCustomType, setUseCustomType] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleTypeChange = (nextType: string) => {
    if (nextType === '__custom__') {
      setUseCustomType(true);
      setDraft((prev) => ({ ...prev, customTypeName: prev.customTypeName || '' }));
      return;
    }
    setUseCustomType(false);
    const prevMeta = getCategoryMeta(categories, draft.type);
    const nextMeta = getCategoryMeta(categories, nextType);
    setDraft((prev) => ({
      ...prev,
      type: nextType,
      customTypeName: '',
      unitLabel: prev.unitLabel === prevMeta.defaultUnit ? nextMeta.defaultUnit : prev.unitLabel,
      format: prev.format === prevMeta.defaultFormat ? nextMeta.defaultFormat : prev.format,
      accentColor: nextMeta.accentColor,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      setError('Please enter a title.');
      return;
    }
    if (useCustomType && !draft.customTypeName?.trim()) {
      setError('Please enter a name for your custom medium.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(draft);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit Database Entry' : 'Add Database Entry'}
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#243447] bg-[#151F2E] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#1E2B3A] bg-[#151F2E] px-6 py-4">
          <h2 className="font-display text-lg font-bold text-[#EDF1F5]">
            {isEditing ? 'Edit Database Entry' : 'Add Entry to Database'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-[#8BA0B2] hover:bg-[#1E2B3A] hover:text-[#EDF1F5] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          {error && (
            <div className="rounded border border-[#E85D75]/40 bg-[#E85D75]/10 px-3 py-2 text-xs text-[#F4A6B4]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Title *</label>
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="e.g. Link Click, Nirvana in Fire"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Native / Alt Title</label>
              <input
                type="text"
                value={draft.nativeTitle}
                onChange={(e) => setDraft({ ...draft, nativeTitle: e.target.value })}
                placeholder="Optional original title"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Medium</label>
              <select
                value={useCustomType ? '__custom__' : draft.type}
                onChange={(e) => handleTypeChange(e.target.value)}
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
                <option value="__custom__">+ Create new medium...</option>
              </select>
              {useCustomType && (
                <input
                  type="text"
                  required
                  value={draft.customTypeName || ''}
                  onChange={(e) => setDraft({ ...draft, customTypeName: e.target.value })}
                  placeholder="e.g. C-Drama, Podcast, Webnovel"
                  className="mt-2 w-full rounded-md border border-[#3DB4F2] bg-[#0B1622] px-3 py-1.5 text-xs text-[#EDF1F5] focus:outline-none"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Format</label>
              <input
                type="text"
                value={draft.format}
                onChange={(e) => setDraft({ ...draft, format: e.target.value })}
                placeholder="ONA, K-Drama, Webtoon, Novel"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Origin / Country</label>
              <input
                type="text"
                value={draft.origin}
                onChange={(e) => setDraft({ ...draft, origin: e.target.value })}
                placeholder="e.g. China, South Korea, Japan"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Release Status</label>
              <select
                value={draft.status}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as ReleaseStatus })}
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              >
                {Object.entries(RELEASE_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Release Year</label>
              <input
                type="number"
                value={draft.year}
                onChange={(e) => setDraft({ ...draft, year: e.target.value })}
                placeholder="2025"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 font-mono text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Total Units</label>
              <input
                type="number"
                min={0}
                value={draft.unitsTotal}
                onChange={(e) => setDraft({ ...draft, unitsTotal: e.target.value })}
                placeholder="24"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 font-mono text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Unit Label</label>
              <input
                type="text"
                value={draft.unitLabel}
                onChange={(e) => setDraft({ ...draft, unitLabel: e.target.value })}
                placeholder="Episodes"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">
                Creator / Studio / Network
              </label>
              <input
                type="text"
                value={draft.creator}
                onChange={(e) => setDraft({ ...draft, creator: e.target.value })}
                placeholder="e.g. Bilibili, tvN, A24"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">
                Genres (comma-separated)
              </label>
              <input
                type="text"
                value={draft.genres}
                onChange={(e) => setDraft({ ...draft, genres: e.target.value })}
                placeholder="Fantasy, Romance, Mystery"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Score (1–100)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.meanScore}
                onChange={(e) => setDraft({ ...draft, meanScore: e.target.value })}
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 font-mono text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={draft.tags}
                onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
                placeholder="Xuanhuan, Time Travel, Slow Burn"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Cover Image URL (optional)</label>
              <input
                type="text"
                value={draft.coverImage}
                onChange={(e) => setDraft({ ...draft, coverImage: e.target.value })}
                placeholder="https://... (leave blank for editorial cover)"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#8BA0B2] mb-1">Synopsis / Overview</label>
            <textarea
              rows={4}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="Write a concise summary..."
              className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#1E2B3A] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#243447] px-4 py-2 text-xs font-medium text-[#8BA0B2] hover:text-[#EDF1F5] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-md bg-[#3DB4F2] px-5 py-2 text-xs font-semibold text-[#08121C] hover:bg-[#5AC2F6] disabled:opacity-50 cursor-pointer"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{isEditing ? 'Save Changes' : 'Create Entry'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
