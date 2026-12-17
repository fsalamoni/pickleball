/**
 * O que a tela diz da leitura do robô conferidor (docs/64 §8b). A leitura vem
 * do servidor (`functions/proofReader.js`); aqui só a apresentação: quais
 * motivos o atleta vê na hora (o valor é comparado de novo com o que está
 * digitado AGORA) e o selo que a organização vê em cada comprovante.
 */
import { tk } from '@/core/i18n';

/** Os motivos que merecem um aviso a quem envia (o resto fica só para a organização). */
export const ROBOT_SENDER_ISSUES = ['unreadable', 'amount_differs', 'key_differs', 'e2e_reused', 'date_future'];

export const ROBOT_ISSUE_LABELS = {
  unreadable: tk('Não conseguimos ler este comprovante. Tire outra foto, reta e com boa luz, ou envie o PDF do banco.'),
  amount_differs: tk('O comprovante mostra {lido}, e você digitou {digitado}.'),
  amount_unread: tk('O robô não achou o valor.'),
  key_differs: tk('A chave Pix do comprovante não é a da organização.'),
  name_differs: tk('O nome de quem recebeu não é o da organização.'),
  e2e_reused: tk('Este mesmo Pix já foi enviado em outro comprovante.'),
  e2e_unread: tk('O robô não achou o código da transação Pix.'),
  date_future: tk('A data do comprovante está no futuro.'),
  date_old: tk('O comprovante é de mais de 6 meses atrás.'),
};

/** Os motivos do aviso de quem envia, com o valor que está digitado agora. */
export function robotSenderIssues(check, typedCents) {
  if (!check) return [];
  const base = (check.issues || []).filter((i) => i !== 'amount_differs' && ROBOT_SENDER_ISSUES.includes(i));
  const lido = check.amount_cents;
  const difere = lido != null && typedCents > 0 && lido !== typedCents;
  return difere ? [...base, 'amount_differs'] : base;
}

/** O selo da organização: o que o robô achou, em uma palavra. */
export function robotSeal(check) {
  if (!check) return null;
  if (check.status === 'ok') return { tone: 'green', label: tk('Conferido pelo robô: confere') };
  if (check.status === 'diverge') return { tone: 'amber', label: tk('Conferido pelo robô: confira') };
  if (check.status === 'partial') return { tone: 'neutral', label: tk('Conferido pelo robô: leitura parcial') };
  return { tone: 'neutral', label: tk('O robô não conseguiu ler') };
}
