import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileJson,
  Focus,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  RELEASE_STATUS_LABELS,
  getCategoryMeta,
  type ActivityRecord,
  type DatabasePayload,
  type MediaCategoryDef,
  type MediaEntry,
  type ReleaseStatus,
  type UserListItem,
} from '../types.ts';
import { MediaCover } from './MediaCover.tsx';

interface AdminPanelProps {
  categories: MediaCategoryDef[];
  media: MediaEntry[];
  userList: Record<string, UserListItem>;
  activity: ActivityRecord[];
  focusedCategory: MediaCategoryDef | null;
  onRefreshDb: () => Promise<void>;
  onSelectEntry: (id: string) => void;
  onEditEntry: (entry: MediaEntry) => void;
  onOpenCreate: () => void;
  onSetFocusedType: (typeId: string | null) => void;
  onShowToast: (msg: string) => void;
}

type AdminTab = 'overview' | 'catalog' | 'categories' | 'activity' | 'maintenance';
type QualityFilter =
  | 'all'
  | 'missing_cover'
  | 'missing_origin'
  | 'missing_desc'
  | 'missing_units'
  | 'custom'
  | 'duplicates';

interface AdminStatusResponse {
  configuredViaEnv: boolean;
  claimed: boolean;
  needsSetup: boolean;
  authenticated: boolean;
  activeSessions?: number;
}

interface DuplicateGroup {
  key: string;
  title: string;
  entries: Array<{
    id: string;
    title: string;
    type: string;
    year: number | null;
    sourceLabel: string;
    isCustom: boolean;
    listTracked: boolean;
  }>;
}

interface AuditPayload {
  dbStats: {
    dbSizeBytes: number;
    mediaCount: number;
    categoryCount: number;
    listCount: number;
    activityCount: number;
    customCount: number;
    activeSessions: number;
  };
  diagnostics: {
    missingCoverIds: string[];
    missingOriginIds: string[];
    missingDescriptionIds: string[];
    missingUnitsIds: string[];
    duplicateGroups: DuplicateGroup[];
  };
}

const ACCENT_PRESETS = ['#3DB4F2', '#F472B6', '#38BDF8', '#E85D75', '#A78BFA', '#9281F7', '#F79A63', '#4CCA51', '#E1B555'];

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminPanel({
  categories,
  media,
  userList,
  activity,
  focusedCategory,
  onRefreshDb,
  onSelectEntry,
  onEditEntry,
  onOpenCreate,
  onSetFocusedType,
  onShowToast,
}: AdminPanelProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [authed, setAuthed] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  // Auth / First-run forms
  const [passcode, setPasscode] = useState('');
  const [setupPasscode, setSetupPasscode] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Active console state
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [audit, setAudit] = useState<AuditPayload | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Catalog moderation filters & bulk controls
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | ReleaseStatus>('ALL');
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkType, setBulkType] = useState('');
  const [bulkStatus, setBulkStatus] = useState<'' | ReleaseStatus>('');
  const [bulkOrigin, setBulkOrigin] = useState('');
  const [bulkGenre, setBulkGenre] = useState('');
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmRowDeleteId, setConfirmRowDeleteId] = useState<string | null>(null);
  const [dedupeSelection, setDedupeSelection] = useState<Record<string, string>>({});

  // Mediums & categories management
  const [catLabel, setCatLabel] = useState('');
  const [catPlural, setCatPlural] = useState('');
  const [catVerb, setCatVerb] = useState('Watching');
  const [catUnit, setCatUnit] = useState('Episodes');
  const [catFormat, setCatFormat] = useState('Standard');
  const [catAccent, setCatAccent] = useState('#3DB4F2');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatDraft, setEditCatDraft] = useState<MediaCategoryDef | null>(null);
  const [reassigningCatId, setReassigningCatId] = useState<string | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(null);

  // Activity log filters
  const [activitySearch, setActivitySearch] = useState('');
  const [activityKind, setActivityKind] = useState<'ALL' | ActivityRecord['kind']>('ALL');
  const [confirmClearActivity, setConfirmClearActivity] = useState(false);

  // Maintenance, JSON Restore, Security
  const [restoreText, setRestoreText] = useState('');
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');

  const fetchAdminStatus = useCallback(async (currentToken?: string | null) => {
    setStatusLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (currentToken) headers.Authorization = `Bearer ${currentToken}`;
      const res = await fetch('/api/admin/status', { headers });
      if (res.ok) {
        const data = (await res.json()) as AdminStatusResponse;
        setAdminStatus(data);
        if (currentToken && !data.authenticated) {
          setToken(null);
          setAuthed(false);
        }
      }
    } catch {
      // Ignore network hiccup on mount
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchAudit = useCallback(
    async (overrideToken?: string) => {
      const activeToken = overrideToken ?? token;
      if (!activeToken) return;
      setAuditLoading(true);
      try {
        const res = await fetch('/api/admin/audit', {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        if (res.status === 401) {
          setToken(null);
          setAuthed(false);
          onShowToast('Admin session expired. Please sign in again.');
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as AuditPayload;
          setAudit(data);
        }
      } catch {
        // Non-fatal
      } finally {
        setAuditLoading(false);
      }
    },
    [token, onShowToast]
  );

  useEffect(() => {
    void fetchAdminStatus(token);
  }, [fetchAdminStatus, token]);

  useEffect(() => {
    if (authed && token) {
      void fetchAudit(token);
    }
  }, [authed, token, media.length, activity.length, categories.length, fetchAudit]);

  const handleClaimSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (setupPasscode.trim().length < 6) {
      setAuthError('Passcode must be at least 6 characters.');
      return;
    }
    if (setupPasscode.trim() !== setupConfirm.trim()) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: setupPasscode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Failed to initialize admin passcode');
      }
      setToken(data.token);
      setAuthed(true);
      setSetupPasscode('');
      setSetupConfirm('');
      onShowToast('Admin passcode initialized and session unlocked');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) throw new Error(data.error || 'Authentication failed');
      setToken(data.token);
      setAuthed(true);
      setPasscode('');
      onShowToast('Admin session unlocked');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid passcode');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setToken(null);
    setAuthed(false);
    setAudit(null);
    setSelectedIds([]);
    onShowToast('Admin panel locked');
  };

  const syncAll = async () => {
    await onRefreshDb();
    await fetchAudit();
    await fetchAdminStatus(token);
  };

  const duplicateIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const grp of audit?.diagnostics.duplicateGroups ?? []) {
      for (const item of grp.entries) set.add(item.id);
    }
    return set;
  }, [audit]);

  const filteredMedia = useMemo(() => {
    return media.filter((m) => {
      if (filterType !== 'ALL' && m.type !== filterType) return false;
      if (filterStatus !== 'ALL' && m.status !== filterStatus) return false;
      if (qualityFilter === 'missing_cover' && m.coverImage) return false;
      if (qualityFilter === 'missing_origin' && m.origin && m.origin.trim()) return false;
      if (
        qualityFilter === 'missing_desc' &&
        m.description &&
        m.description !== 'No synopsis recorded yet.' &&
        m.description.trim().length >= 24
      ) {
        return false;
      }
      if (qualityFilter === 'missing_units' && m.unitsTotal !== null && m.unitsTotal !== undefined) return false;
      if (qualityFilter === 'custom' && !m.isCustom) return false;
      if (qualityFilter === 'duplicates' && !duplicateIdSet.has(m.id)) return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${m.title} ${m.nativeTitle ?? ''} ${m.creator} ${m.type} ${m.origin ?? ''} ${m.sourceLabel} ${m.genres.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [media, filterType, filterStatus, qualityFilter, duplicateIdSet, search]);

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredMedia.length && filteredMedia.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredMedia.map((m) => m.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkUpdate = async (patch: Record<string, unknown>, successMsg: string) => {
    if (!token || selectedIds.length === 0) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/bulk-update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ids: selectedIds, patch }),
      });
      const data = (await res.json()) as { updatedCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Bulk update failed');
      await syncAll();
      onShowToast(`${successMsg} (${data.updatedCount ?? selectedIds.length} entries)`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Bulk update failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!token || selectedIds.length === 0) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/bulk-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const data = (await res.json()) as { deletedCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Bulk delete failed');
      setSelectedIds([]);
      setConfirmBulkDelete(false);
      await syncAll();
      onShowToast(`Removed ${data.deletedCount ?? 0} entries`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Bulk delete failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteSingle = async (id: string) => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/bulk-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ids: [id] }),
      });
      if (!res.ok) throw new Error('Delete failed');
      setConfirmRowDeleteId(null);
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      await syncAll();
      onShowToast('Entry deleted');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDuplicateEntry = async (id: string) => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/admin/entries/${encodeURIComponent(id)}/duplicate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { entry?: MediaEntry; error?: string };
      if (!res.ok) throw new Error(data.error || 'Duplicate failed');
      await syncAll();
      onShowToast(`Cloned "${data.entry?.title ?? 'entry'}"`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Failed to duplicate');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDedupeGroup = async (group: DuplicateGroup) => {
    if (!token) return;
    const keepId = dedupeSelection[group.key] || group.entries[0]?.id;
    const removeIds = group.entries.map((e) => e.id).filter((id) => id !== keepId);
    if (!keepId || removeIds.length === 0) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/dedupe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ keepId, removeIds }),
      });
      const data = (await res.json()) as { removedCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Deduplication failed');
      await syncAll();
      onShowToast(`Merged "${group.title}" (removed ${data.removedCount ?? removeIds.length} duplicate)`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Deduplication failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !catLabel.trim()) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          label: catLabel.trim(),
          plural: catPlural.trim() || catLabel.trim(),
          currentVerb: catVerb.trim() || 'Tracking',
          defaultUnit: catUnit.trim() || 'Episodes',
          defaultFormat: catFormat.trim() || 'Standard',
          accentColor: catAccent,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to create medium');
      setCatLabel('');
      setCatPlural('');
      await syncAll();
      onShowToast('Created new medium');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveCategoryEdit = async () => {
    if (!token || !editCatDraft) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/admin/categories/${encodeURIComponent(editCatDraft.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editCatDraft),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update medium');
      setEditingCatId(null);
      setEditCatDraft(null);
      await syncAll();
      onShowToast(`Updated "${editCatDraft.label}"`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteEmptyCategory = async (id: string) => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/categories/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Cannot delete medium');
      setConfirmDeleteCatId(null);
      if (focusedCategory?.id === id) onSetFocusedType(null);
      await syncAll();
      onShowToast('Removed medium');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReassignAndDeleteCategory = async (sourceId: string) => {
    if (!token || !reassignTargetId) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/admin/categories/${encodeURIComponent(sourceId)}/reassign-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetCategoryId: reassignTargetId }),
      });
      const data = (await res.json()) as { reassignedCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Reassign failed');
      setReassigningCatId(null);
      setReassignTargetId('');
      if (focusedCategory?.id === sourceId) onSetFocusedType(null);
      await syncAll();
      onShowToast(`Migrated ${data.reassignedCount ?? 0} entries and removed medium`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteActivity = async (id: string) => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/admin/activity/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to delete log');
      await syncAll();
      onShowToast('Removed activity log entry');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleClearAllActivity = async () => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/activity', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to clear logs');
      setConfirmClearActivity(false);
      await syncAll();
      onShowToast('Cleared all activity logs');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const parsedRestorePreview = useMemo(() => {
    if (!restoreText.trim()) return null;
    try {
      const parsed = JSON.parse(restoreText) as Partial<DatabasePayload>;
      if (!parsed || !Array.isArray(parsed.media)) {
        return { error: 'JSON must include a "media" array.' };
      }
      return {
        data: parsed,
        mediaCount: parsed.media.length,
        categoryCount: Array.isArray(parsed.categories) ? parsed.categories.length : 0,
        listCount: parsed.list && typeof parsed.list === 'object' ? Object.keys(parsed.list).length : 0,
        activityCount: Array.isArray(parsed.activity) ? parsed.activity.length : 0,
      };
    } catch {
      return { error: 'Invalid JSON syntax.' };
    }
  }, [restoreText]);

  const handleUploadBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRestoreText(reader.result);
        setConfirmRestore(false);
      }
    };
    reader.readAsText(file);
  };

  const handleExecuteRestore = async () => {
    if (!token || !parsedRestorePreview || 'error' in parsedRestorePreview) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode: restoreMode,
          data: parsedRestorePreview.data,
        }),
      });
      const data = (await res.json()) as {
        summary?: { media: number; categories: number };
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Restore failed');
      setConfirmRestore(false);
      setRestoreText('');
      await syncAll();
      onShowToast(
        `Database ${restoreMode === 'merge' ? 'merged' : 'restored'} (${data.summary?.media ?? 0} entries)`
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (newPwd.trim().length < 6) {
      onShowToast('New passcode must be at least 6 characters');
      return;
    }
    if (newPwd.trim() !== confirmNewPwd.trim()) {
      onShowToast('New passcodes do not match');
      return;
    }
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPasscode: currentPwd.trim(),
          newPasscode: newPwd.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update passcode');
      setCurrentPwd('');
      setNewPwd('');
      setConfirmNewPwd('');
      await fetchAdminStatus(token);
      onShowToast('Admin passcode updated and other sessions revoked');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Failed to update passcode');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/revoke-all', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ includeCurrent: false }),
      });
      if (!res.ok) throw new Error('Failed to revoke sessions');
      await fetchAdminStatus(token);
      await fetchAudit();
      onShowToast('Revoked all other admin sessions');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetDb = async () => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Reset failed');
      setConfirmReset(false);
      setSelectedIds([]);
      await syncAll();
      onShowToast('Database restored to starter catalog');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setActionLoading(false);
    }
  };

  const filteredActivity = useMemo(() => {
    return activity.filter((a) => {
      if (activityKind !== 'ALL' && a.kind !== activityKind) return false;
      if (activitySearch.trim()) {
        const q = activitySearch.trim().toLowerCase();
        return `${a.mediaTitle} ${a.mediaType} ${a.summary} ${a.kind}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [activity, activityKind, activitySearch]);

  const openFilteredCatalog = (quality: QualityFilter) => {
    setQualityFilter(quality);
    setFilterType('ALL');
    setFilterStatus('ALL');
    setSearch('');
    setActiveTab('catalog');
  };

  if (!authed) {
    if (statusLoading && !adminStatus) {
      return (
        <div className="mx-auto max-w-md px-4 py-16">
          <div className="flex items-center justify-center rounded-xl border border-[#243447] bg-[#151F2E] p-10 text-sm text-[#8BA0B2]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
            Checking admin security status...
          </div>
        </div>
      );
    }

    const needsSetup = Boolean(adminStatus?.needsSetup);

    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-xl border border-[#243447] bg-[#151F2E] p-8 shadow-2xl">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-[var(--accent)]">
              {needsSetup ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-[#EDF1F5]">
                {needsSetup ? 'Initialize Admin Passcode' : 'Admin Authentication'}
              </h1>
              <p className="text-xs text-[#8BA0B2]">
                {needsSetup
                  ? 'First-run security setup: choose an admin passcode for this database.'
                  : 'Enter your admin passcode to unlock management controls.'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 rounded-md border border-[#E85D75]/40 bg-[#E85D75]/15 px-3 py-2 text-xs text-[#F4A6B4]">
              {authError}
            </div>
          )}

          {needsSetup ? (
            <form onSubmit={(e) => void handleClaimSetup(e)} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#8BA0B2]">
                  Create Admin Passcode
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={setupPasscode}
                    onChange={(e) => setSetupPasscode(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2.5 pl-9 pr-3 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#8BA0B2]">
                  Confirm Passcode
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={setupConfirm}
                    onChange={(e) => setSetupConfirm(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2.5 pl-9 pr-3 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-[#7D93A8]">
                Stored salted and hashed on the server. You can also override it anytime by setting{' '}
                <code className="text-[var(--accent)]">OMNILIST_ADMIN_KEY</code> in Secrets.
              </p>

              <button
                type="submit"
                disabled={authLoading || setupPasscode.trim().length < 6}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
              >
                {authLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                <span>Set Passcode & Unlock</span>
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#8BA0B2]">Admin Passcode</label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
                  <input
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter admin passcode"
                    className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2.5 pl-9 pr-3 text-sm text-[#EDF1F5] placeholder-[#647A90] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#7D93A8]">
                  {adminStatus?.configuredViaEnv
                    ? 'Protected by OMNILIST_ADMIN_KEY environment secret.'
                    : 'Protected by server-stored admin passcode.'}
                </p>
              </div>

              <button
                type="submit"
                disabled={authLoading || !passcode.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
              >
                {authLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
                <span>Unlock Admin Panel</span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const issueCount =
    (audit?.diagnostics.missingCoverIds.length ?? 0) +
    (audit?.diagnostics.missingOriginIds.length ?? 0) +
    (audit?.diagnostics.missingDescriptionIds.length ?? 0) +
    (audit?.diagnostics.duplicateGroups.length ?? 0);

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 border-b border-[#1E2B3A] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#EDF1F5]">
              Admin Control Center
            </h1>
            <span className="rounded border border-[#243447] bg-[#151F2E] px-2 py-0.5 font-mono text-[11px] text-[var(--accent)] tabular-nums">
              {audit ? formatBytes(audit.dbStats.dbSizeBytes) : `${media.length} records`}
            </span>
          </div>
          <p className="mt-1 text-sm text-[#8BA0B2]">
            Catalog auditing, bulk moderation, medium configuration, log controls, and JSON backup management.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Entry</span>
          </button>
          <button
            type="button"
            onClick={() => void syncAll()}
            disabled={auditLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#243447] bg-[#151F2E] px-3.5 py-2 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
            <span>Sync & Audit</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E85D75]/40 bg-[#E85D75]/15 px-3.5 py-2 text-xs font-medium text-[#F4A6B4] hover:bg-[#E85D75]/25 cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Lock Admin</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="mb-6 flex items-center gap-2 overflow-x-auto border-b border-[#1E2B3A] pb-4">
        {(
          [
            ['overview', 'Overview & Audit', Sparkles],
            ['catalog', `Catalog (${media.length})`, Database],
            ['categories', `Mediums (${categories.length})`, Layers],
            ['activity', `Activity Logs (${activity.length})`, Activity],
            ['maintenance', 'Backup & Security', Shield],
          ] as Array<[AdminTab, string, typeof Sparkles]>
        ).map(([tabId, label, Icon]) => {
          const active = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border border-[#1E2B3A] bg-[#151F2E] text-[#8BA0B2] hover:text-[#EDF1F5]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & AUDIT */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
              <p className="text-xs text-[#8BA0B2]">Catalog Footprint</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#EDF1F5] tabular-nums">
                {audit ? formatBytes(audit.dbStats.dbSizeBytes) : '—'}
              </p>
              <p className="mt-1 text-xs text-[#6E859B]">
                {media.length} entries · {categories.length} mediums
              </p>
            </div>

            <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
              <p className="text-xs text-[#8BA0B2]">Custom / Imported</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[var(--accent)] tabular-nums">
                {media.filter((m) => m.isCustom).length}
              </p>
              <p className="mt-1 text-xs text-[#6E859B]">Added via UI, API, or scraper</p>
            </div>

            <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
              <p className="text-xs text-[#8BA0B2]">Catalog Health Flags</p>
              <p
                className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                  issueCount > 0 ? 'text-[#E1B555]' : 'text-[#4CCA51]'
                }`}
              >
                {issueCount}
              </p>
              <p className="mt-1 text-xs text-[#6E859B]">Metadata gaps or duplicates</p>
            </div>

            <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
              <p className="text-xs text-[#8BA0B2]">Tracking & Sessions</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#EDF1F5] tabular-nums">
                {Object.keys(userList).length}
              </p>
              <p className="mt-1 text-xs text-[#6E859B]">
                List items · {audit?.dbStats.activeSessions ?? 1} active session
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Diagnostics */}
            <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-[#EDF1F5]">
                  Metadata Quality Diagnostics
                </h2>
                <span className="text-xs text-[#8BA0B2]">Click any row to filter & fix</span>
              </div>

              <div className="divide-y divide-[#1E2B3A] rounded-md border border-[#1E2B3A] bg-[#0B1622]">
                {(
                  [
                    [
                      'missing_cover',
                      'Missing Cover Image URL',
                      audit?.diagnostics.missingCoverIds.length ?? 0,
                      'Entries relying on geometric fallback artwork',
                    ],
                    [
                      'missing_origin',
                      'Missing Country / Origin',
                      audit?.diagnostics.missingOriginIds.length ?? 0,
                      'Recommended for Donghua / Drama regional filtering',
                    ],
                    [
                      'missing_desc',
                      'Stub or Short Synopsis',
                      audit?.diagnostics.missingDescriptionIds.length ?? 0,
                      'Descriptions under 24 characters',
                    ],
                    [
                      'missing_units',
                      'Missing Episode / Unit Count',
                      audit?.diagnostics.missingUnitsIds.length ?? 0,
                      'Entries with unknown total units',
                    ],
                  ] as Array<[QualityFilter, string, number, string]>
                ).map(([qKey, title, count, hint]) => (
                  <button
                    key={qKey}
                    type="button"
                    onClick={() => openFilteredCatalog(qKey)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-[#132030] transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#EDF1F5]">{title}</p>
                      <p className="text-[11px] text-[#7D93A8]">{hint}</p>
                    </div>
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        count > 0 ? 'text-[#E1B555]' : 'text-[#4CCA51]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Medium Snapshot & Quick Focus */}
            <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-[#EDF1F5]">
                  Medium Coverage & Focus Control
                </h2>
                {focusedCategory && (
                  <button
                    type="button"
                    onClick={() => onSetFocusedType(null)}
                    className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Exit Focus ({focusedCategory.label})
                  </button>
                )}
              </div>

              <div className="divide-y divide-[#1E2B3A] rounded-md border border-[#1E2B3A] bg-[#0B1622]">
                {categories.map((cat) => {
                  const count = media.filter((m) => m.type === cat.id).length;
                  const isFocused = focusedCategory?.id === cat.id;
                  return (
                    <div key={cat.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: cat.accentColor }}
                        />
                        <span className="font-medium text-[#EDF1F5] truncate">{cat.label}</span>
                        <span className="font-mono text-[#7D93A8] tabular-nums">{count}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setFilterType(cat.id);
                            setQualityFilter('all');
                            setActiveTab('catalog');
                          }}
                          className="rounded border border-[#243447] px-2.5 py-1 text-[11px] text-[#B7C6D4] hover:border-[var(--accent)] hover:text-[#EDF1F5] cursor-pointer"
                        >
                          Moderate
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetFocusedType(isFocused ? null : cat.id)}
                          className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                            isFocused
                              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                              : 'border border-[#243447] text-[#8BA0B2] hover:text-[#EDF1F5]'
                          }`}
                        >
                          {isFocused ? 'Focused' : 'Go All-In'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Duplicate Title Detector */}
          <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#EDF1F5]">
                  Duplicate Title Detector
                </h2>
                <p className="text-xs text-[#8BA0B2]">
                  Select which entry to keep when identical normalized titles appear; tracking progress is preserved automatically.
                </p>
              </div>
              <span className="font-mono text-xs text-[#8BA0B2] tabular-nums">
                {audit?.diagnostics.duplicateGroups.length ?? 0} groups
              </span>
            </div>

            {!audit || audit.diagnostics.duplicateGroups.length === 0 ? (
              <div className="rounded-md border border-[#1E2B3A] bg-[#0B1622] px-4 py-6 text-center text-xs text-[#8BA0B2]">
                No duplicate titles detected in the database.
              </div>
            ) : (
              <div className="space-y-3">
                {audit.diagnostics.duplicateGroups.map((group) => {
                  const chosenId = dedupeSelection[group.key] || group.entries[0].id;
                  return (
                    <div
                      key={group.key}
                      className="rounded-md border border-[#243447] bg-[#0B1622] p-4"
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 text-[#E1B555]" />
                          <span className="text-sm font-semibold text-[#EDF1F5]">{group.title}</span>
                          <span className="font-mono text-xs text-[#8BA0B2]">
                            ({group.entries.length} records)
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => void handleDedupeGroup(group)}
                          className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 cursor-pointer"
                        >
                          Keep Selected & Merge
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {group.entries.map((item) => (
                          <label
                            key={item.id}
                            className={`flex cursor-pointer items-start gap-2.5 rounded border px-3 py-2 text-xs ${
                              chosenId === item.id
                                ? 'border-[var(--accent)] bg-[#151F2E]'
                                : 'border-[#1E2B3A] bg-[#0F1B29]'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`dedupe-${group.key}`}
                              checked={chosenId === item.id}
                              onChange={() =>
                                setDedupeSelection((prev) => ({ ...prev, [group.key]: item.id }))
                              }
                              className="mt-0.5 accent-[var(--accent)]"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-[#EDF1F5] truncate">{item.title}</p>
                              <p className="text-[11px] text-[#8BA0B2]">
                                {getCategoryMeta(categories, item.type).label} · {item.year ?? 'Year N/A'} ·{' '}
                                {item.sourceLabel}
                                {item.listTracked ? ' · Tracked' : ''}
                              </p>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: CATALOG MODERATION */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          {/* Filter Controls */}
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, creator, origin, genre, source..."
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2 pl-9 pr-3 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by medium"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="ALL">All Mediums ({media.length})</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by release status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'ALL' | ReleaseStatus)}
              className="rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="ALL">All Release Statuses</option>
              {(Object.keys(RELEASE_STATUS_LABELS) as ReleaseStatus[]).map((st) => (
                <option key={st} value={st}>
                  {RELEASE_STATUS_LABELS[st]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by data quality"
              value={qualityFilter}
              onChange={(e) => setQualityFilter(e.target.value as QualityFilter)}
              className="rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="all">All Quality Checks</option>
              <option value="missing_cover">Missing Cover Image</option>
              <option value="missing_origin">Missing Origin / Country</option>
              <option value="missing_desc">Stub Synopsis</option>
              <option value="missing_units">Missing Unit Count</option>
              <option value="custom">Custom / Imported Only</option>
              <option value="duplicates">Duplicate Titles Only</option>
            </select>
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.length > 0 && (
            <div className="rounded-lg border border-[var(--accent)]/40 bg-[#151F2E] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#EDF1F5]">
                  <span className="font-mono text-[var(--accent)] tabular-nums">{selectedIds.length}</span>
                  <span>entries selected for bulk operation</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([]);
                    setConfirmBulkDelete(false);
                  }}
                  className="text-xs text-[#8BA0B2] hover:text-[#EDF1F5] cursor-pointer"
                >
                  Clear Selection
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-5">
                <div className="flex gap-1.5">
                  <select
                    aria-label="Bulk reassign medium"
                    value={bulkType}
                    onChange={(e) => setBulkType(e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                  >
                    <option value="">Move to Medium...</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!bulkType || actionLoading}
                    onClick={() => void handleBulkUpdate({ type: bulkType }, 'Reassigned medium')}
                    className="rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1.5 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <select
                    aria-label="Bulk set release status"
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value as '' | ReleaseStatus)}
                    className="min-w-0 flex-1 rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                  >
                    <option value="">Set Status...</option>
                    {(Object.keys(RELEASE_STATUS_LABELS) as ReleaseStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {RELEASE_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!bulkStatus || actionLoading}
                    onClick={() => void handleBulkUpdate({ status: bulkStatus }, 'Updated release status')}
                    className="rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1.5 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={bulkOrigin}
                    onChange={(e) => setBulkOrigin(e.target.value)}
                    placeholder="Set Origin (e.g. China)"
                    className="min-w-0 flex-1 rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                  />
                  <button
                    type="button"
                    disabled={!bulkOrigin.trim() || actionLoading}
                    onClick={() => {
                      void handleBulkUpdate({ origin: bulkOrigin.trim() }, 'Updated origin');
                      setBulkOrigin('');
                    }}
                    className="rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1.5 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer"
                  >
                    Set
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={bulkGenre}
                    onChange={(e) => setBulkGenre(e.target.value)}
                    placeholder="Add Genre tag..."
                    className="min-w-0 flex-1 rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                  />
                  <button
                    type="button"
                    disabled={!bulkGenre.trim() || actionLoading}
                    onClick={() => {
                      void handleBulkUpdate({ addGenre: bulkGenre.trim() }, 'Added genre');
                      setBulkGenre('');
                    }}
                    className="rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1.5 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                <div className="flex items-center justify-end">
                  {!confirmBulkDelete ? (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => setConfirmBulkDelete(true)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#E85D75] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d94b63] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Selected ({selectedIds.length})</span>
                    </button>
                  ) : (
                    <div className="flex w-full items-center gap-1.5">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => void handleBulkDelete()}
                        className="flex-1 rounded-md bg-[#E85D75] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Confirm ({selectedIds.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBulkDelete(false)}
                        className="rounded-md border border-[#243447] px-2.5 py-1.5 text-xs text-[#8BA0B2] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Catalog Table */}
          <div className="overflow-x-auto rounded-lg border border-[#1E2B3A] bg-[#151F2E]">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#1E2B3A] text-xs font-medium text-[#8BA0B2]">
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all visible entries"
                      checked={selectedIds.length === filteredMedia.length && filteredMedia.length > 0}
                      onChange={toggleSelectAll}
                      className="rounded border-[#243447] bg-[#0B1622] accent-[var(--accent)]"
                    />
                  </th>
                  <th className="px-4 py-3">Entry</th>
                  <th className="px-4 py-3">Medium</th>
                  <th className="px-4 py-3">Origin</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Score</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C2836]">
                {filteredMedia.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-xs text-[#8BA0B2]">
                      No catalog records match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredMedia.map((m) => {
                    const meta = getCategoryMeta(categories, m.type);
                    const selected = selectedIds.includes(m.id);
                    const confirmingRow = confirmRowDeleteId === m.id;
                    return (
                      <tr key={m.id} className="hover:bg-[#1A2738] transition-colors">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${m.title}`}
                            checked={selected}
                            onChange={() => toggleSelectOne(m.id)}
                            className="rounded border-[#243447] bg-[#0B1622] accent-[var(--accent)]"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <div className="h-11 w-8 shrink-0 overflow-hidden rounded border border-[#243447] bg-[#0B1622]">
                              <MediaCover entry={m} categories={categories} />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onSelectEntry(m.id)}
                                className="font-medium text-[#EDF1F5] hover:text-[var(--accent)] text-left line-clamp-1 cursor-pointer"
                              >
                                {m.title}
                              </button>
                              <p className="text-[11px] text-[#7D93A8] truncate">
                                {m.format} · {m.year ?? 'Year N/A'} · {m.creator}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#B7C6D4] whitespace-nowrap">{meta.label}</td>
                        <td className="px-4 py-3 text-xs text-[#8BA0B2] whitespace-nowrap">{m.origin || '—'}</td>
                        <td className="px-4 py-3 text-xs text-[#8BA0B2] whitespace-nowrap">
                          {RELEASE_STATUS_LABELS[m.status]}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#8BA0B2] max-w-[160px] truncate">
                          {m.sourceLabel}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-[var(--accent)] tabular-nums">
                          {m.meanScore}%
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {confirmingRow ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => void handleDeleteSingle(m.id)}
                                className="rounded bg-[#E85D75] px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRowDeleteId(null)}
                                className="rounded border border-[#243447] px-2 py-1 text-[11px] text-[#8BA0B2] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="View Dossier"
                                onClick={() => onSelectEntry(m.id)}
                                className="rounded p-1.5 text-[#8BA0B2] hover:bg-[#0B1622] hover:text-[#EDF1F5] cursor-pointer"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Edit Entry"
                                onClick={() => onEditEntry(m)}
                                className="rounded p-1.5 text-[#8BA0B2] hover:bg-[#0B1622] hover:text-[var(--accent)] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Clone Entry"
                                onClick={() => void handleDuplicateEntry(m.id)}
                                className="rounded p-1.5 text-[#8BA0B2] hover:bg-[#0B1622] hover:text-[#EDF1F5] cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Delete Entry"
                                onClick={() => setConfirmRowDeleteId(m.id)}
                                className="rounded p-1.5 text-[#8BA0B2] hover:bg-[#0B1622] hover:text-[#E85D75] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: MEDIUMS & CATEGORIES */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleCreateCategory(e)}
            className="space-y-4 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5 lg:col-span-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold text-[#EDF1F5]">Create New Medium</h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8BA0B2]">Singular Name</label>
              <input
                type="text"
                required
                value={catLabel}
                onChange={(e) => setCatLabel(e.target.value)}
                placeholder="e.g. C-Drama, Visual Novel, Podcast"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8BA0B2]">Plural Label</label>
              <input
                type="text"
                value={catPlural}
                onChange={(e) => setCatPlural(e.target.value)}
                placeholder="e.g. C-Dramas, Visual Novels"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#8BA0B2]">Tracking Verb</label>
                <input
                  type="text"
                  value={catVerb}
                  onChange={(e) => setCatVerb(e.target.value)}
                  placeholder="Watching / Playing"
                  className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#8BA0B2]">Default Unit</label>
                <input
                  type="text"
                  value={catUnit}
                  onChange={(e) => setCatUnit(e.target.value)}
                  placeholder="Episodes / Chapters"
                  className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8BA0B2]">Default Format</label>
              <input
                type="text"
                value={catFormat}
                onChange={(e) => setCatFormat(e.target.value)}
                placeholder="Drama Series / ONA / Standard"
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-sm text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#8BA0B2]">Accent Color</label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select accent ${hex}`}
                    onClick={() => setCatAccent(hex)}
                    className={`h-6 w-6 rounded border cursor-pointer ${
                      catAccent.toLowerCase() === hex.toLowerCase()
                        ? 'border-white scale-110'
                        : 'border-[#243447]'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  type="text"
                  value={catAccent}
                  onChange={(e) => setCatAccent(e.target.value)}
                  className="w-24 rounded-md border border-[#243447] bg-[#0B1622] px-2.5 py-1 font-mono text-xs text-[#EDF1F5]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={actionLoading || !catLabel.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Medium</span>
            </button>
          </form>

          <div className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5 lg:col-span-8">
            <h2 className="mb-3 font-display text-base font-semibold text-[#EDF1F5]">
              Managed Mediums & Schema Defaults
            </h2>
            <div className="divide-y divide-[#1E2B3A] rounded-md border border-[#1E2B3A] bg-[#0B1622]">
              {categories.map((cat) => {
                const count = media.filter((m) => m.type === cat.id).length;
                const isEditing = editingCatId === cat.id && editCatDraft;
                const isReassigning = reassigningCatId === cat.id;
                const isConfirmDelete = confirmDeleteCatId === cat.id;
                const isFocused = focusedCategory?.id === cat.id;

                return (
                  <div key={cat.id} className="p-4 text-xs">
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <input
                            type="text"
                            value={editCatDraft.label}
                            onChange={(e) => setEditCatDraft({ ...editCatDraft, label: e.target.value })}
                            placeholder="Label"
                            className="rounded border border-[#243447] bg-[#151F2E] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                          />
                          <input
                            type="text"
                            value={editCatDraft.plural}
                            onChange={(e) => setEditCatDraft({ ...editCatDraft, plural: e.target.value })}
                            placeholder="Plural"
                            className="rounded border border-[#243447] bg-[#151F2E] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                          />
                          <input
                            type="text"
                            value={editCatDraft.currentVerb}
                            onChange={(e) => setEditCatDraft({ ...editCatDraft, currentVerb: e.target.value })}
                            placeholder="Verb"
                            className="rounded border border-[#243447] bg-[#151F2E] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <input
                            type="text"
                            value={editCatDraft.defaultUnit}
                            onChange={(e) => setEditCatDraft({ ...editCatDraft, defaultUnit: e.target.value })}
                            placeholder="Unit"
                            className="rounded border border-[#243447] bg-[#151F2E] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                          />
                          <input
                            type="text"
                            value={editCatDraft.defaultFormat}
                            onChange={(e) => setEditCatDraft({ ...editCatDraft, defaultFormat: e.target.value })}
                            placeholder="Default Format"
                            className="rounded border border-[#243447] bg-[#151F2E] px-2.5 py-1.5 text-xs text-[#EDF1F5]"
                          />
                          <input
                            type="text"
                            value={editCatDraft.accentColor}
                            onChange={(e) => setEditCatDraft({ ...editCatDraft, accentColor: e.target.value })}
                            placeholder="#3DB4F2"
                            className="rounded border border-[#243447] bg-[#151F2E] px-2.5 py-1.5 font-mono text-xs text-[#EDF1F5]"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => void handleSaveCategoryEdit()}
                            className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Save Medium</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(null);
                              setEditCatDraft(null);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-[#243447] px-3 py-1.5 text-xs text-[#8BA0B2] cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="h-3.5 w-3.5 rounded-sm shrink-0"
                            style={{ backgroundColor: cat.accentColor }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#EDF1F5]">{cat.label}</span>
                              <span className="font-mono text-[11px] text-[#7D93A8] tabular-nums">
                                ({count} {count === 1 ? 'entry' : 'entries'})
                              </span>
                            </div>
                            <p className="text-[11px] text-[#8BA0B2]">
                              Plural: {cat.plural} · Verb: {cat.currentVerb} · Unit: {cat.defaultUnit} · Format:{' '}
                              {cat.defaultFormat}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSetFocusedType(isFocused ? null : cat.id)}
                            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                              isFocused
                                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                : 'border border-[#243447] text-[#B7C6D4] hover:border-[var(--accent)]'
                            }`}
                          >
                            <Focus className="h-3 w-3" />
                            <span>{isFocused ? 'Focused' : 'Focus'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setEditCatDraft({ ...cat });
                              setReassigningCatId(null);
                              setConfirmDeleteCatId(null);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-[#243447] px-2.5 py-1 text-[11px] text-[#B7C6D4] hover:border-[var(--accent)] cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>

                          {count === 0 ? (
                            isConfirmDelete ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteEmptyCategory(cat.id)}
                                  className="rounded bg-[#E85D75] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCatId(null)}
                                  className="rounded border border-[#243447] px-2 py-1 text-[11px] text-[#8BA0B2] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCatId(cat.id)}
                                className="inline-flex items-center gap-1 rounded border border-[#243447] px-2.5 py-1 text-[11px] text-[#8BA0B2] hover:border-[#E85D75] hover:text-[#E85D75] cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                            )
                          ) : categories.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => {
                                const firstOther = categories.find((c) => c.id !== cat.id)?.id ?? '';
                                setReassigningCatId(isReassigning ? null : cat.id);
                                setReassignTargetId(firstOther);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#243447] px-2.5 py-1 text-[11px] text-[#8BA0B2] hover:border-[#E85D75] hover:text-[#E85D75] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Migrate & Delete</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )}

                    {isReassigning && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded border border-[#E85D75]/40 bg-[#151F2E] p-3">
                        <span className="text-xs text-[#F4A6B4]">
                          Move all {count} {cat.plural} into:
                        </span>
                        <select
                          value={reassignTargetId}
                          onChange={(e) => setReassignTargetId(e.target.value)}
                          className="rounded border border-[#243447] bg-[#0B1622] px-2.5 py-1 text-xs text-[#EDF1F5]"
                        >
                          {categories
                            .filter((c) => c.id !== cat.id)
                            .map((target) => (
                              <option key={target.id} value={target.id}>
                                {target.label}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          disabled={actionLoading || !reassignTargetId}
                          onClick={() => void handleReassignAndDeleteCategory(cat.id)}
                          className="rounded bg-[#E85D75] px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                        >
                          Migrate & Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setReassigningCatId(null)}
                          className="rounded border border-[#243447] px-2.5 py-1 text-xs text-[#8BA0B2] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ACTIVITY LOGS */}
      {activeTab === 'activity' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1 max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E859B]" />
                <input
                  type="text"
                  value={activitySearch}
                  onChange={(e) => setActivitySearch(e.target.value)}
                  placeholder="Filter activity logs..."
                  className="w-full rounded-md border border-[#243447] bg-[#0B1622] py-2 pl-9 pr-3 text-xs text-[#EDF1F5] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter log kind"
                value={activityKind}
                onChange={(e) => setActivityKind(e.target.value as 'ALL' | ActivityRecord['kind'])}
                className="rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-xs text-[#EDF1F5]"
              >
                <option value="ALL">All Event Types</option>
                <option value="added_entry">Created Entry</option>
                <option value="imported_entry">API Import</option>
                <option value="scraped_entry">URL Scrape</option>
                <option value="list_update">List Update</option>
                <option value="progress">Progress</option>
                <option value="favorite">Favorite</option>
              </select>
            </div>

            {activity.length > 0 && (
              <div>
                {!confirmClearActivity ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearActivity(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E85D75]/40 bg-[#E85D75]/15 px-3.5 py-2 text-xs font-medium text-[#F4A6B4] hover:bg-[#E85D75]/25 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear All Logs</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => void handleClearAllActivity()}
                      className="rounded-md bg-[#E85D75] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      Confirm Clear ({activity.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearActivity(false)}
                      className="rounded-md border border-[#243447] px-3 py-2 text-xs text-[#8BA0B2] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="divide-y divide-[#1E2B3A] rounded-lg border border-[#1E2B3A] bg-[#151F2E]">
            {filteredActivity.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-[#8BA0B2]">
                No activity logs match the current filter.
              </div>
            ) : (
              filteredActivity.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#8BA0B2]">
                      <span className="font-semibold text-[var(--accent)]">{item.kind}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getCategoryMeta(categories, item.mediaType).label}</span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => onSelectEntry(item.mediaId)}
                        className="font-medium text-[#EDF1F5] hover:text-[var(--accent)] cursor-pointer truncate"
                      >
                        {item.mediaTitle}
                      </button>
                    </div>
                    <p className="mt-0.5 text-xs text-[#9BB0C4]">{item.summary}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs text-[#6E859B] tabular-nums">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                    <button
                      type="button"
                      title="Delete log entry"
                      disabled={actionLoading}
                      onClick={() => void handleDeleteActivity(item.id)}
                      className="rounded p-1.5 text-[#8BA0B2] hover:bg-[#0B1622] hover:text-[#E85D75] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: BACKUP, RESTORE & SECURITY */}
      {activeTab === 'maintenance' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* JSON Backup & Restore */}
          <div className="space-y-5">
            <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5">
              <h2 className="mb-1 font-display text-base font-semibold text-[#EDF1F5]">Export Backup JSON</h2>
              <p className="mb-4 text-xs text-[#8BA0B2]">
                Download a complete snapshot of categories, media entries, personal lists, and activity history.
              </p>
              <a
                href="/api/export"
                download="omnidb-backup.json"
                className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download omnidb-backup.json</span>
              </a>
            </section>

            <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5 space-y-4">
              <div>
                <h2 className="mb-1 font-display text-base font-semibold text-[#EDF1F5]">
                  Import & Restore JSON Backup
                </h2>
                <p className="text-xs text-[#8BA0B2]">
                  Upload an OmniList JSON export or paste JSON directly to merge records or replace the catalog.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 rounded-md border border-[#243447] bg-[#0B1622] px-3.5 py-2 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Choose .json File</span>
                  <input type="file" accept=".json,application/json" onChange={handleUploadBackupFile} className="hidden" />
                </label>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setRestoreMode('merge')}
                    className={`rounded px-3 py-1.5 font-medium cursor-pointer ${
                      restoreMode === 'merge'
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border border-[#243447] bg-[#0B1622] text-[#8BA0B2]'
                    }`}
                  >
                    Merge Records
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestoreMode('replace')}
                    className={`rounded px-3 py-1.5 font-medium cursor-pointer ${
                      restoreMode === 'replace'
                        ? 'bg-[#E85D75] text-white'
                        : 'border border-[#243447] bg-[#0B1622] text-[#8BA0B2]'
                    }`}
                  >
                    Replace Entire DB
                  </button>
                </div>
              </div>

              <textarea
                rows={5}
                value={restoreText}
                onChange={(e) => {
                  setRestoreText(e.target.value);
                  setConfirmRestore(false);
                }}
                placeholder='Paste backup JSON here ({"categories": [...], "media": [...], "list": {...}})'
                className="w-full rounded-md border border-[#243447] bg-[#0B1622] p-3 font-mono text-xs text-[#EDF1F5] placeholder-[#647A90] focus:border-[var(--accent)] focus:outline-none"
              />

              {parsedRestorePreview && (
                'error' in parsedRestorePreview ? (
                  <p className="text-xs text-[#F4A6B4]">{parsedRestorePreview.error}</p>
                ) : (
                  <div className="rounded-md border border-[#243447] bg-[#0B1622] p-3 text-xs text-[#B7C6D4] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileJson className="h-4 w-4 text-[var(--accent)]" />
                      <span>
                        Valid snapshot: <strong>{parsedRestorePreview.mediaCount}</strong> entries,{' '}
                        <strong>{parsedRestorePreview.categoryCount}</strong> mediums,{' '}
                        <strong>{parsedRestorePreview.listCount}</strong> list items
                      </span>
                    </div>
                  </div>
                )
              )}

              {parsedRestorePreview && !('error' in parsedRestorePreview) && (
                !confirmRestore ? (
                  <button
                    type="button"
                    onClick={() => setConfirmRestore(true)}
                    className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{restoreMode === 'merge' ? 'Preview & Merge Backup' : 'Replace Database from Backup'}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => void handleExecuteRestore()}
                      className="rounded-md bg-[#E85D75] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      Confirm {restoreMode === 'merge' ? 'Merge' : 'Full Replace'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestore(false)}
                      className="rounded-md border border-[#243447] px-3 py-2 text-xs text-[#8BA0B2] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )
              )}
            </section>
          </div>

          {/* Security, Passcode & Danger Zone */}
          <div className="space-y-5">
            <section className="rounded-lg border border-[#1E2B3A] bg-[#151F2E] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#EDF1F5]">
                    Admin Security & Sessions
                  </h2>
                  <p className="text-xs text-[#8BA0B2]">
                    {adminStatus?.configuredViaEnv
                      ? 'Passcode enforced via OMNILIST_ADMIN_KEY environment secret.'
                      : 'Passcode stored as salted scrypt hash on server.'}
                  </p>
                </div>
                <span className="font-mono text-xs text-[var(--accent)] tabular-nums">
                  {adminStatus?.activeSessions ?? 1} active
                </span>
              </div>

              <button
                type="button"
                disabled={actionLoading}
                onClick={() => void handleRevokeOtherSessions()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#243447] bg-[#0B1622] px-3.5 py-2 text-xs font-medium text-[#EDF1F5] hover:border-[var(--accent)] cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Revoke Other Admin Sessions</span>
              </button>

              {!adminStatus?.configuredViaEnv && (
                <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3 border-t border-[#1E2B3A] pt-4">
                  <h3 className="text-xs font-semibold text-[#EDF1F5]">Rotate Admin Passcode</h3>
                  <input
                    type="password"
                    required
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    placeholder="Current passcode"
                    className="w-full rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-xs text-[#EDF1F5]"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPwd}
                      onChange={(e) => setNewPwd(e.target.value)}
                      placeholder="New passcode (min 6)"
                      className="rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-xs text-[#EDF1F5]"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmNewPwd}
                      onChange={(e) => setConfirmNewPwd(e.target.value)}
                      placeholder="Confirm new passcode"
                      className="rounded-md border border-[#243447] bg-[#0B1622] px-3 py-2 text-xs text-[#EDF1F5]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:brightness-110 cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Update Passcode</span>
                  </button>
                </form>
              )}
            </section>

            <section className="rounded-lg border border-[#E85D75]/40 bg-[#151F2E] p-5">
              <h2 className="mb-1 font-display text-base font-semibold text-[#E85D75]">
                Danger Zone · Reset Starter Seed
              </h2>
              <p className="mb-4 text-xs text-[#8BA0B2]">
                Replaces the entire database with the initial curated starter catalog. Export a backup JSON first if you want to keep custom entries or lists.
              </p>

              {!confirmReset ? (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-2 rounded-md bg-[#E85D75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d94b63] cursor-pointer"
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>Reset Database to Starter Seed</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => void handleResetDb()}
                    className="rounded-md bg-[#E85D75] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    Confirm Wipe & Restore Seed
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
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
