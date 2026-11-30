/**
 * PARIDADE cliente × servidor do MURAL: os limites que a tela mostra são os
 * que o servidor confere. Mudar num lado só faria a tela aceitar o que a
 * função recusa (ou esconder o que ela aceita).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as C from '@/modules/events/domain/wall.js';

const require = createRequire(import.meta.url);
const S = require('./eventWallPolicy.js');

describe('paridade do mural do evento', () => {
  it('os mesmos limites e listas', () => {
    ['WALL_TEXT_MAX', 'WALL_COMMENT_MAX', 'WALL_PHOTOS_MAX', 'WALL_PAGE', 'WALL_REPORTS_TO_HIDE', 'WALL_POST_MODES', 'WALL_KINDS'].forEach((k) => {
      expect(S[k], k).toEqual(C[k]);
    });
    expect(S.wallPhotoFolder('u1')).toBe(`uploads/u1/${C.WALL_PHOTO_FOLDER}/`);
  });
});
