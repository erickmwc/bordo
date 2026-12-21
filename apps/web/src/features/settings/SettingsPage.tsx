import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Download,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  Sparkles,
  Trash2,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { formatBytes } from '@bordo/core';
import { PageContainer } from '@/components/layout/AppShell';
import { useSyncState } from '@/components/signature/SyncStatusBadge';
import { useTheme, type ThemePreference } from '@/components/theme/ThemeProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { db } from '@/db/database';
import { loadOrResetDemoTrip } from '@/db/demo';
import { exportFullBackupZip } from '@/db/exportZip';
import { updateRecord } from '@/db/mutations';
import { removeOfflinePack } from '@/map/offlinePacks';
import { syncEngine } from '@/sync/engine';

const CURRENCY_OPTIONS = ['BRL', 'EUR', 'USD', 'GBP', 'CHF', 'HUF', 'PLN', 'CZK', 'RSD', 'BAM'];

export function SettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const syncState = useSyncState();

  const profile = useLiveQuery(() => db.users.get('local-primary-profile'));
  const demoTrip = useLiveQuery(() =>
    db.trips.filter((tr) => tr.isDemo && !tr.deletedAt).first(),
  );
  const offlinePacks = useLiveQuery(() =>
    db.offline_packs.filter((p) => !p.deletedAt && p.status === 'ready').toArray(),
  );

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [demoLoading, setDemoLoading] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === 'signup') {
        await syncEngine.signUp(email.trim(), password, name.trim() || 'Viajante');
      } else {
        await syncEngine.signIn(email.trim(), password);
      }
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha na autenticação');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCurrencyChange = async (currency: string) => {
    if (!profile) return;
    await updateRecord('users', profile.id, { homeCurrency: currency.toUpperCase() });
  };

  const handleDistanceUnitChange = async (unit: 'km' | 'mi') => {
    if (!profile) return;
    await updateRecord('users', profile.id, { distanceUnit: unit });
  };

  const handleLoadDemo = async () => {
    setDemoLoading(true);
    setDemoNotice(null);
    try {
      const tripId = await loadOrResetDemoTrip();
      setDemoNotice(t('settings.demo.loaded'));
      setTimeout(() => {
        navigate(`/trips/${tripId}`);
      }, 400);
    } finally {
      setDemoLoading(false);
    }
  };

  const handleExportZip = async () => {
    setExporting(true);
    try {
      const blob = await exportFullBackupZip();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bordo-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageContainer className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-serif text-3xl font-bold text-ink">{t('settings.title')}</h1>
        <p className="mt-1 text-sm text-ink-muted">{t('settings.subtitle')}</p>
      </div>

      {/* Aparência */}
      <Card>
        <CardHeader>
          <CardTitle>{t('theme.label')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {(['light', 'dark', 'system'] as ThemePreference[]).map((pref) => (
            <Button
              key={pref}
              variant={theme === pref ? 'primary' : 'secondary'}
              onClick={() => setTheme(pref)}
              data-testid={`theme-option-${pref}`}
            >
              {t(`theme.${pref}`)}
            </Button>
          ))}
        </CardContent>
      </Card>

      {/* Conta e sincronização PocketBase */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{t('settings.account.title')}</CardTitle>
            <Badge variant={syncState.isAuthenticated ? 'seagreen' : 'default'}>
              {syncState.isAuthenticated
                ? t('settings.account.loggedAs', { email: syncState.userEmail })
                : t('settings.account.localModeTitle')}
            </Badge>
          </div>
          <CardDescription>
            {t('settings.account.serverUrl', { url: syncEngine.serverUrl })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {syncState.isAuthenticated ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                onClick={() => void syncEngine.syncNow()}
                data-testid="sync-now-btn"
              >
                <RefreshCw className="h-4 w-4" />
                {t('sync.syncNow')}
              </Button>
              <Button
                variant="outline"
                onClick={() => void syncEngine.signOut()}
                data-testid="sign-out-btn"
              >
                <LogOut className="h-4 w-4" />
                {t('settings.account.signOut')}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-ink-muted">{t('settings.account.localModeDesc')}</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={authMode === 'signin' ? 'primary' : 'secondary'}
                  onClick={() => setAuthMode('signin')}
                  data-testid="auth-mode-signin"
                >
                  <LogIn className="h-4 w-4" />
                  {t('settings.account.signIn')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={authMode === 'signup' ? 'primary' : 'secondary'}
                  onClick={() => setAuthMode('signup')}
                  data-testid="auth-mode-signup"
                >
                  <UserPlus className="h-4 w-4" />
                  {t('settings.account.signUp')}
                </Button>
              </div>

              <form onSubmit={(e) => void handleAuthSubmit(e)} className="grid gap-3 sm:grid-cols-2">
                {authMode === 'signup' && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-ink-muted">
                      {t('settings.account.name')}
                    </label>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Erick"
                      data-testid="auth-name-input"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">
                    {t('settings.account.email')}
                  </label>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                    data-testid="auth-email-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">
                    {t('settings.account.password')}
                  </label>
                  <Input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    data-testid="auth-password-input"
                  />
                </div>

                {authError && (
                  <p className="sm:col-span-2 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">
                    {authError}
                  </p>
                )}

                <div className="sm:col-span-2">
                  <Button type="submit" disabled={authBusy} data-testid="auth-submit-btn">
                    {authMode === 'signup'
                      ? t('settings.account.signUp')
                      : t('settings.account.signIn')}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Preferências de moeda e unidade */}
      <Card>
        <CardHeader>
          <CardTitle>{t('settings.preferences.title')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              {t('settings.preferences.homeCurrency')}
            </label>
            <Select
              value={profile?.homeCurrency ?? 'BRL'}
              onChange={(e) => void handleCurrencyChange(e.target.value)}
              data-testid="home-currency-select"
            >
              {CURRENCY_OPTIONS.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-ink-muted">
              {t('settings.preferences.homeCurrencyHint')}
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              {t('settings.preferences.distanceUnit')}
            </label>
            <Select
              value={profile?.distanceUnit ?? 'km'}
              onChange={(e) => void handleDistanceUnitChange(e.target.value as 'km' | 'mi')}
              data-testid="distance-unit-select"
            >
              <option value="km">{t('settings.preferences.km')}</option>
              <option value="mi">{t('settings.preferences.mi')}</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Viagem de Demonstração */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-terracotta" />
            {t('settings.demo.title')}
          </CardTitle>
          <CardDescription>{t('settings.demo.description')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => void handleLoadDemo()}
            disabled={demoLoading}
            data-testid="load-demo-trip-btn"
          >
            <MapPin className="h-4 w-4" />
            {demoTrip ? t('settings.demo.reset') : t('settings.demo.activate')}
          </Button>
          {demoNotice && (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-seagreen">
              <CheckCircle2 className="h-4 w-4" />
              {demoNotice}
            </span>
          )}
        </CardContent>
      </Card>

      {/* Mapas Offline armazenados no aparelho */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <WifiOff className="h-5 w-5 text-seagreen" />
            {t('offlineMaps.title')}
          </CardTitle>
          <CardDescription>
            {t('offlineMaps.storageTotal', {
              size: formatBytes(
                (offlinePacks ?? []).reduce((acc, p) => acc + (p.sizeBytes || 0), 0),
              ),
            })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(offlinePacks ?? []).length === 0 ? (
            <p className="text-sm text-ink-muted">
              Nenhum pacote offline baixado ainda. Abra uma viagem e acesse &ldquo;Mapas offline&rdquo; para baixar cidades.
            </p>
          ) : (
            <ul className="space-y-2">
              {(offlinePacks ?? []).map((pack) => (
                <li
                  key={pack.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-elevated px-3 py-2 text-sm"
                >
                  <div>
                    <span className="font-medium text-ink">{pack.name}</span>
                    <span className="ml-2 tabular-nums text-xs text-ink-muted">
                      {formatBytes(pack.sizeBytes)}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void removeOfflinePack(pack.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-danger" />
                    {t('offlineMaps.remove')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Exportar tudo (ZIP) */}
      <Card>
        <CardHeader>
          <CardTitle>{t('settings.backup.title')}</CardTitle>
          <CardDescription>{t('settings.backup.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="secondary"
            onClick={() => void handleExportZip()}
            disabled={exporting}
            data-testid="export-zip-btn"
          >
            <Download className="h-4 w-4" />
            {exporting ? t('settings.backup.exporting') : t('settings.backup.exportButton')}
          </Button>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
