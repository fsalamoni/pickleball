import { describe, it, expect } from 'vitest';
import { checkTransfer, registrationUids } from './registrationTransfer.js';

const A = { id: 'mA', tournament_id: 't1', name: 'Masculino Intermediário', format: 'doubles', gender_category: 'male', skill_level: 'intermediate', max_entries: 2, entry_fee_cents: 8000 };
const B = { id: 'mB', tournament_id: 't1', name: 'Masculino Avançado', format: 'doubles', gender_category: 'male', skill_level: 'advanced', max_entries: 2, entry_fee_cents: 8000 };
const reg = {
  id: 'r1', tournament_id: 't1', modality_id: 'mA', status: 'confirmed',
  player_a_user_id: 'u1', player_a_name: 'Rui', player_a_level: 'intermediate', player_a_competition_gender: 'male',
  player_b_user_id: 'u2', player_b_name: 'Leo', player_b_level: 'intermediate', player_b_competition_gender: 'male',
};

describe('transferir inscrição para outra modalidade', () => {
  it('passa, sem avisos de bloqueio, e quem joga para cima recebe o aviso', () => {
    const r = checkTransfer(reg, A, B, { registrations: [reg] });
    expect(r.blocked).toEqual([]);
    expect(r.status).toBe('confirmed');
    expect(r.warnings.some((w) => /Rui joga acima do nível registrado/.test(w))).toBe(true);
  });

  it('barra o que não cabe: mesmo lugar, cancelada, fechada, outro formato, outro esporte, outro torneio', () => {
    expect(checkTransfer(reg, A, A).blocked.length).toBeGreaterThan(0);
    expect(checkTransfer({ ...reg, status: 'cancelled' }, A, B).blocked[0]).toMatch(/cancelada/);
    expect(checkTransfer(reg, A, { ...B, closed: { kind: 'merged' } }).blocked[0]).toMatch(/juntada/);
    expect(checkTransfer(reg, A, { ...B, format: 'singles' }).blocked[0]).toMatch(/Formato diferente/);
    expect(checkTransfer(reg, A, { ...B, team_config: {} }).blocked[0]).toMatch(/Formato diferente/);
    expect(checkTransfer(reg, A, { ...B, sport: 'tennis' }).blocked[0]).toMatch(/outro esporte/);
    expect(checkTransfer(reg, A, { ...B, tournament_id: 't2' }).blocked[0]).toMatch(/outro torneio/);
  });

  it('barra quem já está nos jogos ou num grupo sorteado da modalidade de origem', () => {
    const jogo = { modality_id: 'mA', side_a_ids: ['r1'], side_b_ids: ['r9'] };
    expect(checkTransfer(reg, A, B, { matches: [jogo] }).blocked[0]).toMatch(/Refaça o sorteio/);
    expect(checkTransfer(reg, A, B, { groups: [{ modality_id: 'mA', participants: ['r1'] }] }).blocked[0]).toMatch(/Refaça o sorteio/);
    // Jogo de OUTRA modalidade com o mesmo id não conta.
    expect(checkTransfer(reg, A, B, { matches: [{ ...jogo, modality_id: 'mX' }] }).blocked).toEqual([]);
  });

  it('barra jogador repetido no destino e gênero que não confere', () => {
    const la = { id: 'r2', modality_id: 'mB', status: 'confirmed', player_a_user_id: 'u2' };
    expect(checkTransfer(reg, A, B, { registrations: [la] }).blocked[0]).toMatch(/já tem inscrição/);
    // Inscrição cancelada no destino não impede.
    expect(checkTransfer(reg, A, B, { registrations: [{ ...la, status: 'cancelled' }] }).blocked).toEqual([]);
    expect(checkTransfer(reg, A, { ...B, gender_category: 'female' }).blocked[0]).toMatch(/Feminino/);
  });

  it('destino lotado vai para a lista de espera; quem já espera segue esperando', () => {
    const cheias = [1, 2].map((i) => ({ id: `x${i}`, modality_id: 'mB', status: 'confirmed', player_a_user_id: `z${i}` }));
    const r = checkTransfer(reg, A, B, { registrations: cheias });
    expect(r.status).toBe('waitlist');
    expect(r.warnings.some((w) => /lotada/.test(w))).toBe(true);
    expect(checkTransfer({ ...reg, status: 'waitlist' }, A, B).status).toBe('waitlist');
  });

  it('avisa do sorteio feito no destino, do valor que muda e da faixa de idade', () => {
    const r = checkTransfer(reg, A, { ...B, entry_fee_cents: 10000, age_category: '50plus' }, { matches: [{ modality_id: 'mB', side_a_ids: ['q'] }] });
    expect(r.blocked).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/jogos sorteados/);
    expect(r.warnings.join(' ')).toMatch(/O valor da inscrição muda/);
    expect(r.warnings.join(' ')).toMatch(/confira a idade/);
    // Com a sacola, o servidor recalcula: não fala do valor da modalidade.
    const s = checkTransfer(reg, A, { ...B, entry_fee_cents: 10000 }, { bagOn: true });
    expect(s.warnings.join(' ')).toMatch(/sacola recalcula/);
  });

  it('jogar para baixo aparece como exceção', () => {
    const r = checkTransfer({ ...reg, player_a_level: 'pro' }, A, B);
    expect(r.warnings.some((w) => /Exceção à regra: Rui joga abaixo/.test(w))).toBe(true);
  });

  it('as contas da inscrição incluem o elenco da equipe', () => {
    expect(registrationUids({ user_id: 'a', player_a_user_id: 'a', members: [{ user_id: 'b' }, {}], member_uids: ['c'] })).toEqual(['a', 'c', 'b']);
  });
});
