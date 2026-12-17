/**
 * As ferramentas no torneio (docs/65 §10): o texto com "torneio" de cada
 * `tt('…')` tem de estar traduzido — o guarda geral dos catálogos só lê `t('…')`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { textoDoTorneio } from './toolKind';
import en from '@/modules/events/i18n/locales/en.js';
import es from '@/modules/events/i18n/locales/es.js';

const PASTA = path.resolve(__dirname);
const arquivos = ['team', 'partners', 'venue'].flatMap((d) => fs.readdirSync(path.join(PASTA, d))
  .filter((f) => f.endsWith('.jsx') && !f.includes('.test.'))
  .map((f) => path.join(PASTA, d, f)));
const DOMINIO = ['partners.js', 'eventTeam.js', 'venue.js'].map((f) => path.resolve(PASTA, '../../../modules/events/domain', f));

describe('textoDoTorneio', () => {
  it('troca evento por torneio e deixa a variável', () => {
    expect(textoDoTorneio('Quem organiza o evento monta a equipe de "{evento}".')).toBe('Quem organiza o torneio monta a equipe de "{evento}".');
    expect(textoDoTorneio('Mostrar na página do evento e do torneio, no telão')).toBe('Mostrar na página do torneio, no telão');
    expect(textoDoTorneio('Eventos')).toBe('Torneios');
  });

  it('todo tt(\'…\') com "evento" tem a variante do torneio nos catálogos', () => {
    const re = /(?<![\w.$])t[tk]\(\s*'((?:[^'\\\n]|\\.)+)'/g;
    const faltam = [];
    for (const f of [...arquivos, ...DOMINIO]) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(re)) {
        if (f.endsWith('.jsx') && !m[0].startsWith('tt(')) continue;
        const orig = m[1].replace(/\\'/g, "'");
        const k = textoDoTorneio(orig);
        // Sem "evento" a chave fica igual e já é conferida pelo guarda geral.
        if (k !== orig && (!en[k] || !es[k])) faltam.push(k);
      }
    }
    expect(faltam).toEqual([]);
  });
});
