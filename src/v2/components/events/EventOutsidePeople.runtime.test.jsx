/**
 * Administradores e convidados de FORA no evento de clube (docs/59 §4.1 e
 * §8.1): o seletor junta membros do clube e atletas da plataforma, o
 * formulário de nome + e-mail chama o servidor, e quem espera o cadastro
 * aparece com o convite pronto para o e-mail e o WhatsApp.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const chamadas = [];
const mutacao = () => ({ isPending: false, mutateAsync: async (x) => { chamadas.push(x); return { status: 'pending' }; } });

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/clubs/hooks/useClubs', () => ({
  useClubMembers: () => ({ data: [{ id: 'c1_ana', user_id: 'ana', user_name: 'Ana', role: 'member' }], isLoading: false, isError: false }),
}));
vi.mock('@/modules/athletes/hooks/useAthletes', () => ({
  useAthletes: () => ({ data: [{ id: 'ana', platform_name: 'Ana' }, { id: 'bruno', platform_name: 'Bruno' }], isLoading: false, isError: false }),
  useAllAthletes: () => ({ data: [] }),
}));
vi.mock('@/modules/events/hooks/useEventManage', () => ({
  useSetEventAdmins: mutacao,
  useEventAdminEmail: mutacao,
  useEventGuestEmailAction: mutacao,
  useEventGuestEmails: () => ({ data: { people: [{ id: 'p1', name: 'Hugo', email: 'hugo@ex.com' }] }, isLoading: false, isError: false }),
}));

const { default: EventAdminsPanel } = await import('./EventAdminsPanel');
const { default: EventGuestEmailInvites } = await import('./EventOutsidePeople');

const EVENTO = { id: 'ev1', club_id: 'c1', created_by: 'org', title: 'Churrasco' };
let container, root;
beforeEach(() => {
  chamadas.length = 0;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const montar = async (el) => { await act(async () => { root.render(el); }); };
const digitar = (input, valor) => {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('administradores de fora', () => {
  it('o seletor junta membros e atletas, sem repetir, e o formulário chama pelo e-mail', async () => {
    await montar(<EventAdminsPanel event={EVENTO} role={{ owner: true, admins: [], pending_admins: [{ id: 'x1', name: 'Carla', email: 'carla@ex.com' }] }} />);
    expect(container.textContent).toContain('Do clube');
    expect(container.textContent).toContain('Da plataforma');
    expect(container.textContent.match(/Ana/g)).toHaveLength(1);
    expect(container.textContent).toContain('Bruno');
    expect(container.textContent).toContain('carla@ex.com');
    expect(container.querySelector('a[href^="mailto:carla@ex.com?subject="]')).toBeTruthy();
    expect(container.querySelector('a[href^="https://wa.me/?text="]').getAttribute('href')).toContain(encodeURIComponent('/login?next='));
    await act(async () => {
      digitar(container.querySelector('#evento-admin-fora-nome'), 'Duda');
      digitar(container.querySelector('#evento-admin-fora-email'), 'Duda@Ex.com');
    });
    await act(async () => { container.querySelector('form').requestSubmit(); });
    expect(chamadas).toEqual([{ action: 'admin_email_add', name: 'Duda', email: 'duda@ex.com' }]);
  });

  it('com 10 entre administradores e pendentes, não oferece mais ninguém', async () => {
    const pendentes = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, email: `p${i}@ex.com` }));
    await montar(<EventAdminsPanel event={EVENTO} role={{ owner: true, admins: [], pending_admins: pendentes }} />);
    expect(container.textContent).toContain('10 administradores');
    expect(container.querySelector('form')).toBeNull();
  });
});

describe('convidados de fora', () => {
  it('lista quem espera o cadastro e convida por nome e e-mail', async () => {
    await montar(<EventGuestEmailInvites event={EVENTO} />);
    expect(container.textContent).toContain('Hugo');
    expect(container.textContent).toContain('aguardando cadastro');
    await act(async () => {
      digitar(container.querySelector('#evento-convidado-fora-nome'), 'Ivo');
      digitar(container.querySelector('#evento-convidado-fora-email'), 'ivo@ex.com');
    });
    await act(async () => { container.querySelector('form').requestSubmit(); });
    expect(chamadas[0]).toEqual({ action: 'guest_email_add', name: 'Ivo', email: 'ivo@ex.com' });
  });
});
