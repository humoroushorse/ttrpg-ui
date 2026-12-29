import { inject, Injectable, signal } from '@angular/core';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
type Mode = DndCampaignModels.Log.RollMode;
type Grip = DndCampaignModels.Log.RollGrip;
/** a character's Use on next roll and Skip next roll, by key (effect:<id>, condition:<code>) */
export interface RollChoices {
  use: ReadonlySet<string>;
  skip: ReadonlySet<string>;
}
const NO_CHOICES: RollChoices = { use: new Set(), skip: new Set() };
/** kept in this browser, the sheet's and the table's alike */
const GRIP_KEY = 'rolls.grips';
const DAMAGE_TYPE_KEY = 'rolls.damage-types';
/**
 * The viewer's choices for the next sheet roll, the sheet page's and the table's (each page provides its own): Next
 * roll's mode, each character's Use and Skip, which all reset after that character's next roll, and the grip and
 * damage type last picked per attack.
 */
@Injectable()
export class DndRollChoices {
  private readonly storage = inject(SharedLocalStorageService);
  /** the next d20 roll's: back to normal after it */
  readonly nextRoll = signal<Mode>('normal');
  private readonly choices = signal<Readonly<Record<string, RollChoices>>>({});
  readonly grips = signal<Readonly<Record<string, Grip>>>(
    this.storage.getPersistent<Record<string, Grip>>(GRIP_KEY) ?? {},
  );
  readonly damageTypes = signal<Readonly<Record<string, string>>>(
    this.storage.getPersistent<Record<string, string>>(DAMAGE_TYPE_KEY) ?? {},
  );
  /** a character's choices, to show */
  of(characterId: string | null | undefined): RollChoices {
    return (characterId && this.choices()[characterId]) || NO_CHOICES;
  }
  /** what a roll for the character sends; d20: its Next roll mode too */
  request(characterId: string | undefined, d20: boolean): { use?: string[]; skip?: string[]; mode?: Mode } {
    const choices = this.of(characterId);
    return {
      ...(choices.use.size ? { use: [...choices.use] } : {}),
      ...(choices.skip.size ? { skip: [...choices.skip] } : {}),
      ...(d20 ? { mode: this.nextRoll() } : {}),
    };
  }
  /** a roll for the character went: its choices reset, and a d20 one's mode */
  rolled(characterId: string | undefined, d20: boolean): void {
    if (d20) this.nextRoll.set('normal');
    if (characterId && this.choices()[characterId]) this.choices.update(({ [characterId]: _, ...rest }) => rest);
  }
  toggleUse(characterId: string, key: string): void {
    const choices = this.of(characterId);
    this.set(characterId, { ...choices, use: toggled(choices.use, key) });
  }
  toggleSkip(characterId: string, key: string): void {
    const choices = this.of(characterId);
    this.set(characterId, { ...choices, skip: toggled(choices.skip, key) });
  }
  /** an attack card's Roll damage picks, kept for that attack's next one */
  remember(key: string, grip: Grip, damageType?: string): void {
    this.grips.update((grips) => ({ ...grips, [key]: grip }));
    this.storage.setPersistent(GRIP_KEY, this.grips());
    if (damageType) this.rememberType(key, damageType);
  }
  /** a damage type picked for an attack (True Strike: radiant), its next damage roll's */
  rememberType(key: string, damageType: string): void {
    this.damageTypes.update((types) => ({ ...types, [key]: damageType }));
    this.storage.setPersistent(DAMAGE_TYPE_KEY, this.damageTypes());
  }
  private set(characterId: string, choices: RollChoices): void {
    this.choices.update((all) => ({ ...all, [characterId]: choices }));
  }
}
function toggled(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}
