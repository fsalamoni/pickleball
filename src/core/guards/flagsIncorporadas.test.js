import { describe, it, expect } from 'vitest';
import {
  FEATURE_FLAG, PERMANENT_FEATURE, DEFAULT_FEATURE_FLAGS, normalizeFeatureFlags, countFlags,
} from '@/core/featureFlags';

/**
 * Em 2026-10-10 o dono decidiu: o que estava ligado em produção vira
 * permanente; só o que estava desligado segue como flag. Este guarda impede
 * que uma funcionalidade incorporada volte a depender do banco.
 */
describe('funcionalidades incorporadas não são flags', () => {
  it('restam as 3 flags que estavam desligadas, o Mercado (2026-10-13), os idiomas (2026-10-14), o e-mail e celular (2026-10-16), as federações (2026-10-18) a associação de clubes (2026-10-25), o controle de linhas (2026-11-02) a carreira do atleta (2026-11-04) a linha do tempo do torneio (2026-11-06) as ligas (2026-11-12), o avatar (2026-11-22) , a descrição formatada, o mural, o convite por link, o financeiro, os administradores e a operação do evento (2026-11-30), os jogos do evento (2026-12-03), as exceções de formato e a sugestão de modalidades (2026-12-09), os seis esportes (2026-12-15), o explorador de modalidades, a sacola, as listas e os padrões de formato do torneio e o evento de qualquer pessoa (2026-12-16), os parceiros e o local do evento e as ferramentas de organização e os inscritos visíveis do torneio e o robô dos comprovantes (2026-12-17), o regulamento e a montagem por etapas do torneio (2026-12-18), e nada mais', () => {
    expect(Object.values(FEATURE_FLAG).sort()).toEqual(
      ['athlete_career', 'avatar_creator', 'club_association', 'dupr_official_sync', 'event_admins', 'event_finance', 'event_games', 'event_invite_links', 'event_operations', 'event_partners', 'event_rich_text', 'event_venue', 'event_wall', 'events_for_all', 'external_messaging', 'federations', 'format_exceptions', 'format_planner', 'gameday_king_of_court', 'gameday_mexicano', 'leagues_arenas', 'leagues_athletes', 'leagues_clubs', 'leagues_coaches', 'leagues_federations', 'line_control', 'marketplace', 'multi_language', 'payment_proof_check', 'sport_badminton', 'sport_beach_tennis', 'sport_padel', 'sport_squash', 'sport_table_tennis', 'sport_tennis', 'tournament_bag', 'tournament_format_patterns', 'tournament_lists', 'tournament_modality_finder', 'tournament_org_tools', 'tournament_personal_view', 'tournament_registrants_view', 'tournament_regulation', 'tournament_stage_builder'],
    );
    expect(countFlags({}).total).toBe(44);
  });

  it('as 33 incorporadas valem true mesmo com o banco dizendo false', () => {
    expect(Object.keys(PERMANENT_FEATURE)).toHaveLength(33);
    const doBanco = Object.fromEntries(Object.values(PERMANENT_FEATURE).map((k) => [k, false]));
    const flags = normalizeFeatureFlags(doBanco);
    Object.values(PERMANENT_FEATURE).forEach((k) => {
      expect(flags[k], k).toBe(true);
      expect(DEFAULT_FEATURE_FLAGS[k], k).toBe(true);
    });
  });

  it('nenhuma chave está nos dois catálogos', () => {
    const a = new Set(Object.values(FEATURE_FLAG));
    Object.values(PERMANENT_FEATURE).forEach((k) => expect(a.has(k), k).toBe(false));
  });
});
