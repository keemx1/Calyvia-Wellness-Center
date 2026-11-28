'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  Image as ImageIcon,
  Pencil,
  RefreshCw,
  Save,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from './AuthContext';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const GALLERY_URL = 'https://calyviawellness.co.ke/gallery';
const CATEGORIES = ['Interior', 'Therapy', 'Outdoors', 'Rooms', 'Wellness'];
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_BATCH_FILES = 12;

interface RebuildResult {
  triggered: boolean;
  reason?: string;
}

interface GalleryImage {
  id: string;
  src: string;
  publicUrl: string;
  title: string;
  alt: string;
  altText: string;
  category: string;
  sortOrder: number;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
  storagePath?: string;
  rebuild?: RebuildResult;
}

interface UploadForm {
  category: string;
  sortOrder: string;
  isVisible: boolean;
}

interface PendingImage {
  file: File;
  name: string;
  title: string;
  alt: string;
}

interface EditForm {
  title: string;
  alt: string;
  category: string;
  isVisible: boolean;
}

const EMPTY_UPLOAD: UploadForm = {
  category: CATEGORIES[0],
  sortOrder: '',
  isVisible: true,
};

function titleFromFile(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .slice(0, 120);
}

function rebuildMessage(
  rebuild: RebuildResult | undefined,
  removing = false,
  prefix = 'Saved.',
): string {
  if (!rebuild) return prefix;
  if (rebuild.triggered) {
    return removing
      ? 'Removed. Website rebuild started — the image will disappear in about 1–2 minutes.'
      : `${prefix} Website rebuild started — the gallery will update in about 1–2 minutes.`;
  }
  if (rebuild.reason === 'not_configured') {
    return `${prefix} However, the website rebuild hook is not configured. Ask the administrator to set NETLIFY_CMS_BUILD_HOOK_URL in Coolify.`;
  }
  return `${prefix} However, the automatic website rebuild failed. The change is stored and will appear after the next successful build.`;
}

function compareImages(a: GalleryImage, b: GalleryImage): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
}

function readabilityLabel(image: GalleryImage): string {
  return image.alt || image.altText || image.title;
}

export function GalleryManager() {
  const { token, user } = useAuth();
  const isOwner = user?.role === 'SUPER_ADMIN';

  const [images, setImages] = useState<GalleryImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [uploadForm, setUploadForm] = useState<UploadForm>(EMPTY_UPLOAD);
  const [pendingFiles, setPendingFiles] = useState<PendingImage[]>([]);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({
    title: '',
    alt: '',
    category: CATEGORIES[0],
    isVisible: true,
  });

  const loadImages = useCallback(async () => {
    if (!token || !isOwner) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/cms/gallery`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Could not load gallery images (HTTP ${res.status})`);
      const data: GalleryImage[] = await res.json();
      setImages(Array.isArray(data) ? [...data].sort(compareImages) : []);
    } catch (err: any) {
      setError(err?.message || 'Could not load gallery images.');
    } finally {
      setLoading(false);
    }
  }, [token, isOwner]);

  useEffect(() => {
    loadImages();
  }, [loadImages]);

  const requestError = async (res: Response, fallback: string) => {
    const payload = await res.json().catch(() => ({}));
    return payload?.message || `${fallback} (HTTP ${res.status})`;
  };

  const selectFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []);
    if (selected.length === 0) {
      setPendingFiles([]);
      return;
    }
    if (selected.length > MAX_BATCH_FILES) {
      setError(`Select at most ${MAX_BATCH_FILES} images at once.`);
      setPendingFiles([]);
      return;
    }
    const invalidType = selected.find(
      (item) => !['image/jpeg', 'image/png', 'image/webp'].includes(item.type),
    );
    if (invalidType) {
      setError(`${invalidType.name}: only JPEG, PNG and WebP images are accepted.`);
      setPendingFiles([]);
      return;
    }
    const oversized = selected.find((item) => item.size > MAX_FILE_BYTES);
    if (oversized) {
      setError(`${oversized.name}: images must be 5 MB or smaller.`);
      setPendingFiles([]);
      return;
    }
    setError('');
    setPendingFiles(
      selected.map((item) => ({
        file: item,
        name: item.name,
        title: titleFromFile(item.name),
        alt: '',
      })),
    );
  };

  const updatePending = (index: number, field: 'title' | 'alt', value: string) => {
    setPendingFiles((prev) => prev.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item)));
  };

  const removePending = (index: number) => {
    setPendingFiles((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const uploadImages = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || pendingFiles.length === 0) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const body = new FormData();
      pendingFiles.forEach((item) => {
        body.append('files', item.file);
        body.append('title', item.title.trim());
        body.append('alt', item.alt.trim());
      });
      body.append('category', uploadForm.category);
      body.append('sortOrder', uploadForm.sortOrder || '0');
      body.append('isVisible', String(uploadForm.isVisible));

      const res = await fetch(`${API_URL}/cms/gallery/batch`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      if (!res.ok) throw new Error(await requestError(res, 'Upload failed'));
      const data: { images: GalleryImage[]; count: number; rebuild?: RebuildResult } = await res.json();
      const uploaded = Array.isArray(data.images) ? data.images : [];
      setImages((prev) => [
        ...prev.filter((item) => !uploaded.some((added) => added.id === item.id)),
        ...uploaded,
      ].sort(compareImages));
      const count = data.count || uploaded.length;
      setNotice(
        rebuildMessage(
          data.rebuild,
          false,
          `${count} image${count === 1 ? '' : 's'} uploaded.`,
        ),
      );
      setUploadForm(EMPTY_UPLOAD);
      setPendingFiles([]);
      setFileInputKey((key) => key + 1);
    } catch (err: any) {
      setError(err?.message || 'Could not upload the images.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (image: GalleryImage) => {
    setEditingId(image.id);
    setEditForm({
      title: image.title,
      alt: readabilityLabel(image),
      category: image.category,
      isVisible: image.isVisible,
    });
    setError('');
    setNotice('');
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || !editingId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`${API_URL}/cms/gallery/${editingId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: editForm.title.trim(),
          alt: editForm.alt.trim(),
          category: editForm.category,
          isVisible: editForm.isVisible,
        }),
      });
      if (!res.ok) throw new Error(await requestError(res, 'Update failed'));
      const data: GalleryImage = await res.json();
      setImages((prev) => prev.map((item) => (item.id === data.id ? data : item)).sort(compareImages));
      setNotice(rebuildMessage(data.rebuild));
      setEditingId(null);
    } catch (err: any) {
      setError(err?.message || 'Could not update the image.');
    } finally {
      setSaving(false);
    }
  };

  const toggleVisibility = async (image: GalleryImage) => {
    if (!token) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`${API_URL}/cms/gallery/${image.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isVisible: !image.isVisible }),
      });
      if (!res.ok) throw new Error(await requestError(res, 'Visibility change failed'));
      const data: GalleryImage = await res.json();
      setImages((prev) => prev.map((item) => (item.id === data.id ? data : item)));
      setNotice(rebuildMessage(data.rebuild));
    } catch (err: any) {
      setError(err?.message || 'Could not change image visibility.');
    } finally {
      setSaving(false);
    }
  };

  const removeImage = async (image: GalleryImage) => {
    if (!token) return;
    if (!window.confirm(`Remove "${image.title}" from the website gallery? The website will update after its next rebuild.`)) {
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`${API_URL}/cms/gallery/${image.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(await requestError(res, 'Delete failed'));
      const data: { id: string; rebuild?: RebuildResult } = await res.json();
      setImages((prev) => prev.filter((item) => item.id !== data.id));
      setNotice(rebuildMessage(data.rebuild, true));
    } catch (err: any) {
      setError(err?.message || 'Could not remove the image.');
    } finally {
      setSaving(false);
    }
  };

  const moveImage = async (index: number, direction: -1 | 1) => {
    if (!token) return;
    const ordered = [...images].sort(compareImages);
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const ids = ordered.map((item) => item.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`${API_URL}/cms/gallery/reorder`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error(await requestError(res, 'Reorder failed'));
      const data: { images: GalleryImage[]; rebuild?: RebuildResult } = await res.json();
      setImages(Array.isArray(data.images) ? data.images.sort(compareImages) : ordered);
      setNotice(rebuildMessage(data.rebuild));
    } catch (err: any) {
      setError(err?.message || 'Could not reorder the gallery.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOwner) {
    return (
      <div className="bg-card p-8 rounded-2xl border border-border shadow-card">
        <h2 className="font-serif text-xl font-bold text-foreground">Website Gallery</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Gallery management is restricted to the owner account (SUPER_ADMIN).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-card p-6 sm:p-8 rounded-2xl border border-border shadow-card space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center space-x-3">
            <div className="w-12 h-12 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center">
              <ImageIcon className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-bold text-foreground">Website Gallery</h2>
              <p className="text-xs text-muted-foreground">
                Upload, reorder and remove photos shown on calyviawellness.co.ke/gallery
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadImages}
              className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-border text-xs font-semibold text-foreground hover:bg-surface-subtle"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <a
              href={GALLERY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-border text-xs font-semibold text-foreground hover:bg-surface-subtle"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View live gallery</span>
            </a>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          JPEG, PNG or WebP only, up to 5 MB per image. Every change starts a Netlify rebuild; the
          public gallery updates in about 1–2 minutes.
        </p>
      </div>

      {error && (
        <div className="flex items-start space-x-2 p-4 rounded-xl border border-danger/30 bg-danger/5 text-danger text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start space-x-2 p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      <form
        onSubmit={uploadImages}
        className="bg-card p-6 sm:p-8 rounded-2xl border border-border shadow-card space-y-5"
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="font-serif text-lg font-bold text-foreground">Add images</h3>
            <p className="text-[11px] text-muted-foreground">
              Select up to {MAX_BATCH_FILES} photos at once. Give each one a title and alt text, then upload them together.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving || pendingFiles.length === 0}
            className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 disabled:opacity-60"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>
              {saving
                ? 'Uploading...'
                : pendingFiles.length > 0
                  ? `Upload ${pendingFiles.length} image${pendingFiles.length === 1 ? '' : 's'}`
                  : 'Upload images'}
            </span>
          </button>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-foreground">Image files</span>
          <input
            key={fileInputKey}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={selectFiles}
            className="w-full text-xs text-muted-foreground file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-primary file:text-primary-foreground file:text-xs file:font-semibold"
          />
          <span className="block text-[11px] text-muted-foreground">
            {pendingFiles.length > 0
              ? `${pendingFiles.length} file${pendingFiles.length === 1 ? '' : 's'} selected`
              : 'JPEG, PNG or WebP only, up to 5 MB each.'}
          </span>
        </label>

        {pendingFiles.length > 0 && (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-foreground">Image details</p>
            {pendingFiles.map((item, index) => (
              <div
                key={`${item.name}-${index}`}
                className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end rounded-xl border border-border p-3"
              >
                <label className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-foreground">Title — {item.name}</span>
                  <input
                    value={item.title}
                    onChange={(event) => updatePending(index, 'title', event.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    placeholder="Meditation Garden"
                    maxLength={120}
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-foreground">Alt text</span>
                  <input
                    value={item.alt}
                    onChange={(event) => updatePending(index, 'alt', event.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    placeholder="Shaded garden path with benches"
                    maxLength={200}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => removePending(index)}
                  disabled={saving}
                  className="h-9 w-9 flex items-center justify-center rounded-lg border border-danger/30 text-danger hover:bg-danger/5 disabled:opacity-40"
                  aria-label={`Remove ${item.name}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-foreground">Category for all selected images</span>
            <select
              value={uploadForm.category}
              onChange={(event) => setUploadForm({ ...uploadForm, category: event.target.value })}
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
            >
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-foreground">Starting sort order</span>
            <input
              type="number"
              min={0}
              max={10000}
              value={uploadForm.sortOrder}
              onChange={(event) => setUploadForm({ ...uploadForm, sortOrder: event.target.value })}
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              placeholder="0"
            />
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-foreground">
          <input
            type="checkbox"
            checked={uploadForm.isVisible}
            onChange={(event) => setUploadForm({ ...uploadForm, isVisible: event.target.checked })}
            className="rounded border-border"
          />
          Show these images on the website immediately
        </label>
      </form>

      <div className="bg-card rounded-2xl border border-border shadow-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border">
          <h3 className="font-serif text-lg font-bold text-foreground">
            Gallery images ({images.length})
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Use the arrows to change the order. Hidden images stay stored but do not appear on the site.
          </p>
        </div>
        {loading ? (
          <div className="p-10 text-center text-sm text-muted-foreground">Loading gallery images...</div>
        ) : images.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            No gallery images yet. Upload the first one above.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4 sm:p-5">
            {images.map((image, index) => (
              <div key={image.id} className="rounded-2xl border border-border overflow-hidden bg-background">
                <div className="h-40 bg-surface-subtle overflow-hidden">
                  <img
                    src={image.src}
                    alt={readabilityLabel(image)}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">{image.title}</p>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {image.category}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${
                        image.isVisible
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {image.isVisible ? 'Visible' : 'Hidden'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={saving || index === 0}
                      onClick={() => moveImage(index, -1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-[11px] font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-40"
                      aria-label="Move image earlier"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={saving || index === images.length - 1}
                      onClick={() => moveImage(index, 1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-[11px] font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-40"
                      aria-label="Move image later"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleVisibility(image)}
                      disabled={saving}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-[11px] font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-40"
                    >
                      {image.isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {image.isVisible ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(image)}
                      disabled={saving}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-[11px] font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-40"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => removeImage(image)}
                      disabled={saving}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-danger/30 text-[11px] font-semibold text-danger hover:bg-danger/5 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {editingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={saveEdit}
            className="w-full max-w-lg bg-card rounded-2xl border border-border shadow-xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-serif text-lg font-bold text-foreground">Edit gallery image</h3>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-subtle"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-foreground">Title</span>
                <input
                  value={editForm.title}
                  onChange={(event) => setEditForm({ ...editForm, title: event.target.value })}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                  maxLength={120}
                  required
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-foreground">Alt text</span>
                <input
                  value={editForm.alt}
                  onChange={(event) => setEditForm({ ...editForm, alt: event.target.value })}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                  maxLength={200}
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5">
                  <span className="text-xs font-semibold text-foreground">Category</span>
                  <select
                    value={editForm.category}
                    onChange={(event) => setEditForm({ ...editForm, category: event.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                  >
                    {CATEGORIES.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-foreground pt-6">
                  <input
                    type="checkbox"
                    checked={editForm.isVisible}
                    onChange={(event) => setEditForm({ ...editForm, isVisible: event.target.checked })}
                    className="rounded border-border"
                  />
                  Visible on website
                </label>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="px-4 py-2.5 rounded-xl border border-border text-xs font-semibold text-foreground hover:bg-surface-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
