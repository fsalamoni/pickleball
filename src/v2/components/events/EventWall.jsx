/**
 * EventWall — o MURAL de um evento (flag `event_wall`, docs/59 §3): fotos,
 * textos, curtidas e comentários, com a moderação de quem organiza.
 *
 * Tudo passa pela função `eventWall`: quem vê, publica, comenta e modera é
 * decidido no servidor (as mesmas permissões de quem lê o evento) e chega aqui
 * em `can_post`, `can_comment` e `can_moderate`. A tela só não oferece o que o
 * servidor recusaria.
 *
 * `alvo`: `{ kind: 'club_event' | 'game_day', id }`.
 */
import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  EyeOff, Flag, Heart, ImagePlus, Loader2, MessageCircle, MessageSquare, MoreHorizontal, Pencil, Pin, PinOff, RotateCcw, Send, Settings2, Trash2, X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { UserAvatar } from '@/components/ui/user-avatar';
import { PhotoLightbox } from '@/components/ui/photo-lightbox';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { uploadImage, deleteImage, maxImageMb, ACCEPTED_IMAGE_ATTR } from '@/core/services/storageService';
import { useEventWall, useWallAction, useWallComments } from '@/modules/events/hooks/useEventWall';
import { WALL_COMMENT_MAX, WALL_PHOTOS_MAX, WALL_PHOTO_FOLDER, WALL_REPORTS_TO_HIDE, WALL_TEXT_MAX } from '@/modules/events/domain/wall';
import { noticeTimeLabel } from '@/modules/notifications/domain/noticeFeed';
import { V2Button, V2EmptyState, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import { t, tn } from '@/core/i18n';

const CAMPO = 'w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink placeholder:text-gray-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-acid/30';

export default function EventWall({ alvo }) {
  const mural = useEventWall(alvo);
  const acao = useWallAction(alvo);
  const paginas = mural.data?.pages || [];
  const topo = paginas[0];
  const posts = paginas.flatMap((p) => p.posts || []);

  if (mural.isLoading) {
    return <div className="space-y-3">{[1, 2].map((i) => <V2Skeleton key={i} className="h-28 rounded-4xl" />)}</div>;
  }
  if (mural.isError && !topo) {
    return <V2ErrorState title={t('Não foi possível abrir o mural')} description={mural.error?.message} onRetry={() => mural.refetch()} />;
  }

  // Desligado (o padrão de todo evento): só quem organiza chega aqui, e a escolha é dele.
  if (topo.settings?.enabled === false) return <MuralDesligado acao={acao} total={topo.total} />;

  return (
    <div className="space-y-4" data-dica="evento-mural">
      {topo.can_post && <Composer alvo={alvo} acao={acao} />}
      {topo.can_moderate && <Ajustes settings={topo.settings} acao={acao} />}
      {!topo.can_post && topo.settings?.post_mode === 'organizers' && (
        <p className="text-sm text-gray-500">{t('Neste mural só quem organiza publica. Você pode curtir e comentar.')}</p>
      )}
      {posts.length === 0 ? (
        <V2EmptyState
          icon={MessageSquare}
          title={t('Nenhuma publicação no mural ainda')}
          description={topo.can_post ? t('Comece: uma foto, um recado, a programação do dia.') : t('Quando alguém publicar, aparece aqui.')}
        />
      ) : (
        <div className="space-y-3">
          {posts.map((p) => <Publicacao key={p.id} alvo={alvo} post={p} acao={acao} podeComentar={topo.can_comment} podeModerar={topo.can_moderate} />)}
        </div>
      )}
      {mural.hasNextPage && (
        <div className="flex justify-center">
          <V2Button type="button" variant="secondary" size="sm" onClick={() => mural.fetchNextPage()} disabled={mural.isFetchingNextPage}>
            {mural.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t('Ver publicações anteriores')}
          </V2Button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ publicar -- */

function Composer({ acao }) {
  const { user } = useAuth();
  const arquivo = useRef(null);
  const [texto, setTexto] = useState('');
  const [fotos, setFotos] = useState([]);
  const [enviando, setEnviando] = useState(false);

  const escolher = async (e) => {
    const lista = Array.from(e.target.files || []);
    e.target.value = '';
    const cabem = WALL_PHOTOS_MAX - fotos.length;
    if (cabem <= 0) { toast.error(t('No máximo {n} fotos por publicação.', { n: WALL_PHOTOS_MAX })); return; }
    setEnviando(true);
    try {
      for (const f of lista.slice(0, cabem)) {
        try {
          const meta = await uploadImage(f, { uid: user?.uid, folder: WALL_PHOTO_FOLDER });
          setFotos((prev) => [...prev, { path: meta.path, url: meta.url }]);
        } catch (err) {
          toast.error(err.message || t('Falha ao enviar {arquivo}.', { arquivo: f.name }));
        }
      }
    } finally {
      setEnviando(false);
    }
  };

  const tirar = (f) => {
    setFotos((prev) => prev.filter((x) => x.path !== f.path));
    deleteImage(f.path);
  };

  const publicar = async (e) => {
    e.preventDefault();
    if (!texto.trim() && fotos.length === 0) return;
    try {
      await acao.mutateAsync({ action: 'post', text: texto, photos: fotos });
      setTexto('');
      setFotos([]);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const pode = (texto.trim() || fotos.length > 0) && !acao.isPending && !enviando;

  return (
    <V2Surface className="p-4 sm:p-5">
      <form onSubmit={publicar} className="space-y-3">
        <label htmlFor="mural-texto" className="sr-only">{t('Escreva no mural')}</label>
        <textarea
          id="mural-texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={3}
          maxLength={WALL_TEXT_MAX}
          placeholder={t('Uma foto, um recado, quem leva o quê…')}
          className={CAMPO}
        />
        {fotos.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {fotos.map((f) => (
              <div key={f.path} className="relative aspect-square overflow-hidden rounded-2xl border border-gray-100">
                <img src={f.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                <button type="button"
                  onClick={() => tirar(f)}
                  aria-label={t('Tirar a foto')}
                  className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-ink/70 text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
        <input ref={arquivo} type="file" accept={ACCEPTED_IMAGE_ATTR} multiple onChange={escolher} className="hidden" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <V2Button type="button" variant="ghost" size="sm" onClick={() => arquivo.current?.click()} disabled={enviando || fotos.length >= WALL_PHOTOS_MAX}>
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            {enviando ? t('Enviando…') : t('Fotos')}
          </V2Button>
          <V2Button type="submit" size="sm" disabled={!pode}>
            <Send className="h-4 w-4" /> {acao.isPending ? t('Publicando…') : t('Publicar')}
          </V2Button>
        </div>
        <p className="text-xs text-gray-500">{t('Até {n} fotos, {mb} MB cada. A localização das fotos é apagada antes do envio.', { n: WALL_PHOTOS_MAX, mb: maxImageMb() })}</p>
      </form>
    </V2Surface>
  );
}

/* ------------------------------------------------------------- ajustes -- */

function MuralDesligado({ acao, total }) {
  const ligar = async () => {
    try {
      await acao.mutateAsync({ action: 'settings', settings: { enabled: true } });
      toast.success(t('Mural ligado: quem participa já pode publicar.'));
    } catch (err) {
      toast.error(err.message);
    }
  };
  return (
    <V2Surface variant="compacto" className="space-y-3 px-4 py-4 shadow-none" data-dica="evento-mural">
      <p className="text-sm font-semibold text-ink">{t('O mural está desligado neste evento')}</p>
      <p className="text-sm text-gray-500">
        {t('Ligue se quiser que quem participa publique fotos e recados, curta e comente. Desligado, ninguém vê o mural.')}
        {total > 0 ? ` ${tn(total, 'Há {n} publicação guardada.', 'Há {n} publicações guardadas.')}` : ''}
      </p>
      <V2Button type="button" size="sm" onClick={ligar} disabled={acao.isPending}>
        {acao.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {t('Ligar o mural')}
      </V2Button>
    </V2Surface>
  );
}

function Ajustes({ settings, acao }) {
  const [aberto, setAberto] = useState(false);
  const cfg = settings || { post_mode: 'all', comments: true };
  const salvar = async (novo) => {
    try {
      await acao.mutateAsync({ action: 'settings', settings: { ...cfg, ...novo } });
      toast.success(t('Mural atualizado.'));
    } catch (err) {
      toast.error(err.message);
    }
  };
  return (
    <V2Surface variant="compacto" className="px-4 py-3 shadow-none">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex w-full items-center gap-2 text-left text-sm font-semibold text-ink">
        <Settings2 className="h-4 w-4 text-gray-500" aria-hidden="true" />
        <span className="flex-1">{t('Ajustes do mural')}</span>
        <span className="text-xs font-normal text-gray-500">
          {cfg.post_mode === 'organizers' ? t('Só quem organiza publica') : t('Todos publicam')} · {cfg.comments ? t('comentários abertos') : t('comentários fechados')}
        </span>
      </button>
      {aberto && (
        <div className="mt-3 space-y-3 border-t border-gray-100 pt-3 text-sm">
          <fieldset className="space-y-1.5">
            <legend className="font-semibold text-ink">{t('Quem publica')}</legend>
            {[['all', t('Todos que participam do evento')], ['organizers', t('Só quem organiza (os outros curtem e comentam)')]].map(([v, rotulo]) => (
              <label key={v} className="flex items-center gap-2">
                <input type="radio" name="mural-quem" checked={cfg.post_mode === v} disabled={acao.isPending} onChange={() => salvar({ post_mode: v })} />
                {rotulo}
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={cfg.comments} disabled={acao.isPending} onChange={(e) => salvar({ comments: e.target.checked })} />
            {t('Comentários abertos')}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked disabled={acao.isPending} onChange={() => salvar({ enabled: false })} />
            {t('Mural ligado (desmarque para tirá-lo do evento; as publicações ficam guardadas)')}
          </label>
          <p className="text-xs text-gray-500">{t('Você pode fixar, ocultar e apagar qualquer publicação. Com {n} denúncias de pessoas diferentes, a publicação sai do ar até você decidir.', { n: WALL_REPORTS_TO_HIDE })}</p>
        </div>
      )}
    </V2Surface>
  );
}

/* ---------------------------------------------------------- publicação -- */

function Publicacao({ alvo, post, acao, podeComentar, podeModerar }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(post.text);
  const [verComentarios, setVerComentarios] = useState(false);
  const [confirmar, setConfirmar] = useState(null); // 'apagar' | 'denunciar'

  const fazer = async (action, extra = {}, ok) => {
    try {
      const r = await acao.mutateAsync({ action, postId: post.id, ...extra });
      if (ok) toast.success(ok);
      return r;
    } catch (err) {
      toast.error(err.message);
      return null;
    }
  };

  const salvarEdicao = async () => {
    if (await fazer('edit', { text: texto })) setEditando(false);
  };

  const menu = [
    post.mine && { id: 'editar', icon: Pencil, label: t('Editar'), run: () => { setTexto(post.text); setEditando(true); } },
    podeModerar && { id: 'fixar', icon: post.pinned ? PinOff : Pin, label: post.pinned ? t('Desafixar') : t('Fixar no topo'), run: () => fazer('pin', { pinned: !post.pinned }) },
    podeModerar && post.hidden && { id: 'restaurar', icon: RotateCcw, label: t('Devolver ao mural'), run: () => fazer('restore', {}, t('A publicação voltou ao mural.')) },
    !post.mine && !post.hidden && { id: 'denunciar', icon: Flag, label: t('Denunciar'), run: () => setConfirmar('denunciar') },
    (post.mine || podeModerar) && { id: 'apagar', icon: Trash2, label: t('Apagar'), run: () => setConfirmar('apagar'), perigo: true },
  ].filter(Boolean);

  return (
    <V2Surface as="article" variant="compacto" className={cn('sm:p-5', post.pinned && 'border-acid')}>
      {post.hidden && (
        <p className="mb-3 flex items-center gap-2 rounded-2xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          <EyeOff className="h-4 w-4" aria-hidden="true" />
          {podeModerar
            ? tn(post.reports || 0, 'Fora do ar: {n} denúncia. Só quem organiza e quem publicou veem.', 'Fora do ar: {n} denúncias. Só quem organiza e quem publicou veem.')
            : t('Fora do ar por denúncias, até quem organiza decidir.')}
        </p>
      )}
      <header className="flex items-start gap-3">
        <UserAvatar name={post.author_name} photoUrl={post.author_photo} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-ink">{post.author_name}</p>
          <p className="text-xs text-gray-500">
            {noticeTimeLabel(post.created_ms)}
            {post.edited_ms ? ` · ${t('editado')}` : ''}
            {post.pinned ? <span className="ml-2 inline-flex items-center gap-1 font-semibold text-ink"><Pin className="h-3 w-3" aria-hidden="true" />{t('Fixado')}</span> : null}
          </p>
        </div>
        {menu.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={t('Mais opções')} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 coarse:h-11 coarse:w-11">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {menu.map((m) => (
                <DropdownMenuItem key={m.id} onSelect={m.run} className={m.perigo ? 'text-red-600' : undefined}>
                  <m.icon className="mr-2 h-4 w-4" aria-hidden="true" /> {m.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      {editando ? (
        <div className="mt-3 space-y-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={WALL_TEXT_MAX} className={CAMPO} aria-label={t('Editar publicação')} />
          <div className="flex justify-end gap-2">
            <V2Button type="button" size="sm" variant="ghost" onClick={() => setEditando(false)}>{t('Cancelar')}</V2Button>
            <V2Button type="button" size="sm" onClick={salvarEdicao} disabled={acao.isPending}>{t('Salvar')}</V2Button>
          </div>
        </div>
      ) : post.text ? (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-gray-700">{post.text}</p>
      ) : null}

      <Fotos fotos={post.photos} autor={post.author_name} />

      <footer className="mt-3 flex flex-wrap items-center gap-1 border-t border-gray-100 pt-2">
        <button type="button"
          aria-pressed={post.liked}
          onClick={() => fazer(post.liked ? 'unlike' : 'like')}
          disabled={acao.isPending || post.hidden}
          className={cn('inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors coarse:min-h-11', post.liked ? 'text-red-600' : 'text-gray-500 hover:text-ink')}
        >
          <Heart className={cn('h-4 w-4', post.liked && 'fill-current')} aria-hidden="true" />
          {post.like_count > 0 ? post.like_count : ''} <span className="sr-only">{post.liked ? t('Descurtir') : t('Curtir')}</span>
        </button>
        <button type="button"
          aria-expanded={verComentarios}
          onClick={() => setVerComentarios((v) => !v)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-gray-500 hover:text-ink coarse:min-h-11"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          {post.comment_count > 0 ? tn(post.comment_count, '{n} comentário', '{n} comentários') : t('Comentar')}
        </button>
      </footer>

      {verComentarios && <Comentarios alvo={alvo} post={post} podeComentar={podeComentar && !post.hidden} podeModerar={podeModerar} acao={acao} />}

      <ConfirmDialog
        open={confirmar === 'apagar'}
        onOpenChange={(v) => !v && setConfirmar(null)}
        title={t('Apagar publicação')}
        description={post.mine
          ? t('A publicação, as fotos e os comentários dela saem do mural. Não dá para desfazer.')
          : t('A publicação sai do mural com as fotos e os comentários. Quem publicou será avisado.')}
        confirmLabel={t('Apagar')}
        destructive
        loading={acao.isPending}
        onConfirm={async () => { if (await fazer('remove', {}, t('Publicação apagada.'))) setConfirmar(null); }}
      />
      <ConfirmDialog
        open={confirmar === 'denunciar'}
        onOpenChange={(v) => !v && setConfirmar(null)}
        title={t('Denunciar publicação')}
        description={t('Quem organiza o evento é avisado. Com {n} denúncias de pessoas diferentes, ela sai do ar até ser revista.', { n: WALL_REPORTS_TO_HIDE })}
        confirmLabel={t('Denunciar')}
        loading={acao.isPending}
        onConfirm={async () => { if (await fazer('report', {}, t('Denúncia enviada. Obrigado.'))) setConfirmar(null); }}
      />
    </V2Surface>
  );
}

function Fotos({ fotos, autor }) {
  const lista = Array.isArray(fotos) ? fotos.filter(Boolean) : [];
  if (lista.length === 0) return null;
  const uma = lista.length === 1;
  return (
    <div className={cn('mt-3 grid gap-2', uma ? 'grid-cols-1 sm:max-w-lg' : 'grid-cols-2 sm:grid-cols-3')}>
      {lista.map((url, i) => (
        <PhotoLightbox
          key={url}
          src={url}
          alt={t('Foto {n} de {total}, publicada por {nome}', { n: i + 1, total: lista.length, nome: autor })}
          trigger={(
            <button type="button" className="block overflow-hidden rounded-2xl border border-gray-100 bg-paper" aria-label={t('Ampliar a foto {n}', { n: i + 1 })}>
              <img src={url} alt="" loading="lazy" decoding="async" className={cn('w-full object-cover', uma ? 'max-h-[28rem]' : 'aspect-square')} />
            </button>
          )}
        />
      ))}
    </div>
  );
}

/* --------------------------------------------------------- comentários -- */

function Comentarios({ alvo, post, podeComentar, podeModerar, acao }) {
  const lista = useWallComments(alvo, post.id);
  const [texto, setTexto] = useState('');
  const [apagar, setApagar] = useState(null);

  const enviar = async (e) => {
    e.preventDefault();
    if (!texto.trim()) return;
    try {
      await acao.mutateAsync({ action: 'comment', postId: post.id, text: texto });
      setTexto('');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="mt-2 space-y-3 rounded-3xl bg-paper p-3">
      {lista.isLoading ? <V2Skeleton className="h-12 rounded-2xl" />
        : lista.isError ? <V2ErrorState inline title={t('Não foi possível carregar os comentários')} onRetry={() => lista.refetch()} />
          : (lista.data || []).length === 0 ? <p className="text-xs text-gray-500">{t('Nenhum comentário ainda.')}</p>
            : (
              <ul className="space-y-2">
                {lista.data.map((c) => (
                  <li key={c.id} className="flex items-start gap-2">
                    <UserAvatar name={c.author_name} photoUrl={c.author_photo} size="sm" />
                    <div className="min-w-0 flex-1 rounded-2xl bg-paper-pure px-3 py-2">
                      <p className="text-xs"><span className="font-bold text-ink">{c.author_name}</span> <span className="text-gray-500">{noticeTimeLabel(c.created_ms)}</span></p>
                      <p className="whitespace-pre-wrap break-words text-sm text-gray-700">{c.text}</p>
                    </div>
                    {(c.mine || podeModerar) && (
                      <button type="button" onClick={() => setApagar(c)} aria-label={t('Apagar comentário')} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-red-50 hover:text-red-600 coarse:h-11 coarse:w-11">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
      {podeComentar && (
        <form onSubmit={enviar} className="flex items-end gap-2">
          <label htmlFor={`comentar-${post.id}`} className="sr-only">{t('Escreva um comentário')}</label>
          <textarea
            id={`comentar-${post.id}`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={1}
            maxLength={WALL_COMMENT_MAX}
            placeholder={t('Escreva um comentário…')}
            className={cn(CAMPO, 'py-2')}
          />
          <V2Button type="submit" size="sm" disabled={!texto.trim() || acao.isPending} aria-label={t('Enviar comentário')}>
            <Send className="h-4 w-4" />
          </V2Button>
        </form>
      )}
      <ConfirmDialog
        open={Boolean(apagar)}
        onOpenChange={(v) => !v && setApagar(null)}
        title={t('Apagar comentário')}
        description={t('O comentário sai do mural. Não dá para desfazer.')}
        confirmLabel={t('Apagar')}
        destructive
        loading={acao.isPending}
        onConfirm={async () => {
          try {
            await acao.mutateAsync({ action: 'comment_remove', commentId: apagar.id });
            setApagar(null);
          } catch (err) {
            toast.error(err.message);
          }
        }}
      />
    </div>
  );
}
