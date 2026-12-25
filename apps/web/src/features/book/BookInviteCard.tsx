import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Trip } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** Convite para montar o livro; ganha destaque quando a viagem termina. */
export function BookInviteCard({ trip, highlighted }: { trip: Trip; highlighted: boolean }) {
  const { t } = useTranslation();
  return (
    <Card
      className={cn(highlighted && 'border-terracotta/50 bg-terracotta/8')}
      data-testid="book-card"
      data-highlighted={highlighted}
    >
      <CardContent className="flex flex-col gap-4 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 shrink-0 text-terracotta" />
            {highlighted ? t('book.card.endedTitle') : t('book.title')}
          </CardTitle>
          <CardDescription className="mt-1">
            {highlighted ? t('book.card.endedDescription') : t('book.card.description')}
          </CardDescription>
        </div>
        <Button variant={highlighted ? 'primary' : 'secondary'} asChild className="shrink-0">
          <Link to={`/trips/${trip.id}/book`}>{t('book.card.open')}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
