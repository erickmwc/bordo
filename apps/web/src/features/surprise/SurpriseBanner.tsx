import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useSurpriseStore } from './surpriseStore';
import { WaxSeal } from './visuals';

/** Entrada da viagem surpresa na tela inicial: convite para quem não tem, situação para quem tem. */
export function SurpriseBanner() {
  const { t } = useTranslation();
  const { surprise } = useSurpriseStore();
  const view = surprise?.view;
  let text = t('surprise.banner.invite');
  if (view?.role === 'host') text = t('surprise.banner.host', { name: view.passenger });
  else if (view?.role === 'passenger') {
    if (view.reveal)
      text = t(view.reveal.seen ? 'surprise.banner.revealed' : 'surprise.banner.reveal', {
        place: view.reveal.destination,
      });
    else if (view.daysToGo !== null && view.daysToGo >= 0)
      text = t('surprise.banner.countdown', { count: view.daysToGo });
    else text = t('surprise.banner.waiting', { name: view.host });
  }
  return (
    <Link
      to="/surpresa"
      data-testid="surprise-banner"
      className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-paper-sm)] transition-shadow hover:shadow-[var(--shadow-paper-md)] sm:px-6"
    >
      <WaxSeal className="h-12 w-12 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-lg font-semibold text-ink">
          {t('surprise.title')}
        </span>
        <span className="text-sm text-ink-muted">{text}</span>
      </span>
      <ArrowRight className="h-5 w-5 shrink-0 text-terracotta transition-transform group-hover:translate-x-1" />
    </Link>
  );
}
