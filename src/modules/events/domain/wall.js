/**
 * Mural do evento — os limites que a TELA mostra. A régua que vale é a do
 * servidor (`functions/eventWallPolicy.js`); a paridade
 * (`functions/eventWall.parity.test.js`) reprova limite mudado num lado só.
 */
export const WALL_TEXT_MAX = 2000;
export const WALL_COMMENT_MAX = 1000;
export const WALL_PHOTOS_MAX = 10;
export const WALL_PAGE = 20;
export const WALL_REPORTS_TO_HIDE = 3;
export const WALL_POST_MODES = Object.freeze(['all', 'organizers']);
export const WALL_KINDS = Object.freeze(['club_event', 'game_day']);

/** Pasta do Storage das fotos do mural (`uploadImage` com `folder`). */
export const WALL_PHOTO_FOLDER = 'mural';
