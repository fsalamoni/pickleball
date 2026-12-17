/**
 * A PREMIAÇÃO na página do torneio (docs/65 §11): o que cada colocação ganha,
 * por modalidade, lido SÓ por `awardsOf` (a cópia `tournaments.awards_public`
 * que o servidor grava, sem custo nem anotação). Sem nada marcado para
 * mostrar, não desenha nada.
 */
import React from 'react';
import { Trophy } from 'lucide-react';
import { t } from '@/core/i18n';
import { AWARD_PLACE_LABELS, awardsByModality, awardsOf } from '@/modules/tournament/domain/awards';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';

export default function TournamentAwardsShowcase({ tournament, modalities = [] }) {
  const grupos = awardsByModality(awardsOf(tournament));
  if (!grupos.length) return null;
  const nome = Object.fromEntries(modalities.map((m) => [m.id, m.name]));
  return (
    <section aria-labelledby="torneio-premiacao" className="rounded-3xl border border-gray-100 bg-white p-5">
      <h2 id="torneio-premiacao" className="mb-3 flex items-center gap-2 text-base font-black text-ink">
        <Trophy className="h-5 w-5" aria-hidden="true" /> {t('Premiação')}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {grupos.map((g) => (
          <div key={g.modality_id || 'geral'}>
            <h3 className="text-sm font-bold text-ink">{g.modality_id ? (nome[g.modality_id] || t('Modalidade')) : t('Torneio todo')}</h3>
            <ul className="mt-1 space-y-1 text-sm text-gray-600">
              {g.items.map((a) => (
                <li key={a.id}>
                  {a.place ? <span className="font-semibold text-ink">{t(AWARD_PLACE_LABELS[a.place])}: </span> : null}
                  {a.name}
                  {a.prize_cents ? ` · ${formatBrlCents(a.prize_cents)}` : ''}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
