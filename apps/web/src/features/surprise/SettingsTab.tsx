import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmAction, showToast } from '@/components/feedback/feedback';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { centsToInput, parseCents } from './amounts';
import { request, type SurpriseSettings } from './api';
import { InviteShare } from './InviteShare';
import { LoadState } from './LoadState';
import { PinInput } from './PinInput';
import { changePin, deleteSurprise, leaveSurprise, refreshSurprise } from './surpriseStore';
import { useAction } from './useAction';
import { useLoad } from './useLoad';
import { Section } from './visuals';

export function SettingsTab({
  meId,
  partner,
}: {
  meId: string;
  partner: { name: string; joined: boolean };
}) {
  const { data, error, reload } = useLoad<SurpriseSettings>('/ajustes');
  if (!data) return <LoadState error={error} onRetry={reload} />;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <SettingsForm settings={data} meId={meId} />
      <div className="space-y-6">
        <Devices partner={partner} />
        <PinForm />
        <LeaveCard />
      </div>
    </div>
  );
}

function SettingsForm({ settings, meId }: { settings: SurpriseSettings; meId: string }) {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const { currency } = settings;
  const [form, setForm] = useState({
    ...{ homeCity: settings.homeCity, homeCode: settings.homeCode },
    ...{ tripsPerYear: settings.tripsPerYear, deadlineDay: settings.deadlineDay },
    passportExpiry: settings.passportExpiry ?? '',
    monthly: Object.fromEntries(settings.members.map((m) => [m.id, centsToInput(m.monthly)])),
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const monthly = Object.fromEntries(
    Object.entries(form.monthly).map(([id, raw]) => [id, parseCents(raw, 0)]),
  );
  const save = async () => {
    const saved = await run(
      async () => {
        await request('PUT', '/ajustes', { ...form, monthly });
        await refreshSurprise();
      },
      { inline: true },
    );
    if (saved) showToast(t('surprise.settings.saved'));
  };
  return (
    <Section title={t('surprise.settings.title')}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid grid-cols-[1fr_7rem] gap-4">
          <Field label={t('surprise.setup.homeCity')}>
            <Input
              required
              maxLength={40}
              value={form.homeCity}
              onChange={(e) => set({ homeCity: e.target.value })}
            />
          </Field>
          <Field label={t('surprise.setup.homeCode')}>
            <Input
              required
              maxLength={3}
              className="uppercase"
              value={form.homeCode}
              onChange={(e) => set({ homeCode: e.target.value })}
            />
          </Field>
        </div>
        {settings.members.map((m) => (
          <Field key={m.id} label={t('surprise.settings.monthlyOf', { name: m.name, currency })}>
            <AmountInput
              value={form.monthly[m.id] ?? ''}
              currency={currency}
              onValueChange={(raw) => set({ monthly: { ...form.monthly, [m.id]: raw } })}
            />
          </Field>
        ))}
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('surprise.setup.tripsPerYear')}>
            <Select
              value={form.tripsPerYear}
              onChange={(e) => set({ tripsPerYear: Number(e.target.value) })}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </Field>
          <Field label={t('surprise.setup.deadlineDay')}>
            <Input
              type="number"
              min={1}
              max={28}
              required
              value={form.deadlineDay}
              onChange={(e) => set({ deadlineDay: Number(e.target.value) })}
            />
          </Field>
        </div>
        <Field
          label={t('surprise.settings.passport', {
            name: settings.members.find((m) => m.id === meId)?.name,
          })}
          error={error}
        >
          <Input
            type="date"
            value={form.passportExpiry}
            onChange={(e) => set({ passportExpiry: e.target.value })}
          />
        </Field>
        <Button type="submit" disabled={busy || Object.values(monthly).includes(null)}>
          {t('common.save')}
        </Button>
      </form>
    </Section>
  );
}

function Devices({ partner }: { partner: { name: string; joined: boolean } }) {
  const { t } = useTranslation();
  const { busy, run } = useAction();
  const [invite, setInvite] = useState<{ invite: string; name: string } | null>(null);
  const create = (forPartner: boolean) =>
    void run(async () => setInvite(await request('POST', '/convites', { forPartner })));
  return (
    <Section title={t('surprise.devices.title')} hint={t('surprise.devices.hint')}>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => create(false)}>
          {t('surprise.devices.mine')}
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => create(true)}
          data-testid="invite-partner"
        >
          {t(partner.joined ? 'surprise.devices.partner' : 'surprise.devices.invite', {
            name: partner.name,
          })}
        </Button>
      </div>
      <Dialog open={invite !== null} onOpenChange={(open) => !open && setInvite(null)}>
        {invite && (
          <DialogContent title={t('surprise.invite.title', { name: invite.name })}>
            <InviteShare {...invite} />
          </DialogContent>
        )}
      </Dialog>
    </Section>
  );
}

function PinForm() {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  return (
    <Section title={t('surprise.pin.change')}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => changePin(current, next), { inline: true }).then((changed) => {
            if (!changed) return;
            setCurrent('');
            setNext('');
            showToast(t('surprise.pin.changed'));
          });
        }}
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('surprise.pin.current')}>
            <PinInput value={current} label={t('surprise.pin.current')} onChange={setCurrent} />
          </Field>
          <Field label={t('surprise.pin.new')}>
            <PinInput value={next} label={t('surprise.pin.new')} onChange={setNext} />
          </Field>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button
          type="submit"
          variant="secondary"
          disabled={busy || current.length !== 4 || next.length !== 4}
        >
          {t('surprise.pin.change')}
        </Button>
      </form>
    </Section>
  );
}

function LeaveCard() {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [deleting, setDeleting] = useState(false);
  const [pin, setPin] = useState('');
  const leave = async () => {
    const accepted = await confirmAction({
      title: t('surprise.leave.title'),
      description: t('surprise.leave.text'),
      confirmLabel: t('surprise.leave.confirm'),
    });
    if (accepted) await run(leaveSurprise);
  };
  return (
    <Section title={t('surprise.leave.section')}>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void leave()} data-testid="surprise-leave">
          {t('surprise.leave.confirm')}
        </Button>
        <Button variant="ghost" className="text-danger" onClick={() => setDeleting(true)}>
          {t('surprise.leave.delete')}
        </Button>
      </div>
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent
          title={t('surprise.leave.delete')}
          description={t('surprise.leave.deleteText')}
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => deleteSurprise(pin), { inline: true });
            }}
          >
            <PinInput value={pin} label={t('surprise.pin.label')} onChange={setPin} />
            {error && <p className="text-sm text-danger">{error}</p>}
            <Button
              type="submit"
              variant="danger"
              className="w-full"
              disabled={busy || pin.length !== 4}
            >
              {t('surprise.leave.deleteForever')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
