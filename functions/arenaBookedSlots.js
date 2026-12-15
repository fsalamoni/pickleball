'use strict';

/**
 * Ocupação da arena para quem NÃO a gere (docs/23 §16).
 *
 * `arena_bookings` guarda nome, contato e valor, e por isso a regra só deixa
 * ler quem é da reserva, quem gere a arena e o admin. Só que o atleta precisa
 * saber quais horários já estão tomados — para ver o calendário e para o
 * pedido dele não cair em cima de outro. 🐞 Desde que a reserva existe a tela
 * consultava a coleção por `arena_id`, a regra recusava para todo atleta e o
 * pedido de reserva falhava com "permissão negada" (só o gestor e o admin da
 * plataforma conseguiam). Aqui o servidor devolve só o que ocupa quadra:
 * quadra, horário e situação — nada de quem reservou.
 */

/** Só o id de arena que pode ser um id de documento. */
function arenaIdDe(data) {
  const id = data && typeof data.arenaId === 'string' ? data.arenaId.trim() : '';
  return id && id.length <= 200 && !id.includes('/') ? id : '';
}

/** A partir de quando interessa: ontem (em UTC), para cobrir o fuso do Brasil. */
function desde(agoraMs = Date.now()) {
  return new Date(agoraMs - 36 * 3600 * 1000).toISOString().slice(0, 10);
}

const texto = (v) => (typeof v === 'string' ? v : '');

/**
 * As reservas reduzidas ao que OCUPA: uma por reserva com horário de `desde`
 * em diante. `athlete_id` só volta nas reservas de quem perguntou.
 */
function ocupacaoPublica(reservas, uid, desdeISO) {
  const out = [];
  for (const r of reservas || []) {
    const brutos = Array.isArray(r.slots) && r.slots.length ? r.slots : [r];
    const slots = brutos
      .map((s) => ({ date: texto(s && s.date), start: texto(s && s.start), end: texto(s && s.end) }))
      .filter((s) => s.date && s.date >= desdeISO);
    if (slots.length) {
      const item = {
        id: r.id, arena_id: texto(r.arena_id), court_id: texto(r.court_id) || null,
        status: texto(r.status), kind: texto(r.kind) || null, slots,
      };
      if (uid && r.athlete_id === uid) item.athlete_id = uid;
      out.push(item);
    }
  }
  return out;
}

/**
 * ponytail: lê todas as reservas da arena a cada chamada (a data mora dentro
 * de `slots`, não dá para recortar na consulta) — o mesmo custo que a tela do
 * gestor já tem. Se o volume pedir, um espelho por dia mantido por gatilho.
 */
async function arenaBookedSlots(db, uid, data) {
  const arenaId = arenaIdDe(data);
  if (!arenaId) return null;
  const snap = await db.collection('arena_bookings').where('arena_id', '==', arenaId).get();
  const reservas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return { bookings: ocupacaoPublica(reservas, uid, desde()) };
}

module.exports = { arenaIdDe, desde, ocupacaoPublica, arenaBookedSlots };
