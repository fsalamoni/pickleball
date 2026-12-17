/**
 * A CAPA do torneio: a imagem que abre a página pública (docs/26 §25).
 * O campo `cover_image_url` existia desde a criação do torneio, sem tela para
 * enviar nem lugar que a mostrasse; agora a organização envia em Gerir →
 * Geral → "Capa e patrocinadores" e ela aparece no topo da página.
 *
 * Só vale imagem enviada à pasta `uploads/{uid}/capa-torneio/` do Storage do
 * projeto: o documento do torneio é gravável por quem o administra, e um link
 * qualquer na capa seria uma imagem de fora na página de todo mundo.
 */
import { t, tk } from '@/core/i18n';
import { STORAGE_HOST } from '@/core/domain/sponsors';

export const COVER_FOLDER = 'capa-torneio';
export const COVER_ALT_MAX = 200;

export const COVER_URL_RE = new RegExp(String.raw`^${STORAGE_HOST}\/v0\/b\/[^/?#]+\/o\/uploads%2F[A-Za-z0-9_-]+%2F${COVER_FOLDER}%2F[^\s]+$`);

/** Faixa larga, 3:1: cabe inteira no computador e é recortada ao centro no celular. */
export const TOURNAMENT_COVER_SPEC = Object.freeze({
  ratio: 3,
  ratioLabel: '3:1',
  recommended: Object.freeze({ width: 1800, height: 600 }),
  minimum: Object.freeze({ width: 900, height: 300 }),
  formats: Object.freeze([tk('JPG'), tk('PNG'), tk('WebP')]),
  mimeTypes: Object.freeze(['image/jpeg', 'image/png', 'image/webp']),
  idealBytes: 1 * 1024 * 1024,
  maxBytes: 5 * 1024 * 1024,
  safeArea: Object.freeze({ width: 0.6, height: 0.8 }),
  ratioTolerance: 0.12,
  noun: tk('a capa'),
});

/** As instruções de envio, na ordem em que a pessoa precisa delas. */
export function coverGuide(spec = TOURNAMENT_COVER_SPEC) {
  const mb = (b) => t('{valor} MB', { valor: Math.round(b / (1024 * 1024)) });
  return [
    { label: t('Tamanho ideal'), value: `${spec.recommended.width} × ${spec.recommended.height} px` },
    { label: t('Proporção'), value: t('3:1 (a largura é três vezes a altura)') },
    { label: t('Mínimo'), value: t('{largura} × {altura} px — menor que isso fica borrado', { largura: spec.minimum.width, altura: spec.minimum.height }) },
    { label: t('Formatos'), value: spec.formats.map((f) => t(f)).join(', ') },
    { label: t('Peso'), value: t('até {ideal} (máximo {maximo}) — pesado demora a abrir no 4G', { ideal: mb(spec.idealBytes), maximo: mb(spec.maxBytes) }) },
    { label: t('Onde aparece'), value: t('no topo da página do torneio, acima do nome') },
    { label: t('Celular'), value: t('mostra só o meio da imagem: deixe o principal no centro, sem texto nas pontas') },
  ];
}

/** A capa que a página mostra, ou `null` (sem imagem, ou com link que não é do projeto). */
export function coverOf(tournament) {
  const url = String(tournament?.cover_image_url || '');
  if (!COVER_URL_RE.test(url)) return null;
  return { url, alt: String(tournament?.cover_image_alt || '').trim().slice(0, COVER_ALT_MAX) };
}
