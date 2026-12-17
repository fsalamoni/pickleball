/**
 * PAGAR PELO PIX (docs/64 §5 e docs/59 §6) — o bloco de pagamento da sacola
 * do torneio e da participação no evento, um só:
 *   - o QR grande (a imagem que a organização enviou, se enviou; senão o QR
 *     gerado com o valor certo desta pessoa);
 *   - o "Pix copia e cola" INTEIRO num campo que quebra em linhas (nunca
 *     cortado nem vazando do cartão), com o botão de copiar embaixo;
 *   - o recebedor.
 * No celular o código vem antes do QR: ninguém lê o QR com a câmera do próprio
 * aparelho. Sem código nem imagem, nada aparece.
 */
import React from 'react';
import { Check, Copy, QrCode } from 'lucide-react';
import { useClipboard } from '@/core/lib/useClipboard';
import { useQrDataUrl } from '@/v2/components/federations/federationUi';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { safeHttpUrl } from '@/core/domain/externalUrl';
import { t } from '@/core/i18n';

export default function PixPayBox({ payload, qrImageUrl = '', amountCents = 0, receiver = '', idPrefix = 'pix' }) {
  const { copy, copied } = useClipboard();
  const gerado = useQrDataUrl(qrImageUrl ? '' : payload, { width: 320 });
  // A imagem da organização vence o QR gerado: foi escolha de quem recebe.
  const imagem = safeHttpUrl(qrImageUrl);
  if (!payload && !imagem) return null;
  const Icone = copied ? Check : Copy;
  const linhas = Math.min(6, Math.max(3, Math.ceil(String(payload || '').length / 38)));

  return (
    <div className="grid gap-4 rounded-2xl border border-gray-100 bg-paper-pure p-4 sm:grid-cols-[auto_1fr] sm:items-start">
      <figure className="order-2 mx-auto space-y-2 text-center sm:order-1">
        {imagem || gerado
          ? <img src={imagem || gerado} alt={t('QR Pix para pagar')} className="h-48 w-48 rounded-2xl bg-white object-contain p-2 shadow-sm ring-1 ring-gray-100" />
          : <span className="flex h-48 w-48 items-center justify-center rounded-2xl bg-paper"><QrCode className="h-8 w-8 text-gray-500" aria-hidden="true" /></span>}
        <figcaption className="max-w-[12rem] text-xs text-gray-500">
          {imagem ? t('QR da organização: confira o valor de {valor} no app do banco.', { valor: formatBrlCents(amountCents) }) : t('Leia com o app do banco. O valor já vai preenchido.')}
        </figcaption>
      </figure>

      {payload ? (
        <div className="order-1 min-w-0 space-y-2 sm:order-2">
          <label htmlFor={`${idPrefix}-copia-e-cola`} className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Pix copia e cola')}</label>
          <textarea
            id={`${idPrefix}-copia-e-cola`}
            readOnly
            rows={linhas}
            value={payload}
            onFocus={(e) => e.target.select()}
            className="block w-full resize-none rounded-xl border border-gray-200 bg-paper px-3 py-2 font-mono text-xs leading-relaxed text-ink [overflow-wrap:anywhere] focus:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          />
          <button type="button"
            onClick={() => copy(payload, t('Código Pix copiado. Cole no app do banco.'), t('Não foi possível copiar. Toque no código, selecione tudo e copie.'))}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
          >
            <Icone className="h-4 w-4" aria-hidden="true" />
            {copied ? t('Copiado') : t('Copiar código Pix')}
          </button>
          <p className="text-xs text-gray-500">{t('No app do banco: Pix → Pix copia e cola → cole o código e confirme {valor}.', { valor: formatBrlCents(amountCents) })}</p>
          {receiver && <p className="text-xs text-gray-500">{t('Recebedor: {nome}', { nome: receiver })}</p>}
        </div>
      ) : (
        <div className="order-1 space-y-1 text-sm sm:order-2">
          <p className="font-semibold text-ink">{t('Pague {valor} lendo o QR com o app do banco.', { valor: formatBrlCents(amountCents) })}</p>
          {receiver && <p className="text-xs text-gray-500">{t('Recebedor: {nome}', { nome: receiver })}</p>}
        </div>
      )}
    </div>
  );
}
