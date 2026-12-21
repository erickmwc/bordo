import { useLiveQuery } from 'dexie-react-hooks';
import {
  Eye,
  FileText,
  Image as ImageIcon,
  Lock,
  Plus,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import {
  evaluateTripHealth,
  formatBytes,
  newId,
  nowIso,
  type DocumentType,
  type TripDocument,
} from '@bordo/core';
import { EmptyState } from '@/components/signature/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { db } from '@/db/database';
import { createRecord, softDeleteRecord } from '@/db/mutations';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';

const DOC_TYPES: DocumentType[] = [
  'passport',
  'insurance',
  'boarding_pass',
  'voucher',
  'ticket',
  'visa',
  'other',
];

export function DocumentsPage() {
  const { tripId = '' } = useParams();
  const { t } = useTranslation();

  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);
  const destinations = useLiveQuery(
    () =>
      db.destinations
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .toArray(),
    [tripId],
  );
  const reservations = useLiveQuery(
    () =>
      db.reservations
        .where('tripId')
        .equals(tripId)
        .filter((r) => !r.deletedAt)
        .toArray(),
    [tripId],
  );
  const items = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
        .toArray(),
    [tripId],
  );
  const checklistItems = useLiveQuery(
    () =>
      db.checklist_items
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );
  const documents = useLiveQuery(
    () =>
      db.documents
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .reverse()
        .sortBy('createdAt'),
    [tripId],
  );

  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [personName, setPersonName] = useState('');
  const [type, setType] = useState<DocumentType>('voucher');
  const [expiresAt, setExpiresAt] = useState('');
  const [localOnly, setLocalOnly] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Visualizador em tela cheia offline
  const [viewerDoc, setViewerDoc] = useState<TripDocument | null>(null);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [boardingMode, setBoardingMode] = useState(false);

  useEffect(() => {
    let activeUrl: string | null = null;
    if (!viewerDoc) {
      setViewerUrl(null);
      setBoardingMode(false);
      return;
    }

    void (async () => {
      const entry = await db.file_blobs.get(viewerDoc.blobId);
      if (entry) {
        activeUrl = URL.createObjectURL(entry.data);
        setViewerUrl(activeUrl);
      }
    })();

    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [viewerDoc]);

  const health = useMemo(() => {
    if (!trip) return null;
    return evaluateTripHealth({
      trip,
      destinations: destinations ?? [],
      reservations: reservations ?? [],
      itineraryItems: items ?? [],
      checklistItems: checklistItems ?? [],
    });
  }, [trip, destinations, reservations, items, checklistItems]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    try {
      const blobId = newId();
      await db.file_blobs.put({
        id: blobId,
        mimeType: selectedFile.type || 'application/octet-stream',
        fileName: selectedFile.name,
        size: selectedFile.size,
        data: selectedFile,
        localOnly,
        createdAt: nowIso(),
      });

      await createRecord('documents', {
        tripId,
        personName: personName.trim() || null,
        type,
        title: title.trim() || selectedFile.name,
        fileName: selectedFile.name,
        mimeType: selectedFile.type || 'application/octet-stream',
        fileSize: selectedFile.size,
        blobId,
        remoteFile: null,
        localOnly,
        expiresAt: expiresAt || null,
      });

      setTitle('');
      setPersonName('');
      setExpiresAt('');
      setLocalOnly(false);
      setSelectedFile(null);
      setUploadOpen(false);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (doc: TripDocument) => {
    await softDeleteRecord('documents', doc.id);
    await db.file_blobs.delete(doc.blobId);
  };

  if (!trip) return null;

  return (
    <TripShellLayout tripId={trip.id} tripTitle={trip.title} alertCount={health?.alerts.length ?? 0}>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink">
              {t('documents.title')}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">{t('documents.subtitle')}</p>
          </div>
          <Button onClick={() => setUploadOpen(true)} data-testid="upload-doc-btn">
            <Plus className="h-4 w-4" />
            {t('documents.upload')}
          </Button>
        </div>

        {(documents ?? []).length === 0 ? (
          <EmptyState
            title={t('documents.empty.title')}
            description={t('documents.empty.description')}
            illustration="luggage"
            action={
              <Button onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" />
                {t('documents.upload')}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="documents-grid">
            {(documents ?? []).map((doc) => {
              const isPdf = doc.mimeType.includes('pdf');
              return (
                <Card key={doc.id} data-testid={`document-card-${doc.id}`}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-terracotta/15 text-terracotta">
                        {isPdf ? <FileText className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
                      </span>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Badge>{t(`documents.types.${doc.type}`)}</Badge>
                        {doc.localOnly && (
                          <Badge variant="amber">
                            <Lock className="h-3 w-3" />
                            {t('documents.localOnly')}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div>
                      <h3 className="font-serif text-base font-bold text-ink line-clamp-2">
                        {doc.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-ink-muted truncate">
                        {doc.fileName} · {formatBytes(doc.fileSize)}
                      </p>
                      {doc.personName && (
                        <p className="mt-1 text-xs font-medium text-ink">{doc.personName}</p>
                      )}
                      {doc.expiresAt && (
                        <p className="mt-0.5 tabular-nums text-[11px] text-ink-muted">
                          Validade: {doc.expiresAt}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setViewerDoc(doc)}
                        data-testid={`open-doc-${doc.id}`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Abrir offline
                      </Button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(doc)}
                        aria-label={t('common.delete')}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de upload */}
      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent title={t('documents.upload')}>
          <form onSubmit={(e) => void handleUpload(e)} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('documents.fields.file')}
              </label>
              <Input
                type="file"
                accept="application/pdf,image/*"
                required
                data-testid="doc-file-input"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setSelectedFile(file);
                  if (file && !title) setTitle(file.name.replace(/\.[^.]+$/, ''));
                }}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('documents.fields.title')}
              </label>
              <Input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Apólice Seguro Viagem Schengen"
                data-testid="doc-title-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('documents.fields.type')}
                </label>
                <Select
                  value={type}
                  onChange={(e) => setType(e.target.value as DocumentType)}
                  data-testid="doc-type-select"
                >
                  {DOC_TYPES.map((tp) => (
                    <option key={tp} value={tp}>
                      {t(`documents.types.${tp}`)}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('documents.fields.person')}
                </label>
                <Input
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="Ex.: Erick"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('documents.fields.expiresAt')}
              </label>
              <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-muted/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={localOnly}
                onChange={(e) => setLocalOnly(e.target.checked)}
                data-testid="doc-local-only-checkbox"
                className="mt-0.5 h-4 w-4 accent-terracotta"
              />
              <span className="text-xs">
                <strong className="block text-ink">{t('documents.localOnly')}</strong>
                <span className="text-ink-muted">{t('documents.localOnlyHint')}</span>
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setUploadOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={uploading || !selectedFile} data-testid="doc-submit-btn">
                {t('common.save')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Visualizador em tela cheia 100% offline */}
      {viewerDoc && (
        <div
          data-testid="document-fullscreen-viewer"
          className={`fixed inset-0 z-50 flex flex-col ${
            boardingMode ? 'bg-white text-black' : 'bg-paper text-ink'
          }`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 text-ink">
            <div className="min-w-0">
              <h3 className="font-serif text-base font-bold truncate">{viewerDoc.title}</h3>
              <p className="text-xs text-ink-muted truncate">{viewerDoc.fileName}</p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={boardingMode ? 'primary' : 'secondary'}
                onClick={() => setBoardingMode((v) => !v)}
              >
                <Sun className="h-4 w-4" />
                <span className="hidden sm:inline">{t('documents.boardingBrightness')}</span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setViewerDoc(null)}
                data-testid="close-doc-viewer"
              >
                <X className="h-4 w-4" />
                {t('common.close')}
              </Button>
            </div>
          </div>

          {boardingMode && (
            <div className="bg-amber-soft px-4 py-1.5 text-center text-xs font-medium text-ink">
              {t('documents.brightnessWebNote')}
            </div>
          )}

          <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-auto">
            {!viewerUrl ? (
              <p className="text-sm text-ink-muted">{t('common.loading')}</p>
            ) : viewerDoc.mimeType.includes('pdf') ? (
              <iframe
                src={viewerUrl}
                title={viewerDoc.title}
                data-testid="offline-pdf-iframe"
                className="h-full w-full rounded-xl border border-line bg-white"
              />
            ) : (
              <img
                src={viewerUrl}
                alt={viewerDoc.title}
                className="max-h-full max-w-full rounded-xl object-contain shadow-md"
              />
            )}
          </div>
        </div>
      )}
    </TripShellLayout>
  );
}
