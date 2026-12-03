/**
 * De onde a ORGANIZAÇÃO escolhe quem inscrever numa modalidade.
 *
 * Fora de um provedor (o torneio comum), nada muda: só o admin da plataforma
 * tem a lista de atletas (`ModalityRegistrationDialog`). Dentro do torneio de
 * um EVENTO de clube (docs/59 §12), a gestão do evento põe aqui os
 * participantes do evento — e quem organiza inscreve qualquer um deles, com a
 * conta ligada desde a inscrição (sem e-mail inventado).
 *
 * Valor: `{ label, people: [{ uid, name, leveling_level, competition_gender, photo_url, city, state }], isLoading, isError }`.
 */
import { createContext, useContext } from 'react';

export const RegistrationPeopleContext = createContext(null);

export function useRegistrationPeople() {
  return useContext(RegistrationPeopleContext);
}
