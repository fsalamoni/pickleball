/**
 * O texto livre do torneio e da liga (descrição, observações da modalidade) —
 * escrever e ler, num lugar só (docs/26 §18). Pedido do Flavio, 2026-12-16:
 * para todos, sem flag.
 *
 * Escrever é o MESMO editor do evento (`MarkdownEditor`: negrito, títulos,
 * listas, citação, tabela, link, pré-visualização). Ler é `MarkdownContent`
 * (ignora HTML e links perigosos) com `preserveBreaks`: o texto escrito antes,
 * na caixa simples, aparece com as quebras e os parágrafos como foi digitado.
 * O texto continua no mesmo campo e nada antigo é migrado.
 */
import React, { useState } from 'react';
import { cn } from '@/core/lib/utils';
import { textSummary } from '@/core/domain/richText';
import { t } from '@/core/i18n';
import { MarkdownContent } from '@/components/ui/markdown-content';
import { MarkdownEditor } from '@/components/ui/markdown-editor';

/** Teto da descrição do torneio e da liga (o mesmo do evento). */
export const COMPETITION_TEXT_MAX = 5000;
/** Teto das observações da modalidade. */
export const MODALITY_NOTES_MAX = 2000;

/**
 * Lê o texto. `tone="dark"` para fundo escuro.
 * @param {{ text?: string, tone?: 'light'|'dark', className?: string }} props
 */
export function CompetitionText({ text, tone = 'light', className }) {
  return <MarkdownContent preserveBreaks tone={tone} className={cn('leading-7', className)}>{text}</MarkdownContent>;
}

/**
 * Escreve o texto, com o contador de caracteres.
 * @param {{ id?: string, value: string, onChange: (v: string) => void, maxLength?: number, rows?: number, placeholder?: string, className?: string }} props
 */
export function CompetitionTextField({ id, value, onChange, maxLength = COMPETITION_TEXT_MAX, rows = 6, placeholder, className }) {
  const texto = value || '';
  return (
    <div className={className}>
      <MarkdownEditor id={id} value={texto} onChange={onChange} rows={rows} maxLength={maxLength} placeholder={placeholder} preserveBreaks />
      <p className="mt-1 text-right text-xs text-gray-500" aria-live="polite">
        {t('{n} de {max} caracteres', { n: texto.length, max: maxLength })}
      </p>
    </div>
  );
}

/**
 * O resumo (primeiro parágrafo) com "Ler a descrição completa", que abre o
 * texto inteiro formatado ali mesmo — para a página pública, onde o texto
 * longo empurraria os jogos e o ranking para baixo.
 */
export function ExpandableCompetitionText({ text, className }) {
  const [aberto, setAberto] = useState(false);
  const { summary, more } = textSummary(text);
  if (!summary) return null;
  return (
    <div className={className}>
      {aberto
        ? <CompetitionText text={text} />
        : <p className="whitespace-pre-line break-words text-sm leading-7 text-gray-600">{summary}</p>}
      {more && (
        <button type="button" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} className="mt-1 inline-flex min-h-9 items-center text-sm font-semibold text-ink underline underline-offset-4 hover:no-underline coarse:min-h-11">
          {aberto ? t('Mostrar menos') : t('Ler a descrição completa')}
        </button>
      )}
    </div>
  );
}

/**
 * O bloco "Sobre o torneio" / "Sobre a liga" do panorama (fundo escuro), com a
 * âncora que a capa usa para levar ao texto inteiro.
 */
export function CompetitionAbout({ id, title, text }) {
  if (!String(text ?? '').trim()) return null;
  return (
    <div id={id} className="mt-4 scroll-mt-4 rounded-3xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm">
      <h4 className="font-display text-base font-bold text-white">{title}</h4>
      <CompetitionText text={text} tone="dark" className="mt-2" />
    </div>
  );
}
