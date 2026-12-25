import { BookOpen, Download, Printer, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import {
  buildTripBook,
  collectBookDays,
  formatBytes,
  photosOfBookDay,
  planCityMap,
  type BookSettings,
  type BookSource,
} from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import { saveFileForUser } from '@/storage/saveFile';
import { BookDayPicker } from './BookDayPicker';
import { createBookFile, type BookFile, type BookFormat } from './bookFile';
import { estimateBookBytes } from './bookPhotos';
import { printBook } from './bookPrint';
import { useBookSettings, useBookSource } from './bookStore';

type Status =
  | { kind: 'idle' }
  | { kind: 'building'; done: number; total: number }
  | { kind: 'ready'; file: BookFile; url: string }
  | { kind: 'failed' };

export function TripBookPage() {
  const { tripId = '' } = useParams();
  const { source, missingPhotoCount } = useBookSource(tripId);
  const { settings, update } = useBookSettings(tripId);
  if (!source || !settings) return null;
  return (
    <TripShellLayout tripId={tripId} tripTitle={source.trip.title}>
      <BookEditor
        key={tripId}
        source={source}
        savedSettings={settings}
        missingPhotoCount={missingPhotoCount}
        onSave={update}
      />
    </TripShellLayout>
  );
}

function BookEditor({
  source,
  savedSettings,
  missingPhotoCount,
  onSave,
}: {
  source: BookSource;
  savedSettings: BookSettings;
  missingPhotoCount: number;
  onSave: (changes: Partial<BookSettings>) => Promise<void>;
}) {
  const { t } = useTranslation();
  // A tela manda enquanto está aberta: reler o banco a cada tecla faria o cursor pular
  const [settings, setSettings] = useState(savedSettings);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  /** Imprimir antes de a prévia abrir sairia em branco */
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const previewRef = useRef<HTMLIFrameElement>(null);
  const [saveNotice, setSaveNotice] = useState<{ text: string; isError: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const readyUrl = status.kind === 'ready' ? status.url : null;
  useEffect(() => {
    if (!readyUrl) return;
    return () => URL.revokeObjectURL(readyUrl);
  }, [readyUrl]);
  // O navegador usa o título da página como nome do PDF
  const printName =
    status.kind === 'ready' && status.file.format === 'print'
      ? status.file.fileName.replace(/\.html$/, '')
      : null;
  useEffect(() => {
    if (!printName) return;
    const previous = document.title;
    document.title = printName;
    return () => {
      document.title = previous;
    };
  }, [printName]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const days = useMemo(() => collectBookDays(source), [source]);
  const book = useMemo(() => buildTripBook(source, settings), [source, settings]);
  const photosById = useMemo(() => new Map(source.photos.map((p) => [p.id, p])), [source.photos]);
  const outsidePhotoCount = source.photos.length - days.flatMap(photosOfBookDay).length;
  const estimatedBytes = useMemo(
    () =>
      estimateBookBytes(
        book.chapters
          .flatMap((c) => c.days)
          .flatMap(photosOfBookDay)
          .map((p) => photosById.get(p.id)!.fileSize),
        settings.cityMaps ? book.chapters.filter((c) => planCityMap(c)).length : 0,
      ),
    [book, photosById, settings.cityMaps],
  );

  const change = (changes: Partial<BookSettings>) => {
    abortRef.current?.abort();
    setSettings((current) => ({ ...current, ...changes }));
    // O livro montado não mostra mais as escolhas atuais
    setStatus({ kind: 'idle' });
    setSaveNotice(null);
    void onSave(changes);
  };

  const cancel = () => {
    abortRef.current?.abort();
    setStatus({ kind: 'idle' });
  };

  const build = async (format: BookFormat) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setSaveNotice(null);
    setStatus({ kind: 'building', done: 0, total: book.stats.photos });
    try {
      const file = await createBookFile({
        source,
        settings,
        format,
        text: (key, params) => t(`book.page.${key}`, params ?? {}),
        signal: controller.signal,
        onProgress: (done, total) => setStatus({ kind: 'building', done, total }),
      });
      setStatus({ kind: 'ready', file, url: URL.createObjectURL(file.blob) });
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('[bordo] livro de bordo', err);
      setStatus({ kind: 'failed' });
    }
  };

  const save = async (file: BookFile) => {
    try {
      const path = await saveFileForUser(file.fileName, file.blob);
      setSaveNotice(path ? { text: t('book.savedAt', { path }), isError: false } : null);
    } catch {
      setSaveNotice({ text: t('book.saveFailed'), isError: true });
    }
  };

  const print = async (file: BookFile) => {
    setSaveNotice(null);
    try {
      await printBook(file, previewRef.current!);
    } catch (err) {
      console.error('[bordo] imprimir livro', err);
      setSaveNotice({ text: t('book.printFailed'), isError: true });
    }
  };

  const buildButton = (format: BookFormat, variant: 'primary' | 'secondary') => (
    <Button
      variant={variant}
      onClick={() => void build(format)}
      disabled={book.chapters.length === 0}
      data-testid={format === 'screen' ? 'book-build-btn' : 'book-build-print-btn'}
    >
      {format === 'screen' ? <BookOpen className="h-4 w-4" /> : <Printer className="h-4 w-4" />}
      {t(format === 'screen' ? 'book.build' : 'book.buildPrint')}
    </Button>
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h2 className="font-serif text-2xl font-bold text-ink sm:text-3xl">{t('book.title')}</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">{t('book.subtitle')}</p>
      </div>

      {days.length === 0 ? (
        <Card data-testid="book-empty">
          <CardHeader>
            <CardTitle>{t('book.empty.title')}</CardTitle>
            <CardDescription>{t('book.empty.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to={`/trips/${source.trip.id}/today`}>{t('book.empty.action')}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="space-y-4 pt-5">
              <Field label={t('book.fields.title')}>
                <Input
                  value={settings.title}
                  placeholder={source.trip.title}
                  onChange={(e) => change({ title: e.target.value })}
                  data-testid="book-title-input"
                />
              </Field>
              <Field label={t('book.fields.dedication')}>
                <Textarea
                  value={settings.dedication}
                  placeholder={t('book.fields.dedicationPlaceholder')}
                  onChange={(e) => change({ dedication: e.target.value })}
                  data-testid="book-dedication-input"
                />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('book.days.title')}</CardTitle>
              <CardDescription>{t('book.days.hint')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <BookDayPicker
                days={days}
                photosById={photosById}
                settings={settings}
                coverPhotoId={book.coverPhotoId}
                onChange={change}
              />
              {outsidePhotoCount > 0 && (
                <p className="text-xs text-ink-muted" data-testid="book-outside-photos">
                  {t('book.outsidePhotos', { count: outsidePhotoCount })}
                </p>
              )}
              {missingPhotoCount > 0 && (
                <p className="text-xs text-ink-muted">
                  {t('book.missingPhotos', { count: missingPhotoCount })}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('book.maps.title')}</CardTitle>
              <CardDescription>{t('book.maps.hint')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={settings.cityMaps}
                  onChange={(e) => change({ cityMaps: e.target.checked })}
                  className="h-5 w-5 shrink-0 accent-terracotta"
                  data-testid="book-city-maps"
                />
                {t('book.maps.cityMaps')}
              </label>
              {settings.cityMaps && source.trackPoints.some((p) => !p.deletedAt) && (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={settings.showTrail}
                    onChange={(e) => change({ showTrail: e.target.checked })}
                    className="h-5 w-5 shrink-0 accent-terracotta"
                    data-testid="book-show-trail"
                  />
                  {t('book.maps.trail')}
                </label>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4 pt-5">
              <p className="flex items-start gap-2.5 text-sm text-ink-muted">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-seagreen" />
                {t('book.privacy')}
              </p>

              {status.kind === 'building' ? (
                <div className="space-y-3" role="status">
                  <p className="text-sm font-medium tabular-nums text-ink">
                    {status.done < status.total
                      ? t('book.building', { done: status.done, total: status.total })
                      : t('book.finishing')}
                  </p>
                  <progress
                    value={status.done}
                    max={Math.max(1, status.total)}
                    aria-label={t('book.title')}
                    className="h-2 w-full accent-terracotta"
                  />
                  <Button variant="secondary" onClick={cancel} data-testid="book-cancel-btn">
                    {t('common.cancel')}
                  </Button>
                </div>
              ) : status.kind === 'ready' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {status.file.format === 'screen' ? (
                      <Button onClick={() => void save(status.file)} data-testid="book-save-btn">
                        <Download className="h-4 w-4" />
                        {t('book.save')}
                      </Button>
                    ) : (
                      <Button
                        onClick={() => void print(status.file)}
                        disabled={loadedUrl !== status.url}
                        data-testid="book-print-btn"
                      >
                        <Printer className="h-4 w-4" />
                        {t('book.print')}
                      </Button>
                    )}
                    {buildButton(
                      status.file.format === 'screen' ? 'print' : 'screen',
                      'secondary',
                    )}
                    <span className="text-sm text-ink" role="status" data-testid="book-ready">
                      {status.file.format === 'screen'
                        ? t('book.ready', { size: formatBytes(status.file.blob.size) })
                        : t('book.printReady')}
                    </span>
                  </div>
                  {status.file.format === 'print' && (
                    <p className="text-sm text-ink-muted">{t('book.printHint')}</p>
                  )}
                  {status.file.unreadablePhotos.length > 0 && (
                    <p className="text-sm text-danger" data-testid="book-unreadable">
                      {t('book.unreadable', {
                        count: status.file.unreadablePhotos.length,
                        names: status.file.unreadablePhotos.join(', '),
                      })}
                    </p>
                  )}
                  {status.file.citiesWithoutMap.length > 0 && (
                    <p className="text-sm text-ink-muted" data-testid="book-cities-without-map">
                      {t('book.maps.missing', { cities: status.file.citiesWithoutMap.join(', ') })}
                    </p>
                  )}
                  {status.file.mapMissing && (
                    <p className="text-sm text-ink-muted">{t('book.mapMissing')}</p>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  {buildButton('screen', 'primary')}
                  {buildButton('print', 'secondary')}
                  <span className="text-sm text-ink-muted" data-testid="book-estimate">
                    {book.chapters.length === 0
                      ? t('book.nothingSelected')
                      : t('book.estimate', {
                          count: book.stats.photos,
                          size: formatBytes(estimatedBytes),
                        })}
                  </span>
                </div>
              )}
              {status.kind === 'failed' && (
                <p role="alert" className="text-sm text-danger">
                  {t('book.failed')}
                </p>
              )}
              {saveNotice && (
                <p
                  role="status"
                  className={saveNotice.isError ? 'text-sm text-danger' : 'text-sm text-seagreen'}
                >
                  {saveNotice.text}
                </p>
              )}
            </CardContent>
          </Card>

          {status.kind === 'ready' && (
            // Sem permissão para scripts: a prévia é só leitura, igual ao arquivo salvo. A tela de
            // impressão conta como "modal"
            <iframe
              ref={previewRef}
              onLoad={() => setLoadedUrl(status.url)}
              src={status.url}
              title={t('book.preview')}
              sandbox="allow-same-origin allow-modals"
              data-testid="book-preview"
              className="h-[75vh] w-full rounded-2xl border border-line bg-white"
            />
          )}
        </>
      )}
    </div>
  );
}
