/**
 * "Ferramentas de organização" (docs/65 §10) — na aba Geral do torneio, para
 * quem o administra: liga ou desliga as abas Equipe, Tarefas, Avisos aos
 * inscritos, Patrocínio e fornecedores e Local (`tournaments.org_tools`).
 * Desligar só esconde as abas: nada do que foi cadastrado é apagado.
 * O torneio que ficou ligado a um evento de pessoa (antes desta mudança) mostra
 * onde desfazer o elo.
 */
import React, { useId } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Wrench } from 'lucide-react';
import { t } from '@/core/i18n';
import { V2Surface, V2Toggle } from '@/v2/ui/primitives';
import { useUpdateTournament } from '@/modules/tournament/hooks/useTournament';

export default function TournamentOrgToolsCard({ tournament }) {
  const id = useId();
  const salvar = useUpdateTournament(tournament.id);
  const ligado = tournament.org_tools === true;
  const trocar = (on) => salvar.mutate({ org_tools: on }, {
    onSuccess: () => toast.success(on
      ? t('Ferramentas de organização ligadas. As abas aparecem no topo da gestão.')
      : t('Ferramentas de organização desligadas. Nada foi apagado.')),
    onError: (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.')),
  });
  return (
    <V2Surface data-dica="torneio-ferramentas-organizacao">
      <h4 className="flex items-center gap-2 text-xl font-semibold text-ink"><Wrench className="h-5 w-5" aria-hidden="true" /> {t('Ferramentas de organização')}</h4>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">
        {t('Para organizar a realização do torneio: equipe com funções, quadro de tarefas, avisos e lembretes aos inscritos, patrocínio, fornecedores e locações, e o local (arena da plataforma ou não). O dinheiro continua na aba Financeiro.')}
      </p>
      <div className="mt-4">
        <V2Toggle
          id={`${id}-org`}
          checked={ligado}
          disabled={salvar.isPending}
          onChange={trocar}
          label={t('Usar as ferramentas de organização neste torneio')}
          hint={t('Desligar só esconde as abas; o que foi cadastrado fica guardado.')}
        />
      </div>
      {tournament.event_id && (
        <p className="mt-4 text-sm text-gray-600">
          {t('Este torneio ainda está ligado ao evento "{nome}".', { nome: tournament.event_title || '' })}{' '}
          <Link className="font-semibold text-ink underline underline-offset-2" to={`/eventos/${tournament.event_id}/gerir?aba=competicoes`}>{t('Desfazer o elo no evento')}</Link>
        </p>
      )}
    </V2Surface>
  );
}
