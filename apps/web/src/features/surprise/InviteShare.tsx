import { Copy, Share2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SURPRISE_SITE_URL } from '@/config/services';

/** A chave vai depois do `#`: essa parte do endereço nunca sai do navegador de quem abre. */
export const inviteUrl = (invite: string) => `${SURPRISE_SITE_URL}/surpresa/convite#${invite}`;

export function InviteShare({ invite, name }: { invite: string; name: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const url = inviteUrl(invite);
  const copy = async () => {
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="space-y-3">
      <Input
        readOnly
        value={url}
        onFocus={(e) => e.target.select()}
        aria-label={t('surprise.invite.link')}
        data-testid="invite-link"
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void copy()}>
          <Copy className="h-4 w-4" />
          {t(copied ? 'common.copied' : 'common.copy')}
        </Button>
        {'share' in navigator && (
          <Button
            onClick={() =>
              void navigator
                .share({ text: t('surprise.invite.message', { name }), url })
                .catch(() => {})
            }
          >
            <Share2 className="h-4 w-4" />
            {t('surprise.invite.share')}
          </Button>
        )}
      </div>
      <p className="text-xs text-ink-muted">{t('surprise.invite.validity')}</p>
    </div>
  );
}
