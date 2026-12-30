import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';

/** A catalog spell to pick by name (the add-effect dialog's), with the choice its rules ask for */
export interface SpellPick {
  id: string;
  name: string;
  /** "PHB 2024" */
  source: string;
  /** the spell's atoms ask the caster to pick a skill (Guidance 2024) */
  asksSkill: boolean;
  /** its atoms change rolls (Bless); without any, adding it only shows */
  changesRolls: boolean;
  concentration: boolean;
}

/**
 * Finds catalog spells by name for a dialog opened from a root service, which sees only the app's providers: the app
 * provides it (apps/dnd, dnd-spell-search.ts)
 */
export const DND_SPELL_SEARCH = new InjectionToken<(name: string) => Observable<SpellPick[]>>('Dnd Spell Search');
