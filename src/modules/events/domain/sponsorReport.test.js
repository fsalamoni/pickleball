import { describe, it, expect } from 'vitest';
import { sponsorReportLines } from './sponsorReport';

const P = {
  name: 'Loja do Saque', type: 'sponsor', tier: 'Ouro', money: 'receive', status: 'closed', show_public: true, presents: 'modality',
  installments: [{ id: 'p1', due: '2026-12-01', amount_cents: 100000, paid_at: '2026-12-01' }, { id: 'p2', due: '2027-01-01', amount_cents: 50000 }],
  counterparts: [{ id: 'c1', text: 'Logo na camiseta', done_at: '2026-12-10' }, { id: 'c2', text: 'Post no Instagram' }],
};
const money = (c) => `R$ ${c / 100}`;

describe('relatório ao patrocinador', () => {
  it('junta o combinado, o entregue e os números do evento e da modalidade', () => {
    const l = sponsorReportLines({
      partner: P, title: 'Open', hoje: '2026-12-17', money, date: (d) => d,
      numbers: { going: 40, registrations: 30, athletes: 52, modalities: 4, matches_played: 61, modality: { name: 'Mista 3.5', registrations: 8, athletes: 16, matches_played: 12 } },
    });
    expect(l[0]).toContain('Open');
    expect(l.join('\n')).toContain('Mista 3.5');
    expect(l).toContain('Investimento: R$ 1500 · recebido R$ 1000');
    expect(l).toContain('✓ Logo na camiseta — entregue em 2026-12-10');
    expect(l).toContain('○ Post no Instagram');
    expect(l).toContain('61 jogo(s) disputado(s)');
  });

  it('sem números (a contagem falhou) não inventa zeros', () => {
    const l = sponsorReportLines({ partner: { ...P, presents: '', counterparts: [] }, title: 'Open', hoje: '2026-12-17', money });
    expect(l.join('\n')).not.toContain('Números do evento');
    expect(l.join('\n')).not.toContain('jogo(s)');
  });
});
