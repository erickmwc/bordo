import { Plus, Printer, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmAction } from '@/components/feedback/feedback';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { formatCents } from './amounts';
import { request, type GradeKey, type Homecoming, type TripReport } from './api';
import { preparePhoto, SecretPhoto } from './SecretPhoto';
import { refreshSurprise } from './surpriseStore';
import { useAction } from './useAction';
import { flightOf, PassportStamp, Section, tiltOf } from './visuals';

export const GRADES: GradeKey[] = ['surprise', 'food', 'pace', 'value'];

interface HomecomingProps {
  homecoming: Homecoming;
  role: 'passenger' | 'host' | 'mirror';
  meId: string;
  passenger: string;
  currency: string;
  flightNumber: number;
  /** A pasta do anfitrião não vem junto com a situação geral: ele recarrega a dele */
  onChanged?: () => Promise<void>;
}

/** Na volta: boletim, prestação de contas, fotos e o carimbo que vai para o passaporte. */
export function HomecomingSections(props: HomecomingProps) {
  const { t } = useTranslation();
  const { homecoming, role, passenger } = props;
  return (
    <>
      <Section
        title={t('surprise.report.title')}
        hint={
          role === 'passenger'
            ? t('surprise.report.hint')
            : !homecoming.report && t('surprise.report.waiting', { name: passenger })
        }
        testId="surprise-report"
      >
        {role === 'passenger' ? (
          <ReportForm report={homecoming.report} />
        ) : (
          homecoming.report && <ReportView report={homecoming.report} />
        )}
      </Section>
      <Receipt {...props} />
      <TripPhotos {...props} />
      <Section title={t('surprise.passport.newStamp')} hint={t('surprise.passport.newStampHint')}>
        <PassportStamp stamp={homecoming.stamp} className="mx-auto h-44 w-44" />
      </Section>
    </>
  );
}

function Punches({
  grade,
  value,
  onChange,
}: {
  grade: GradeKey;
  value: number;
  onChange?: (v: number) => void;
}) {
  const { t } = useTranslation();
  const label = t(`surprise.report.grades.${grade}`);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
      <span className="text-sm font-medium text-ink">{label}</span>
      <span
        className="flex gap-2"
        role={onChange ? 'radiogroup' : 'img'}
        aria-label={onChange ? label : `${label}: ${value}/5`}
      >
        {[1, 2, 3, 4, 5].map((v) =>
          onChange ? (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={value === v}
              aria-label={String(v)}
              data-on={value >= v}
              data-testid={`grade-${grade}-${v}`}
              onClick={() => onChange(v)}
              className="surprise-punch cursor-pointer"
            />
          ) : (
            <span key={v} data-on={value >= v} className="surprise-punch !h-5 !w-5" />
          ),
        )}
      </span>
    </div>
  );
}

export function ReportView({ report }: { report: TripReport }) {
  return (
    <div>
      <div className="divide-y divide-line">
        {GRADES.map((grade) => (
          <Punches key={grade} grade={grade} value={report[grade]} />
        ))}
      </div>
      {report.comment && (
        <p className="mt-3 whitespace-pre-line font-serif text-lg text-ink">“{report.comment}”</p>
      )}
    </div>
  );
}

function ReportForm({ report }: { report: TripReport | null }) {
  const { t } = useTranslation();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<TripReport>(
    report ?? { surprise: 0, food: 0, pace: 0, value: 0, comment: '' },
  );
  const complete = GRADES.every((g) => draft[g] > 0);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await request('PUT', '/boletim', draft);
          await refreshSurprise();
        });
      }}
    >
      <div className="divide-y divide-line">
        {GRADES.map((grade) => (
          <Punches
            key={grade}
            grade={grade}
            value={draft[grade]}
            onChange={(value) => setDraft({ ...draft, [grade]: value })}
          />
        ))}
      </div>
      <Field label={t('surprise.report.comment')}>
        <Textarea
          value={draft.comment}
          maxLength={1000}
          placeholder={t('surprise.report.commentPlaceholder')}
          onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
        />
      </Field>
      <Button type="submit" disabled={busy || !complete} data-testid="surprise-send-report">
        {t(report ? 'surprise.report.update' : 'surprise.report.send')}
      </Button>
    </form>
  );
}

function Receipt({ homecoming, currency, flightNumber }: HomecomingProps) {
  const { t } = useTranslation();
  const [printed, setPrinted] = useState(0);
  const { receipt, stamp } = homecoming;
  const line = (label: string, value: string, strong = false) => (
    <p className={`flex justify-between gap-4 ${strong ? 'font-bold' : ''}`}>
      <span className="min-w-0 break-words">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </p>
  );
  return (
    <Section
      title={t('surprise.receipt.title')}
      testId="surprise-receipt"
      action={
        <Button variant="ghost" size="sm" onClick={() => setPrinted((n) => n + 1)}>
          <Printer className="h-4 w-4" />
          {t('surprise.receipt.printAgain')}
        </Button>
      }
    >
      <div className="overflow-hidden rounded-t-md border-t-8 border-ink/80 pt-0">
        <div
          key={printed}
          className="surprise-receipt surprise-prints mx-auto max-w-sm space-y-1.5 px-5 pb-8 pt-5 text-[13px] leading-relaxed"
        >
          <p className="pb-2 text-center font-bold">
            {t('surprise.receipt.header', {
              flight: flightOf(flightNumber),
              place: stamp.destination,
            })}
          </p>
          <div className="space-y-1.5 border-y border-dashed border-black/30 py-3">
            {receipt.expenses.length === 0 && <p>{t('surprise.receipt.empty')}</p>}
            {receipt.expenses.map((e, i) => (
              <div key={i}>{line(e.description, formatCents(e.amount, currency))}</div>
            ))}
          </div>
          {line(t('surprise.receipt.saved'), formatCents(receipt.saved, currency))}
          {line(t('surprise.receipt.spent'), formatCents(receipt.total, currency))}
          <div className="border-t border-dashed border-black/30 pt-2 text-sm">
            {receipt.over > 0
              ? line(t('surprise.receipt.over'), formatCents(receipt.over, currency), true)
              : line(t('surprise.receipt.leftover'), formatCents(receipt.leftover, currency), true)}
          </div>
        </div>
      </div>
    </Section>
  );
}

function TripPhotos({ homecoming, role, meId, onChanged = refreshSurprise }: HomecomingProps) {
  const { t } = useTranslation();
  const { busy, run } = useAction();
  const { photos, maxPhotos } = homecoming;
  const readOnly = role === 'mirror';

  const remove = async (id: string) => {
    const accepted = await confirmAction({
      title: t('surprise.photos.removeTitle'),
      description: t('surprise.photos.removeText'),
      confirmLabel: t('surprise.photos.remove'),
    });
    if (accepted) {
      await run(async () => {
        await request('DELETE', `/fotos/${id}`);
        await onChanged();
      });
    }
  };
  return (
    <Section
      title={t('surprise.photos.title')}
      hint={t('surprise.photos.hint', { count: photos.length, max: maxPhotos })}
      testId="surprise-photos"
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {photos.map((photo) => (
          <figure
            key={photo.id}
            className="relative bg-white p-2 pb-6 shadow-[var(--shadow-paper-md)]"
            style={{ transform: `rotate(${tiltOf(photo.id, 2)}deg)` }}
          >
            <SecretPhoto
              id={photo.id}
              alt={t('surprise.photos.alt')}
              className="aspect-square w-full object-cover"
            />
            {!readOnly && photo.memberId === meId && (
              <button
                type="button"
                onClick={() => void remove(photo.id)}
                aria-label={t('surprise.photos.remove')}
                className="absolute right-0 top-0 inline-flex h-10 w-10 items-center justify-center rounded-bl-xl bg-white/90 text-[#1c2a30] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </figure>
        ))}
        {!readOnly && photos.length < maxPhotos && (
          <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong text-sm text-ink-muted hover:bg-surface-muted has-focus-visible:outline-2">
            <Plus className="h-6 w-6" />
            {t(busy ? 'common.loading' : 'surprise.photos.add')}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={busy}
              data-testid="surprise-photo-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void run(async () => {
                  await request('POST', '/fotos', { photo: await preparePhoto(file) });
                  await onChanged();
                });
              }}
            />
          </label>
        )}
      </div>
    </Section>
  );
}
