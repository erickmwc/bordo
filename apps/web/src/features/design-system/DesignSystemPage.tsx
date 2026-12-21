import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { APP_CONFIG, formatMoney, type Reservation } from '@bordo/core';
import { PageContainer } from '@/components/layout/AppShell';
import { EmptyState } from '@/components/signature/EmptyState';
import { StampCheckButton } from '@/components/signature/StampCheckButton';
import { SyncStatusBadge } from '@/components/signature/SyncStatusBadge';
import { TicketCard } from '@/components/signature/TicketCard';
import { useTheme } from '@/components/theme/ThemeProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const SAMPLE_RESERVATION: Reservation = {
  id: 'sample-flight-1',
  createdAt: '2027-01-01T10:00:00Z',
  updatedAt: '2027-01-01T10:00:00Z',
  updatedBy: 'demo',
  deletedAt: null,
  fieldUpdatedAt: {},
  tripId: 'demo',
  type: 'flight',
  provider: 'Iberia IB3141',
  confirmationCode: 'IB-3141-MAD',
  startAt: '2027-05-08T10:20:00+02:00',
  startTimeZone: 'Europe/Prague',
  endAt: '2027-05-08T13:20:00+02:00',
  endTimeZone: 'Europe/Madrid',
  originName: 'Praga (PRG)',
  originLat: null,
  originLng: null,
  destinationName: 'Madri (MAD)',
  destinationLat: null,
  destinationLng: null,
  placeId: null,
  address: null,
  city: 'Madri',
  gateOrPlatform: 'Terminal 2 · C14',
  travelers: ['Viajante Principal'],
  price: '118.00',
  currency: 'EUR',
  documentId: null,
  notes: 'Bagagem de mão incluída (10 kg).',
  parsedBy: 'manual',
};

const CORE_SWATCHES = [
  { name: 'Papel', varName: '--color-paper', className: 'bg-paper' },
  { name: 'Superfície', varName: '--color-surface', className: 'bg-surface' },
  { name: 'Tinta', varName: '--color-ink', className: 'bg-ink' },
  { name: 'Linha', varName: '--color-line', className: 'bg-line' },
  { name: 'Terracota', varName: '--color-terracotta', className: 'bg-terracotta' },
  { name: 'Verde-mar', varName: '--color-seagreen', className: 'bg-seagreen' },
  { name: 'Âmbar', varName: '--color-amber', className: 'bg-amber' },
  { name: 'Erro', varName: '--color-danger', className: 'bg-danger' },
];

export function DesignSystemPage() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [stamped, setStamped] = useState(false);

  return (
    <PageContainer className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-terracotta">
            {APP_CONFIG.name} · Sistema Visual
          </p>
          <h1 className="mt-1 font-serif text-3xl sm:text-4xl font-bold tracking-tight text-ink">
            {t('design.title')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted">{t('design.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['light', 'dark', 'system'] as const).map((pref) => (
            <Button
              key={pref}
              size="sm"
              variant={theme === pref ? 'primary' : 'secondary'}
              onClick={() => setTheme(pref)}
            >
              {t(`theme.${pref}`)}
            </Button>
          ))}
        </div>
      </section>

      {/* Paleta e 10 cores dos dias */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tokens principais</CardTitle>
            <CardDescription>
              Cores de papel, tinta e acentos calibradas para contraste AA nos dois temas.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {CORE_SWATCHES.map((s) => (
              <div key={s.varName} className="rounded-xl border border-line bg-surface-elevated p-2">
                <div className={`h-12 w-full rounded-lg border border-line ${s.className}`} />
                <p className="mt-2 text-xs font-semibold text-ink">{s.name}</p>
                <p className="font-mono text-[10px] text-ink-muted truncate">{s.varName}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Paleta de 10 dias (Fita e Mapa)</CardTitle>
            <CardDescription>
              Cada dia ganha um carimbo e traço de caneta com sua cor dedicada.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-5 gap-2.5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={idx}
                className="flex flex-col items-center rounded-xl border border-line bg-surface-elevated p-2.5"
              >
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm tabular-nums"
                  style={{ backgroundColor: `var(--day-${idx})` }}
                >
                  {idx + 1}
                </span>
                <span className="mt-1.5 text-[11px] font-medium text-ink-muted">Dia {idx + 1}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Tipografia e números tabulares */}
      <Card>
        <CardHeader>
          <CardTitle>Tipografia auto-hospedada</CardTitle>
          <CardDescription>
            Fraunces nos títulos (com itálico editorial), Inter na interface e algarismos tabulares em valores e horários.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <p className="font-serif text-3xl font-bold text-ink">
              Bálcãs e Europa Central <em className="italic text-terracotta">2027</em>
            </p>
            <p className="font-serif text-xl font-semibold text-ink">
              Fortaleza de Kalemegdan ao entardecer
            </p>
            <p className="text-sm text-ink-muted">
              Texto de interface em Inter — legível em telas pequenas sob sol forte durante a viagem.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-muted/60 p-4 space-y-2 tabular-nums">
            <div className="flex justify-between text-sm">
              <span className="text-ink-muted">09:30 → 11:30</span>
              <span className="font-semibold text-ink">1,4 km · 18 min a pé</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-ink-muted">Jantar em Budapeste</span>
              <span className="font-semibold text-ink">{formatMoney('14850', 'HUF')}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-ink-muted">Total em casa (BRL)</span>
              <span className="font-semibold text-seagreen">{formatMoney('234.90', 'BRL')}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Controles, Badges e Microinterações */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Botões, Badges e Estado de Sync</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary">Ação principal</Button>
              <Button variant="secondary">Secundário</Button>
              <Button variant="seagreen">Mapa / Sucesso</Button>
              <Button variant="outline">Contorno</Button>
              <Button variant="ghost">Fantasma</Button>
              <Button variant="danger">Perigo</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Neutro</Badge>
              <Badge variant="terracotta">Destaque</Badge>
              <Badge variant="seagreen">Pronto offline</Badge>
              <Badge variant="amber">Atenção</Badge>
              <Badge variant="danger">Sem hospedagem</Badge>
              <SyncStatusBadge />
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-muted/50 p-3">
              <StampCheckButton
                checked={stamped}
                onToggle={() => setStamped((v) => !v)}
                label="Testar carimbo animado"
              />
              <div className="text-sm">
                <p className="font-medium text-ink">Carimbo de parada concluída</p>
                <p className="text-xs text-ink-muted">
                  Clique no círculo ao lado para ver a animação de mola (respeita movimento reduzido).
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Campos de formulário e Abas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Tabs defaultValue="a">
              <TabsList>
                <TabsTrigger value="a">Roteiro</TabsTrigger>
                <TabsTrigger value="b">Linha do tempo</TabsTrigger>
                <TabsTrigger value="c">Calendário</TabsTrigger>
              </TabsList>
              <TabsContent value="a" className="mt-3 space-y-2.5">
                <Input placeholder="Ex.: Parlamento da Hungria" />
                <Select defaultValue="BRL">
                  <option value="BRL">BRL — Real Brasileiro</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="HUF">HUF — Florim Húngaro</option>
                </Select>
                <Textarea placeholder="Anotações da parada…" className="min-h-20" />
              </TabsContent>
              <TabsContent value="b" className="mt-3">
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-3/4" />
                </div>
              </TabsContent>
              <TabsContent value="c" className="mt-3 text-sm text-ink-muted">
                Visualização compacta do calendário da viagem.
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      {/* Assinatura: Cartão-bilhete e Estado Vazio */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-bold text-ink">Elementos de assinatura</h2>
        <TicketCard reservation={SAMPLE_RESERVATION} />
        <EmptyState
          title={t('trips.empty.title')}
          description={t('trips.empty.description')}
          illustration="compass"
          action={<Button>{t('trips.newTrip')}</Button>}
        />
      </section>
    </PageContainer>
  );
}
