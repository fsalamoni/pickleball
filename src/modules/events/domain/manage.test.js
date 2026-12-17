import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { EVENT_ADMINS_MAX, EVENT_MANAGE_TABS, eventManageTabs, eventManageTabsWithGames, resolveManageTab } from './manage.js';

const require = createRequire(import.meta.url);
const servidor = require('../../../../functions/eventManage.js');

describe('abas de "Gerir evento"', () => {
  it('a organização vê as ligadas; o tesoureiro só o financeiro; quem participa, nada', () => {
    expect(eventManageTabs({ organizer: true }, { adminsOn: true, financeOn: true, opsOn: true, partnersOn: true, venueOn: true })).toEqual(EVENT_MANAGE_TABS);
    expect(eventManageTabs({ organizer: true })).toEqual(['geral', 'datas', 'participantes']);
    expect(eventManageTabs({ organizer: true }, { opsOn: true })).toEqual(['painel', 'geral', 'datas', 'participantes', 'equipe', 'presenca', 'avisos', 'tarefas']);
    expect(eventManageTabs({ treasurer: true }, { financeOn: true, opsOn: true })).toEqual(['financeiro']);
    expect(eventManageTabs({ treasurer: true }, { financeOn: true })).toEqual(['financeiro']);
    expect(eventManageTabs({ treasurer: true }, { financeOn: false })).toEqual([]);
    expect(eventManageTabs({ organizer: false }, { adminsOn: true, financeOn: true })).toEqual([]);
    expect(eventManageTabs(undefined)).toEqual([]);
  });

  it('quem é da equipe vê Equipe e Tarefas; o convidado, só a Equipe; nada sem a operação do dia', () => {
    expect(eventManageTabs({ staff: 'active' }, { opsOn: true })).toEqual(['equipe', 'tarefas']);
    expect(eventManageTabs({ staff: 'invited' }, { opsOn: true })).toEqual(['equipe']);
    expect(eventManageTabs({ staff: 'active' }, { opsOn: false })).toEqual([]);
    expect(eventManageTabs({ staff: 'active', treasurer: true }, { opsOn: true, financeOn: true })).toEqual(['equipe', 'tarefas', 'financeiro']);
    // A função que libera a presença (docs/65 §8.4); convidada não ganha nada.
    expect(eventManageTabs({ staff: 'active', grants: ['checkin'] }, { opsOn: true })).toEqual(['equipe', 'tarefas', 'presenca']);
    expect(eventManageTabs({ staff: 'invited', grants: ['checkin'] }, { opsOn: true })).toEqual(['equipe']);
  });

  it('com `event_games`, "Datas" vira "Jogos" no mesmo lugar; os links antigos seguem chegando', () => {
    const abas = eventManageTabsWithGames({ organizer: true }, { gamesOn: true });
    expect(abas).toEqual(['geral', 'jogos', 'participantes']);
    expect(eventManageTabsWithGames({ organizer: true })).toEqual(['geral', 'datas', 'participantes']);
    expect(eventManageTabsWithGames({ treasurer: true }, { financeOn: true, gamesOn: true })).toEqual(['financeiro']);
    expect(resolveManageTab('datas', abas)).toBe('jogos');
    expect(resolveManageTab('jogos', ['geral', 'datas'])).toBe('datas');
    expect(resolveManageTab('participantes', abas)).toBe('participantes');
    expect(resolveManageTab('financeiro', abas)).toBe('geral');
    expect(resolveManageTab(null, abas)).toBe('geral');
  });

  it('o limite de administradores é o mesmo do servidor', () => {
    expect(servidor.MAX_ADMINS).toBe(EVENT_ADMINS_MAX);
  });
});
