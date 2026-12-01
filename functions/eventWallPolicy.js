/**
 * MURAL DO EVENTO — a régua (lado do SERVIDOR). Cópia de
 * `src/modules/events/domain/wall.js`, com paridade em
 * `eventWall.parity.test.js`: limite mudado num lado só reprova.
 */
const WALL_TEXT_MAX = 2000;
const WALL_COMMENT_MAX = 1000;
const WALL_PHOTOS_MAX = 10;
const WALL_PAGE = 20;
/** Pessoas diferentes que denunciam até o post sair do ar sozinho. */
const WALL_REPORTS_TO_HIDE = 3;
/** Quem publica: todo mundo que participa, ou só quem organiza. */
const WALL_POST_MODES = Object.freeze(['all', 'organizers']);
const WALL_KINDS = Object.freeze(['club_event', 'game_day']);

const limpo = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max + 1);

/** Pasta das fotos do mural de quem publica (`uploadImage` com `folder: 'mural'`). */
const wallPhotoFolder = (uid) => `uploads/${uid}/mural/`;

/**
 * Confere o que vai num post. As fotos têm de ser da pasta de QUEM publica:
 * aceitar caminho alheio deixaria pôr no mural (e apagar, ao remover o post)
 * o arquivo de outra pessoa.
 * @returns {{ ok: true, value: { text: string, photos: {path: string, url: string}[] } } | { ok: false, error: string }}
 */
function validateWallPost({ text, photos } = {}, { uid, bucket } = {}) {
  const t = limpo(text, WALL_TEXT_MAX);
  if (t.length > WALL_TEXT_MAX) return { ok: false, error: `O texto passa de ${WALL_TEXT_MAX} caracteres.` };
  const lista = Array.isArray(photos) ? photos : [];
  if (lista.length > WALL_PHOTOS_MAX) return { ok: false, error: `No máximo ${WALL_PHOTOS_MAX} fotos por publicação.` };
  const pasta = wallPhotoFolder(uid);
  const fotos = [];
  for (const f of lista) {
    const path = String((f && f.path) || '');
    const url = String((f && f.url) || '');
    if (!uid || !path.startsWith(pasta) || path.includes('..')) return { ok: false, error: 'Foto de fora da sua pasta do mural.' };
    const base = `https://firebasestorage.googleapis.com/v0/b/${bucket || ''}/o/${encodeURIComponent(path)}?`;
    if (!bucket || !url.startsWith(base)) return { ok: false, error: 'Endereço de foto inválido.' };
    fotos.push({ path, url: url.slice(0, 1000) });
  }
  if (!t && fotos.length === 0) return { ok: false, error: 'Escreva algo ou escolha uma foto.' };
  return { ok: true, value: { text: t, photos: fotos } };
}

function validateWallComment(text) {
  const t = limpo(text, WALL_COMMENT_MAX);
  if (!t) return { ok: false, error: 'Escreva o comentário.' };
  if (t.length > WALL_COMMENT_MAX) return { ok: false, error: `O comentário passa de ${WALL_COMMENT_MAX} caracteres.` };
  return { ok: true, value: t };
}

/**
 * Ajustes do mural. O mural é escolha de quem organiza CADA evento: ausente =
 * desligado (um dia de jogo simples não ganha mural sem ninguém pedir). Ligado,
 * por padrão todo mundo publica e comenta.
 */
function normalizeWallSettings(s = {}) {
  return {
    enabled: Boolean(s && s.enabled === true),
    post_mode: WALL_POST_MODES.includes(s && s.post_mode) ? s.post_mode : 'all',
    comments: !(s && s.comments === false),
  };
}

/** A ordem do mural: fixados primeiro, depois do mais novo ao mais antigo. */
function sortWallPosts(posts) {
  return [...posts].sort((a, b) => (Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
    || ((b.pinned_ms || 0) - (a.pinned_ms || 0))
    || ((b.created_ms || 0) - (a.created_ms || 0)));
}

module.exports = {
  WALL_TEXT_MAX, WALL_COMMENT_MAX, WALL_PHOTOS_MAX, WALL_PAGE, WALL_REPORTS_TO_HIDE, WALL_POST_MODES, WALL_KINDS,
  wallPhotoFolder, validateWallPost, validateWallComment, normalizeWallSettings, sortWallPosts,
};
