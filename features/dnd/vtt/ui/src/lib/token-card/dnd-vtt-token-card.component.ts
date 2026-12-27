import { NgTemplateOutlet, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { form, FormField, FormRoot, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelFrameComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndSheetDeathSavesComponent } from '@ttrpg-ui/features/dnd/sheet/ui';
import { canEditPlay, playHealth, playTarget, sheetLink } from '../play';
import { DndVttSwatchComponent } from '../swatch/dnd-vtt-swatch.component';

type Target = DndVttModels.Vtt.DndPlayTarget;

/** a cue as a bar's share, for viewers who don't see the numbers */
const CUE_SHARE = { healthy: 1, wounded: 0.75, bloodied: 0.4, down: 0 } as const;

/** the numbers the frame saves as soon as they change; a marker's maximum and AC may be empty (none) */
interface Numbers {
  hpTemp: number | null;
  hpMax: number | null;
  armorClass: number | null;
}

/** A scene link the token is on, as the frame offers it */
export interface DndVttPassage {
  linkId: string;
  /** "Go Upstairs" */
  label: string;
}

/**
 * The clicked token's frame, docked in the corner like a game's target frame: its portrait and name, hit
 * points (numbers for the DM and whoever plays it, the cue or a locked bar for others), AC and the sheet's
 * numbers for whoever may see them, death saves while down (Roll, Stabilize, Revive), concentration and the save
 * damage called for, and the quick actions: damage (a critical hit's while down), heal, undo, temporary hit points. Its statuses show as squares; adding one is the add-status dialog
 * (statusAdd), and the status panel lists them with Remove (statusesOpen). The token's own HUD is drawn on
 * the canvas (DND_VTT_SYSTEM.look).
 */
@Component({
  selector: 'lib-dnd-vtt-token-card',
  imports: [
    VttPanelFrameComponent,
    DndSheetDeathSavesComponent,
    DndVttSwatchComponent,
    FormField,
    FormRoot,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
    NgTemplateOutlet,
    RouterLink,
    TitleCasePipe,
  ],
  templateUrl: './dnd-vtt-token-card.component.html',
  styleUrl: './dnd-vtt-token-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttTokenCardComponent {
  readonly token = input.required<VttToken<DndVttModels.Vtt.DndTokenData>>();
  readonly gm = input(false);
  readonly busy = input(false);
  /** a character's details, once loaded; null for a marker */
  readonly card = input<DndVttModels.Vtt.VttCharacterCardSchema | null>(null);
  /** whether the viewer has a character to cast with (a status on someone else's token) */
  readonly canCast = input(false);
  /** this token's badges on the map: always, never, or as the viewer's settings say (null) */
  readonly badgePick = input<'show' | 'hide' | null>(null);
  /** stays open when the map is clicked */
  readonly keptOpen = input(false);
  /** false: a character's card away from the map (behind the DM's curtain), without the map's controls */
  readonly onMap = input(true);
  /** DMs: scene names, to say where an away token's players are */
  readonly sceneNames = input<ReadonlyMap<string, string>>(new Map());
  /** a marker's controlling character's name ("Kira's summon"); null: none */
  readonly controllerName = input<string | null>(null);
  /** DMs: the scene links it's on, to send it through ("Go Upstairs") */
  readonly passages = input<readonly DndVttPassage[]>([]);

  /** "only its players see it", "hidden from players"; empty when everyone sees it */
  protected readonly visibilityWords = computed(
    () => DndVttModels.Vtt.VISIBILITY_WORDS[DndVttModels.Vtt.visibilityOf(this.token())],
  );
  readonly tokenRemove = output<string>();
  /** DMs: a summon breaks free of its controller (hostile, controlled by nobody) */
  readonly breakFree = output<string>();
  /** a link's id: through it */
  readonly goThrough = output<string>();
  readonly dismiss = output<void>();
  readonly healthChange = output<{ target: Target; change: DndVttModels.Vtt.DndHealthChange }>();
  readonly undo = output<Target>();
  readonly concentrationDrop = output<string>();
  /** a character's death save, or the concentration save damage called for */
  readonly saveRoll = output<{ characterId: string; save: 'death' | 'concentration'; dc?: number }>();
  /** a dead character's id: back with 1 hit point */
  readonly revive = output<string>();
  /** open the add-status dialog for this token */
  readonly statusAdd = output<void>();
  /** open the token's status list beside the frame */
  readonly statusesOpen = output<void>();
  readonly badgePickChange = output<'show' | 'hide' | null>();
  readonly keptOpenChange = output<boolean>();
  /** DMs: the monster's stat block, by its catalog id */
  readonly statBlockOpen = output<string>();

  protected readonly exhaustionLevels = [0, 1, 2, 3, 4, 5, 6];
  /** the next damage is a critical hit's (two death save failures), offered while a character is down */
  protected readonly critical = signal(false);

  protected readonly isCharacter = computed(() => this.token().data.kind === 'character');

  /** "Away", and for DMs where its players are: "Away, in the Crypt" */
  protected readonly awayWords = computed(() => {
    const { away, awayIn } = this.token().data;
    if (!away) return null;
    const names = awayIn.flatMap((id) => this.sceneNames().get(id) ?? []);
    return names.length ? `Away, in ${names.join(' and ')}` : 'Away';
  });
  protected readonly target = computed<Target>(() => playTarget(this.token()));
  protected readonly health = computed(() => playHealth(this.token(), this.card()));
  protected readonly canEdit = computed(() => canEditPlay(this.token(), this.gm(), this.card()));
  protected readonly effects = computed(() => this.health()?.effects ?? []);
  /** one swatch per status, however many sources it has */
  protected readonly statuses = computed(() => DndVttModels.Effects.groupEffects(this.effects()));
  protected readonly statusName = DndVttModels.Effects.statusName;

  /** the amount to deal or heal: Enter or Damage deals it, Heal heals it */
  protected readonly hit = signal<{ amount: number | null }>({ amount: null });
  protected readonly hitForm = form(
    this.hit,
    (hit) => {
      required(hit.amount);
      SharedFormRules.wholeNumber(hit.amount, { min: 1 });
    },
    { submission: { action: async () => this.applyHit('damage'), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  /** what the server last said, until changed here */
  protected readonly numbers = linkedSignal<Numbers>(() => {
    const health = this.health();
    return { hpTemp: health?.hp_temp ?? 0, hpMax: health?.hp_max ?? null, armorClass: health?.armor_class ?? null };
  });
  protected readonly numbersForm = form(this.numbers, (numbers) => {
    required(numbers.hpTemp);
    SharedFormRules.wholeNumber(numbers.hpTemp, { min: 0 });
    SharedFormRules.wholeNumber(numbers.hpMax, { min: 1, max: 100_000 });
    SharedFormRules.wholeNumber(numbers.armorClass, { min: 0, max: 100 });
  });

  protected readonly hpBar = computed(() => {
    const health = this.health();
    if (!health) return null;
    if (health.hp_current !== undefined && health.hp_max) {
      const share = health.hp_current / health.hp_max;
      const label = `${health.hp_current} / ${health.hp_max}`;
      return { share, tone: share > 0.5 ? 'ok' : share > 0 ? 'warn' : 'bad', label };
    }
    if (health.cue === 'hidden') return { share: 1, tone: 'locked', label: 'Unknown' };
    if (!health.cue) return null;
    const share = CUE_SHARE[health.cue];
    return { share, tone: share > 0.5 ? 'ok' : share > 0 ? 'warn' : 'bad', label: health.cue };
  });
  /** the sheet, for whoever may see it */
  protected readonly sheet = computed(() => sheetLink(this.token(), this.gm(), this.card()));
  /** Players: why they can't move it (the server decided; this only explains its rule) */
  protected readonly locked = computed(() => {
    const token = this.token();
    if (this.gm() || token.canMove) return null;
    if (token.data.kind === 'character') return "Only the character's owner, its editors and the DM can move it.";
    if (token.data.controllerCharacterId) return 'Only the DM and whoever plays its controlling character can move it.';
    return 'Only the DM can move it.';
  });
  /** DMs: what players see instead, when it differs */
  protected readonly shownAs = computed(() => {
    const data = this.token().data;
    if (!this.gm()) return null;
    const numbered = data.number === null ? 'nothing' : `#${data.number}`;
    const name = data.playerName === null ? null : data.playerName || numbered;
    const disposition = data.playerDisposition;
    if (name === null && disposition === null) return null;
    return { name, disposition };
  });

  protected readonly signed = (value: number) => (value >= 0 ? `+${value}` : String(value));

  private change(change: DndVttModels.Vtt.DndHealthChange): void {
    this.healthChange.emit({ target: this.target(), change });
  }

  protected onHeal(): void {
    void submit(this.hitForm, {
      action: async () => this.applyHit('heal'),
      onInvalid: SharedFormSubmit.focusFirstInvalid,
    });
  }

  private applyHit(kind: 'damage' | 'heal'): void {
    const amount = this.hit().amount;
    if (this.busy() || amount === null) return;
    const critical = kind === 'damage' && this.critical() && !!this.health()?.death_saves;
    this.change(kind === 'damage' ? { damage: amount, ...(critical ? { critical } : {}) } : { heal: amount });
    this.critical.set(false);
    this.hit.set({ amount: null });
    this.hitForm().reset();
  }

  /** sent once the field is left or Enter is pressed, and only when it's valid */
  protected onNumber(key: keyof Numbers): void {
    const field = this.numbersForm[key]();
    field.markAsTouched();
    if (!field.valid()) return;
    const value = field.value();
    if (key === 'hpTemp') this.change({ hp_temp: value ?? 0 });
    else if (key === 'hpMax') this.change({ hp_max: value });
    else this.change({ armor_class: value });
  }

  protected onExhaustion(level: number): void {
    this.change({ exhaustion: level });
  }

  /** a pip set, or Stabilize */
  protected onDeathSaves(change: DndVttModels.Vtt.DndHealthChange): void {
    this.change(change);
  }

  protected onSave(save: 'death' | 'concentration'): void {
    const characterId = this.token().data.characterId;
    const dc = this.health()?.concentration_save_dc;
    if (characterId) this.saveRoll.emit({ characterId, save, ...(dc ? { dc } : {}) });
  }

  protected onRevive(): void {
    const id = this.token().data.characterId;
    if (id) this.revive.emit(id);
  }

  protected onDropConcentration(): void {
    const id = this.token().data.characterId;
    if (id) this.concentrationDrop.emit(id);
  }

  protected onBadgePick(value: string): void {
    this.badgePickChange.emit(value === 'show' || value === 'hide' ? value : null);
  }
}
