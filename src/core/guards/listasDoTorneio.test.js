/**
 * 🐞 A FAIXA ETÁRIA TEM UMA FONTE SÓ (docs/26 §21).
 *
 * Desde as listas do torneio, a faixa de uma modalidade pode ser uma linha
 * PRÓPRIA do torneio (`age_category: 'custom'` + `age_label`/`age_min`/
 * `age_max`), e o catálogo da plataforma tem mais faixas que a lista padrão.
 * Uma tela que mostra `AGE_CATEGORY_LABELS[modality.age_category]` mostra
 * VAZIO para a linha própria (sem erro nenhum), e um seletor que lista o
 * mapa inteiro oferece as 21 faixas do catálogo em vez da lista do torneio.
 *
 * Este guarda lê o código-fonte e reprova o mapa lido fora da fonte: mostrar
 * é `ageCategoryText(modalidade)` / `ageCategoryLabel(id)`, escolher é
 * `ageCategoryChoices`, conferir idade é `ageCategoryOf`
 * (`modules/tournament/domain/tournamentLists.js`).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const semComentarios = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .map((l) => (l.trim().startsWith('//') ? '' : l))
  .join('\n');

function arquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    if (!/\.(js|jsx)$/.test(nome) || /\.test\.(js|jsx)$/.test(nome)) return [];
    return [caminho];
  });
}

const FONTE = new Set([
  'src/modules/tournament/domain/constants.js',
  'src/modules/tournament/domain/tournamentLists.js',
]);

describe('faixa etária: uma fonte só', () => {
  it('ninguém lê AGE_CATEGORY_LABELS fora de tournamentLists.js', () => {
    const fora = arquivos('src')
      .filter((f) => !FONTE.has(f))
      .filter((f) => /\bAGE_CATEGORY_LABELS\b/.test(semComentarios(readFileSync(f, 'utf8'))));
    expect(fora).toEqual([]);
  });

  it('a elegibilidade conta a idade pela fonte única', () => {
    const src = readFileSync('src/modules/tournament/domain/eligibility.js', 'utf8');
    expect(src).toMatch(/ageCategoryOf\(modality\)/);
    expect(src).toMatch(/ageReferenceDate\(tournament\)/);
  });

  it('a federação recusa a faixa própria nos dois lados', () => {
    expect(readFileSync('src/modules/federations/services/federationService.js', 'utf8')).toMatch(/ageCountsForFederation\(modality\)/);
    expect(readFileSync('functions/federationRanking.js', 'utf8')).toMatch(/faixaPropria\(res\)/);
    expect(readFileSync('functions/federationRanking.js', 'utf8')).toMatch(/!faixaPropria\(depois\)/);
  });
});
