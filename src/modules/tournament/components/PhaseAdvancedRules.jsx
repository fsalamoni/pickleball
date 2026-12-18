/**
 * REGRAS AVANÇADAS DE UMA FASE — o controle total do organizador.
 *
 * Tudo o que decide como a fase se forma, quem passa e como se compara vive
 * aqui, editável, com a explicação ao lado de cada controle. A tela fica
 * fechada por padrão de propósito: quem só quer "4 grupos, passam 2" não
 * precisa ver nada disto, e quem precisa de um regulamento próprio encontra
 * tudo num lugar só.
 *
 * Nenhum campo aqui é obrigatório. Todos são aditivos: em branco, a fase se
 * comporta exatamente como se comportava antes de eles existirem.
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { describeTiebreakOrder } from '@/core/domain/tiebreak';
import { effectiveTiebreakOrder, hasTournamentTiebreak } from '@/modules/tournament/domain/tournamentTiebreak';
import {
  CROSS_GROUP_METHOD, CROSS_GROUP_METHOD_LABELS, CROSS_GROUP_METHOD_HELP,
} from '@/modules/tournament/domain/crossGroup';
import {
  DIRECT_ENTRY_MODE, DIRECT_ENTRY_MODE_LABELS, DIRECT_ENTRY_MODE_HELP,
} from '@/modules/tournament/domain/directEntry';
import { t } from '@/core/i18n';

function Help({ children }) {
  return <p className="mt-1 text-[11px] leading-snug text-gray-500">{children}</p>;
}

/** "6, 5, 5" ⇄ [6,5,5] — o jeito mais direto de escrever uma lista de números. */
function parseNumberList(texto) {
  return String(texto || '')
    .split(/[\s,;/+]+/)
    .map((p) => Math.floor(Number(p)))
    .filter((n) => Number.isFinite(n) && n > 0);
}
const formatNumberList = (lista) => (Array.isArray(lista) ? lista.join(', ') : '');

/**
 * @param {{
 *   phase: object,
 *   index: number,
 *   isFirst: boolean,
 *   isLast: boolean,
 *   grouped: boolean,
 *   unit: string,
 *   onChange: (patch: object) => void,
 * }} props
 */
export default function PhaseAdvancedRules({
  tournament = null, phase, index, isFirst, isLast, grouped, unit = 'atletas', onChange, noDirectEntry = false,
}) {
  // Americano em etapas: uma tabela só (sem grupos que classifiquem nem
  // repescagem), mas a ordem de desempate é dele.
  const tabelaUnica = phase.type === 'americano_etapas';
  const [aberto, setAberto] = useState(false);
  const direct = phase.direct_entry || { mode: DIRECT_ENTRY_MODE.NONE, count: 0, ids: [] };

  const ativos = [
    (phase.custom_group_sizes || []).length > 0 && t('tamanhos manuais'),
    (phase.qualifiers_by_group || []).length > 0 && t('classificados por grupo'),
    phase.cross_group_method && phase.cross_group_method !== CROSS_GROUP_METHOD.RATE && t('comparação própria'),
    direct.mode !== DIRECT_ENTRY_MODE.NONE && t('entrada direta'),
    Number(phase.wildcard_from_position) > 0 && t('repescagem fixa'),
  ].filter(Boolean);

  return (
    <div className="rounded-md border border-dashed border-gray-300 bg-gray-50/60">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        className="flex w-full items-center justify-between gap-2 p-2 text-left"
      >
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700">
          {aberto ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          {t('Regras avançadas desta fase')}
        </span>
        <span className="truncate text-[11px] text-gray-500">
          {ativos.length > 0 ? ativos.join(' · ') : t('tudo no padrão')}
        </span>
      </button>

      {aberto && (
        <div className="grid grid-cols-1 gap-3 border-t border-gray-200 p-2 md:grid-cols-2">
          {/* ---------------- formação dos grupos ---------------- */}
          {grouped && (
            <div className="md:col-span-2">
              <Label className="text-xs">{t('Tamanhos dos grupos, escritos à mão')}</Label>
              <Input
                className="h-9"
                placeholder={t('Ex.: 6, 5, 5 — em branco, a plataforma equilibra sozinha')}
                defaultValue={formatNumberList(phase.custom_group_sizes)}
                onBlur={(e) => onChange({ custom_group_sizes: parseNumberList(e.target.value) })}
              />
              <Help>
                {t('Manda nos tamanhos exatos, na ordem dos grupos (A, B, C…). Em branco, a divisão é equilibrada automaticamente, com diferença máxima de 1 entre os grupos. Se o número de inscritos mudar até a véspera, a lista é')} <strong>{t('ajustada')}</strong> {t('para caber — ninguém fica de fora e ninguém é sorteado sem existir.')}
              </Help>
            </div>
          )}

          {/* A ordem de desempate é UMA para o torneio inteiro e se define nas
              regras gerais (aba Geral). Aqui ela só aparece, para quem configura
              a fase saber como a tabela vai sair. */}
          {(grouped || phase.type === 'round_robin' || tabelaUnica) && (
            <div className="md:col-span-2 rounded-md border border-gray-200 bg-paper-pure p-2.5">
              <Label className="text-xs">{t('Ordem dos critérios de desempate')}</Label>
              {unit === 'equipes' ? (
                <Help>{t('Critérios de desempate: vitórias de confronto → saldo de etapas → saldo de pontos → confronto direto.')}</Help>
              ) : (
                <>
                  <p className="mt-1 text-xs font-semibold text-ink">
                    {describeTiebreakOrder(effectiveTiebreakOrder(tournament, phase)).map((c) => c.label).join(' → ')}
                  </p>
                  <Help>
                    {!hasTournamentTiebreak(tournament) && (phase.tiebreak_order || []).length > 0
                      ? t('Esta fase ainda usa a ordem que tinha antes de a regra passar a ser única no torneio. Ao salvar a ordem nas regras gerais (aba Geral), ela passa a valer aqui também.')
                      : t('É a mesma para todas as modalidades e fases do torneio. Para mudar, use as regras gerais do torneio (aba Geral → Classificação e desempate).')}
                  </Help>
                </>
              )}
            </div>
          )}

          {/* ---------------- quem passa ---------------- */}
          {!isLast && (
            <>
              {grouped && (
                <div>
                  <Label className="text-xs">{t('Classificados de cada grupo')}</Label>
                  <Input
                    className="h-9"
                    placeholder={t('Ex.: 2, 2, 1 — em branco, o mesmo para todos')}
                    defaultValue={formatNumberList(phase.qualifiers_by_group)}
                    onBlur={(e) => onChange({ qualifiers_by_group: parseNumberList(e.target.value) })}
                  />
                  <Help>
                    {t('Um número por grupo, na ordem A, B, C… Serve para grupos de tamanhos diferentes: passam 2 do grupo de 5 e 1 do de 3. Em branco, vale o número único configurado acima para todos.')}
                  </Help>
                </div>
              )}

              {!tabelaUnica && (
              <div>
                <Label className="text-xs">{t('Repescagem: de qual colocação')}</Label>
                <Input
                  type="number"
                  min={0}
                  className="h-9"
                  value={phase.wildcard_from_position ?? 0}
                  onChange={(e) => onChange({ wildcard_from_position: e.target.value })}
                />
                <Help>
                  {t('0 = automático (a colocação logo abaixo do corte: os "melhores terceiros" quando passam 2). Outro número fixa a colocação que concorre às vagas de repescagem — útil quando o seu regulamento repesca de outro lugar.')}
                </Help>
              </div>
              )}

              {grouped && (
                <div className="md:col-span-2">
                  <Label className="text-xs">{t('Como comparar quem veio de grupos diferentes')}</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                    value={phase.cross_group_method || CROSS_GROUP_METHOD.RATE}
                    onChange={(e) => onChange({ cross_group_method: e.target.value })}
                  >
                    {Object.entries(CROSS_GROUP_METHOD_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <Help>{CROSS_GROUP_METHOD_HELP[phase.cross_group_method || CROSS_GROUP_METHOD.RATE]}</Help>
                </div>
              )}
            </>
          )}

          {/* ---------------- entrada direta (pular fases) ---------------- */}
          {!isFirst && !noDirectEntry && (
            <div className="md:col-span-2 space-y-2 rounded-md border border-acid/40 bg-acid/5 p-2">
              <div className="text-xs font-semibold text-ink">
                {t('Quem entra direto nesta fase (pulando as anteriores)')}
              </div>
              <select
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={direct.mode}
                onChange={(e) => onChange({ direct_entry: { ...direct, mode: e.target.value } })}
              >
                {Object.entries(DIRECT_ENTRY_MODE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <Help>{DIRECT_ENTRY_MODE_HELP[direct.mode]}</Help>

              {direct.mode === DIRECT_ENTRY_MODE.SEEDS && (
                <div>
                  <Label className="text-xs">{t('Quantos entram direto')}</Label>
                  <Input
                    type="number"
                    min={0}
                    className="h-9"
                    value={direct.count ?? 0}
                    onChange={(e) => onChange({ direct_entry: { ...direct, count: e.target.value } })}
                  />
                  <Help>
                    {t('Os mais fortes ({unit}) pelo nível usado no sorteio. Eles', { unit: t(unit) })} <strong>{t('não jogam')}</strong> {t('as fases anteriores: entram aqui como cabeças, à frente dos classificados. A 1ª fase precisa continuar com ao menos 2 — a tela avisa se não sobrar gente.')}
                  </Help>
                </div>
              )}

              {direct.mode === DIRECT_ENTRY_MODE.MANUAL && (
                <div>
                  <Label className="text-xs">{t('Inscrições que entram direto (uma por linha ou separadas por vírgula)')}</Label>
                  <Input
                    className="h-9"
                    placeholder={t('Cole aqui os identificadores das inscrições')}
                    defaultValue={(direct.ids || []).join(', ')}
                    onBlur={(e) => onChange({
                      direct_entry: {
                        ...direct,
                        ids: String(e.target.value || '')
                          .split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean),
                      },
                    })}
                  />
                  <Help>
                    {t('Escolha nome por nome, para campeão defendendo título, convidado da organização ou qualquer critério que não seja o ranking. Quem for listado em duas fases entra na')} <strong>{t('mais cedo')}</strong>{t(', e a tela avisa.')}
                  </Help>
                </div>
              )}
            </div>
          )}

          <p className="md:col-span-2 text-[11px] italic text-gray-500">
            {t('Fase {n}. Todo campo em branco aqui significa "faça como sempre fez" — nada nesta área muda o comportamento de um torneio que não a usa.', { n: index + 1 })}
          </p>
        </div>
      )}
    </div>
  );
}
