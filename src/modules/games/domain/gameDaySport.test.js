/**
 * O ESPORTE do dia de jogo e do convite (docs/62, etapa 4).
 *
 *  1. ⭐ pickleball não grava nada: o dia e o convite de pickleball seguem com o
 *     documento de sempre;
 *  2. o dia da arena é do esporte que as quadras recebem, e quadra de esportes
 *     diferentes no mesmo dia é recusada dizendo qual;
 *  3. o "Jogar" carrega o esporte de cada item e filtra por ele;
 *  4. o dia de outro esporte é publicado no ranking dele (etapa 7).
 */
import { describe, it, expect } from 'vitest';
import { SPORT, sportField, sportPatch, isDefaultSport, sportOf } from '@/core/domain/sports';
import { GAME_DAY_FORMAT } from '@/modules/clubs/domain/gameDayFormats';
import { normalizeGameDayInput } from './gameDay.js';
import { normalizeArenaGameDayInput, arenaGameDaySports } from './arenaGameDay.js';
import { normalizeOpenGameInput } from './openGames.js';
import { buildPlayList, playItemsForMe, playItemsOfSport } from './playDiscovery.js';
import { describeGameDayRules } from './gameDayRules.js';

const BT = SPORT.BEACH_TENNIS;

describe('o campo gravado', () => {
  it('⭐ pickleball (ou nada, ou um id desconhecido) não grava campo', () => {
    expect(sportField(SPORT.PICKLEBALL)).toEqual({});
    expect(sportField(undefined)).toEqual({});
    expect(sportField('xadrez')).toEqual({});
    expect(sportField(BT)).toEqual({ sport: BT });
  });

  it('na edição, voltar ao pickleball apaga a marca', () => {
    expect(sportPatch(BT)).toEqual({ sport: BT });
    expect(sportPatch(SPORT.PICKLEBALL)).toEqual({ sport: null });
  });

  it('sem esporte gravado é pickleball', () => {
    expect(isDefaultSport({})).toBe(true);
    expect(isDefaultSport({ sport: null })).toBe(true);
    expect(isDefaultSport({ sport: BT })).toBe(false);
  });
});

describe('dia de jogo do atleta', () => {
  const base = { title: 'Racha', date: '2026-12-20', time: '19:00' };

  it('⭐ sem esporte, o documento é o de sempre', () => {
    const { valid, value } = normalizeGameDayInput(base);
    expect(valid).toBe(true);
    expect('sport' in value).toBe(false);
    expect('sport' in normalizeGameDayInput({ ...base, sport: SPORT.PICKLEBALL }).value).toBe(false);
  });

  it('com esporte, grava o id', () => {
    expect(normalizeGameDayInput({ ...base, sport: BT }).value.sport).toBe(BT);
  });
});

describe('dia de jogo da arena', () => {
  const courts = [
    { id: 'pk', name: 'Quadra 1' },
    { id: 'areia', name: 'Areia', sports: [BT] },
    { id: 'mista', name: 'Mista', sports: [SPORT.PICKLEBALL, BT] },
  ];
  const faixa = (court_id) => ({ court_id, start_time: '18:00', end_time: '20:00' });
  const base = { title: 'Sexta', date: '2026-12-18', format: GAME_DAY_FORMAT.AMERICANO };
  const normal = (over) => normalizeArenaGameDayInput({ ...base, ...over }, { courts });

  it('os esportes do dia são os que TODAS as quadras escolhidas recebem', () => {
    expect(arenaGameDaySports([faixa('pk')], courts)).toEqual([SPORT.PICKLEBALL]);
    expect(arenaGameDaySports([faixa('mista'), faixa('areia')], courts)).toEqual([BT]);
    expect(arenaGameDaySports([faixa('pk'), faixa('areia')], courts)).toEqual([]);
    // Sem quadra conhecida, o pickleball de sempre.
    expect(arenaGameDaySports([], courts)).toEqual([SPORT.PICKLEBALL]);
  });

  it('⭐ a arena só de pickleball segue gravando o documento de sempre', () => {
    const { valid, value } = normal({ arena_slots: [faixa('pk')] });
    expect(valid).toBe(true);
    expect('sport' in value).toBe(false);
  });

  it('quadra de um esporte só: o dia é dele, sem ninguém escolher', () => {
    expect(normal({ arena_slots: [faixa('areia')] }).value.sport).toBe(BT);
  });

  it('quadra de vários esportes: pickleball, a não ser que a arena escolha', () => {
    expect('sport' in normal({ arena_slots: [faixa('mista')] }).value).toBe(false);
    expect(normal({ arena_slots: [faixa('mista')], sport: BT }).value.sport).toBe(BT);
  });

  it('recusa quadras sem esporte em comum e esporte que a quadra não recebe, dizendo qual', () => {
    const semComum = normal({ arena_slots: [faixa('pk'), faixa('areia')] });
    expect(semComum.valid).toBe(false);
    expect(semComum.errors.sport).toMatch(/em comum/);
    const errado = normal({ arena_slots: [faixa('pk')], sport: BT });
    expect(errado.valid).toBe(false);
    expect(errado.errors.sport).toMatch(/Beach tennis/i);
  });

  it('sem as quadras em mãos, nada é afirmado sobre o esporte', () => {
    const r = normalizeArenaGameDayInput({ ...base, arena_slots: [faixa('areia')], sport: BT }, { courts: [] });
    expect(r.errors.sport).toBeUndefined();
    expect(r.value.sport).toBe(BT);
  });
});

describe('convite (Procura-se jogo)', () => {
  const base = { when_text: 'Sábado de manhã', city: 'Porto Alegre', state: 'RS', level: '3.5' };

  it('⭐ o convite de pickleball é o de sempre', () => {
    const { value } = normalizeOpenGameInput(base);
    expect('sport' in value).toBe(false);
    expect(value.level).toBe(normalizeOpenGameInput({ ...base, sport: SPORT.PICKLEBALL }).value.level);
  });

  it('em outro esporte, grava o esporte e não leva o nível do pickleball', () => {
    const { value } = normalizeOpenGameInput({ ...base, sport: BT });
    expect(value.sport).toBe(BT);
    expect(value.level).toBeNull();
  });
});

describe('o "Jogar" por esporte', () => {
  const agora = new Date(2026, 8, 30, 10, 0).getTime();
  const dia = (over) => ({
    visibility: 'public', status: 'active', created_by: 'ana', member_uids: ['ana'],
    date: '2026-10-03', time: '09:00', city: 'Porto Alegre', state: 'RS', title: 'Racha', ...over,
  });
  const lista = buildPlayList({
    hoje: '2026-09-30', agora, uid: 'eu',
    diasPublicos: [dia({ id: 'pk' }), dia({ id: 'bt', sport: BT }), dia({ id: 'meu-bt', sport: BT, member_uids: ['ana', 'eu'] })],
    convites: [{ id: 'conv', status: 'open', when_text: 'qualquer dia', created_by: 'b', sport: SPORT.PADEL }],
  });
  const ids = (itens) => itens.map((i) => i.id).sort();

  it('cada item carrega o esporte (sem esporte = pickleball)', () => {
    expect(Object.fromEntries(lista.map((i) => [i.id, i.sport]))).toEqual({
      pk: SPORT.PICKLEBALL, bt: BT, 'meu-bt': BT, conv: SPORT.PADEL,
    });
  });

  it('o filtro da lista: um esporte, ou todos', () => {
    expect(ids(playItemsOfSport(lista, BT))).toEqual(['bt', 'meu-bt']);
    expect(playItemsOfSport(lista, '')).toHaveLength(lista.length);
  });

  it('⭐ o início sugere só os esportes da pessoa, mas o que ela já tem fica', () => {
    expect(ids(playItemsForMe(lista, { sports: [SPORT.PICKLEBALL] }))).toEqual(['meu-bt', 'pk']);
    // Sem a lista (nenhum esporte liberado), nada é filtrado.
    expect(playItemsForMe(lista)).toHaveLength(lista.length);
  });
});

describe('ranking da plataforma: cada esporte no seu (docs/62 §5M)', () => {
  const linha = (gd) => describeGameDayRules(gd).rows.find((r) => r.key === 'ranking');
  const dia = (over) => ({ id: 'g', title: 'Racha', format: GAME_DAY_FORMAT.AMERICANO, ...over });

  it('o dia de outro esporte também é publicado, no ranking dele', () => {
    expect(linha(dia({ sport: BT })).value).toBe('Só depois de publicado');
    expect(linha(dia()).value).toBe('Só depois de publicado');
    expect(sportOf(dia())).toBe(SPORT.PICKLEBALL);
  });
});
