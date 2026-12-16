/**
 * "Jogar" na tela inicial — os jogos com vaga dos próximos dias.
 *
 * 🐞 Antes, esta seção lia só os convites de "Procura-se jogo" e os jogos
 * abertos das arenas. Os DIAS DE JOGO QUE AS ARENAS MARCAM no calendário —
 * públicos, com vagas — nunca apareciam aqui (nem no Procura-se jogo), e o
 * card prometia justamente "dias de jogo e jogos com vaga, das arenas e dos
 * atletas". Agora a lista é uma só (`usePlayDiscovery` → `buildPlayList`):
 *  - dias de jogo públicos do ATLETA e da ARENA, com as vagas que sobram;
 *  - jogos abertos das arenas;
 *  - convites de "Procura-se jogo".
 *
 * Tocar num dia de jogo leva para DENTRO dele (`/dia-de-jogo/:id`), onde a
 * pessoa vê o formato, quem vai, e se inscreve — não para a página da arena.
 *
 * Só o que ainda vale: o que já terminou some, e o que a pessoa criou também.
 * O que ela já tem (o dia em que ela está) sai daqui quando a AGENDA está no
 * início (`naAgenda`) — ele mora lá, com o selo certo (do clube para o membro);
 * sem a agenda, fica aqui com "Você vai", senão sumiria do início.
 *
 * Com a MINHA REGIÃO (flag `my_region`), só o que está na região da pessoa,
 * com a barra dizendo qual é e quantos ficaram de fora. Sem ela, o mais perto
 * primeiro (cidade, depois estado), como antes.
 *
 * ⭐ Cada linha tem o BOTÃO de entrar ao lado (`PlayItemAction`): *"podendo
 * nesse local indicar que deseja participar e/ou entrar no próprio jogo"*. O
 * título leva para dentro do jogo; o botão entra sem sair da tela inicial. E
 * aqui só aparece o que a pessoa PODE fazer (`playItemsForMe`): o jogo aberto
 * fora da faixa de nível dela fica no Procura-se jogo, com o motivo escrito.
 * Os dias de jogo dos CLUBES dela entram também (são privados do clube).
 */
import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2, Dices, Megaphone, Plus, Swords, Users,
} from 'lucide-react';
import { usePlayDiscovery } from '@/modules/games/hooks/usePlayDiscovery';
import { PLAY_KIND, PLAY_ORIGIN, playItemsForMe } from '@/modules/games/domain/playDiscovery';
import { useMySports } from '@/core/lib/useActiveSport';
import { sportLabel } from '@/core/domain/sports';
import { proximidade } from '@/modules/home/domain/homeTournaments';
import { useRegionalList } from '@/core/lib/useMyRegion';
import { useNavRotulos } from '@/core/lib/useNavRotulos';
import { distanceLabel } from '@/core/domain/region';
import { V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import RegionBar, { RegionEmptyHint } from '@/v2/components/region/RegionBar';
import PlayItemAction from '@/v2/components/games/play/PlayItemAction';
import { cn } from '@/core/lib/utils';
import { HomeAction, HomeEmpty, HomeSection } from './HomeSection';
import { t } from '@/core/i18n';

/** Quantos jogos a tela inicial mostra (o resto está em Procura-se jogo). */
const NO_INICIO = 5;

const lugarDe = (item) => item.place;

function iconeDe(item) {
  if (item.kind === PLAY_KIND.CONVITE) return Megaphone;
  if (item.origem === PLAY_ORIGIN.CLUBE) return Users;
  return item.daArena ? Building2 : Dices;
}

const TONS = {
  green: 'bg-green-50 text-green-700',
  acid: 'bg-acid/25 text-ink',
  blue: 'bg-blue-50 text-blue-700',
};

/**
 * Uma linha do "Jogar": o título leva para dentro do jogo e o botão ao lado
 * entra (ou sai) ali mesmo. Dois alvos, e nenhum dentro do outro — botão
 * dentro de link não é clicável direito nem anunciado direito.
 */
function PlayRow({ item, selo, tomSelo, subtitulo, naAgenda }) {
  const Icone = iconeDe(item);
  return (
    <li className={cn(
      'flex flex-col gap-2 rounded-2xl border p-3 transition-colors sm:flex-row sm:items-center',
      item.estou ? 'border-acid/50 bg-acid/[0.06]' : 'border-transparent hover:border-gray-200 hover:bg-paper',
    )}
    >
      <Link
        to={item.link}
        className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-acid/30"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-paper text-ink" aria-hidden="true">
          <Icone className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink group-hover:underline">{item.title}</span>
          {subtitulo && <span className="block truncate text-xs text-gray-500">{subtitulo}</span>}
        </span>
        {selo && !item.estou && (
          <span className={cn('hidden shrink-0 rounded-full px-2.5 py-1 text-2xs font-bold sm:inline-block', TONS[tomSelo] || TONS.acid)}>
            {selo}
          </span>
        )}
      </Link>
      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 sm:pl-0">
        <PlayItemAction item={item} naAgenda={naAgenda} />
      </div>
    </li>
  );
}

export default function HomePlaySection({ reason, hoje, agora, perfil, naAgenda = false }) {
  const rotulos = useNavRotulos();
  const jogos = usePlayDiscovery({ hoje, agora });
  // Só o que a pessoa pode fazer: o que preenche os requisitos, ou já tem
  // (este, só sem a agenda na tela — com ela, ele está lá).
  const sports = useMySports();
  const variosEsportes = Array.isArray(sports) && sports.length > 1;
  const paraMim = useMemo(() => playItemsForMe(jogos.itens, { naAgenda, sports }), [jogos.itens, naAgenda, sports]);
  const regional = useRegionalList(paraMim, lugarDe);

  // Sem a Minha região: o mais perto primeiro, sem perder a ordem por data.
  const lista = useMemo(() => {
    if (regional.ativa) return regional.itens;
    return regional.itens
      .map((item, i) => ({ item, i, perto: proximidade(item.place, perfil) }))
      .sort((a, b) => b.perto - a.perto || a.i - b.i)
      .map(({ item }) => item);
  }, [regional.ativa, regional.itens, perfil]);

  const falhou = jogos.isError;
  const carregando = jogos.carregando || regional.carregando;
  // "Nenhum jogo" só com TODAS as fontes em mãos: com uma fora do ar, pode
  // haver jogo esperando gente.
  const nada = !carregando && !falhou && lista.length === 0;
  const mostrados = lista.slice(0, NO_INICIO);
  const resto = lista.length - mostrados.length;

  return (
    <HomeSection id="jogar" icon={Swords} title={t('Jogar')} reason={reason} action={{ to: '/procura-jogo', label: rotulos.vagas }}>
      <div className="space-y-4">
        <RegionBar regional={regional} compacta nomeItens={['jogo', 'jogos']} />
        {jogos.falhas.dias && (
          <V2ErrorState inline title={t('Não carregou os dias de jogo')} description={t('Pode haver dia de jogo esperando gente.')} onRetry={jogos.recarregar.dias} />
        )}
        {jogos.falhas.clubes && (
          <V2ErrorState inline title={t('Não carregou os dias de jogo dos seus clubes')} description={t('Pode haver dia marcado no seu clube.')} onRetry={jogos.recarregar.clubes} />
        )}
        {jogos.falhas.convites && (
          <V2ErrorState inline title={t('Não carregou os convites')} description={t('Pode haver jogo esperando gente.')} onRetry={jogos.recarregar.convites} />
        )}
        {jogos.falhas.vagas && (
          <V2ErrorState inline title={t('Não carregou os jogos das arenas')} description={t('Tente de novo em instantes.')} onRetry={jogos.recarregar.vagas} />
        )}
        {carregando ? (
          <V2Skeleton lines={3} />
        ) : nada ? (
          <>
            <RegionEmptyHint regional={regional} oque={t('Nenhum jogo com vaga')} />
            {!(regional.ativa && regional.fora > 0) && (
              <HomeEmpty icon={Dices} actions={<HomeAction to="/dia-de-jogo?criar=1" primary><Plus className="h-3.5 w-3.5" aria-hidden="true" /> {t('Criar dia de jogo')}</HomeAction>}>
                {t('Nenhum jogo com vaga nos próximos dias{regiao}. Monte o seu — público, ele aparece para quem procura jogo.', { regiao: regional.limita ? ` ${regional.frase}` : '' })}
              </HomeEmpty>
            )}
          </>
        ) : mostrados.length > 0 ? (
          <ul className="space-y-1">
            {mostrados.map((item) => {
              const km = regional.ativa ? distanceLabel(regional.infoDe(item)?.km) : null;
              const perto = !regional.ativa
                ? (proximidade(item.place, perfil) === 2 ? t('Na sua cidade') : proximidade(item.place, perfil) === 1 ? t('No seu estado') : null)
                : null;
              return (
                <PlayRow
                  key={item.key}
                  item={item}
                  naAgenda={naAgenda}
                  // Quem joga mais de um esporte vê de qual é cada jogo (docs/62).
                  subtitulo={[variosEsportes ? sportLabel(item.sport) : null, item.subtitle, km].filter(Boolean).join(' · ')}
                  selo={item.badge || perto}
                  tomSelo={item.origem === PLAY_ORIGIN.CLUBE ? 'blue' : item.badge ? 'green' : 'acid'}
                />
              );
            })}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {resto > 0 && (
            <HomeAction to="/procura-jogo" primary>{t('Ver todos os {n} jogos', { n: lista.length })}</HomeAction>
          )}
          {!nada && (
            <HomeAction to="/dia-de-jogo?criar=1"><Dices className="h-3.5 w-3.5" aria-hidden="true" /> {t('Criar dia de jogo')}</HomeAction>
          )}
          <HomeAction to="/encontrar-jogadores"><Users className="h-3.5 w-3.5" aria-hidden="true" /> {rotulos.pessoas}</HomeAction>
        </div>
      </div>
    </HomeSection>
  );
}
