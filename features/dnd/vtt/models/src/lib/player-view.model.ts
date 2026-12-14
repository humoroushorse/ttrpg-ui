/** go_dnd's VttViewing: whom a DM is seeing the table as, and where that player really is */
export interface VttViewingSchema {
  /** a new player's is made up for each read */
  user_id: string;
  /** their scene; null while the table has none */
  scene_id: string | null;
  /** the DM's curtain is down for them; the view shows the scene anyway */
  curtained: boolean;
}

/** Whom a DM views the table as: one of the players, or a new player (userId null) */
export interface DndViewAs {
  userId: string | null;
  name: string;
}

/** view_as for a member with no characters */
export const VIEW_AS_NEW_PLAYER = 'new';

export const NEW_PLAYER: DndViewAs = { userId: null, name: 'a new player' };
