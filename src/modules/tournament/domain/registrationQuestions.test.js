import { describe, expect, it } from 'vitest';
import {
  answerColumns, answerText, answersSummary, draftToQuestions, missingAnswers, normalizeAnswers,
  normalizeQuestions, questionsError, questionsToDraft, sensitiveQuestions, MAX_QUESTIONS,
} from './registrationQuestions.js';
import { buildRegistrationsCsv } from './registrations_csv.js';

const Q = [
  { id: 'q1', label: 'Camiseta', kind: 'choice', options: ['P', 'M', 'G'], required: true },
  { id: 'q2', label: 'Almoço', kind: 'yesno' },
  { id: 'q3', label: 'Observação', kind: 'text' },
];

describe('normalizeQuestions', () => {
  it('mantém ids, limpa texto, tira opção repetida e tipo desconhecido vira texto', () => {
    const n = normalizeQuestions([
      { id: 'q2', label: '  Camiseta  ', kind: 'choice', options: ['P', 'P', ' M '] },
      { label: 'Nova', kind: 'xyz' },
    ]);
    expect(n).toEqual([
      { id: 'q2', label: 'Camiseta', kind: 'choice', required: false, options: ['P', 'M'] },
      { id: 'q1', label: 'Nova', kind: 'text', required: false },
    ]);
  });
  it('não passa do máximo e não aceita id repetido', () => {
    const muitas = Array.from({ length: 15 }, () => ({ id: 'q1', label: 'x', kind: 'text' }));
    const n = normalizeQuestions(muitas);
    expect(n).toHaveLength(MAX_QUESTIONS);
    expect(new Set(n.map((q) => q.id)).size).toBe(MAX_QUESTIONS);
  });
  it('lixo vira lista vazia', () => {
    expect(normalizeQuestions(null)).toEqual([]);
    expect(normalizeQuestions([null, 3])).toEqual([]);
  });
});

describe('rascunho e erros', () => {
  it('ida e volta do rascunho preserva as perguntas', () => {
    expect(draftToQuestions(questionsToDraft(Q))).toEqual(normalizeQuestions(Q));
  });
  it('opções digitadas com vírgula', () => {
    const [q] = draftToQuestions([{ label: 'Tam', kind: 'choice', optionsText: 'P, M,G' }]);
    expect(q.options).toEqual(['P', 'M', 'G']);
  });
  it('acusa pergunta sem texto e escolha com uma opção só', () => {
    expect(questionsError([{ label: '', kind: 'text' }])).toMatch(/1/);
    expect(questionsError([{ label: 'Tam', kind: 'choice', options: ['P'] }])).toMatch(/Tam/);
    expect(questionsError(Q)).toBe('');
  });
  it('aponta pergunta de dado sensível', () => {
    expect(sensitiveQuestions([{ label: 'Tem alguma alergia?', kind: 'text' }, { label: 'Camiseta', kind: 'text' }]))
      .toHaveLength(1);
    expect(sensitiveQuestions([{ label: 'Qual seu CPF', kind: 'text' }])).toHaveLength(1);
  });
});

describe('respostas', () => {
  it('guarda só pergunta conhecida e valor válido', () => {
    const r = normalizeAnswers(Q, { a: { q1: 'XG', q2: 'yes', q3: '  oi  ', q9: 'x' }, b: { q1: 'M' }, c: { q1: 'P' } });
    expect(r).toEqual({ a: { q2: 'yes', q3: 'oi' }, b: { q1: 'M' } });
  });
  it('obrigatória sem resposta', () => {
    expect(missingAnswers(Q, { a: {} }).map((q) => q.id)).toEqual(['q1']);
    expect(missingAnswers(Q, { a: { q1: 'P' } })).toEqual([]);
  });
  it('texto de sim/não', () => {
    expect(answerText(Q[1], 'yes')).toBe('Sim');
    expect(answerText(Q[1], null)).toBe('');
  });
  it('resumo soma os dois lados só de quem tem dupla', () => {
    const regs = [{ id: 'r1', player_b_name: 'B' }, { id: 'r2' }];
    const ans = new Map([['r1', { a: { q1: 'P' }, b: { q1: 'P' } }], ['r2', { a: { q1: 'G' } }]]);
    const [camiseta] = answersSummary(Q, regs, ans);
    expect(camiseta.people).toBe(3);
    expect(camiseta.answered).toBe(3);
    expect(camiseta.rows).toEqual([
      { value: 'P', label: 'P', count: 2 }, { value: 'M', label: 'M', count: 0 }, { value: 'G', label: 'G', count: 1 },
    ]);
  });
});

describe('planilha', () => {
  it('uma coluna por pergunta e jogador, com as respostas', () => {
    expect(answerColumns(Q)).toHaveLength(6);
    const csv = buildRegistrationsCsv([{ id: 'r1', player_a_name: 'Ana' }], {
      questions: Q, answers: new Map([['r1', { a: { q1: 'M', q2: 'no' } }]]),
    });
    const [cab, linha] = csv.split('\r\n');
    expect(cab).toContain('Camiseta (A);Camiseta (B);Almoço (A)');
    expect(linha.endsWith('M;;Não;;;')).toBe(true);
  });
  it('sem perguntas, a planilha é a de sempre', () => {
    const csv = buildRegistrationsCsv([{ id: 'r1', player_a_name: 'Ana' }]);
    expect(csv.split('\r\n')[0].split(';')).toHaveLength(11);
  });
});
