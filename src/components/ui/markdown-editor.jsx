import React, { useRef, useState, useCallback } from 'react';
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  Strikethrough,
  Minus,
  List,
  ListOrdered,
  Quote,
  Link2,
  Code2,
  Table as TableIcon,
  Eye,
  Pencil,
} from 'lucide-react';
import { cn } from '@/core/lib/utils';
import { MarkdownContent } from '@/components/ui/markdown-content';
import { t } from '@/core/i18n';

/**
 * Editor de texto rico baseado em Markdown com barra de ferramentas e
 * pré-visualização. Gera Markdown padrão (GFM), renderizado com segurança por
 * `MarkdownContent`. Suporta títulos, ênfase, listas, citações, links, código
 * e tabelas — cobrindo a necessidade de "edição de texto, títulos e tabelas".
 */

const TABLE_SNIPPET = '\n| Coluna A | Coluna B |\n| --- | --- |\n| Valor 1 | Valor 2 |\n| Valor 3 | Valor 4 |\n';

function ToolbarButton({ title, onClick, children, disabled }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      className="flex h-8 w-8 items-center justify-center rounded-md coarse:h-10 coarse:w-10 text-gray-500 transition-colors hover:bg-acid/15 hover:text-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export function MarkdownEditor({
  value,
  onChange,
  placeholder = t('Escreva aqui. Use a barra para formatar (negrito, títulos, tabelas…).'),
  rows = 5,
  maxLength = 20000,
  disabled = false,
  className,
  id,
  preserveBreaks = false,
}) {
  const textareaRef = useRef(null);
  const [mode, setMode] = useState('write'); // 'write' | 'preview'

  const applyWrap = useCallback(
    (before, after = before, placeholderText = '') => {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart ?? value.length;
      const end = el.selectionEnd ?? value.length;
      const selected = value.slice(start, end) || placeholderText;
      const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
      onChange(next.slice(0, maxLength));
      requestAnimationFrame(() => {
        el.focus();
        const cursor = start + before.length;
        el.setSelectionRange(cursor, cursor + selected.length);
      });
    },
    [value, onChange, maxLength],
  );

  const applyLinePrefix = useCallback(
    (prefix) => {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart ?? value.length;
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const next = `${value.slice(0, lineStart)}${prefix}${value.slice(lineStart)}`;
      onChange(next.slice(0, maxLength));
      requestAnimationFrame(() => {
        el.focus();
        const cursor = start + prefix.length;
        el.setSelectionRange(cursor, cursor);
      });
    },
    [value, onChange, maxLength],
  );

  const insertText = useCallback(
    (text) => {
      const el = textareaRef.current;
      const start = el?.selectionStart ?? value.length;
      const next = `${value.slice(0, start)}${text}${value.slice(start)}`;
      onChange(next.slice(0, maxLength));
      requestAnimationFrame(() => {
        el?.focus();
        const cursor = start + text.length;
        el?.setSelectionRange(cursor, cursor);
      });
    },
    [value, onChange, maxLength],
  );

  const insertLink = useCallback(() => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || 'texto do link';
    applyWrap('[', '](https://)', selected);
  }, [value, applyWrap]);

  return (
    <div className={cn('rounded-lg border border-input bg-background', disabled && 'opacity-70', className)}>
      <div className="flex flex-wrap items-center gap-1 border-b border-gray-100 px-1.5 py-1">
        <ToolbarButton title={t('Negrito')} onClick={() => applyWrap('**', '**', t('negrito'))} disabled={disabled || mode === 'preview'}>
          <Bold className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Itálico')} onClick={() => applyWrap('_', '_', t('itálico'))} disabled={disabled || mode === 'preview'}>
          <Italic className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Tachado')} onClick={() => applyWrap('~~', '~~', t('tachado'))} disabled={disabled || mode === 'preview'}>
          <Strikethrough className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Título')} onClick={() => applyLinePrefix('## ')} disabled={disabled || mode === 'preview'}>
          <Heading2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Subtítulo')} onClick={() => applyLinePrefix('### ')} disabled={disabled || mode === 'preview'}>
          <Heading3 className="h-4 w-4" />
        </ToolbarButton>
        <span className="mx-0.5 h-5 w-px bg-ink/10" />
        <ToolbarButton title={t('Lista')} onClick={() => applyLinePrefix('- ')} disabled={disabled || mode === 'preview'}>
          <List className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Lista numerada')} onClick={() => applyLinePrefix('1. ')} disabled={disabled || mode === 'preview'}>
          <ListOrdered className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Citação')} onClick={() => applyLinePrefix('> ')} disabled={disabled || mode === 'preview'}>
          <Quote className="h-4 w-4" />
        </ToolbarButton>
        <span className="mx-0.5 h-5 w-px bg-ink/10" />
        <ToolbarButton title={t('Link')} onClick={insertLink} disabled={disabled || mode === 'preview'}>
          <Link2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Código')} onClick={() => applyWrap('`', '`', t('código'))} disabled={disabled || mode === 'preview'}>
          <Code2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Tabela')} onClick={() => insertText(TABLE_SNIPPET)} disabled={disabled || mode === 'preview'}>
          <TableIcon className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title={t('Linha divisória')} onClick={() => insertText('\n\n---\n\n')} disabled={disabled || mode === 'preview'}>
          <Minus className="h-4 w-4" />
        </ToolbarButton>
        <div className="ml-auto">
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'write' ? 'preview' : 'write'))}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:bg-acid/15 hover:text-ink"
          >
            {mode === 'write' ? <><Eye className="h-3.5 w-3.5" /> {t('Prévia')}</> : <><Pencil className="h-3.5 w-3.5" /> {t('Editar')}</>}
          </button>
        </div>
      </div>

      {mode === 'write' ? (
        <textarea
          ref={textareaRef}
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, maxLength))}
          placeholder={placeholder}
          rows={rows}
          disabled={disabled}
          className="block w-full resize-y border-0 bg-transparent px-3 py-2.5 text-sm text-ink outline-none placeholder:text-gray-400 focus-visible:ring-0"
        />
      ) : (
        <div className="min-h-[6rem] px-3 py-2.5">
          {value.trim() ? (
            <MarkdownContent preserveBreaks={preserveBreaks}>{value}</MarkdownContent>
          ) : (
            <p className="text-sm text-gray-400">{t('Nada para pré-visualizar ainda.')}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default MarkdownEditor;
