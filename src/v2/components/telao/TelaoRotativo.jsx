/**
 * O telão que RODA AS TELAS sozinho (docs/14 §6, docs/59 §12.1).
 *
 * Recebe a lista de telas (já sem as vazias) e mostra uma por vez, trocando
 * pelo tempo escolhido. Quem está na frente da TV pode pausar, voltar, avançar
 * (também pelo teclado ou pelo controle: ← → e espaço), escolher o tempo e
 * os tipos de tela, e copiar o link com a escolha para abrir na TV.
 *
 * - A barra de cima mostra quanto falta para a tela trocar.
 * - Os controles somem depois de alguns segundos parados (a TV mostra só o
 *   conteúdo) e voltam ao mexer o mouse, tocar a tela ou apertar uma tecla.
 * - A lista muda enquanto roda (um jogo termina, uma fase começa): a tela atual
 *   é seguida pela chave; a que sumiu cede o lugar à seguinte.
 * - Tela de dia de jogo (`renderSlide` devolve o telão inteiro dele) ocupa a
 *   tela toda, com o cabeçalho dele; as do torneio ganham o cabeçalho daqui.
 *
 * Nada é gravado: a escolha vai na URL e no navegador (`telaoRotation.js`).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Pause, Play, Settings2, Square, Radio, WifiOff, Sun, Link2, Check,
} from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { V2Button } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import { useRelogio } from '@/core/lib/useRelogio';
import { useWakeLock } from '@/core/lib/useWakeLock';
import { useClipboard } from '@/core/lib/useClipboard';
import {
  ROTATION_SECONDS, TELAO_SLIDE_KINDS, WINDOW_MINUTES, DISTANT_EVERY_MINUTES,
  slideIndex, stepSlide, rotationPlaylist, slideStartsAt,
} from '@/core/domain/telaoRotation';
import { t, tk, fmtData } from '@/core/i18n';
import { startsInText } from './telaoFormat';

const OCIOSO_MS = 6000;

export const TELAO_KIND_LABELS = Object.freeze({
  andamento: tk('Jogos em andamento'),
  proximos: tk('Próximos jogos'),
  resultados: tk('Resultados'),
  classificacao: tk('Classificação dos grupos'),
  chave: tk('Chaves (mata-mata)'),
  dia_de_jogo: tk('Dias de jogo de hoje'),
  agenda: tk('Programação do dia'),
  patrocinio: tk('Patrocinadores'),
});

const janelaTexto = (m) => (m === 0 ? t('Todos')
  : m < 60 ? t('{n} min', { n: m })
    : m % 60 ? t('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 }) : t('{h} h', { h: m / 60 }));
const distantesTexto = (m) => (m === 0 ? t('Sempre') : t('A cada {n} min', { n: m }));

/** Botões de escolha única (pílulas), o mesmo desenho do tempo de cada tela. */
function Pilulas({ legenda, ajuda = null, opcoes, valor, rotulo, onEscolher }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-ink">{legenda}</legend>
      {ajuda && <p className="mb-2 text-xs text-gray-500">{ajuda}</p>}
      <div className="flex flex-wrap gap-2">
        {opcoes.map((o) => (
          <button type="button"
            key={o}
            aria-pressed={valor === o}
            onClick={() => onEscolher(o)}
            className={cn(
              'min-h-11 rounded-full border px-4 text-sm font-semibold',
              valor === o ? 'border-ink bg-ink text-white' : 'border-gray-200 bg-white text-ink hover:bg-paper',
            )}
          >
            {rotulo(o)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Os controles aparecem ao mexer e somem depois de um tempo parado. */
function useMexeu(ativo) {
  const [visivel, setVisivel] = useState(true);
  useEffect(() => {
    if (!ativo) { setVisivel(true); return undefined; }
    let id = setTimeout(() => setVisivel(false), OCIOSO_MS);
    const mexeu = () => {
      setVisivel(true);
      clearTimeout(id);
      id = setTimeout(() => setVisivel(false), OCIOSO_MS);
    };
    const eventos = ['pointermove', 'pointerdown', 'keydown', 'touchstart'];
    eventos.forEach((e) => window.addEventListener(e, mexeu, { passive: true }));
    return () => {
      clearTimeout(id);
      eventos.forEach((e) => window.removeEventListener(e, mexeu));
    };
  }, [ativo]);
  return visivel;
}

function Ajustes({ aberto, onClose, settings, onChange, link, oferecidos }) {
  const { copy, copied } = useClipboard();
  const kinds = new Set(settings.kinds);
  const marcados = oferecidos.filter((k) => kinds.has(k)).length;
  const alternar = (k) => {
    const prox = new Set(kinds);
    if (prox.has(k)) prox.delete(k); else prox.add(k);
    // Sempre ao menos um tipo: sem nenhum, o telão não teria o que mostrar.
    if (!oferecidos.some((x) => prox.has(x))) return;
    onChange({ ...settings, kinds: TELAO_SLIDE_KINDS.filter((x) => prox.has(x)) });
  };
  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Ajustes do telão')}</DialogTitle>
          <DialogDescription>
            {t('Valem para esta tela. Para levar para a TV, copie o link e abra nela.')}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">{t('Tempo de cada tela')}</legend>
            <div className="flex flex-wrap gap-2">
              {ROTATION_SECONDS.map((s) => (
                <button type="button"
                  key={s}
                  aria-pressed={settings.seconds === s}
                  onClick={() => onChange({ ...settings, seconds: s })}
                  className={cn(
                    'min-h-11 rounded-full border px-4 text-sm font-semibold',
                    settings.seconds === s ? 'border-ink bg-ink text-white' : 'border-gray-200 bg-white text-ink hover:bg-paper',
                  )}
                >
                  {t('{n} s', { n: s })}
                </button>
              ))}
            </div>
          </fieldset>
          <Pilulas
            legenda={t('Próximos jogos: até quanto tempo à frente')}
            ajuda={t('Os atrasados sempre aparecem. O que ficar para depois é dito na própria tela, com a hora.')}
            opcoes={WINDOW_MINUTES}
            valor={settings.window}
            rotulo={janelaTexto}
            onEscolher={(window) => onChange({ ...settings, window })}
          />
          <Pilulas
            legenda={t('Partes que começam mais tarde')}
            ajuda={t('Uma modalidade ou um dia de jogo que só começa depois desse prazo aparece de tempos em tempos, com a hora de início. Perto da hora, volta a rodar como as outras.')}
            opcoes={DISTANT_EVERY_MINUTES}
            valor={settings.distantEvery}
            rotulo={distantesTexto}
            onEscolher={(distantEvery) => onChange({ ...settings, distantEvery })}
          />
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">{t('O que entra na rotação')}</legend>
            <p className="mb-2 text-xs text-gray-500">{t('Tela sem nada para mostrar é pulada sozinha.')}</p>
            <div className="space-y-1">
              {oferecidos.map((k) => (
                <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-paper">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-ink"
                    checked={kinds.has(k)}
                    disabled={kinds.has(k) && marcados === 1}
                    onChange={() => alternar(k)}
                  />
                  <span className="text-sm text-ink">{t(TELAO_KIND_LABELS[k])}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <DialogFooter className="gap-2">
          <V2Button type="button" variant="ghost" onClick={() => copy(link, t('Link do telão copiado.'))}>
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
            {t('Copiar link com estes ajustes')}
          </V2Button>
          <V2Button type="button" onClick={onClose}>{t('Pronto')}</V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * @param {object} props
 * @param {string} props.titulo nome do evento ou do torneio
 * @param {object[]} props.slides telas `{ key, kind, … }`
 * @param {{ seconds: number, kinds: string[] }} props.settings
 * @param {(s: object) => void} props.onChangeSettings
 * @param {() => void} props.onStop
 * @param {(slide: object) => React.ReactNode} props.renderSlide
 * @param {(slide: object) => string} props.labelOf
 * @param {(slide: object) => boolean} [props.isFull] tela que traz o próprio cabeçalho
 * @param {{ mode: string, label?: string }|null} [props.conexao] estado do dado das telas do torneio
 * @param {string} props.link o link desta tela com os ajustes
 * @param {React.ReactNode} [props.vazio] o que mostrar sem nenhuma tela
 * @param {string} [props.vazioTexto] a frase sob o título quando não há tela;
 *   vem de quem chama, porque só ele sabe se a consulta falhou (docs/27)
 * @param {React.ReactNode} [props.extraControles] botões a mais na barra
 * @param {string[]} [props.kinds] os tipos de tela oferecidos nos ajustes
 */
export default function TelaoRotativo({
  titulo, slides: todas, settings, onChangeSettings, onStop, renderSlide, labelOf,
  isFull = () => false, conexao = null, link, vazio = null, vazioTexto = null, extraControles = null,
  kinds = TELAO_SLIDE_KINDS,
}) {
  const [atual, setAtual] = useState({ key: todas[0]?.key ?? null, index: 0, ciclo: 0 });
  const [pausado, setPausado] = useState(false);
  const [ajustes, setAjustes] = useState(false);
  const parado = pausado || ajustes;
  const visivel = useMexeu(!parado);
  const { hora, ms: agora } = useRelogio();
  const { suportado: podeManterAcesa, ativo: telaAcesa } = useWakeLock(true);

  // As partes DISTANTES (docs/14 §6.3) entram de `distantEvery` em
  // `distantEvery` minutos: a passada começa quando dá o prazo e termina
  // quando todas elas foram mostradas uma vez. Começa devendo: ao ligar o
  // telão, tudo aparece uma vez.
  const [distantes, setDistantes] = useState({ ultima: 0, vistas: [] });
  const cadaMs = (Number(settings.distantEvery) || 0) * 60000;
  const { list: slides, distant } = rotationPlaylist(todas, {
    now: agora,
    windowMinutes: settings.window,
    distantEvery: settings.distantEvery,
    due: agora - distantes.ultima >= cadaMs,
  });

  const indice = slideIndex(slides, atual.key, atual.index);
  const slide = indice >= 0 ? slides[indice] : null;
  const chaveDistante = slide && distant.includes(slide.key) ? slide.key : null;
  const distantKey = distant.join('|');
  useEffect(() => {
    setDistantes((d) => {
      if (chaveDistante) return d.vistas.includes(chaveDistante) ? d : { ...d, vistas: [...d.vistas, chaveDistante] };
      // Fecha a passada só ao SAIR da última distante — fechar enquanto ela
      // está na tela a tiraria da lista no meio da exibição.
      if (!distantKey || !d.vistas.length) return d;
      return distantKey.split('|').every((k) => d.vistas.includes(k)) ? { ultima: Date.now(), vistas: [] } : d;
    });
  }, [chaveDistante, distantKey]);
  const inicio = slide ? slideStartsAt(slide) : null;
  const comeca = inicio != null && inicio > agora
    ? t('Começa às {hora} · {falta}', { hora: fmtData(new Date(inicio), { hour: '2-digit', minute: '2-digit' }), falta: startsInText(inicio, agora) })
    : null;

  const slidesRef = useRef(slides);
  slidesRef.current = slides;
  const ir = useCallback((step) => {
    setAtual((a) => {
      const lista = slidesRef.current;
      // A partir da tela MOSTRADA (a guardada pode ter sumido da lista).
      const mostrada = lista[slideIndex(lista, a.key, a.index)]?.key ?? null;
      const key = stepSlide(lista, mostrada, step, a.index);
      return { key, index: slideIndex(lista, key, a.index), ciclo: a.ciclo + 1 };
    });
  }, []);

  // O relógio da tela: guarda o que FALTA, para a pausa não recomeçar a conta.
  const restante = useRef(settings.seconds * 1000);
  useEffect(() => { restante.current = settings.seconds * 1000; }, [atual.ciclo, settings.seconds]);
  useEffect(() => {
    if (parado || slides.length === 0) return undefined;
    const inicio = Date.now();
    const id = setTimeout(() => ir(1), restante.current);
    return () => {
      clearTimeout(id);
      restante.current = Math.max(0, restante.current - (Date.now() - inicio));
    };
  }, [atual.ciclo, settings.seconds, parado, slides.length, ir]);

  // ← → e espaço: o controle remoto de muitas TVs e o teclado do notebook.
  useEffect(() => {
    const tecla = (e) => {
      if (ajustes) return;
      const alvo = e.target;
      if (alvo && alvo !== document.body && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(alvo.tagName)) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); ir(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); ir(-1); }
      else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); setPausado((p) => !p); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ajustes, ir]);

  const cheia = slide ? isFull(slide) : false;
  const stale = conexao?.mode === 'stale';

  return (
    <div className="relative min-h-screen bg-ink text-white">
      {/* Quanto falta para a tela trocar. */}
      {slide && (
        <div className="fixed inset-x-0 top-0 z-50 h-1.5 bg-white/10 print:hidden" aria-hidden="true">
          <div
            key={`${atual.ciclo}-${settings.seconds}`}
            className="telao-barra h-full bg-acid"
            style={{ '--telao-tempo': `${settings.seconds}s`, animationPlayState: parado ? 'paused' : 'running' }}
          />
        </div>
      )}

      {!slide && (vazio || (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
          <h1 className="font-display text-4xl font-bold text-acid">{titulo}</h1>
          <p className="max-w-xl text-xl text-white/70">{vazioTexto}</p>
        </div>
      ))}

      {slide && cheia && comeca && (
        <div role="status" className="fixed inset-x-0 top-3 z-40 mx-auto w-fit rounded-full bg-acid px-5 py-2 font-display text-xl font-black text-ink shadow-lg print:hidden">
          {comeca}
        </div>
      )}
      {slide && cheia && renderSlide(slide)}

      {slide && !cheia && (
        <div className="mx-auto max-w-[1600px] px-8 pb-28 pt-6">
          {stale && (
            <div role="status" className="mb-4 flex items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-center text-lg font-bold text-amber-200">
              <WifiOff aria-hidden="true" className="h-5 w-5 shrink-0" /> {conexao.label}
            </div>
          )}
          <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
            <div className="min-w-0">
              <p className="truncate text-xl font-semibold text-acid">{titulo}</p>
              <h1 className="mt-1 font-display text-5xl font-black leading-tight">{labelOf(slide)}</h1>
              {/* Parte que ainda não começou: a hora e quanto falta, em destaque. */}
              {comeca && (
                <p className="mt-2 inline-flex rounded-full bg-acid px-4 py-1 font-display text-2xl font-black text-ink">{comeca}</p>
              )}
            </div>
            <div className="ml-auto text-right">
              <div className="font-display text-4xl font-black tabular-nums">{hora}</div>
              <div className={cn('mt-1 flex items-center justify-end gap-2 text-base', stale ? 'text-amber-300' : 'text-white/50')}>
                <Radio aria-hidden="true" className={cn('h-4 w-4', stale ? 'text-amber-300' : 'animate-pulse text-acid')} />
                {t('Tela {n} de {total}', { n: indice + 1, total: slides.length })}
              </div>
              {podeManterAcesa && telaAcesa && (
                <div className="mt-0.5 flex items-center justify-end gap-1.5 text-xs text-white/40">
                  <Sun aria-hidden="true" className="h-3.5 w-3.5" /> {t('Tela sempre acesa')}
                </div>
              )}
            </div>
          </header>
          <div key={slide.key}>{renderSlide(slide)}</div>
        </div>
      )}

      <nav
        aria-label={t('Controles do telão')}
        className={cn(
          'fixed inset-x-0 bottom-3 z-50 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/10 bg-black/75 p-1.5 shadow-lg backdrop-blur transition-opacity duration-300 print:hidden',
          visivel ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        {extraControles}
        <button type="button" onClick={() => ir(-1)} disabled={slides.length < 2} aria-label={t('Tela anterior')} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white disabled:opacity-40">
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => setPausado((p) => !p)} aria-pressed={pausado} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-acid px-4 text-sm font-bold text-ink">
          {pausado ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          {pausado ? t('Continuar') : t('Pausar')}
        </button>
        <button type="button" onClick={() => ir(1)} disabled={slides.length < 2} aria-label={t('Próxima tela')} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white disabled:opacity-40">
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
        {slide && (
          <span className="max-w-[18rem] truncate px-2 text-sm font-semibold text-white/80" aria-live="polite">
            {indice + 1}/{slides.length} · {labelOf(slide)}
          </span>
        )}
        <button type="button" onClick={() => setAjustes(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white">
          <Settings2 className="h-4 w-4" aria-hidden="true" /> {t('Ajustes')}
        </button>
        <button type="button" onClick={onStop} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white">
          <Square className="h-4 w-4" aria-hidden="true" /> {t('Parar de rodar')}
        </button>
      </nav>

      <Ajustes aberto={ajustes} onClose={() => setAjustes(false)} settings={settings} onChange={onChangeSettings} link={link} oferecidos={kinds} />
    </div>
  );
}
