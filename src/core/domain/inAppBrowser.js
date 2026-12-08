/**
 * O link foi aberto DENTRO de um aplicativo (Instagram, Facebook, TikTok,
 * LinkedIn, Snapchat, Line ou uma WebView do Android)?
 *
 * 🐞 Ali o Google recusa o login ("403 disallowed_useragent"): quem chegava
 * por um convite compartilhado no Instagram tocava em "Continuar com Google",
 * via a página de erro do Google e não tinha como entrar. E-mail e senha
 * funcionam ali; o login do Google, só no navegador do celular.
 */
const EMBUTIDO = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|musical_ly|Bytedance|TikTok|LinkedInApp|Snapchat|\bLine\/|; wv\)/i;

export function isInAppBrowser(userAgent = '') {
  return EMBUTIDO.test(String(userAgent || ''));
}
