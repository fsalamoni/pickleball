# `athletes/` — Diretório de atletas

Perfis públicos pesquisáveis (`athlete_profiles`, `directory_listed`).

## Status
- **Páginas V2**: `V2Athletes`, `V2AthleteProfile`
- **Services**: `athleteService` (syncAthleteProfile, listAthletes, getAthlete, removeAthleteProfile)
- **Domain**: `publicProfile.js` (puro, testado)
- **Minha área** (flag `user_hub`): `domain/userArea.js` (`userAreaPending`, `userAreaSections`) + telas em `src/v2/components/userArea/`. Ver `docs/41-MINHA-AREA.md`
- **Exportação** ("Baixar meus dados"): `domain/dataExport.js`; com `training_center`, leva o Centro de Treino
- **Tests**: ~30

## Schema
- `athlete_profiles/{uid}` — `directory_listed: bool`, espelho de `users/{uid}`. `syncAthleteProfile` relê o `users/{uid}` gravado (ele vence o perfil recebido) e `restoreAthleteProfileFromUserDoc` mantém os clubes. Nome no diretório igual ao começo do e-mail = espelho velho da mesma conta, não um segundo cadastro (`docs/05-DATA-MODEL.md` § athlete_profiles)
- Telefone, e-mail e endereço só entram com a marca `*_public`, e a **regra** confere (no espelho e, para o dono, no `users/{uid}`). Todo escritor do espelho apaga o contato desligado (`comContatosPrivadosApagados`) — escrita que o mantém é recusada. Prova: `tests/rules/athleteContacts.rules.test.js`

## Encontrar jogadores por esporte (multi esportes, etapa 4)
- `domain/sportPlayers.js` (`sportPlayers`): quem marcou o esporte no espelho público, com o nível declarado nele e a distância para o meu. Não lê ranking, rating nem DUPR (guarda `multiEsportes.test.js`). A tela é `v2/components/sports/SportPlayersFinder.jsx`, montada em `V2FindPlayers` quando o esporte escolhido não é pickleball. Ver `docs/62-MULTI-ESPORTES.md` §5E

## Hooks
```js
import { useAthletes } from '@/modules/athletes/hooks/useAthletes';
import { useAthlete } from '@/modules/athletes/hooks/useAthletes';
```

## Onde achar mais
- `docs/06-MODULES.md` § athletes
- `docs/05-DATA-MODEL.md` § Identidade
- `docs/09-UX-ANALYSIS/04-atleta.md` (ATL-*)
