import { useState } from 'react';
import { Loader2, Plus, Trash2, X } from 'lucide-react';
import type { MediaCategoryDef, MediaEntry } from '../types.ts';

interface CategoryManagerModalProps {
  categories: MediaCategoryDef[];
  media: MediaEntry[];
  onClose: () => void;
  onCreateCategory: (cat: {
    label: string;
    plural: string;
    currentVerb: string;
    defaultUnit: string;
    defaultFormat: string;
    accentColor: string;
  }) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
}

const PRESET_COLORS = ['#3DB4F2', '#F472B6', '#4CCA51', '#E1B555', '#A78BFA', '#F79A63', '#E85D75'];

export function CategoryManagerModal({
  categories,
  media,
  onClose,
  onCreateCategory,
  onDeleteCategory,
}: CategoryManagerModalProps) {
  const [label, setLabel] = useState('');
  const [plural, setPlural] = useState('');
  const [currentVerb, setCurrentVerb] = useState('Watching');
  const [defaultUnit, setDefaultUnit] = useState('Episodes');
  const [defaultFormat, setDefaultFormat] = useState('Series');
  const [accentColor, setAccentColor] = useState('#3DB4F2');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    setError('');
    try {
      await onCreateCategory({
        label: label.trim(),
        plural: plural.trim() || label.trim(),
        currentVerb: currentVerb.trim() || 'Tracking',
        defaultUnit: defaultUnit.trim() || 'Episodes',
        defaultFormat: defaultFormat.trim() || 'Standard',
        accentColor,
      });
      setLabel('');
      setPlural('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add medium');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Media Categories"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#243447] bg-[#151F2E] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1E2B3A] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#EDF1F5]">Customize Mediums</h2>
            <p className="text-xs text-[#8BA0B2]">
              Add any category—Dramas, Donghua, Podcasts, Webnovels, Visual Novels, or Music.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-[#8BA0B2] hover:bg-[#1E2B3A] hover:text-[#EDF1F5] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          <form onSubmit={(e) => void handleAdd(e)} className="space-y-4 rounded-md border border-[#1E2B3A] bg-[#0B1622] p-4">
            <h3 className="text-xs font-semibold text-[#EDF1F5]">Create New Medium</h3>
            {error && (
              <p className="rounded border border-[#E85D75]/40 bg-[#E85D75]/10 px-3 py-1.5 text-xs text-[#F4A6B4]">
                {error}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] text-[#8BA0B2] mb-1">Medium Name *</label>
                <input
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. K-Drama, Podcast, Webnovel"
                  className="w-full rounded border border-[#243447] bg-[#151F2E] px-3 py-1.5 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8BA0B2] mb-1">Plural Label</label>
                <input
                  type="text"
                  value={plural}
                  onChange={(e) => setPlural(e.target.value)}
                  placeholder="e.g. K-Dramas, Podcasts"
                  className="w-full rounded border border-[#243447] bg-[#151F2E] px-3 py-1.5 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] text-[#8BA0B2] mb-1">Tracking Verb</label>
                <input
                  type="text"
                  value={currentVerb}
                  onChange={(e) => setCurrentVerb(e.target.value)}
                  placeholder="Watching / Listening"
                  className="w-full rounded border border-[#243447] bg-[#151F2E] px-3 py-1.5 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8BA0B2] mb-1">Unit Name</label>
                <input
                  type="text"
                  value={defaultUnit}
                  onChange={(e) => setDefaultUnit(e.target.value)}
                  placeholder="Episodes / Chapters"
                  className="w-full rounded border border-[#243447] bg-[#151F2E] px-3 py-1.5 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8BA0B2] mb-1">Default Format</label>
                <input
                  type="text"
                  value={defaultFormat}
                  onChange={(e) => setDefaultFormat(e.target.value)}
                  placeholder="ONA / Web Series"
                  className="w-full rounded border border-[#243447] bg-[#151F2E] px-3 py-1.5 text-sm text-[#EDF1F5] focus:border-[#3DB4F2] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[#8BA0B2]">Accent:</span>
                {PRESET_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select color ${hex}`}
                    onClick={() => setAccentColor(hex)}
                    className={`h-5 w-5 rounded-full border-2 cursor-pointer ${
                      accentColor === hex ? 'border-white scale-110' : 'border-transparent opacity-75'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={saving || !label.trim()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#3DB4F2] px-4 py-1.5 text-xs font-semibold text-[#08121C] hover:bg-[#5AC2F6] disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>Add Medium</span>
              </button>
            </div>
          </form>

          <div>
            <h3 className="text-xs font-semibold text-[#8BA0B2] mb-2.5">
              Active Mediums ({categories.length})
            </h3>
            <div className="divide-y divide-[#1E2B3A] rounded-md border border-[#1E2B3A] bg-[#0B1622]">
              {categories.map((cat) => {
                const count = media.filter((m) => m.type === cat.id).length;
                return (
                  <div key={cat.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: cat.accentColor }}
                      />
                      <span className="font-medium text-[#EDF1F5]">{cat.label}</span>
                      <span className="text-[#6E859B]">
                        {cat.currentVerb} · {cat.defaultUnit}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[#8BA0B2] tabular-nums">{count} entries</span>
                      {count === 0 && (
                        <button
                          type="button"
                          onClick={() => void onDeleteCategory(cat.id)}
                          aria-label={`Delete ${cat.label}`}
                          className="text-[#6E859B] hover:text-[#E85D75] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
