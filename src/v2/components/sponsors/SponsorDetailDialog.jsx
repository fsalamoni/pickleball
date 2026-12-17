/**
 * A FICHA do patrocinador (docs/65 §5.5): o banner, a logo, a cota, a
 * descrição e o link que a organização cadastrou — só o que `sponsorsOf` já
 * conferiu. Carregada só quando alguém toca numa marca.
 */
import React from 'react';
import { ExternalLink } from 'lucide-react';
import { t } from '@/core/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

export default function SponsorDetailDialog({ sponsor: s, onClose }) {
  const papel = s.presents === 'event' ? t('Apresenta o evento') : s.presents === 'court' && s.court ? t('Dá nome à {quadra}', { quadra: s.court }) : '';
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        {s.banner_url && <img src={s.banner_url} alt={s.banner_alt || s.name} className="aspect-[4/1] w-full rounded-xl bg-paper object-cover" />}
        <div className="flex items-center gap-3">
          {s.logo_url && <img src={s.logo_url} alt="" className="h-14 w-14 shrink-0 rounded-lg border border-gray-100 bg-white object-contain p-1" />}
          <div className="min-w-0">
            <DialogTitle>{s.name}</DialogTitle>
            <DialogDescription>{[s.tier, papel].filter(Boolean).join(' · ') || t('Patrocínio')}</DialogDescription>
          </div>
        </div>
        {s.description && <p className="whitespace-pre-line text-sm text-gray-700">{s.description}</p>}
        {s.link && (
          <a href={s.link} target="_blank" rel="noopener noreferrer sponsored"
            className="inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-ink px-4 text-sm font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2">
            {s.link_label || t('Visitar o site')} <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        )}
      </DialogContent>
    </Dialog>
  );
}
