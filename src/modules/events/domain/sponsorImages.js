/**
 * As IMAGENS que o patrocinador manda (docs/65 §5.5), além da logo: o banner
 * da página e a tela do telão. As medidas seguem o que as faixas de site e as
 * TVs usam (banner largo 4:1, como o "leaderboard" do IAB; tela 16:9, Full HD)
 * e são conferidas antes de subir pelo mesmo `checkBannerImage` das campanhas.
 */
import { t, tk } from '@/core/i18n';

const FORMATOS = Object.freeze([tk('JPG'), tk('PNG'), tk('WebP')]);
const MIMES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);

/** O banner da página do torneio/evento: faixa larga, 4:1. */
export const SPONSOR_BANNER_SPEC = Object.freeze({
  ratio: 4,
  ratioLabel: '4:1',
  recommended: Object.freeze({ width: 1600, height: 400 }),
  minimum: Object.freeze({ width: 800, height: 200 }),
  formats: FORMATOS,
  mimeTypes: MIMES,
  idealBytes: 1 * 1024 * 1024,
  maxBytes: 5 * 1024 * 1024,
  safeArea: Object.freeze({ width: 0.9, height: 0.8 }),
  ratioTolerance: 0.1,
  noun: tk('o banner'),
});

/** A tela do patrocinador no telão: a TV inteira, 16:9. */
export const SPONSOR_SCREEN_SPEC = Object.freeze({
  ratio: 16 / 9,
  ratioLabel: '16:9',
  recommended: Object.freeze({ width: 1920, height: 1080 }),
  minimum: Object.freeze({ width: 1280, height: 720 }),
  formats: FORMATOS,
  mimeTypes: MIMES,
  idealBytes: 2 * 1024 * 1024,
  maxBytes: 5 * 1024 * 1024,
  safeArea: Object.freeze({ width: 0.9, height: 0.9 }),
  ratioTolerance: 0.06,
  noun: tk('a imagem do telão'),
});

const mb = (b) => t('{valor} MB', { valor: Math.round(b / (1024 * 1024)) });

/** As instruções de envio de cada imagem, na ordem em que a pessoa precisa delas. */
export function sponsorImageGuide(spec) {
  const telao = spec === SPONSOR_SCREEN_SPEC;
  return [
    { label: t('Tamanho ideal'), value: `${spec.recommended.width} × ${spec.recommended.height} px` },
    { label: t('Proporção'), value: telao ? t('16:9, a mesma da TV') : t('4:1 (a largura é quatro vezes a altura)') },
    { label: t('Mínimo'), value: t('{largura} × {altura} px — menor que isso fica borrado', { largura: spec.minimum.width, altura: spec.minimum.height }) },
    { label: t('Formatos'), value: spec.formats.map((f) => t(f)).join(', ') },
    { label: t('Peso'), value: t('até {ideal} (máximo {maximo}) — pesado demora a abrir no 4G', { ideal: mb(spec.idealBytes), maximo: mb(spec.maxBytes) }) },
    telao
      ? { label: t('Onde aparece'), value: t('tela inteira no telão, entre as telas de jogos, por alguns segundos') }
      : { label: t('Onde aparece'), value: t('na página do torneio e do evento, na faixa de banners do patrocínio, e na ficha do patrocinador') },
    { label: t('Texto'), value: t('pouco e grande, longe das bordas; o que estiver escrito vai também na descrição (para quem usa leitor de tela)') },
  ];
}
