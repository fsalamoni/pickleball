import { describe, it, expect } from 'vitest';
import R from './proofReader.js';

const NUBANK = `Comprovante de transferência
17 DEZ 2026 - 14:32:10
Valor
R$ 120,00
Tipo de transferência
Pix
Destino
Nome
Federação Gaúcha de Pickleball
CNPJ
12.345.678/0001-90
Chave Pix
fgp@exemplo.com.br
Origem
Nome
Maria Silva
ID da transação:
E1820360020261217173212345678901`;

const ITAU = `pix enviado
valor: R$ 1.250,00
tarifa: R$ 0,00
data da transferência: 05/12/2026
para: JOAO P SOUZA
chave: ***.456.789-**
autenticação
E60701190 202612051030 ABCDEF12345`;

describe('proofReader', () => {
  it('lê valor, data, chave e E2E de um comprovante típico', () => {
    const r = R.conferir(NUBANK, { informed_cents: 12000, pix_key: 'fgp@exemplo.com.br', receiver_name: 'Federação Gaúcha de Pickleball', now: Date.parse('2026-12-17T20:00:00-03:00') });
    expect(r.amount_cents).toBe(12000);
    expect(r.date).toBe('2026-12-17');
    expect(r.e2e).toBe('E1820360020261217173212345678901');
    expect(r.key_match).toBe(true);
    expect(r.name_match).toBe(true);
    expect(r.status).toBe('ok');
    expect(r.issues).toEqual([]);
  });

  it('valor diferente do digitado e chave mascarada que não bate', () => {
    const r = R.conferir(ITAU, { informed_cents: 125000, pix_key: '111.222.333-44', now: Date.parse('2026-12-17T12:00:00-03:00') });
    expect(r.amount_cents).toBe(125000);
    expect(r.date).toBe('2026-12-05');
    expect(r.e2e).toBe('E60701190202612051030ABCDEF12345');
    expect(r.key_match).toBe(false);
    expect(r.issues).toContain('key_differs');
    expect(r.status).toBe('diverge');
    const r2 = R.conferir(ITAU, { informed_cents: 100000, pix_key: '123.456.789-00' });
    expect(r2.key_match).toBe(true);
    expect(r2.issues).toContain('amount_differs');
  });

  it('a tarifa não é lida como valor', () => {
    expect(R.lerValor('Tarifa R$ 2,50\nValor pago R$ 80,00')).toBe(8000);
  });

  it('texto sem nada legível vira "não deu para ler"', () => {
    const r = R.conferir('@@## ~~ img_0021', { informed_cents: 5000 });
    expect(r.status).toBe('unreadable');
    expect(r.issues).toEqual(['unreadable']);
  });

  it('data no futuro ou muito antiga é apontada', () => {
    const now = Date.parse('2026-12-17T12:00:00-03:00');
    expect(R.conferir('Valor R$ 10,00\n20/12/2026', { informed_cents: 1000, now }).issues).toContain('date_future');
    expect(R.conferir('Valor R$ 10,00\n01/01/2026', { informed_cents: 1000, now }).issues).toContain('date_old');
  });

  it('datas por extenso e inválidas', () => {
    expect(R.lerData('Pago em 3 de março de 2026')).toBe('2026-03-03');
    expect(R.lerData('31/02/2026')).toBe(null);
  });

  it('E2E com O lido no lugar de 0 e mês impossível', () => {
    expect(R.lerE2E('E18236O2O2O261217173212345678901')).toBe('E1823602020261217173212345678901');
    expect(R.lerE2E('E18236020202613171732123456789XX')).toBe(null);
  });

  it('chave: e-mail, telefone com +55, aleatória e ausência', () => {
    expect(R.chaveConfere('FGP@Exemplo.com.br', 'fgp@exemplo.com.br')).toBe(true);
    expect(R.chaveConfere('+55 51 99999-8888', '(51) 99999-8888')).toBe(true);
    expect(R.chaveConfere('5d1c7a2e-0000-4000-8000-000000000001', '9a8b7c6d-1111-4222-9333-abcdefabcdef')).toBe(false);
    expect(R.chaveConfere(null, 'x@y.com')).toBe(null);
  });

  it('chave numa linha só (PDF) e o que não é chave depois de "Chave"', () => {
    expect(R.lerChave('Chave Pix fgp@exemplo.com.br Origem Nome Maria')).toBe('fgp@exemplo.com.br');
    expect(R.lerChave('Chave de autenticação 17/12/2026 14:32 ABC123')).toBe(null);
    expect(R.lerChave('Chave: 12.345.678/0001-90')).toBe('12.345.678/0001-90');
  });

  it('sem data escrita, a do código E2E; E2E já usado vira aviso', () => {
    const lido = R.ler('Valor R$ 30,00\nE1820360020261215173212345678901');
    expect(lido.date).toBe('2026-12-15');
    const r = R.avaliar(lido, { informed_cents: 3000, reused: true });
    expect(r.issues).toContain('e2e_reused');
    expect(r.status).toBe('diverge');
    expect(R.avaliar(lido, { informed_cents: 3000 }).status).toBe('ok');
  });

  it('sem chave nem nome cadastrados não aponta divergência', () => {
    const r = R.conferir('Valor R$ 50,00\n17/12/2026', { informed_cents: 5000 });
    expect(r.key_match).toBe(null);
    expect(r.name_match).toBe(null);
    expect(r.status).toBe('ok');
    expect(r.issues).toEqual(['e2e_unread']);
  });
});
