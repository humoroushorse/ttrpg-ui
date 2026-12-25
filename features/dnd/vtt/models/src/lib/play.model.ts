import type { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import type { DndHealthCue, VttEffectSchema, VttTokenSchema } from './vtt.model';
import type { VttItemUseSchema } from './items.model';
import type { VttActiveSpellSchema } from './spells.model';

/** A token's state in play as this viewer may see it; numbers for the DMs and whoever plays it */
export interface VttTokenHealthSchema {
  hp_current?: number;
  hp_max?: number;
  hp_temp?: number;
  /** for whoever may see its sheet (a marker's: the DMs and its controller's player) */
  armor_class?: number;
  cue: DndHealthCue;
  effects: VttEffectSchema[];
  exhaustion: number;
  /** a downed character's, for whoever sees its numbers */
  death_saves?: { successes: number; failures: number };
  /** the spell the character concentrates on */
  concentrating_on?: string;
  /** spell slots used per level from the 1st (missing: none used), and pact slots; with the numbers */
  slots_used?: number[];
  pact_slots_used?: number;
  /** limited uses used, by VttLimitedUseSchema key; missing: none used */
  uses_used?: Record<string, number>;
}

/** A character's card (GET /vtt/campaigns/{id}/characters/{character_id}) */
export interface VttCharacterCardSchema {
  character_id: string;
  health: VttTokenHealthSchema;
  /** the sheet's numbers, for whoever may see its sheet */
  stats: {
    armor_class: number;
    max_hp: number;
    speed: number;
    passive_perception: number;
    initiative: number;
    size: string;
    /** spell slots per level from the 1st; absent for a non-caster */
    slots?: number[];
    /** Pact Magic: how many, all of pact_slot_level */
    pact_slots?: number;
    pact_slot_level?: number;
  } | null;
  /** may change its hit points and effects */
  can_edit: boolean;
  can_view_sheet: boolean;
  /** with can_edit: its active spells, and whether the viewer may cast it a spell without a slot */
  active_spells?: VttActiveSpellSchema[];
  can_cast_without_slot?: boolean;
}

/** A command's answer (POST /vtt/campaigns/{id}/commands, POST /characters/{id}/commands) */
export interface VttCommandResultSchema {
  /** null for a ping */
  seq: number | null;
  /** for token.add and token.update */
  token?: VttTokenSchema;
  /** for monster.place */
  tokens?: VttTokenSchema[];
  /** what the rules warn about, done anyway ("Action already used this turn") */
  warnings?: string[];
  item?: VttItemUseSchema;
  /** a character with no campaign's play state after its command (POST /characters/{id}/commands) */
  state?: VttTokenHealthSchema;
  /** dice.roll for a character with no campaign: the entry in its own log */
  entry?: DndCampaignModels.Log.CampaignLogEntry;
}
