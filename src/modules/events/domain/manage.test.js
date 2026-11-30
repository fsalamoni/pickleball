import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { EVENT_ADMINS_MAX, EVENT_MANAGE_TABS, eventManageTabs } from './manage.js';

const require = createRequire(import.meta.url);
const servidor = require('../../../../functions/eventManage.js');

describe('abas de "Gerir evento"', () => {
  it('a organização vê as ligadas; o tesoureiro só o financeiro; quem participa, nada', () => {
    expect(eventManageTabs({ organizer: true }, { adminsOn: true, financeOn: true, opsOn: true })).toEqual(EVENT_MANAGE_TABS);
    expect(eventManageTabs({ organizer: true })).toEqual(['geral', 'datas', 'participantes']);
    expect(eventManageTabs({ organizer: true }, { opsOn: true })).toEqual(['geral', 'datas', 'participantes', 'presenca', 'avisos', 'tarefas']);
    expect(eventManageTabs({ treasurer: true }, { financeOn: true, opsOn: true })).toEqual(['financeiro']);
    expect(eventManageTabs({ treasurer: true }, { financeOn: true })).toEqual(['financeiro']);
    expect(eventManageTabs({ treasurer: true }, { financeOn: false })).toEqual([]);
    expect(eventManageTabs({ organizer: false }, { adminsOn: true, financeOn: true })).toEqual([]);
    expect(eventManageTabs(undefined)).toEqual([]);
  });

  it('o limite de administradores é o mesmo do servidor', () => {
    expect(servidor.MAX_ADMINS).toBe(EVENT_ADMINS_MAX);
  });
});
