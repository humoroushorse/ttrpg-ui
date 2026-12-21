import { HttpErrorResponse } from '@angular/common/http';
import { VttError, VttEvent, VttScene, VttTableLoad, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Data = DndVttModels.Vtt.DndTokenData;
type Token = VttToken<Data>;
type TableEvent = VttEvent<Data>;

/** D&D's table state in a load's `system` */
export interface DndTableSystem {
  settings: DndVttModels.Vtt.VttTableSettingsSchema;
  encounter: DndVttModels.Vtt.VttEncounterSchema | null;
  /** players: fights on other scenes they're in */
  fightsElsewhere: DndVttModels.Vtt.VttEncounterSchema[];
  /** the scene's areas the viewer may see */
  areas: DndVttModels.Areas.VttAreaSchema[];
  /** the scene's links the viewer may see */
  links: DndVttModels.Links.VttSceneLink[];
  /** the scene's shared measures, one a user */
  measures: DndVttModels.Measures.VttSharedMeasureSchema[];
  /** DMs: the curtain as it is */
  curtain: DndVttModels.Vtt.VttCurtainSchema | null;
  /** a player behind the curtain, and the characters they may change (their cards) */
  curtained: boolean;
  characterIds: string[];
  /** player view: whom a DM is seeing the table as, and where they really are */
  viewing: DndVttModels.PlayerView.VttViewingSchema | null;
  /** the campaign's active spells the viewer sees */
  activeSpells: DndVttModels.Spells.VttActiveSpellSchema[];
  /** the dice panel's last rolls the viewer may see, newest first */
  diceRolls: DndVttModels.Dice.VttDiceRollSchema[];
  play: DndVttModels.Dice.DndPlaySettings;
  clock: DndVttModels.Dice.VttClockSchema;
}

export function toScene(scene: DndVttModels.Vtt.VttSceneSchema): VttScene {
  return {
    id: scene.id,
    name: scene.name,
    background: scene.background_sources.map((b) => ({ url: b.url, type: b.type ?? null })),
    gridType: scene.grid_type,
    widthCells: scene.width_cells,
    heightCells: scene.height_cells,
    cellPx: scene.cell_px,
    gridOffset: { x: scene.grid_offset_x, y: scene.grid_offset_y },
    gridDistance: scene.grid_distance,
    gridUnits: scene.grid_units,
    gridColor: scene.settings.grid_color,
    gridOpacity: scene.settings.grid_opacity,
  };
}

/** "Goblin #3", "#3" (a name kept from players), or the name */
export function tokenLabel(token: Pick<DndVttModels.Vtt.VttTokenSchema, 'name' | 'number'>): string {
  const name = token.name.trim();
  if (token.number === null) return name;
  return name ? `${name} #${token.number}` : `#${token.number}`;
}

export function toToken(token: DndVttModels.Vtt.VttTokenSchema): Token {
  return {
    id: token.id,
    sceneId: token.scene_id,
    name: tokenLabel(token),
    imageUrl: token.image_url,
    cell: { x: token.x, y: token.y },
    sizeCells: token.size_cells,
    layer: token.layer === 'dm' ? 'gm' : 'tokens',
    canMove: token.can_move,
    data: {
      kind: token.kind,
      characterId: token.character_id,
      controllerCharacterId: token.controller_character_id,
      number: token.number,
      disposition: token.disposition,
      playerName: token.player_name ?? null,
      playerDisposition: token.player_disposition ?? null,
      monsterId: token.monster_id ?? null,
      seenBy: token.seen_by ?? 'everyone',
      health: token.health ?? null,
      away: token.away ?? false,
      awayIn: token.away_in ?? [],
      combat: null,
      casts: null,
    },
  };
}

export function toLoad(state: DndVttModels.Vtt.VttStateSchema): VttTableLoad<Data> {
  return {
    userId: state.user_id,
    role: state.role === 'dm' ? 'gm' : 'player',
    activeSceneId: state.active_scene_id ?? null,
    scene: state.scene ? toScene(state.scene) : null,
    tokens: state.tokens.map(toToken),
    seq: state.seq,
    memberScenes: (state.members ?? []).map((m) => ({ userId: m.user_id, sceneId: m.scene_id })),
    system: {
      settings: state.settings ?? DndVttModels.Vtt.DND_TABLE_SETTINGS_DEFAULT,
      encounter: state.encounter ?? null,
      fightsElsewhere: state.fights_elsewhere ?? [],
      areas: state.areas ?? [],
      links: state.links ?? [],
      measures: state.measures ?? [],
      curtain: state.curtain ?? null,
      curtained: state.curtained ?? false,
      characterIds: state.character_ids ?? [],
      viewing: state.viewing ?? null,
      activeSpells: state.active_spells ?? [],
      diceRolls: state.dice_rolls ?? [],
      play: state.play ?? DndVttModels.Dice.DND_PLAY_DEFAULT,
      clock: state.clock ?? DndVttModels.Dice.DND_CLOCK_DEFAULT,
    } satisfies DndTableSystem,
  };
}

/** What the core doesn't act on passes through as `system`; null when it can't be read */
export function toEvent(
  type: DndVttModels.Vtt.VttEventType,
  event: DndVttModels.Vtt.VttEventSchema,
): TableEvent | null {
  const base = { seq: event.seq ? event.seq : null, sceneId: event.scene_id ?? null, actorId: event.actor_id ?? null };
  const payload = event.payload as Record<string, unknown> | null;
  if (!payload || typeof payload !== 'object') return null;
  switch (type) {
    case 'token.added':
    case 'token.updated':
      return { ...base, type, token: toToken((payload as unknown as DndVttModels.Vtt.VttTokenPayload).token) };
    case 'token.moved': {
      const move = payload as unknown as DndVttModels.Vtt.VttMovePayload;
      return { ...base, type, tokenId: move.token_id, cell: { x: move.x, y: move.y } };
    }
    case 'token.removed':
      return { ...base, type, tokenId: (payload as unknown as DndVttModels.Vtt.VttRemovePayload).token_id };
    case 'token.can_move': {
      const { tokens } = payload as unknown as DndVttModels.Vtt.VttCanMovePayload;
      return { ...base, type, changes: tokens.map((t) => ({ tokenId: t.token_id, canMove: t.can_move })) };
    }
    case 'scene.updated':
      return { ...base, type, scene: toScene((payload as unknown as DndVttModels.Vtt.VttScenePayload).scene) };
    case 'scene.activated': {
      const { scene_id: activeSceneId } = payload as unknown as DndVttModels.Vtt.VttActivatedPayload;
      return { ...base, type, activeSceneId: activeSceneId ?? null };
    }
    case 'scene.trashed':
      return { ...base, type, sceneIds: (payload as unknown as DndVttModels.Vtt.VttTrashPayload).scene_ids };
    case 'scene.reset':
      return { ...base, type };
    case 'member.moved': {
      const moved = payload as unknown as DndVttModels.Vtt.VttMemberMovedPayload;
      return { ...base, type, userId: moved.user_id, toSceneId: moved.scene_id ?? null };
    }
    case 'ping': {
      const ping = payload as unknown as DndVttModels.Vtt.VttPingPayload;
      return { ...base, seq: null, actorId: ping.user_id ?? base.actorId, type, at: { x: ping.x, y: ping.y } };
    }
    case 'reload': {
      const { reason } = payload as unknown as DndVttModels.Vtt.VttReloadPayload;
      return { ...base, seq: null, type, reason: reason ?? '' };
    }
    default:
      return { ...base, type: 'system', name: type, payload };
  }
}

/** status 0: no answer */
export function toVttError(error: unknown): VttError {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as { detail?: string; error?: string; code?: string } | string | null;
    const message =
      typeof body === 'object' && body ? (body.detail ?? body.error ?? '') : typeof body === 'string' ? body : '';
    const out = { status: error.status, message: message || error.statusText || 'The request failed.' };
    // the one reason the table explains itself (Ask the DM); the rest are their message
    const code = typeof body === 'object' && body?.code === DndVttModels.Spells.PAST_SPEED ? body.code : undefined;
    return code ? { ...out, code } : out;
  }
  return { status: 0, message: error instanceof Error ? error.message : 'The request failed.' };
}
