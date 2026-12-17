/**
 * "Capa e patrocinadores" (docs/26 §25) — em Gerir → Geral, para quem
 * administra o torneio: a imagem que abre a página pública (`cover_image_url`,
 * `cover_image_alt`) e o caminho para os banners dos patrocinadores, que moram
 * na aba "Patrocínio e fornecedores" (docs/65 §5.5).
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { Handshake, ImageIcon, Trash2 } from 'lucide-react';
import { t } from '@/core/i18n';
import { V2Button, V2Surface } from '@/v2/ui/primitives';
import { useUpdateTournament } from '@/modules/tournament/hooks/useTournament';
import BannerUploader from '@/v2/components/arenas/marketing/campaigns/BannerUploader';
import {
  COVER_ALT_MAX, COVER_FOLDER, TOURNAMENT_COVER_SPEC, coverGuide, coverOf,
} from '@/modules/tournament/domain/coverImage';

const doTorneio = (tournament) => ({
  image_url: coverOf(tournament)?.url || '',
  image_path: tournament.cover_image_path || '',
  width: tournament.cover_image_width || null,
  height: tournament.cover_image_height || null,
  alt: tournament.cover_image_alt || '',
});

/** Como a capa fica: inteira no computador, o meio dela no celular. */
function Previa({ value }) {
  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <figure>
        <figcaption className="mb-1 text-xs font-bold text-gray-500">{t('No computador')}</figcaption>
        <img src={value.image_url} alt="" className="aspect-[3/1] w-full rounded-2xl object-cover" />
      </figure>
      <figure>
        <figcaption className="mb-1 text-xs font-bold text-gray-500">{t('No celular')}</figcaption>
        <img src={value.image_url} alt="" className="aspect-[16/9] w-full rounded-2xl object-cover" />
      </figure>
    </div>
  );
}

export default function TournamentPageImagesCard({ tournament, onGo }) {
  const salvar = useUpdateTournament(tournament.id);
  const [capa, setCapa] = useState(() => doTorneio(tournament));
  const gravada = doTorneio(tournament);
  const mudou = capa.image_url !== gravada.image_url || capa.alt.trim() !== gravada.alt.trim();
  const semDescricao = !!capa.image_url && !capa.alt.trim();

  const gravar = (dados, ok) => salvar.mutate(dados, {
    onSuccess: () => toast.success(ok),
    onError: (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.')),
  });
  const salvarCapa = () => gravar({
    cover_image_url: capa.image_url,
    cover_image_path: capa.image_path || null,
    cover_image_width: capa.width || null,
    cover_image_height: capa.height || null,
    cover_image_alt: capa.alt.trim().slice(0, COVER_ALT_MAX),
  }, t('Capa salva. Ela já aparece no topo da página do torneio.'));
  const tirarCapa = () => {
    setCapa({ image_url: '', image_path: '', width: null, height: null, alt: '' });
    gravar({
      cover_image_url: null, cover_image_path: null, cover_image_width: null, cover_image_height: null, cover_image_alt: null,
    }, t('Capa retirada da página.'));
  };

  return (
    <V2Surface data-dica="torneio-capa">
      <h4 className="flex items-center gap-2 text-xl font-semibold text-ink">
        <ImageIcon className="h-5 w-5" aria-hidden="true" /> {t('Capa e patrocinadores')}
      </h4>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">
        {t('A capa é a imagem que abre a página do torneio, acima do nome. Uma foto do local ou da edição passada funciona bem.')}
      </p>

      <div className="mt-4">
        <BannerUploader
          value={capa}
          onChange={(p) => setCapa((x) => ({ ...x, ...p }))}
          spec={TOURNAMENT_COVER_SPEC}
          guide={coverGuide()}
          folder={COVER_FOLDER}
          diagram={false}
          preview={(v) => <Previa value={v} />}
          altId="torneio-capa-descricao"
          altPlaceholder={t('Quadras cobertas do clube com o público na arquibancada.')}
          fileLabel={t('Escolher a imagem da capa')}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <V2Button type="button" onClick={salvarCapa} disabled={!mudou || semDescricao || !capa.image_url || salvar.isPending}>
          {salvar.isPending ? t('Salvando…') : t('Salvar a capa')}
        </V2Button>
        {gravada.image_url && (
          <V2Button type="button" variant="ghost" onClick={tirarCapa} disabled={salvar.isPending}>
            <Trash2 className="h-4 w-4" /> {t('Tirar a capa')}
          </V2Button>
        )}
        {semDescricao && <span className="text-xs text-amber-800">{t('Escreva a descrição da imagem para salvar.')}</span>}
      </div>

      <div className="mt-6 border-t border-gray-100 pt-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Handshake className="h-4 w-4" aria-hidden="true" /> {t('Banners dos patrocinadores')}
        </p>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-500">
          {onGo
            ? t('Cada patrocinador tem o próprio banner, a imagem do telão e o link. Cadastre em Patrocínio e fornecedores; o que estiver marcado "Na página" aparece no torneio.')
            : t('Os banners entram pela aba Patrocínio e fornecedores, que aparece quando as Ferramentas de organização estão ligadas, no cartão logo abaixo.')}
        </p>
        {onGo && (
          <V2Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => onGo('parceiros')}>
            {t('Abrir Patrocínio e fornecedores')}
          </V2Button>
        )}
      </div>
    </V2Surface>
  );
}
