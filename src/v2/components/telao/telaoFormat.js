/**
 * Formatação dos jogos de TORNEIO no telão — a mesma no painel de sempre
 * (`src/pages/Telao.jsx`) e nas telas que rodam sozinhas (`TournamentTelaoSlide`).
 */
import { t, fmtData } from '@/core/i18n';

/** Soma dos games de cada lado: "11 × 7". */
export function scoreText(m) {
  const games = Array.isArray(m.games) ? m.games : [];
  const a = games.reduce((s, g) => s + (Number(g.a) || 0), 0);
  const b = games.reduce((s, g) => s + (Number(g.b) || 0), 0);
  return `${a} × ${b}`;
}

/** Placar set a set ("11-7 9-11 11-5"), ou o total quando há um set só. */
export function setsText(m) {
  const games = Array.isArray(m.games) ? m.games : [];
  if (games.length <= 1) return scoreText(m);
  return games.map((g) => `${Number(g.a) || 0}-${Number(g.b) || 0}`).join('  ');
}

// O agendamento grava `court` como NOME ("Quadra 2") e o número em `court_index`:
// montar "Quadra {court}" com o nome dava "Quadra Quadra 2".
export function courtLabel(m) {
  if (m.court_index) return t('Quadra {court}', { court: m.court_index });
  const n = Number(m.court);
  return Number.isFinite(n) && n > 0 ? t('Quadra {court}', { court: n }) : String(m.court);
}

/** O rótulo de uma tela do telão que roda (cabeçalho e barra de controle). */
export function telaoSlideLabel(slide) {
  if (!slide) return '';
  const pagina = slide.pages > 1 ? ` (${t('{n} de {total}', { n: slide.page, total: slide.pages })})` : '';
  const fase = slide.phaseNumber ? ` · ${t('Fase {v1}', { v1: slide.phaseNumber })}` : '';
  switch (slide.kind) {
    case 'andamento': return t('Em andamento') + pagina;
    case 'proximos': return t('Próximos jogos') + pagina;
    case 'resultados': return t('Resultados') + pagina;
    case 'classificacao': return `${t('Classificação')} · ${slide.modalityName}${fase}${pagina}`;
    case 'chave': return `${t('Chave')} · ${slide.modalityName}${fase}`;
    case 'dia_de_jogo': return t('Dia de jogo');
    case 'agenda': return t('Programação');
    case 'patrocinio': return `${t('Patrocínio')} · ${slide.sponsor?.name || ''}`;
    default: return '';
  }
}

/** Quanto falta: "agora", "em 25 min", "em 2 h", "em 1 h 30 min". */
export function startsInText(ms, now) {
  const min = Math.round((Number(ms) - Number(now)) / 60000);
  if (!Number.isFinite(min) || min <= 0) return t('agora');
  if (min < 60) return t('em {n} min', { n: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? t('em {h} h {m} min', { h, m }) : t('em {h} h', { h });
}

export function timeText(value) {
  if (!value) return '';
  const d = typeof value === 'object' && value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(d.getTime()) ? '' : fmtData(d, { hour: '2-digit', minute: '2-digit' });
}
