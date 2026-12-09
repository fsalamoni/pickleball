/**
 * Guarda de fonte: as regras que o dono repete nos pedidos são REGRA do projeto
 * (CLAUDE.md §2, princípio 13) e chegam a todo agente e a todo PR.
 *
 * *"Lembre-se das regras que sempre passo nos comandos, inclusive, faça com
 * que elas virem regra!"* — Flavio, 2026-12-09.
 *
 * Texto de guia some numa "arrumação" sem dar erro nenhum. Este guarda lê os
 * três lugares onde a regra mora: o guia-mestre, o alias para outros agentes e
 * o modelo de PR.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const ler = (p) => readFileSync(p, 'utf8');

/** O que o princípio 13 tem de dizer, sempre (trechos curtos e estáveis). */
const PONTOS = [
  'Compreender antes de fazer',
  'pesquisar',
  'Antecipar, prevenir e prever',
  'admin master',
  'todos os perfis',
  'Atenção e foco',
  'Completo e integrado',
  'Organizado e planejado',
  'Exceção à regra é sempre avisada',
  'Decisão aberta',
  'Relatório ao terminar',
];

describe('regras do dono (princípio 13)', () => {
  it('o CLAUDE.md traz o princípio 13 com todos os pontos', () => {
    const guia = ler('CLAUDE.md');
    const inicio = guia.indexOf('13. **Como o dono pede o trabalho');
    expect(inicio, 'o princípio 13 sumiu do CLAUDE.md §2').toBeGreaterThan(-1);
    const fim = guia.indexOf('**Se uma tarefa pedir para violar', inicio);
    expect(fim, 'o princípio 13 tem de ficar dentro do §2').toBeGreaterThan(inicio);
    const bloco = guia.slice(inicio, fim);
    for (const ponto of PONTOS) expect(bloco, `falta "${ponto}"`).toContain(ponto);
  });

  it('o AGENTS.md repete a regra para quem não lê o CLAUDE.md', () => {
    expect(ler('AGENTS.md')).toContain('princípio 13');
  });

  it('o modelo de PR cobra o princípio em todo PR', () => {
    const modelo = ler('.github/pull_request_template.md');
    expect(modelo).toContain('CLAUDE.md princípio 13');
    expect(modelo).toContain('admin master');
    expect(modelo).toContain('exceção');
  });
});
