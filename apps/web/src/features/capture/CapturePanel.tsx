import {
  Camera,
  Check,
  Clock,
  Footprints,
  Image as ImageIcon,
  MapPin,
  Navigation,
  Play,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  compareInstants,
  computeTrackDistanceKm,
  detectStepsFromTrackPoints,
  generateSimulatedStayTrack,
  getLocalDateFromIso,
  getLocalTimeFromIso,
  parseTrackImport,
  reconcilePhotosWithSteps,
  type Destination,
  type ItineraryItem,
  type Place,
  type TrackPoint,
  type TripPhoto,
  type TripStep,
} from '@bordo/core';
import { deleteWithFeedback } from '@/components/feedback/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { db } from '@/db/database';
import { createRecord, updateRecord, type Operation } from '@/db/mutations';
import { openExternalNavigation } from '@/map/navigation';
import { CaptureMap } from './CaptureMap';
import { importPhotosWithExif } from './exifImport';
import { saveImportedTrackPoints, type GpsTrackerSnapshot } from './gpsTracker';

function formatDurationMinutes(startedAt: string, endedAt: string): number {
  const diff = new Date(endedAt).getTime() - new Date(startedAt).getTime();
  return Math.max(0, Math.round(diff / 60_000));
}

function PhotoCard({
  photo,
  steps,
  onSaveCaption,
  onChangeStep,
  onDelete,
}: {
  photo: TripPhoto;
  steps: TripStep[];
  onSaveCaption: (photoId: string, caption: string) => Promise<void>;
  onChangeStep: (photoId: string, stepId: string | null) => Promise<void>;
  onDelete: (photo: TripPhoto) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState(photo.caption);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setCaption(photo.caption);
  }, [photo.caption]);

  useEffect(() => {
    let url: string | null = null;
    void (async () => {
      const entry = await db.file_blobs.get(photo.blobId);
      if (entry) {
        url = URL.createObjectURL(entry.data);
        setThumbUrl(url);
      }
    })();
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo.blobId]);

  const handleSave = async () => {
    await onSaveCaption(photo.id, caption.trim());
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1800);
  };

  return (
    <div
      data-testid={`captured-photo-${photo.id}`}
      className="flex flex-col sm:flex-row gap-3 rounded-xl border border-line bg-paper/70 p-3"
    >
      <div className="h-28 w-full sm:h-24 sm:w-28 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted flex items-center justify-center">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={photo.caption || photo.fileName}
            className="h-full w-full object-cover"
          />
        ) : (
          <ImageIcon className="h-6 w-6 text-ink-muted" />
        )}
      </div>

      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
            <span className="font-medium text-ink truncate max-w-[180px]">{photo.fileName}</span>
            <Badge variant="default" className="text-[10px]">
              {getLocalTimeFromIso(photo.takenAt)}
            </Badge>
            {photo.lat !== null && photo.lng !== null && (
              <Badge variant="seagreen" className="text-[10px]">
                {t('capture.photoWithGps')}
              </Badge>
            )}
          </div>
          <button
            type="button"
            onClick={() => void onDelete(photo)}
            aria-label={t('common.delete')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={t('capture.photoCaptionPlaceholder')}
            data-testid={`photo-caption-input-${photo.id}`}
            className="text-xs min-h-9"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void handleSave()}
            data-testid={`photo-caption-save-${photo.id}`}
            className="shrink-0"
          >
            <Check className="h-3.5 w-3.5" />
            {savedFlash ? t('capture.saved') : t('common.save')}
          </Button>
        </div>

        {steps.length > 0 && (
          <div className="flex items-center gap-2">
            <label className="text-[11px] text-ink-muted shrink-0">
              {t('capture.linkedStepLabel')}
            </label>
            <Select
              value={photo.stepId ?? ''}
              onChange={(e) => void onChangeStep(photo.id, e.target.value || null)}
              className="h-8 min-h-8 text-xs py-1"
            >
              <option value="">{t('capture.unlinkedPhoto')}</option>
              {steps.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({getLocalTimeFromIso(s.startedAt)})
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
    </div>
  );
}

function StepJournalCard({
  step,
  index,
  photos,
  allDaySteps,
  selected,
  onSelect,
  onSaveStep,
  onDeleteStep,
  onSavePhotoCaption,
  onChangePhotoStep,
  onDeletePhoto,
}: {
  step: TripStep;
  index: number;
  photos: TripPhoto[];
  allDaySteps: TripStep[];
  selected: boolean;
  onSelect: () => void;
  onSaveStep: (stepId: string, title: string, note: string) => Promise<void>;
  onDeleteStep: (stepId: string) => Promise<boolean>;
  onSavePhotoCaption: (photoId: string, caption: string) => Promise<void>;
  onChangePhotoStep: (photoId: string, stepId: string | null) => Promise<void>;
  onDeletePhoto: (photo: TripPhoto) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(step.title);
  const [note, setNote] = useState(step.note);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setTitle(step.title);
    setNote(step.note);
  }, [step.title, step.note]);

  const duration = formatDurationMinutes(step.startedAt, step.endedAt);

  const handleSave = async () => {
    await onSaveStep(step.id, title.trim() || step.title, note);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1800);
  };

  return (
    <Card
      data-testid={`captured-step-${step.id}`}
      className={selected ? 'ring-2 ring-terracotta/50' : ''}
    >
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onSelect}
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-seagreen text-xs font-bold text-white">
              {index + 1}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-serif text-base font-bold text-ink">{step.title}</span>
                {step.isAutoDetected && (
                  <Badge variant="seagreen" className="text-[10px]">
                    {t('capture.autoStepBadge')}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-ink-muted tabular-nums flex flex-wrap items-center gap-2 mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {getLocalTimeFromIso(step.startedAt)}–{getLocalTimeFromIso(step.endedAt)} (
                  {t('common.minutes', { count: duration })})
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {step.centerLat.toFixed(4)}, {step.centerLng.toFixed(4)}
                </span>
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => openExternalNavigation(step.centerLat, step.centerLng, step.title)}
            >
              <Navigation className="h-3.5 w-3.5" />
              {t('today.go')}
            </Button>
            <button
              type="button"
              onClick={() => void onDeleteStep(step.id)}
              aria-label={t('common.delete')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Edição inline de título e nota de diário */}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('capture.stepTitlePlaceholder')}
            data-testid={`step-title-input-${step.id}`}
            className="text-sm"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void handleSave()}
            data-testid={`step-save-btn-${step.id}`}
          >
            <Check className="h-3.5 w-3.5" />
            {savedFlash ? t('capture.saved') : t('capture.saveJournal')}
          </Button>
        </div>

        <Textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('capture.stepNotePlaceholder')}
          data-testid={`step-note-input-${step.id}`}
          className="text-sm"
        />

        {/* Fotos encaixadas neste Passo */}
        {photos.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-line" data-testid={`step-photos-${step.id}`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted flex items-center gap-1.5">
              <Camera className="h-3.5 w-3.5 text-terracotta" />
              {t('capture.stepPhotosCount', { count: photos.length })}
            </p>
            <div className="space-y-2">
              {photos.map((ph) => (
                <PhotoCard
                  key={ph.id}
                  photo={ph}
                  steps={allDaySteps}
                  onSaveCaption={onSavePhotoCaption}
                  onChangeStep={onChangePhotoStep}
                  onDelete={onDeletePhoto}
                />
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function CapturePanel({
  tripId,
  activeDate,
  activeDestination,
  dayItems,
  allItems,
  places,
  trackPoints,
  steps,
  photos,
  trackerState,
  onToggleTracking,
}: {
  tripId: string;
  activeDate: string;
  activeDestination: Destination | null;
  dayItems: ItineraryItem[];
  allItems: ItineraryItem[];
  places: Place[];
  trackPoints: TrackPoint[];
  steps: TripStep[];
  photos: TripPhoto[];
  trackerState: GpsTrackerSnapshot;
  onToggleTracking: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const trackFileRef = useRef<HTMLInputElement | null>(null);
  const photoFileRef = useRef<HTMLInputElement | null>(null);

  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  const dayTrackPoints = useMemo(
    () => trackPoints.filter((p) => getLocalDateFromIso(p.recordedAt) === activeDate),
    [trackPoints, activeDate],
  );
  const daySteps = useMemo(
    () =>
      steps
        .filter((s) => s.date === activeDate)
        .sort((a, b) => compareInstants(a.startedAt, b.startedAt)),
    [steps, activeDate],
  );
  const dayPhotos = useMemo(
    () =>
      photos
        .filter(
          (ph) =>
            getLocalDateFromIso(ph.takenAt) === activeDate ||
            (ph.stepId !== null && daySteps.some((s) => s.id === ph.stepId)),
        )
        .sort((a, b) => compareInstants(a.takenAt, b.takenAt)),
    [photos, activeDate, daySteps],
  );

  const dayDistanceKm = useMemo(() => computeTrackDistanceKm(dayTrackPoints), [dayTrackPoints]);
  const isTrackingThisTrip = trackerState.active && trackerState.tripId === tripId;

  const runStepDetection = async (pointsOverride?: TrackPoint[]) => {
    const sourcePoints = pointsOverride ?? trackPoints;
    const candidates = detectStepsFromTrackPoints(sourcePoints, {
      minDurationMinutes: 30,
      maxRadiusMeters: 150,
      places,
      itineraryItems: allItems,
      existingSteps: steps,
    });

    let createdCount = 0;
    let updatedCount = 0;
    const resultingSteps: TripStep[] = [...steps];

    for (const cand of candidates) {
      if (cand.existingStepId) {
        const updated = await updateRecord('steps', cand.existingStepId, {
          startedAt: cand.startedAt,
          endedAt: cand.endedAt,
          centerLat: cand.centerLat,
          centerLng: cand.centerLng,
          placeId: cand.placeId,
          itineraryItemId: cand.itineraryItemId,
        });
        if (updated) {
          updatedCount += 1;
          const idx = resultingSteps.findIndex((s) => s.id === updated.id);
          if (idx >= 0) resultingSteps[idx] = updated;
        }
      } else {
        const created = await createRecord('steps', {
          tripId,
          date: cand.date,
          startedAt: cand.startedAt,
          endedAt: cand.endedAt,
          centerLat: cand.centerLat,
          centerLng: cand.centerLng,
          placeId: cand.placeId,
          itineraryItemId: cand.itineraryItemId,
          title: cand.title,
          note: '',
          isAutoDetected: true,
        });
        resultingSteps.push(created);
        createdCount += 1;
      }
    }

    // Reconciliar fotos que ainda estavam sem passo
    const photoMatches = reconcilePhotosWithSteps(photos, resultingSteps, { onlyUnassigned: true });
    for (const assignment of photoMatches) {
      await updateRecord('photos', assignment.photoId, { stepId: assignment.stepId });
    }

    setFeedback(
      t('capture.detectResult', {
        created: createdCount,
        updated: updatedCount,
        photosLinked: photoMatches.length,
      }),
    );
  };

  const handleSimulateTrack = async () => {
    setBusyMessage(t('capture.simulating'));
    setFeedback(null);
    try {
      const placeMap = new Map(places.map((p) => [p.id, p]));
      const firstStopPlace = dayItems
        .map((item) => (item.placeId ? placeMap.get(item.placeId) : undefined))
        .find((p): p is Place => Boolean(p));

      const targetLat = firstStopPlace?.lat ?? activeDestination?.lat ?? 47.5071;
      const targetLng = firstStopPlace?.lng ?? activeDestination?.lng ?? 19.0457;

      const simulated = generateSimulatedStayTrack({
        date: activeDate,
        targetLat,
        targetLng,
        startHour: 10,
        stayMinutes: 45,
        tzOffset: '+02:00',
      });

      const saved = await saveImportedTrackPoints(tripId, simulated, 'simulated');
      await runStepDetection([...trackPoints, ...saved]);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportTrackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusyMessage(t('capture.importingTrack'));
    setFeedback(null);
    try {
      const text = await file.text();
      const parsed = parseTrackImport(text);
      if (parsed.length === 0) {
        setFeedback(t('capture.importTrackEmpty'));
        return;
      }
      const saved = await saveImportedTrackPoints(tripId, parsed, 'imported');
      await runStepDetection([...trackPoints, ...saved]);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;

    setBusyMessage(t('capture.importingPhotos'));
    setFeedback(null);
    try {
      const latestSteps = await db.steps
        .where('tripId')
        .equals(tripId)
        .filter((s) => !s.deletedAt)
        .toArray();

      const results = await importPhotosWithExif({
        tripId,
        files: fileList,
        steps: latestSteps,
        fallbackDate: activeDate,
      });

      const matched = results.filter((r) => r.matchedStepId !== null).length;
      setFeedback(
        t('capture.importPhotosResult', {
          total: results.length,
          matched,
        }),
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSaveStep = async (stepId: string, title: string, note: string) => {
    await updateRecord('steps', stepId, { title, note });
  };

  const handleDeleteStep = (stepId: string) =>
    deleteWithFeedback(
      [
        { kind: 'delete', table: 'steps', id: stepId },
        ...photos
          .filter((ph) => ph.stepId === stepId)
          .map((ph): Operation => ({
            kind: 'update',
            table: 'photos',
            id: ph.id,
            changes: { stepId: null },
          })),
      ],
      { undoLabel: 'delete_step', toast: t('capture.stepDeleted') },
    );

  const handleSavePhotoCaption = async (photoId: string, caption: string) => {
    await updateRecord('photos', photoId, { caption });
  };

  const handleChangePhotoStep = async (photoId: string, stepId: string | null) => {
    await updateRecord('photos', photoId, { stepId });
  };

  const handleDeletePhoto = (photo: TripPhoto) =>
    deleteWithFeedback(
      { kind: 'delete', table: 'photos', id: photo.id },
      {
        undoLabel: 'delete_photo',
        toast: t('capture.photoDeleted'),
        confirm: {
          title: t('capture.deletePhotoConfirm.title'),
          description: t('capture.deletePhotoConfirm.description'),
          confirmLabel: t('common.delete'),
        },
      },
    );

  const unlinkedDayPhotos = useMemo(
    () => dayPhotos.filter((ph) => !ph.stepId || !daySteps.some((s) => s.id === ph.stepId)),
    [dayPhotos, daySteps],
  );

  return (
    <section className="space-y-4" data-testid="capture-panel">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h3 className="font-serif text-xl font-bold text-ink flex items-center gap-2">
            <Footprints className="h-5 w-5 text-terracotta" />
            {t('capture.title')}
          </h3>
          <p className="text-xs sm:text-sm text-ink-muted">{t('capture.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted tabular-nums">
          <Badge variant="default" data-testid="capture-points-count">
            {t('capture.pointsCount', { count: dayTrackPoints.length })}
          </Badge>
          <Badge variant="default">
            {dayDistanceKm.toFixed(1).replace('.', ',')} km
          </Badge>
          <Badge variant="seagreen" data-testid="capture-steps-count">
            {t('capture.stepsCount', { count: daySteps.length })}
          </Badge>
        </div>
      </div>

      {/* Controles de rastreio GPS e captura */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isTrackingThisTrip ? 'bg-seagreen animate-pulse' : 'bg-line-strong'
                  }`}
                />
                <p className="text-sm font-semibold text-ink">
                  {isTrackingThisTrip ? t('capture.trackingOn') : t('capture.trackingOff')}
                </p>
              </div>
              <p className="text-xs text-ink-muted">{t('capture.trackingHint')}</p>
              {trackerState.lastPosition && (
                <p className="text-[11px] text-ink-muted tabular-nums">
                  {t('capture.lastFix', {
                    lat: trackerState.lastPosition.lat.toFixed(4),
                    lng: trackerState.lastPosition.lng.toFixed(4),
                    time: getLocalTimeFromIso(trackerState.lastPosition.recordedAt),
                  })}
                </p>
              )}
              {trackerState.error && (
                <p className="text-xs text-danger">
                  {t(`capture.gpsErrors.${trackerState.error}`)}
                </p>
              )}
            </div>

            <Button
              type="button"
              size="lg"
              variant={isTrackingThisTrip ? 'danger' : 'primary'}
              onClick={() => void onToggleTracking()}
              data-testid="capture-toggle-gps-btn"
              className="shrink-0"
            >
              {isTrackingThisTrip ? (
                <>
                  <Square className="h-4 w-4" />
                  {t('capture.stopTracking')}
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  {t('capture.startTracking')}
                </>
              )}
            </Button>
          </div>

          {/* Botões secundários: simular trilha, importar GPX/JSON, detectar passos e importar fotos EXIF */}
          <div className="flex flex-wrap gap-2 pt-3 border-t border-line">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={Boolean(busyMessage)}
              onClick={() => void handleSimulateTrack()}
              data-testid="simulate-track-btn"
            >
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              {t('capture.simulateTrack')}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={Boolean(busyMessage)}
              onClick={() => trackFileRef.current?.click()}
              data-testid="import-track-btn"
            >
              <Upload className="h-3.5 w-3.5" />
              {t('capture.importTrack')}
            </Button>
            <input
              ref={trackFileRef}
              type="file"
              accept=".gpx,.json,.geojson,application/gpx+xml,application/json"
              className="hidden"
              onChange={(e) => void handleImportTrackFile(e)}
              data-testid="import-track-file-input"
            />

            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={Boolean(busyMessage) || trackPoints.length === 0}
              onClick={() => void runStepDetection()}
              data-testid="detect-steps-btn"
            >
              <Footprints className="h-3.5 w-3.5 text-seagreen" />
              {t('capture.detectSteps')}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={Boolean(busyMessage)}
              onClick={() => photoFileRef.current?.click()}
              data-testid="import-photos-btn"
            >
              <Camera className="h-3.5 w-3.5 text-terracotta" />
              {t('capture.importPhotos')}
            </Button>
            <input
              ref={photoFileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleImportPhotos(e)}
              data-testid="import-photos-file-input"
            />
          </div>

          {(busyMessage || feedback) && (
            <div
              data-testid="capture-feedback"
              className="rounded-xl bg-surface-muted px-3 py-2 text-xs font-medium text-ink"
            >
              {busyMessage ?? feedback}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Mini-mapa da trilha e passos do dia */}
      {(dayTrackPoints.length > 0 || daySteps.length > 0 || dayPhotos.some((p) => p.lat !== null)) && (
        <CaptureMap
          activeDestination={activeDestination}
          trackPoints={dayTrackPoints}
          steps={daySteps}
          photos={dayPhotos}
          selectedStepId={selectedStepId}
          onSelectStep={setSelectedStepId}
        />
      )}

      {/* Linha do tempo de Passos detectados do dia */}
      {daySteps.length === 0 ? (
        <Card>
          <CardContent className="p-5 text-center space-y-1.5">
            <p className="font-serif text-base font-bold text-ink">{t('capture.emptyStepsTitle')}</p>
            <p className="text-xs text-ink-muted max-w-md mx-auto">
              {t('capture.emptyStepsDescription')}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3" data-testid="captured-steps-list">
          {daySteps.map((step, idx) => (
            <StepJournalCard
              key={step.id}
              step={step}
              index={idx}
              photos={dayPhotos.filter((ph) => ph.stepId === step.id)}
              allDaySteps={daySteps}
              selected={selectedStepId === step.id}
              onSelect={() => setSelectedStepId(step.id)}
              onSaveStep={handleSaveStep}
              onDeleteStep={handleDeleteStep}
              onSavePhotoCaption={handleSavePhotoCaption}
              onChangePhotoStep={handleChangePhotoStep}
              onDeletePhoto={handleDeletePhoto}
            />
          ))}
        </div>
      )}

      {/* Fotos do dia sem passo associado */}
      {unlinkedDayPhotos.length > 0 && (
        <Card data-testid="unlinked-photos-section">
          <CardContent className="p-4 space-y-3">
            <h4 className="font-serif text-base font-bold text-ink flex items-center gap-2">
              <Camera className="h-4 w-4 text-terracotta" />
              {t('capture.unlinkedPhotosTitle', { count: unlinkedDayPhotos.length })}
            </h4>
            <div className="space-y-2">
              {unlinkedDayPhotos.map((ph) => (
                <PhotoCard
                  key={ph.id}
                  photo={ph}
                  steps={daySteps}
                  onSaveCaption={handleSavePhotoCaption}
                  onChangeStep={handleChangePhotoStep}
                  onDelete={handleDeletePhoto}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
