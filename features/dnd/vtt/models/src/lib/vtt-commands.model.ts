import type { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import type { VttCellRun, VttMeasure } from '@ttrpg-ui/shared/vtt/models';
import type { DndAreaFields, DndDrawnAreaKind } from './area.model';
import type { DndShare } from './dice.model';
import type { DndCombatantChange, DndRollMode } from './encounter.model';
import type { DndLinkAdd, DndLinkChange, DndLinkGo } from './link.model';
import type { DndMonsterHitPoints } from './monster.model';
import type { DndHealthChange } from './play.model';
import type {
  DndDiceRollCommand,
  DndReviveCommand,
  DndSaveRollCommand,
  DndSheetRollCommand,
} from './roll-commands.model';
import type { DndTurnCommand } from './spells.model';
import { DndSummonPlace, DndTokenChange } from './summon.model';
import type { DndEffectFields, DndPlayTarget } from './vtt-effect-fields.model';
import type { DndDisposition, DndTokenKind, DndVttLayer } from './vtt-scene.model';

export interface CommandBase {
  /** left out only on a change to a character, made on the caller's scene (behind the curtain they don't know it) */
  scene_id?: string;
  /** the same on a retry, so it's applied once */
  command_id?: string;
}

export type VttCommandBody =
  /** path: the footprint's top-left at each step, the start first; request_id: a DM allowing a move.request */
  | (CommandBase & {
      type: 'token.move';
      token_id: string;
      x: number;
      y: number;
      path?: number[][];
      request_id?: string;
    })
  | (CommandBase & { type: 'tokens.move'; moves: { token_id: string; x: number; y: number; path?: number[][] }[] })
  | (CommandBase & DndAreaFields & { type: 'area.add'; area_kind: DndDrawnAreaKind; name: string; cells: VttCellRun[] })
  | (CommandBase & DndAreaFields & { type: 'area.update'; area_id: string })
  | (CommandBase & { type: 'area.remove'; area_id: string })
  | (CommandBase & DndLinkAdd & { type: 'link.add' })
  | (CommandBase & DndLinkChange & { type: 'link.update'; link_id: string })
  | (CommandBase & { type: 'link.remove'; link_id: string })
  | (CommandBase & DndLinkGo & { type: 'link.go' })
  | (CommandBase & { type: 'measure.show'; measure: VttMeasure; audience?: Exclude<DndShare, 'self'> })
  /** user_id: a DM's pick of anyone's; default the caller's */
  | (CommandBase & { type: 'measure.clear'; user_id?: string })
  /** live, never kept; null: the drag ended without keeping one */
  | (CommandBase & { type: 'measure.drag'; measure: VttMeasure | null; audience?: Exclude<DndShare, 'self'> })
  | (CommandBase & {
      type: 'token.add';
      kind: DndTokenKind;
      /** a character token */
      character_id?: string;
      /** a marker's name */
      name?: string;
      /** a marker's controlling character (a familiar, a summon): its owner and editors may move it */
      controller_character_id?: string | null;
      disposition?: DndDisposition;
      size_cells?: number;
      layer?: DndVttLayer;
      image_url?: string | null;
      x: number;
      y: number;
    })
  | (CommandBase & { type: 'token.update'; token_id: string } & Partial<DndTokenChange>)
  | (CommandBase & { type: 'token.remove'; token_id: string })
  /** every character without a token on the scene gets one in its arrival zone (DMs) */
  | (CommandBase & { type: 'party.place' })
  /** count of a saved marker, as monster.place places a monster's; hostile ones are numbered (DMs) */
  | (CommandBase & { type: 'saved_marker.place'; saved_marker_id: string; count: number; x: number; y: number })
  | (CommandBase & DndSummonPlace & { type: 'summon.place' })
  /** count of an SRD monster, the first at x, y and the rest in the nearest free cells (DMs) */
  | (CommandBase & {
      type: 'monster.place';
      monster_id: string;
      count: number;
      hit_points: DndMonsterHitPoints;
      layer: DndVttLayer;
      /** false only where the server allows it (TABLE_ALLOW_NON_SRD, development) */
      srd_only: boolean;
      x: number;
      y: number;
    })
  | (CommandBase & DndPlayTarget & DndHealthChange & { type: 'health.update' })
  | (CommandBase & DndPlayTarget & { type: 'health.undo' })
  | (CommandBase & DndPlayTarget & DndEffectFields & { type: 'effect.add' })
  | (CommandBase & DndEffectFields & { type: 'effect.add'; targets: DndPlayTarget[] })
  | (CommandBase & DndPlayTarget & { type: 'effect.remove'; effect_id: string })
  | (CommandBase & { type: 'concentration.drop'; character_id: string })
  | (CommandBase & { type: 'encounter.start'; token_ids?: string[]; roll_markers?: boolean })
  | (CommandBase & { type: 'encounter.end' })
  | (CommandBase & {
      type: 'combatant.add';
      token_id: string;
      roll?: boolean;
      mode?: DndRollMode;
      initiative_bonus?: number;
    })
  | (CommandBase & { type: 'combatant.remove'; combatant_id: string })
  /** entered: the total rolled at the table (play.dice players), for one combatant */
  | (CommandBase & {
      type: 'initiative.roll';
      combatant_ids: string[];
      mode?: DndRollMode;
      entered?: DndCampaignModels.Log.SheetRollEntered;
    })
  | (CommandBase & DndDiceRollCommand)
  | (CommandBase & DndSheetRollCommand)
  | (CommandBase & DndSaveRollCommand)
  | (CommandBase & DndReviveCommand)
  /** DMs; what's left out stays */
  | (CommandBase & { type: 'clock.set'; day?: number; minute?: number; exact?: boolean })
  | (CommandBase & { type: 'clock.next' })
  | (CommandBase & { type: 'initiative.sort' })
  | (CommandBase & DndCombatantChange & { type: 'combatant.update'; combatant_id: string })
  /** from: the turn_seq this tab saw */
  | (CommandBase & { type: 'turn.next' | 'turn.previous'; from: number })
  | (CommandBase & DndTurnCommand)
  | { type: 'ping'; scene_id: string; x: number; y: number };
