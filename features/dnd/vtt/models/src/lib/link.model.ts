/** What players get of a link: hidden (only the DMs see it), shown (they see it), usable (they go through too) */
export type DndLinkPlayers = 'hidden' | 'shown' | 'usable';

/** 0: where it was made from; 1: the far end */
export type DndLinkSide = 0 | 1;

/** A link's tile on the map, in Material Icons (whose door_open is Material Symbols only): a door ajar */
export const DND_LINK_ICON = 'meeting_room';

export const LINK_PLAYERS: Readonly<Record<DndLinkPlayers, string>> = {
  hidden: 'Hidden from players',
  shown: 'Shown to players',
  usable: 'Shown, players use it',
};

/** go_dnd's VttSceneLinkEnd */
export interface VttSceneLinkEnd {
  side: DndLinkSide;
  scene_id: string;
  /** null on an unfinished far end, until the DM clicks its tile */
  x: number | null;
  y: number | null;
  /** where it goes, as read on this end ("Upstairs") */
  description: string;
}

/**
 * go_dnd's VttSceneLink: one tile to another. DMs get both ends; players a finished link that isn't hidden, with only
 * its ends on their scene
 */
export interface VttSceneLink {
  id: string;
  players: DndLinkPlayers;
  /** a move ending on its tile sends the token through, for whoever may send it */
  through_on_arrival: boolean;
  ends: VttSceneLinkEnd[];
}

/** link.add, on the scene of its first end */
export interface DndLinkAdd {
  x: number;
  y: number;
  description: string;
  far_scene_id: string;
  far_description: string;
  players?: DndLinkPlayers;
  through_on_arrival?: boolean;
}

/** link.update: what players get, or one end's tile (sent on that end's scene) or description */
export interface DndLinkChange {
  players?: DndLinkPlayers;
  through_on_arrival?: boolean;
  end?: DndLinkSide;
  x?: number;
  y?: number;
  description?: string;
}

/** link.go, on the token's scene: the token, on one of the link's tiles, goes to the other end */
export interface DndLinkGo {
  link_id: string;
  token_id: string;
}

export interface VttLinkPayload {
  link: VttSceneLink;
}

export interface VttLinkRemovedPayload {
  link_id: string;
}

/** Both ends have their tile: only then do players see it, or anything go through */
export function linkFinished(link: VttSceneLink): boolean {
  return link.ends.length === 2 && link.ends.every((end) => end.x !== null && end.y !== null);
}

/** Whether a link has an end on the scene: the scene's state and its events keep only these */
export function linkOnScene(link: VttSceneLink, sceneId: string): boolean {
  return link.ends.some((end) => end.scene_id === sceneId);
}

/** The end that isn't this one */
export function otherEnd(link: VttSceneLink, side: DndLinkSide): VttSceneLinkEnd | null {
  return link.ends.find((end) => end.side !== side) ?? null;
}

/** One end of a trip through a link: x, y the tile it went in at, or where it landed */
export interface VttWentEnd {
  scene_id: string;
  x: number;
  y: number;
  /** that end's, as read there; empty for a player when it's another scene's, or the link is hidden from them */
  description: string;
}

/** token.went: a token went through a link, on the scene it left and the one it reached */
export interface VttTokenWentPayload {
  token_id: string;
  link_id: string;
  from: VttWentEnd;
  to: VttWentEnd;
}
