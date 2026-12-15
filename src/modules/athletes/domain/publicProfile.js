/**
 * Projeção pública do perfil de atleta (lógica pura, sem dependências de I/O).
 *
 * A privacidade é aplicada aqui: telefone, e-mail e endereço só entram na
 * projeção quando o atleta os marca explicitamente como públicos. Como esta
 * função é a única fonte do documento público (`athlete_profiles/{uid}`),
 * dados privados nunca são publicados.
 */

import { calculateAge } from '@/core/lib/profileValidation';
import { isValidDuprRating } from '@/core/domain/duprRating';
import { ATHLETE_PRIVACY_FIELDS } from './constants.js';
import { publicAvatar } from '@/modules/avatar/domain/publicAvatar.js';
import { normalizeSports, sportLevelsOf } from '@/core/domain/sports';

function trimmed(value) {
  return String(value ?? '').trim();
}

/**
 * Filtra campos com string vazia de um objeto. Usado pelo `syncAthleteProfile`
 * antes do `setDoc({ merge: true })` para evitar que valores vazios sobrescrevam
 * dados válidos já gravados no Firestore.
 *
 * Regra: apenas `''` (string vazia) é filtrado. `null` e `false` passam, porque
 * podem ser valores legítimos ("campo não preenchido" e flag desligada).
 * `undefined` também é filtrado — não é um valor útil para persistir.
 *
 * @param {object} payload
 * @returns {object} cópia do payload sem campos `''` ou `undefined`
 */
export function filterEmptyStringFields(payload) {
  if (!payload || typeof payload !== 'object') return {};
  const out = {};
  for (const [key, value] of Object.entries(payload)) {
    if (value === '' || value === undefined) continue;
    out[key] = value;
  }
  return out;
}

/**
 * Os contatos que a pessoa NÃO marcou como públicos. A projeção os devolve
 * como `''`, e `filterEmptyStringFields` os tira do payload — o que, com
 * `merge: true`, MANTINHA o telefone/e-mail/endereço gravado quando a pessoa
 * desligava a opção. O serviço apaga estes campos explicitamente.
 *
 * @param {object} publicProfile saída de `buildAthletePublicProfile`
 * @returns {string[]}
 */
export function privateContactsToClear(publicProfile = {}) {
  return [['phone', 'phone_public'], ['email', 'email_public'], ['address', 'address_public']]
    .filter(([, flag]) => publicProfile[flag] !== true)
    .map(([campo]) => campo);
}

/**
 * @param {string} uid
 * @param {object} profile - perfil mesclado do usuário
 * @param {Array<{id:string,name:string}>} clubs - clubes do atleta
 * @param {{ referenceDate?: Date }} [options]
 * @returns {object} projeção pública (sem `updated_at`, adicionado na camada de serviço)
 */
export function buildAthletePublicProfile(uid, profile = {}, clubs = [], options = {}) {
  const name = trimmed(profile.platform_name)
    || trimmed(profile.full_name)
    || trimmed(profile.email).split('@')[0]
    || 'Atleta';

  const age = profile.birth_date
    ? calculateAge(profile.birth_date, options.referenceDate || new Date())
    : null;

  const phonePublic = profile[ATHLETE_PRIVACY_FIELDS.PHONE] === true;
  const emailPublic = profile[ATHLETE_PRIVACY_FIELDS.EMAIL] === true;
  const addressPublic = profile[ATHLETE_PRIVACY_FIELDS.ADDRESS] === true;

  const safeClubs = (clubs || [])
    .filter((club) => club && club.id)
    .map((club) => ({ id: club.id, name: club.name || '' }));

  // Professor: campos só são projetados quando o atleta se declara professor.
  const isCoach = profile.is_coach === true;

  // Esportes (docs/62 §5B): só vão ao espelho quando a pessoa ESCOLHEU os
  // dela. Quem nunca escolheu não ganha campo nenhum (sem esporte gravado =
  // pickleball) — com as flags de esporte desligadas, o espelho é o de sempre.
  const sports = normalizeSports(profile.sports);

  return {
    uid,
    platform_name: name,
    age: Number.isFinite(age) ? age : null,
    gender: profile.gender || null,
    // Categoria competitiva (masculino/feminino) — usada para filtrar o
    // diretório por gênero na inscrição. Aditivo; preenche nas próximas syncs.
    competition_gender: profile.competition_gender || null,
    city: trimmed(profile.city) || null,
    state: trimmed(profile.state) || null,
    // ID DUPR (Dynamic Universal Pickleball Rating) — identificador público do
    // atleta no DUPR. Exibido nos cards/telas de atleta.
    dupr_id: trimmed(profile.dupr_id) || null,
    // Rating DUPR informado manualmente (semente do ranking estilo DUPR). Aditivo.
    // Só o que é rating (2,000–8,000) vai ao espelho público: um valor antigo
    // fora da regra fica no `users` para o admin corrigir, não no diretório.
    dupr_rating: isValidDuprRating(profile.dupr_rating) ? Number(profile.dupr_rating) : null,
    // Lado da quadra preferido (útil para encontrar parcerias).
    court_side: profile.court_side || null,
    level: profile.level || null,
    leveling_level: profile.leveling_level || null,
    pickleball_experience: profile.pickleball_experience || null,
    ...(sports.length > 0 ? { sports, sport_levels: sportLevelsOf(profile, sports) } : {}),
    photo_url: profile.photo_url || '',
    // Avatar (docs/58): só com o avatar como foto; a receita desenha o avatar vivo.
    avatar: publicAvatar(profile),
    clubs: safeClubs,
    club_ids: safeClubs.map((club) => club.id),
    // Contatos: publicados apenas se autorizado; caso contrário, string vazia.
    phone_public: phonePublic,
    phone: phonePublic ? trimmed(profile.phone) : '',
    email_public: emailPublic,
    email: emailPublic ? trimmed(profile.email) : '',
    address_public: addressPublic,
    address: addressPublic ? trimmed(profile.address) : '',
    // Controle de listagem no diretório (padrão: listado).
    directory_listed: profile.directory_listed !== false,
    // Diretório de professores (opt-in): vazios quando não é professor.
    is_coach: isCoach,
    coach_bio: isCoach ? trimmed(profile.coach_bio) : '',
    coach_price: isCoach ? trimmed(profile.coach_price) : '',
    coach_regions: isCoach ? trimmed(profile.coach_regions) : '',
  };
}
