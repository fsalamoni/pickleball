/**
 * EQUIPE do evento (docs/65 §4.1): as pessoas com uma função — da
 * plataforma (convidadas, aceitam ou recusam) ou de fora, só com o nome e um
 * contato que só a organização vê. A função é organização, não permissão: quem
 * é da equipe vê a equipe e as tarefas e move as suas. Funciona igual no
 * evento de clube e no de pessoa (`alvo`).
 */
import React, { useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check, LogOut, Pencil, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import { t } from '@/core/i18n';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useEventTeam, useEventTeamAction } from '@/modules/events/hooks/useEventTeam';
import { TEAM_LIMITS, TEAM_ROLES, newBoardId, normalizeTeamMember, teamRoleLabel } from '@/modules/events/domain/eventTeam';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Field, V2Input, V2Skeleton, V2Surface } from '@/v2/ui/primitives';

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));

export default function EventTeamPanel({ alvo }) {
  const q = useEventTeam(alvo);
  const acao = useEventTeamAction(alvo);
  const { user } = useAuth();
  const [editando, setEditando] = useState(null); // null | 'novo' | membro

  if (q.isLoading) return <V2Skeleton className="h-48 rounded-4xl" />;
  if (q.isError) return <V2ErrorState title={t('Não foi possível carregar a equipe')} onRetry={() => q.refetch()} />;
  const d = q.data;
  const fazer = (dados, ok) => acao.mutate(dados, { onSuccess: () => ok && toast.success(ok), onError: erro });

  if (d.invite) {
    return (
      <V2Surface className="space-y-4" data-dica="evento-equipe-convite">
        <h2 className="text-lg font-black text-ink">{t('Convite para a equipe')}</h2>
        <p className="text-sm text-gray-600">
          {t('Você foi chamado para a equipe de "{evento}" como: {funcoes}.', {
            evento: d.invite.title,
            funcoes: d.invite.roles.map((r) => t(teamRoleLabel(r, d.roles))).join(', '),
          })}
        </p>
        <div className="flex flex-wrap gap-2">
          <V2Button type="button" disabled={acao.isPending} onClick={() => fazer({ action: 'team_respond', accept: true }, t('Você entrou na equipe.'))}>
            <Check className="h-4 w-4" aria-hidden="true" /> {t('Aceitar')}
          </V2Button>
          <V2Button type="button" variant="ghost" disabled={acao.isPending} onClick={() => fazer({ action: 'team_respond', accept: false }, t('Convite recusado.'))}>
            <X className="h-4 w-4" aria-hidden="true" /> {t('Recusar')}
          </V2Button>
        </div>
      </V2Surface>
    );
  }

  const meuId = user?.uid ? `u_${user.uid}` : null;
  return (
    <div className="space-y-6" data-dica="evento-equipe">
      <V2Surface className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-black text-ink">{t('Equipe ({n})', { n: d.team.length })}</h2>
          {d.org && editando === null && d.team.length < TEAM_LIMITS.members && (
            <V2Button type="button" onClick={() => setEditando('novo')}><UserPlus className="h-4 w-4" aria-hidden="true" /> {t('Adicionar à equipe')}</V2Button>
          )}
        </div>
        {editando !== null && (
          <MemberForm
            d={d}
            membro={editando === 'novo' ? null : editando}
            pending={acao.isPending}
            onCancel={() => setEditando(null)}
            onSave={(member) => acao.mutate({ action: 'team_member_save', member }, {
              onSuccess: () => { toast.success(member.id ? t('Pessoa atualizada.') : (member.uid ? t('Convite enviado.') : t('Pessoa adicionada.'))); setEditando(null); },
              onError: erro,
            })}
          />
        )}
        {d.team.length === 0 ? (
          <V2EmptyState icon={Users} title={t('Ninguém na equipe ainda')} description={t('Chame quem ajuda a organizar: diretor, financeiro, mesa, arbitragem, voluntários. Quem tem conta recebe o convite; quem não tem entra só com o nome.')} />
        ) : (
          <ul className="divide-y divide-gray-100">
            {d.team.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {m.name}
                    {m.id === meuId && <span className="ml-2 text-xs font-normal text-gray-500">{t('(você)')}</span>}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {m.roles.map((r) => <V2Badge key={r}>{t(teamRoleLabel(r, d.roles))}</V2Badge>)}
                    {m.status === 'invited' && <V2Badge tone="amber">{t('Convite enviado')}</V2Badge>}
                    {!m.uid && <V2Badge tone="blue">{t('Sem conta')}</V2Badge>}
                  </div>
                  {m.contact && <p className="mt-1 text-xs text-gray-500">{m.contact}</p>}
                </div>
                <div className="flex gap-1">
                  {d.org && (
                    <>
                      <V2Button type="button" variant="ghost" size="sm" aria-label={t('Editar {nome}', { nome: m.name })} onClick={() => setEditando(m)}><Pencil className="h-4 w-4" aria-hidden="true" /></V2Button>
                      <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar {nome} da equipe', { nome: m.name })} disabled={acao.isPending} onClick={() => fazer({ action: 'team_member_remove', member_id: m.id }, t('Saiu da equipe. As tarefas dela ficaram sem responsável.'))}><Trash2 className="h-4 w-4" aria-hidden="true" /></V2Button>
                    </>
                  )}
                  {!d.org && m.id === meuId && (
                    <V2Button type="button" variant="ghost" size="sm" disabled={acao.isPending} onClick={() => fazer({ action: 'team_member_remove', member_id: m.id }, t('Você saiu da equipe.'))}><LogOut className="h-4 w-4" aria-hidden="true" /> {t('Sair da equipe')}</V2Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {!d.org && <p className="text-xs text-gray-500">{t('Quem organiza o evento monta a equipe. Você vê as tarefas e move as suas.')}</p>}
      </V2Surface>
      {d.org && <CustomRoles d={d} acao={acao} />}
    </div>
  );
}

function MemberForm({ d, membro, pending, onCancel, onSave }) {
  const id = useId();
  const [deFora, setDeFora] = useState(Boolean(membro && !membro.uid));
  const [pessoa, setPessoa] = useState(null);
  const [name, setName] = useState(membro?.name || '');
  const [contact, setContact] = useState(membro?.contact || '');
  const [roles, setRoles] = useState(membro?.roles || []);
  const jaNaEquipe = useMemo(() => new Map(d.team.filter((m) => m.uid).map((m) => [m.uid, t('Já está na equipe')])), [d.team]);
  const todas = [...TEAM_ROLES.map((r) => ({ id: r, name: teamRoleLabel(r) })), ...d.roles];
  const alternar = (r) => setRoles((atual) => (atual.includes(r) ? atual.filter((x) => x !== r) : [...atual, r]));
  const nome = membro ? name : (deFora ? name : (pessoa ? (pessoa.platform_name || pessoa.full_name || pessoa.display_name || pessoa.name || t('Atleta')) : ''));
  const valido = normalizeTeamMember({ name: nome, roles }, { customRoleIds: d.roles.map((r) => r.id) });
  const salvar = (e) => {
    e.preventDefault();
    if (valido.error) { toast.error(t(valido.error)); return; }
    onSave({
      ...(membro ? { id: membro.id } : {}),
      ...(!membro && !deFora ? { uid: pessoa?.user_id || pessoa?.uid || pessoa?.id } : {}),
      name: nome, roles, contact,
    });
  };

  return (
    <form className="space-y-4 rounded-3xl border border-gray-100 p-4" onSubmit={salvar}>
      {!membro && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Quem é')}>
          <V2Button type="button" size="sm" variant={deFora ? 'ghost' : 'secondary'} aria-pressed={!deFora} onClick={() => setDeFora(false)}>{t('Pessoa da plataforma')}</V2Button>
          <V2Button type="button" size="sm" variant={deFora ? 'secondary' : 'ghost'} aria-pressed={deFora} onClick={() => setDeFora(true)}>{t('Pessoa de fora (sem conta)')}</V2Button>
        </div>
      )}
      {!membro && !deFora && (pessoa ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-paper p-3">
          <span className="font-semibold text-ink">{nome}</span>
          <V2Button type="button" size="sm" variant="ghost" onClick={() => setPessoa(null)}>{t('Trocar')}</V2Button>
        </div>
      ) : (
        <PersonPicker onEscolher={setPessoa} rotuloAcao={t('Escolher')} excluir={jaNaEquipe} diretorio="todos" />
      ))}
      {(deFora || (membro && !membro.uid)) && (
        <V2Field label={t('Nome')} htmlFor={`${id}-n`}>
          <V2Input id={`${id}-n`} value={name} maxLength={TEAM_LIMITS.name} onChange={(e) => setName(e.target.value)} required />
        </V2Field>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-bold text-ink">{t('Funções')}</legend>
        <div className="flex flex-wrap gap-2">
          {todas.map((r) => (
            <label key={r.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-gray-100 px-3 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-ink" checked={roles.includes(r.id)} onChange={() => alternar(r.id)} />
              {t(r.name)}
            </label>
          ))}
        </div>
      </fieldset>
      <V2Field label={t('Contato (opcional)')} htmlFor={`${id}-c`} hint={t('Telefone ou e-mail. Só quem organiza vê.')}>
        <V2Input id={`${id}-c`} value={contact} maxLength={TEAM_LIMITS.contact} onChange={(e) => setContact(e.target.value)} />
      </V2Field>
      <div className="flex justify-end gap-2">
        <V2Button type="button" variant="ghost" onClick={onCancel}>{t('Cancelar')}</V2Button>
        <V2Button type="submit" disabled={pending || Boolean(valido.error) || (!membro && !deFora && !pessoa)}>
          {membro ? t('Salvar') : (deFora ? t('Adicionar') : t('Convidar'))}
        </V2Button>
      </div>
    </form>
  );
}

function CustomRoles({ d, acao }) {
  const id = useId();
  const [nome, setNome] = useState('');
  const salvar = (roles, ok) => acao.mutate({ action: 'team_roles_save', roles }, { onSuccess: () => { toast.success(ok); setNome(''); }, onError: erro });
  return (
    <V2Surface className="space-y-3">
      <h2 className="text-lg font-black text-ink">{t('Funções próprias do evento')}</h2>
      <p className="text-sm text-gray-600">{t('Além das funções de sempre, crie as do seu evento (ex.: DJ, fotografia, cozinha). Até {n}.', { n: TEAM_LIMITS.customRoles })}</p>
      {d.roles.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {d.roles.map((r) => (
            <li key={r.id} className="flex items-center gap-1 rounded-2xl border border-gray-100 py-1 pl-3 pr-1 text-sm">
              {r.name}
              <V2Button type="button" variant="ghost" size="sm" aria-label={t('Apagar a função {nome}', { nome: r.name })} disabled={acao.isPending} onClick={() => salvar(d.roles.filter((x) => x.id !== r.id), t('Função apagada.'))}><X className="h-4 w-4" aria-hidden="true" /></V2Button>
            </li>
          ))}
        </ul>
      )}
      {d.roles.length < TEAM_LIMITS.customRoles && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); salvar([...d.roles, { id: newBoardId('c_'), name: nome }], t('Função criada.')); }}>
          <V2Field label={t('Nova função')} htmlFor={`${id}-r`} className="min-w-[12rem] flex-1">
            <V2Input id={`${id}-r`} value={nome} maxLength={TEAM_LIMITS.roleName} onChange={(e) => setNome(e.target.value)} />
          </V2Field>
          <V2Button type="submit" disabled={acao.isPending || nome.trim().length < 1}><Plus className="h-4 w-4" aria-hidden="true" /> {t('Criar')}</V2Button>
        </form>
      )}
    </V2Surface>
  );
}
