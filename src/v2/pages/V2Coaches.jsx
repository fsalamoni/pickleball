/**
 * V2Coaches — Diretório de professores + gestão do próprio perfil
 * (Sprint 4 PRO-15).
 *
 * Rota: /coaches
 * Mostra:
 *  - Lista de coaches (com filtros region/modality)
 *  - Botão "Sou professor" para criar/editar próprio perfil
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { toast } from 'sonner';
import { GraduationCap, MapPin, Plus, Edit3, Star, Award, Search } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useCoaches, useCoach, useUpsertCoachProfile } from '@/modules/coaches/hooks/useCoaches';

import { cn } from '@/core/lib/utils';
import { useRegionalList } from '@/core/lib/useMyRegion';
import { distanceLabel } from '@/core/domain/region';
import { parsePlaceText } from '@/core/domain/locality';
import RegionBar, { RegionEmptyHint } from '@/v2/components/region/RegionBar';
import { V2Badge, V2Button, V2EmptyState, V2Field, V2Input, V2Surface, V2Textarea, V2Skeleton, V2ErrorState, V2Page, PAGE_TITLE } from '@/v2/ui/primitives';
import { sportsOf } from '@/core/domain/sports';
import { coachTeaches } from '@/modules/coaches/domain/coach';
import { useSports } from '@/core/lib/useSports';
import { useSportFilter } from '@/core/lib/useActiveSport';
import { SportBadges, SportPicker } from '@/v2/components/sports/SportChips';
import { t } from '@/core/i18n';

function CoachForm({ existing, onClose }) {
  const { user } = useAuth();
  const [form, setForm] = useState({
    display_name: existing?.display_name || user?.displayName || '',
    bio: existing?.bio || '',
    hourly_rate: existing?.hourly_rate ?? '',
    regions: (existing?.regions || []).join(', '),
    modalities: (existing?.modalities || []).join(', '),
    certifications: (existing?.certifications || []).join(', '),
    accepting_students: existing?.accepting_students !== false,
    active: existing?.active !== false,
    sports: sportsOf(existing),
  });
  const { choicesFor } = useSports();
  const upsert = useUpsertCoachProfile();
  const setField = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const split = (s) => str(s).split(',').map((x) => x.trim()).filter(Boolean);
    try {
      await upsert.mutateAsync({
        coachId: user.uid,
        input: {
          ...form,
          hourly_rate: form.hourly_rate === '' ? null : Number(form.hourly_rate),
          regions: split(form.regions),
          modalities: split(form.modalities),
          certifications: split(form.certifications),
        },
      });
      toast.success(t('Perfil salvo!'));
      onClose();
    } catch (err) {
      toast.error(err.message);
    }
  };

  function str(s) { return String(s ?? ''); }

  return (
    <V2Surface className="border-green-200 bg-green-50/40" data-dica="professor-formulario">
      <h3 className="font-display text-base font-bold text-ink">
        {existing ? t('Editar perfil de professor') : t('Tornar-se professor')}
      </h3>
      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <V2Field label={t('Nome de exibição')} required>
          <V2Input value={form.display_name} onChange={setField('display_name')} required maxLength={80} />
        </V2Field>
        <V2Field label={t('Bio')} hint={t('Conte sua experiência, metodologia, etc. (max 1000 chars)')}>
          <V2Textarea value={form.bio} onChange={setField('bio')} maxLength={1000} rows={3} />
        </V2Field>
        <div className="grid grid-cols-2 gap-2">
          <V2Field label={t('Valor/hora (R$)')}>
            <V2Input type="number" min="0" step="0.01" value={form.hourly_rate} onChange={setField('hourly_rate')}
              className="bg-paper px-4 py-3" />
          </V2Field>
          <V2Field label={t('Regiões (separadas por vírgula)')}>
            <V2Input value={form.regions} onChange={setField('regions')} placeholder={t('São Paulo, Rio')} />
          </V2Field>
        </div>
        {/* Os esportes que ensina (docs/62 §5N): o seletor some com um esporte só. */}
        <SportPicker
          options={choicesFor(sportsOf(existing))}
          value={form.sports}
          onChange={(sports) => setForm((p) => ({ ...p, sports }))}
          label={t('Esportes que ensina')}
        />
        <V2Field label={t('Modalidades (separadas por vírgula)')} required>
          <V2Input value={form.modalities} onChange={setField('modalities')} required placeholder={t('Iniciantes, Avançado, DUPR 4.0+')} />
        </V2Field>
        <V2Field label={t('Certificações (separadas por vírgula)')}>
          <V2Input value={form.certifications} onChange={setField('certifications')} placeholder={t('CBP Level 1, IFP')} />
        </V2Field>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.accepting_students} onChange={setField('accepting_students')} />
            {t('Aceitando novos alunos')}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.active} onChange={setField('active')} />
            {t('Perfil ativo (visível no diretório)')}
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <V2Button type="button" variant="ghost" size="sm" onClick={onClose}>{t('Cancelar')}</V2Button>
          <V2Button type="submit" size="sm" disabled={upsert.isPending}>
            {upsert.isPending ? t('Salvando…') : t('Salvar')}
          </V2Button>
        </div>
      </form>
    </V2Surface>
  );
}

function CoachCard({ coach, distancia = null }) {
  return (
    <Link to={`/coaches/${coach.id}`} className="block transition-transform hover:scale-[1.01]">
      <V2Surface>
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-green-500 to-amber-500 text-lg font-bold text-white">
            {coach.display_name?.[0] || '?'}
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-base font-bold text-ink">{coach.display_name}</h3>
              {coach.accepting_students && <V2Badge tone="green">{t('Aceitando')}</V2Badge>}
            </div>
            {coach.bio && <p className="mt-1 line-clamp-2 text-sm text-gray-600">{coach.bio}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <SportBadges sports={sportsOf(coach)} tone="acid" />
              {(coach.modalities || []).map((m) => (
                <V2Badge key={m} tone="blue">{m}</V2Badge>
              ))}
            </div>
            {coach.regions?.length > 0 && (
              <div className="mt-2 flex items-center gap-1 text-xs text-gray-500">
                <MapPin className="h-3 w-3" /> {coach.regions.join(' · ')}{distancia ? ` · ${distancia}` : ''}
              </div>
            )}
            {coach.hourly_rate != null && (
              <div className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-green-700">
                <Award className="h-3 w-3" /> R$ {Number(coach.hourly_rate).toFixed(2)}/h
              </div>
            )}
          </div>
        </div>
      </V2Surface>
    </Link>
  );
}

export default function V2Coaches() {
  const { isAuthenticated, user, userProfile } = useAuth();
  const [region, setRegion] = useState('');
  const [modality, setModality] = useState('');
  // Filtro por esporte (docs/62 §5N): só existe com mais de um esporte
  // liberado; '' = todos.
  const [sport, setSport, meusEsportes] = useSportFilter();
  // Regra: o filtro de cidade/estado começa com a cidade do usuário logado.
  // Latcheado uma vez — se o usuário limpar o campo, mostra todos.
  const cityDefaulted = useRef(false);
  // Com a MINHA REGIÃO, quem filtra por lugar é ela (cidade + raio, estado…),
  // e o campo de texto fica para quem quer procurar outro lugar à mão.
  const regiaoOn = true;
  useEffect(() => {
    if (regiaoOn) return;
    if (!cityDefaulted.current && userProfile?.city) {
      setRegion(userProfile.city);
      cityDefaulted.current = true;
    }
  }, [userProfile?.city, regiaoOn]);
  // Mostra TODOS os professores ativos (não só os "aceitando"); a busca é
  // automática (reativa a region/modality).
  const { data: coaches = [], isLoading, isError: listaFalhou, refetch: recarregarLista } = useCoaches({ region, modality, acceptingOnly: false });
  // 🐞 Com o MEU perfil falhando, o botão virava "Sou professor" e abria o
  // formulário em branco — salvar gravava o perfil vazio por cima do
  // verdadeiro (bio, valor, regiões). Sem saber se o perfil existe, não há
  // botão de editar nem de criar.
  const { data: myProfile, isError: meuPerfilFalhou, refetch: recarregarMeuPerfil } = useCoach(user?.uid);
  const [editing, setEditing] = useState(false);

  // Descoberta aprimorada (flag): filtro de preço, "aceitando alunos" e ordenação.
  const discoveryOn = true;
  const [maxPrice, setMaxPrice] = useState('');
  const [acceptingOnly, setAcceptingOnly] = useState(false);
  const [sortBy, setSortBy] = useState('relevancia');

  const porFiltro = useMemo(() => {
    if (!discoveryOn) return coaches;
    const cap = maxPrice === '' ? null : Number(maxPrice);
    let list = coaches.filter((c) => {
      if (!coachTeaches(c, sport)) return false;
      if (acceptingOnly && !c.accepting_students) return false;
      if (cap != null && Number.isFinite(cap) && c.hourly_rate != null && Number(c.hourly_rate) > cap) return false;
      return true;
    });
    const price = (c) => (c.hourly_rate == null ? Infinity : Number(c.hourly_rate));
    if (sortBy === 'preco_asc') list = [...list].sort((a, b) => price(a) - price(b));
    else if (sortBy === 'preco_desc') list = [...list].sort((a, b) => price(b) - price(a));
    return list;
  }, [discoveryOn, coaches, maxPrice, acceptingOnly, sortBy, sport]);
  // O professor diz onde atende em texto ("Porto Alegre/RS", "Canoas"): cada
  // um vira um lugar, e basta um dentro da região. Digitar um lugar no campo
  // é procurar em todo lugar.
  const regional = useRegionalList(
    porFiltro,
    (c) => (c.regions || []).map((r) => parsePlaceText(r)),
    { ignorar: Boolean(region.trim()) },
  );
  const displayed = useMemo(() => {
    if (!regional.ativa || (discoveryOn && sortBy !== 'relevancia')) return regional.itens;
    return [...regional.itens].sort((a, b) => (regional.infoDe(a)?.km ?? Infinity) - (regional.infoDe(b)?.km ?? Infinity));
  }, [regional, discoveryOn, sortBy]);

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  return (
    <V2Page className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className={`flex items-center gap-2 ${PAGE_TITLE}`}>
            <GraduationCap className="h-6 w-6 text-green-700" /> {t('Professores')}
          </h1>
          <p className="mt-1 text-sm text-gray-500">{t('Encontre professores ou cadastre-se como professor')}</p>
        </div>
        {!meuPerfilFalhou && (
          <V2Button size="sm" variant={myProfile ? 'ghost' : 'default'} onClick={() => setEditing(true)} data-dica="professor-sou">
            {myProfile ? <><Edit3 className="h-4 w-4" /> {t('Editar perfil')}</> : <><Plus className="h-4 w-4" /> {t('Sou professor')}</>}
          </V2Button>
        )}
      </div>

      {meuPerfilFalhou && (
        <V2ErrorState
          inline
          title={t('Não foi possível conferir o seu perfil de professor')}
          description={t('Editar ou criar o perfil volta assim que carregar.')}
          onRetry={() => recarregarMeuPerfil()}
        />
      )}

      {editing && !meuPerfilFalhou && <CoachForm existing={myProfile} onClose={() => setEditing(false)} />}

      {/* Filtros */}
      <V2Surface collapsible collapseId="coaches-filtros" title={t('Filtros')} data-dica="professores-filtros">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <V2Field label={t('Cidade / Estado')}>
            <V2Input value={region} onChange={(e) => setRegion(e.target.value)} placeholder={t('São Paulo')} />
          </V2Field>
          <V2Field label={t('Modalidade / nível')}>
            <V2Input value={modality} onChange={(e) => setModality(e.target.value)} placeholder={t('Iniciantes, DUPR 4.0+')} />
          </V2Field>
        </div>
        <SportPicker
          multiple={false}
          mine={meusEsportes}
          value={sport}
          onChange={setSport}
          allLabel={t('Todos os esportes')}
          label={t('Filtrar por esporte')}
          className="mt-2"
        />
        {discoveryOn && (
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <V2Field label={t('Preço até (R$/h)')}>
              <V2Input type="number" min="0" step="10" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="150" />
            </V2Field>
            <V2Field label={t('Ordenar por')}>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full rounded-2xl border border-gray-200 bg-paper-pure px-3 py-2.5 text-sm text-ink"
              >
                <option value="relevancia">{t('Relevância')}</option>
                <option value="preco_asc">{t('Menor preço')}</option>
                <option value="preco_desc">{t('Maior preço')}</option>
              </select>
            </V2Field>
            <V2Field label={t('Disponibilidade')}>
              <label className="flex items-center gap-2 rounded-2xl border border-gray-200 bg-paper-pure px-3 py-2.5 text-sm text-ink">
                <input type="checkbox" checked={acceptingOnly} onChange={(e) => setAcceptingOnly(e.target.checked)} />
                {t('Só aceitando alunos')}
              </label>
            </V2Field>
          </div>
        )}
      </V2Surface>

      <RegionBar regional={regional} nomeItens={['professor', 'professores']} />

      {/* Lista */}
      {isLoading || regional.carregando ? (
        <V2Skeleton lines={4} />
      ) : listaFalhou ? (
        <V2ErrorState
          title={t('Não foi possível carregar os professores')}
          description={t('A lista não chegou — isso não quer dizer que não haja professores na sua região.')}
          onRetry={() => recarregarLista()}
        />
      ) : displayed.length === 0 && regional.fora > 0 ? (
        <RegionEmptyHint regional={regional} oque={t('Nenhum professor')} />
      ) : displayed.length === 0 ? (
        <V2EmptyState
          icon={GraduationCap}
          title={t('Nenhum professor encontrado')}
          description={(region || modality || maxPrice || acceptingOnly || sport)
            ? t('Nenhum professor com esses filtros. Limpe os filtros para ver todos os professores da plataforma.')
            : t('Ainda não há professores cadastrados. Cadastre-se como professor para ser o primeiro.')}
          action={(region || modality || maxPrice || acceptingOnly || sport)
            ? <V2Button size="sm" variant="ghost" onClick={() => { setRegion(''); setModality(''); setMaxPrice(''); setAcceptingOnly(false); setSport(''); }}>{t('Limpar filtros')}</V2Button>
            : undefined}
        />
      ) : (
        <div className="space-y-3" data-dica="professores-lista">
          {discoveryOn && (
            <p className="px-1 text-xs text-gray-500">{displayed.length} professor(es)</p>
          )}
          {displayed.map((c) => (
            <CoachCard key={c.id} coach={c} distancia={regional.ativa ? distanceLabel(regional.infoDe(c)?.km) : null} />
          ))}
        </div>
      )}
    </V2Page>
  );
}
