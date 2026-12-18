/**
 * O RASCUNHO do regulamento (docs/26 §28): o gerado da configuração + o que
 * quem organiza mudou (texto editado por seção, seções próprias) vira as
 * seções que serão aprovadas e publicadas. Puro.
 *
 * O texto editado é texto simples: parágrafos separados por linha em branco;
 * um parágrafo em que toda linha começa com "•" ou "-" vira lista. A seção
 * editada mantém a impressão (`fingerprint`) da gerada: é a CONFIGURAÇÃO que
 * diz depois se o regulamento ficou para trás, não o texto.
 *
 * Limites iguais aos do servidor (`functions/tournamentRegulationPolicy.js`,
 * paridade em `tournamentRegulation.parity.test.js`).
 */
export const DRAFT_LIMITS = Object.freeze({
  sectionText: 8000,
  customSections: 10,
  externalText: 60000,
  title: 160,
  note: 500,
  errataText: 2000,
  pdfBytes: 10 * 1024 * 1024,
});

const MARCA = /^\s*[•\-–]\s+/;

/** Os blocos da seção como texto editável. */
export function sectionToText(section) {
  return (section?.blocks || []).map((b) => {
    if (b.kind === 'p') return b.text;
    if (b.kind === 'list') return b.items.map((x) => `• ${x}`).join('\n');
    if (b.kind === 'table') return [b.head, ...b.rows].map((r) => r.join(' | ')).join('\n');
    return '';
  }).filter(Boolean).join('\n\n');
}

/** O texto editado de volta em blocos. */
export function textToBlocks(text) {
  return String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((par) => par.trim()).filter(Boolean).map((par) => {
    const linhas = par.split('\n').map((l) => l.trim()).filter(Boolean);
    if (linhas.every((l) => MARCA.test(l))) return { kind: 'list', items: linhas.map((l) => l.replace(MARCA, '')) };
    return { kind: 'p', text: linhas.join('\n') };
  });
}

/**
 * As seções que valem: as geradas com as edições por cima (`edited: true`) e
 * as próprias depois da seção escolhida (ou no fim), na ordem em que foram
 * criadas. Edição de seção que sumiu da configuração não aparece.
 */
export function applyDraft(sections, draft) {
  const edits = draft?.edits || {};
  const custom = Array.isArray(draft?.custom) ? draft.custom : [];
  const proprias = (after) => custom.filter((c) => (c.after || '') === after)
    .map((c) => ({ id: c.id, title: c.title, blocks: textToBlocks(c.text), custom: true }));
  const out = [];
  (sections || []).forEach((s) => {
    const editado = edits[s.id];
    out.push(editado ? { ...s, blocks: textToBlocks(editado), edited: true } : s);
    out.push(...proprias(s.id));
  });
  // As que apontam para uma seção que não existe (mais) vão para o fim.
  const ids = new Set((sections || []).map((s) => s.id));
  custom.filter((c) => !c.after || !ids.has(c.after))
    .forEach((c) => out.push({ id: c.id, title: c.title, blocks: textToBlocks(c.text), custom: true }));
  return out;
}

/** O que vai para o servidor ser congelado e aprovado. */
export function draftContent({ origin, title, subtitle, sections, externalText }) {
  if (origin === 'external_text') return { title, subtitle, text: externalText || '' };
  if (origin === 'external_pdf') return { title, subtitle };
  return {
    title, subtitle,
    sections: (sections || []).map(({ id, title: tt, blocks, fingerprint, edited, custom }) => ({
      id, title: tt, blocks, ...(fingerprint ? { fingerprint } : {}), ...(edited ? { edited: true } : {}), ...(custom ? { custom: true } : {}),
    })),
  };
}

/** O rascunho como a tela o guarda (só os campos que o servidor aceita). */
export function draftPayload(d) {
  return {
    origin: d.origin || 'generated',
    day_rules: d.day_rules || {},
    edits: d.edits || {},
    custom: (d.custom || []).map(({ id, title, text, after }) => ({ id, title, text, after: after || '' })),
    external_text: d.external_text || '',
    external_file: d.external_file || null,
    require_second: d.require_second === true,
  };
}

/** Estados do rascunho, como gravados pelo servidor. */
export const REGULATION_STATUS = Object.freeze({
  DRAFT: 'draft', EDITING: 'editing', PENDING: 'pending', RETURNED: 'returned', PUBLISHED: 'published',
});

/**
 * O aceite do regulamento na inscrição (docs/26 §28.3): declaração de quem
 * se inscreve, gravada só com a versão EM VIGOR. A equipe não aceita pelo
 * atleta, e sem versão aceita nada é gravado.
 * → `null` (nada a gravar) | `{ version, at_ms }` | `{ stale: true }`.
 */
export function regulationAck(tournament, ackVersion, { byStaff = false, now = Date.now() } = {}) {
  const v = Number(ackVersion) || 0;
  if (!v || byStaff) return null;
  if (v !== Number(tournament?.regulation_public?.version)) return { stale: true };
  return { version: v, at_ms: now };
}
