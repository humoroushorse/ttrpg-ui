import { LiveAnnouncer } from '@angular/cdk/a11y';
import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { form, FormField, FormRoot, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormRules } from '@ttrpg-ui/shared/forms/util';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { combatantFace } from '../combat';

type Combatant = DndVttModels.Vtt.VttCombatantSchema;

interface Row {
  combatant: Combatant;
  name: string;
  imageUrl: string | null;
  current: boolean;
  /** its player is on another scene */
  away: boolean;
  /** its token went to another scene through a link; still in this fight */
  elsewhere: boolean;
}

/** The fight's order along the top: the round, whose turn it is, and the turn and initiative controls */
@Component({
  selector: 'lib-dnd-vtt-initiative',
  imports: [
    CdkDrag,
    CdkDropList,
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    VttPanelHandleDirective,
    VttPanelMoveComponent,
  ],
  templateUrl: './dnd-vtt-initiative.component.html',
  styleUrl: './dnd-vtt-initiative.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttInitiativeComponent {
  readonly encounter = input.required<DndVttModels.Vtt.VttEncounterSchema>();
  readonly tokens = input.required<ReadonlyMap<string, VttToken<DndVttModels.Vtt.DndTokenData>>>();
  readonly gm = input(false);
  readonly busy = input(false);
  /** a player's fight on another scene, followed from here: its order and turns, not its map */
  readonly elsewhere = input(false);
  readonly combatantSelect = output<string>();
  readonly roll = output<string[]>();
  /** DMs: a total set by hand, any round */
  readonly initiativeChange = output<{ combatantId: string; initiative: number }>();
  /** turn.next: also "Begin" in round 0 and a player's "End turn" */
  readonly next = output<void>();
  readonly previous = output<void>();
  readonly sort = output<void>();
  readonly end = output<void>();
  readonly move = output<{ combatantId: string; beforeId: string | null }>();
  readonly remove = output<string>();
  /** hidden, not removed: it still announces each turn; the toolbar shows it again */
  readonly dismiss = output<void>();
  /** DMs: Move to Away, and back into the fight */
  readonly movedAwayChange = output<{ combatantId: string; movedAway: boolean }>();

  private readonly announcer = inject(LiveAnnouncer);
  private readonly confirm = inject(SharedConfirmService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly editing = signal<string | null>(null);
  private readonly draft = signal<{ value: number | null }>({ value: null });
  protected readonly initiativeForm = form(
    this.draft,
    (draft) => {
      required(draft.value);
      SharedFormRules.wholeNumber(draft.value, { min: -100, max: 100 });
    },
    { submission: { action: async () => this.saveInitiative() } },
  );

  private readonly allRows = computed<Row[]>(() => {
    const encounter = this.encounter();
    return encounter.combatants.map((combatant) => ({
      combatant,
      ...combatantFace(combatant, this.tokens()),
      current: combatant.id === encounter.turn_combatant_id,
      away: this.tokens().get(combatant.token_id)?.data.away ?? false,
      elsewhere: combatant.elsewhere ?? false,
    }));
  });
  /** the order turns go round */
  protected readonly rows = computed(() => this.allRows().filter((row) => !row.combatant.moved_away));
  /** the Away section: out of the order until they're back */
  protected readonly awayRows = computed(() => this.allRows().filter((row) => row.combatant.moved_away));
  protected readonly current = computed(() => this.allRows().find((r) => r.current) ?? null);
  protected readonly myTurn = computed(
    () => !this.gm() && this.encounter().round > 0 && !!this.current()?.combatant.can_act,
  );
  /** a DM's markers nobody controls, a player's own, not rolled yet */
  protected readonly unrolled = computed(() =>
    this.encounter()
      .combatants.filter((c) => !c.rolled && !c.moved_away && c.can_act && (!this.gm() || this.nobodyPlays(c)))
      .map((c) => c.id),
  );

  constructor() {
    let seen: string | null = null;
    effect(() => {
      const { round, turn_combatant_id: turn } = this.encounter();
      const key = `${round}:${turn}`;
      untracked(() => {
        if (seen !== null && seen !== key && round > 0) this.announceTurn(round);
        seen = key;
      });
    });
  }

  protected onEnd(): void {
    this.confirm
      .ask({
        title: 'End the fight?',
        message: 'The order and the rolls go. Effects counting down go back to plain durations.',
        confirm: 'End fight',
        danger: true,
      })
      .subscribe((yes) => yes && this.end.emit());
  }

  protected startEdit(combatant: Combatant): void {
    this.draft.set({ value: combatant.initiative });
    this.initiativeForm().reset();
    this.editing.set(combatant.id);
    afterNextRender(
      () => this.element.nativeElement.querySelector<HTMLInputElement>('.dnd-vtt-initiative-edit input')?.select(),
      {
        injector: this.injector,
      },
    );
  }

  /** leaving the field keeps a valid number, like Enter, and drops anything else */
  protected onEditBlur(combatantId: string): void {
    if (this.editing() !== combatantId) return;
    if (this.initiativeForm().valid()) this.saveInitiative();
    else this.editing.set(null);
  }

  private saveInitiative(): void {
    const combatantId = this.editing();
    const initiative = this.draft().value;
    this.editing.set(null);
    if (combatantId === null || initiative === null) return;
    const now = this.encounter().combatants.find((c) => c.id === combatantId)?.initiative;
    if (initiative !== now) this.initiativeChange.emit({ combatantId, initiative });
  }

  protected roundLabel(): string {
    const round = this.encounter().round;
    return round === 0 ? 'Rolling initiative' : `Round ${round}`;
  }

  /** players don't see a marker's number, only that it rolled */
  protected initiativeLabel(combatant: Combatant): string {
    if (combatant.initiative !== null) return String(combatant.initiative);
    return combatant.rolled ? '' : '–';
  }

  protected onDrop(drop: CdkDragDrop<Row[]>): void {
    if (drop.previousIndex === drop.currentIndex) return;
    const ids = this.rows().map((r) => r.combatant.id);
    const [moved] = ids.splice(drop.previousIndex, 1);
    ids.splice(drop.currentIndex, 0, moved);
    this.move.emit({ combatantId: moved, beforeId: ids[drop.currentIndex + 1] ?? null });
  }

  protected moveBy(index: number, by: -1 | 1): void {
    const ids = this.rows().map((r) => r.combatant.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    this.move.emit({ combatantId: moved, beforeId: ids[target + 1] ?? null });
  }

  private nobodyPlays(combatant: Combatant): boolean {
    const token = this.tokens().get(combatant.token_id);
    return token?.data.kind === 'marker' && token.data.controllerCharacterId === null;
  }

  private announceTurn(round: number): void {
    const current = this.current();
    const whose = current?.name ? ` ${current.name}'s turn.` : '';
    void this.announcer.announce(`Round ${round}.${whose}`, 'polite');
    if (this.myTurn()) void this.announcer.announce('Your turn', 'assertive');
  }
}
