import React, { createContext, useState, useContext, useEffect } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail as fbSendPasswordResetEmail,
  updateProfile as fbUpdateProfile,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, googleProvider, appleProvider, db, firebaseDisabledReason } from '@/core/config/firebase';
import { logger } from '@/core/lib/logger';
import { createAuditLog } from '@/core/services/auditService';
// O serviço de inscrições (e o domínio inteiro do torneio que ele importa) só
// baixa na hora de usar: no pacote inicial ele pesava dezenas de kB.
// 🐞 Nunca lança: uma inscrição que a regra recusasse derrubava o login antes
// de carregar o perfil, e o espelho público (`athlete_profiles`) nunca mais era
// atualizado — o atleta ficava no diretório com o nome do e-mail.
const claimProvisionalRegistrationsForUser = async (...args) => {
  try {
    return await (
      await import('@/modules/tournament/services/registrationService')
    ).claimProvisionalRegistrationsForUser(...args);
  } catch (err) {
    logger.error('Falha ao reivindicar inscrições provisórias (o login segue):', err);
    return { claimed: 0, byEmail: {} };
  }
};
import { syncAthleteProfile } from '@/modules/athletes/services/athleteService';
import { isOwnerEmail } from '@/core/config/owners';
import { t, fmtData, idiomaAtivo } from '@/core/i18n';

const AuthContext = createContext(null);

// Mantido como alias para compat com código legado.
const isPlatformOwnerEmail = isOwnerEmail;

/** Traduz os códigos de erro do Firebase Auth em mensagens claras (pt-BR). */
/** O que a pessoa suspensa/bloqueada lê ao ser deslogada. */
function mensagemDeContaFechada(perfil) {
  const ate = Number(perfil?.status_until);
  const fechada = perfil?.account_status === 'blocked'
    ? t('Esta conta foi bloqueada.')
    : perfil?.account_status === 'suspended' && ate
      ? t('Esta conta está suspensa até {data}.', { data: fmtData(new Date(ate), { timeZone: 'America/Sao_Paulo' }) })
      : t('Esta conta está suspensa.');
  const motivo = perfil?.status_reason ? ` ${t('Motivo: {motivo}.', { motivo: perfil.status_reason })}` : '';
  return `${fechada}${motivo} ${t('Fale com o suporte se achar que é um engano.')}`;
}

function mapAuthError(error, fallback = t('Não foi possível entrar. Tente novamente.')) {
  switch (error?.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return t('Login cancelado. Tente novamente.');
    case 'auth/popup-blocked':
      return t('Pop-up bloqueado pelo navegador. Libere os pop-ups e tente de novo.');
    case 'auth/network-request-failed':
      return t('Erro de conexão. Verifique sua internet.');
    case 'auth/operation-not-supported-in-this-environment':
      return t('Seu navegador não suporta este login. Tente abrir em outro navegador.');
    case 'auth/web-storage-unsupported':
      return t('Seu navegador bloqueou o armazenamento necessário para entrar.');
    case 'auth/unauthorized-domain':
      return t('Domínio não autorizado para login.');
    case 'auth/invalid-email':
      return t('E-mail inválido.');
    case 'auth/user-disabled':
      return t('Esta conta está suspensa ou bloqueada. Fale com o suporte para saber o motivo.');
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return t('E-mail ou senha incorretos.');
    case 'auth/missing-password':
      return t('Informe a senha.');
    case 'auth/email-already-in-use':
      return t('Já existe uma conta com este e-mail. Faça login em vez de criar uma nova.');
    case 'auth/weak-password':
      return t('A senha precisa ter ao menos 6 caracteres.');
    case 'auth/too-many-requests':
      return t('Muitas tentativas. Aguarde alguns minutos e tente novamente.');
    case 'auth/account-exists-with-different-credential':
      return t('Este e-mail já está vinculado a outro método de login. Entre pelo método usado originalmente.');
    case 'auth/operation-not-allowed':
      return t('Este método de login não está habilitado. Contate o organizador.');
    case 'auth/configuration-missing':
      return firebaseDisabledReason || t('Login indisponível neste ambiente.');
    default:
      return fallback;
  }
}

/**
 * Credita a indicação pendente no primeiro login de uma conta nova.
 *
 * Isolado e silencioso de propósito: import dinâmico (não pesa o bundle do
 * login) e qualquer erro é engolido — indicação é bônus, jamais caminho
 * crítico de autenticação. Sem código pendente (feature desligada, ou
 * cadastro direto), não faz absolutamente nada.
 *
 * @param {string} uid
 */
function creditPendingReferral(uid) {
  (async () => {
    try {
      const { readPendingReferral, clearPendingReferral } =
        await import('@/modules/progression/domain/referralCapture');
      const code = readPendingReferral();
      if (!code) return;
      const { claimReferralForNewUser } =
        await import('@/modules/progression/services/referralService');
      await claimReferralForNewUser({ refereeUid: uid, code });
      clearPendingReferral();
    } catch (err) {
      logger.warn('[referral] não foi possível creditar a indicação', err);
    }
  })();
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState(null);
  // "Ver como usuário": um admin da plataforma pode se ver como usuário comum
  // (sem poderes de admin) para conferir a experiência. Só afeta a visão do
  // próprio admin; persistido localmente.
  const [viewAsUser, setViewAsUserState] = useState(() => {
    try { return localStorage.getItem('v2_view_as_user') === '1'; } catch { return false; }
  });
  const setViewAsUser = (next) => {
    setViewAsUserState(next);
    try { localStorage.setItem('v2_view_as_user', next ? '1' : '0'); } catch { /* ignore */ }
  };
  const toggleViewAsUser = () => setViewAsUser(!viewAsUser);

  useEffect(() => {
    if (!auth || !db) {
      setUser(null);
      setUserProfile(null);
      setIsAuthenticated(false);
      setIsLoadingAuth(false);
      return undefined;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          setUser(firebaseUser);
          setIsAuthenticated(true);

          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userDoc = await getDoc(userDocRef);

          if (userDoc.exists()) {
            const existingProfile = userDoc.data();
            // Conta suspensa/bloqueada pelo admin: o login já está desligado no
            // Firebase Auth, mas uma sessão aberta ainda vale até o token vencer.
            // Aqui ela acaba agora, com o motivo que o admin escreveu.
            if (['suspended', 'blocked'].includes(existingProfile.account_status)) {
              await firebaseSignOut(auth);
              setUser(null);
              setUserProfile(null);
              setIsAuthenticated(false);
              setAuthError({
                type: 'signin_error',
                code: 'auth/user-disabled',
                message: mensagemDeContaFechada(existingProfile),
              });
              return;
            }
            const autoAdminUpdates = isPlatformOwnerEmail(firebaseUser.email)
              ? { role: 'platform_admin', can_create_pools: true }
              : {};
            await setDoc(
              userDocRef,
              { ...autoAdminUpdates, last_login: serverTimestamp(), updated_at: serverTimestamp() },
              { merge: true },
            );
            const mergedProfile = { uid: firebaseUser.uid, ...existingProfile, ...autoAdminUpdates };
            await claimProvisionalRegistrationsForUser(firebaseUser, mergedProfile, { aliasEmails: mergedProfile.claim_alias_emails });
            setUserProfile(mergedProfile);
            // Mantém o diretório público de atletas atualizado (best-effort,
            // não bloqueia o login; respeita as preferências de privacidade).
            syncAthleteProfile(firebaseUser, mergedProfile);
          } else {
            const isOwner = isPlatformOwnerEmail(firebaseUser.email);
            const newProfile = {
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              full_name: firebaseUser.displayName || '',
              platform_name: firebaseUser.displayName || '',
              birth_date: '',
              birth_date_at: null,
              phone: '',
              pickleball_experience: '',
              photo_url: firebaseUser.photoURL || '',
              // Campos da comunidade (diretório de atletas / clubes).
              gender: '',
              city: '',
              state: '',
              address: '',
              // Preferências de privacidade (padrão: contatos privados).
              phone_public: false,
              email_public: false,
              address_public: false,
              // Aparece no diretório de atletas por padrão.
              directory_listed: true,
              role: isOwner ? 'platform_admin' : 'user',
              can_create_pools: isOwner,
              created_at: serverTimestamp(),
              updated_at: serverTimestamp(),
              last_login: serverTimestamp(),
            };
            await setDoc(userDocRef, newProfile);
            await claimProvisionalRegistrationsForUser(firebaseUser, newProfile, { aliasEmails: newProfile.claim_alias_emails });
            setUserProfile(newProfile);
            syncAthleteProfile(firebaseUser, newProfile);
            // Conta nova: se veio de um link de convite (/r/CODIGO), credita a
            // indicação. Best-effort e sem await — como o sync do diretório
            // acima, NUNCA pode atrasar ou derrubar a entrada de quem acabou
            // de criar a conta. Sem código pendente (feature desligada, ou
            // cadastro direto), não faz absolutamente nada.
            creditPendingReferral(firebaseUser.uid);
            logger.info('New user profile created:', firebaseUser.uid);
          }
        } else {
          setUser(null);
          setUserProfile(null);
          setIsAuthenticated(false);
        }
      } catch (error) {
        logger.error('Error in auth state change:', error);
        setAuthError({ type: 'profile_error', message: error.message, code: error.code });
      } finally {
        setIsLoadingAuth(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const requireAuthReady = (provider) => {
    if (!auth || (provider && !provider.ok)) {
      const error = {
        type: 'signin_error',
        message: firebaseDisabledReason || t('Login indisponível neste ambiente.'),
        code: 'auth/configuration-missing',
      };
      setAuthError(error);
      throw new Error(error.message);
    }
  };

  const runSignIn = async (fn) => {
    try {
      setAuthError(null);
      return await fn();
    } catch (error) {
      setAuthError({ type: 'signin_error', message: mapAuthError(error), code: error.code });
      throw error;
    }
  };

  const signInWithGoogle = async () => {
    requireAuthReady({ ok: Boolean(googleProvider) });
    return runSignIn(() => signInWithPopup(auth, googleProvider));
  };

  const signInWithApple = async () => {
    requireAuthReady({ ok: Boolean(appleProvider) });
    return runSignIn(() => signInWithPopup(auth, appleProvider));
  };

  const signInWithEmailPassword = async (email, password) => {
    requireAuthReady();
    return runSignIn(() =>
      signInWithEmailAndPassword(auth, String(email || '').trim(), password));
  };

  const registerWithEmailPassword = async (email, password, name = '') => {
    requireAuthReady();
    return runSignIn(async () => {
      const cred = await createUserWithEmailAndPassword(auth, String(email || '').trim(), password);
      const displayName = String(name || '').trim();
      if (displayName) {
        // Best-effort: nome de exibição na conta de auth. O perfil no Firestore
        // é criado pelo onAuthStateChanged; a vinculação por e-mail das
        // inscrições provisórias acontece lá, igual aos demais provedores.
        try {
          await fbUpdateProfile(cred.user, { displayName });
          await setDoc(
            doc(db, 'users', cred.user.uid),
            { full_name: displayName, platform_name: displayName, updated_at: serverTimestamp() },
            { merge: true },
          );
          // O login (onAuthStateChanged) já espelhou o cadastro ainda sem nome
          // — o diretório mostraria o começo do e-mail até a próxima entrada.
          await syncAthleteProfile(cred.user);
        } catch {
          // não bloqueia o cadastro se o nome não puder ser salvo agora
        }
      }
      return cred;
    });
  };

  const sendPasswordReset = async (email) => {
    requireAuthReady();
    const endereco = String(email || '').trim();
    // Com o e-mail da plataforma configurado (Painel admin → Comunicações),
    // o link sai pelo domínio dela, no idioma da pessoa. Qualquer falha cai
    // no e-mail do Firebase, como sempre. Import dinâmico: fora do pacote inicial.
    try {
      const { requestPasswordResetEmail } = await import('@/modules/messaging/services/messagingService');
      const r = await requestPasswordResetEmail(endereco, idiomaAtivo());
      if (r?.handled) return undefined;
    } catch { /* segue pelo Firebase */ }
    return runSignIn(() => fbSendPasswordResetEmail(auth, endereco));
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setUserProfile(null);
    setIsAuthenticated(false);
  };

  const updateUserProfile = async (updates) => {
    if (!user) throw new Error('No user logged in');
    const userDocRef = doc(db, 'users', user.uid);
    await setDoc(
      userDocRef,
      { ...updates, updated_at: serverTimestamp() },
      { merge: true },
    );
    await createAuditLog({
      action: 'user_profile_updated',
      actor: user,
      userId: user.uid,
      userName: updates.platform_name || userProfile?.platform_name || user.displayName || user.email,
      userEmail: user.email,
      details: { changed_fields: Object.keys(updates) },
    });
    await claimProvisionalRegistrationsForUser(user, { ...userProfile, ...updates }, { aliasEmails: updates.claim_alias_emails || userProfile?.claim_alias_emails });
    const nextProfile = { ...userProfile, ...updates };
    setUserProfile(nextProfile);
    // Reflete imediatamente as mudanças (inclusive privacidade) no diretório.
    await syncAthleteProfile(user, nextProfile);
  };

  // Relê o cadastro do banco. Usado quando o SERVIDOR muda campos da conta
  // (ex.: vínculo com o DUPR grava ID, rating e selo): sem isso, o próximo
  // "salvar perfil" regravaria o valor velho do contexto no espelho público.
  const refreshUserProfile = async () => {
    if (!user) return;
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) setUserProfile((prev) => ({ ...(prev || {}), uid: user.uid, ...snap.data() }));
  };

  const value = {
    user,
    userProfile,
    isAuthenticated,
    isLoadingAuth,
    authError,
    // Auth disponível quando o Firebase está configurado: e-mail/senha funciona
    // sem provedor OAuth; Google/Apple têm flags próprias para exibir os botões.
    isAuthAvailable: Boolean(auth && db),
    isGoogleAvailable: Boolean(auth && googleProvider && db),
    isAppleAvailable: Boolean(auth && appleProvider && db),
    authUnavailableReason: firebaseDisabledReason,
    signInWithGoogle,
    signInWithApple,
    signInWithEmailPassword,
    registerWithEmailPassword,
    sendPasswordReset,
    signOut,
    updateUserProfile,
    refreshUserProfile,
    // Admin EFETIVO: respeita o modo "ver como usuário" — assim todo o app
    // (nav, rotas, permissões de UI) trata o admin como usuário comum quando
    // o modo está ativo. O admin REAL é exposto à parte, só para o botão.
    isPlatformAdmin: userProfile?.role === 'platform_admin' && !viewAsUser,
    isRealPlatformAdmin: userProfile?.role === 'platform_admin',
    canCreatePools: !viewAsUser && (userProfile?.role === 'platform_admin' || userProfile?.can_create_pools === true),
    viewAsUser,
    setViewAsUser,
    toggleViewAsUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
