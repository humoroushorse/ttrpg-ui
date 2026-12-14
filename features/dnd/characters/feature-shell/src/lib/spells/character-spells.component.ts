import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { isVttError } from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCatalogLinkComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndSheetStatComponent } from '@ttrpg-ui/features/dnd/characters/ui';
import { DndVttTransport } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import {
  DndSlotsChange,
  DndVttCastChoice,
  DndVttCastService,
  DndVttSlotPipsComponent,
  spellMeta,
} from '@ttrpg-ui/features/dnd/vtt/ui';

type Spell = DndVttModels.Spells.VttSpellEntrySchema;
type Card = DndVttModels.Vtt.VttCharacterCardSchema;

/** A level's spells, cantrips first */
interface SpellLevel {
  level: number;
  label: string;
  spells: Spell[];
}

/**
 * The sheet's Spells card (docs/vtt/lld-dnd.md, "The sheet's Spells card"): its spellcasting numbers, then the
 * spells it has by level. In a campaign, each level's slots as the table has them, rests, Cast (the table's dialog;
 * a spell with an area waits to be placed on the table) and its active spells; read again after each change, and
 * with Refresh. The prepared-spells picker is projected (`[sheetPrepare]`), behind Change prepared spells.
 */
@Component({
  selector: 'lib-dnd-character-spells',
  imports: [
    DndCatalogLinkComponent,
    DndSheetStatComponent,
    DndVttSlotPipsComponent,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatTooltipModule,
  ],
  providers: [DndVttTransport],
  templateUrl: './character-spells.component.html',
  styleUrl: './character-spells.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCharacterSpellsComponent {
  readonly character = input.required<DndCharacterModels.Characters.CharacterDetail>();
  readonly sheet = input.required<DndCharacterModels.Sheet.CharacterSheet>();
  readonly canEdit = input(false);
  /** whether the projected prepared-spells picker applies (a class that prepares, at its current level) */
  readonly canPrepare = input(false);

  private readonly characters = inject(DndCharacterApiService);
  private readonly transport = inject(DndVttTransport);
  private readonly castDialog = inject(DndVttCastService);
  private readonly notifications = inject(SharedNotificationService);

  protected readonly meta = spellMeta;
  protected readonly ordinal = DndVttModels.Spells.ordinal;
  protected readonly preparing = signal(false);
  protected readonly busy = signal(false);
  /** the table's card: slots used and active spells; null outside a campaign or while loading */
  protected readonly card = signal<Card | null>(null);
  protected readonly campaignId = computed(() => this.character().campaign_id);

  /** read again whenever the character is (a prepared spell, a level) */
  protected readonly spells = rxResource({
    params: () => this.character(),
    stream: ({ params }) => this.characters.getSpells(params.id),
  });

  protected readonly levels = computed<SpellLevel[]>(() => {
    const list = this.spells.hasValue() ? (this.spells.value()?.spells ?? []) : [];
    const byLevel = new Map<number, Spell[]>();
    for (const spell of list) byLevel.set(spell.level, [...(byLevel.get(spell.level) ?? []), spell]);
    return [...byLevel.keys()]
      .sort((a, b) => a - b)
      .map((level) => ({
        level,
        label: level ? `${this.ordinal(level)} level` : 'Cantrips',
        spells: (byLevel.get(level) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
      }));
  });

  /** the table's slots of a level, when it has any */
  protected slotsAt(level: number): number {
    return this.sheet().spellcasting?.slots?.[level - 1] ?? 0;
  }

  protected readonly pactSlots = computed(() => this.sheet().spellcasting?.pact_slots ?? 0);
  protected readonly canCast = computed(() => this.canEdit() && !!this.card()?.can_edit);
  protected readonly activeSpells = computed(() => this.card()?.active_spells ?? []);

  constructor() {
    effect(() => {
      const campaignId = this.campaignId();
      const id = this.character().id;
      this.sheet();
      untracked(() => this.loadCard(campaignId, id));
    });
  }

  protected refresh(): void {
    this.loadCard(this.campaignId(), this.character().id);
  }

  protected cast(spell: Spell): void {
    if (spell.level === 0) {
      this.send(this.castOf(spell, { level: 0, slot: 'none', map: spell.area_shapes.length ? 'waiting' : 'none' }));
      return;
    }
    const card = this.card();
    this.castDialog
      .open({
        spell,
        characterName: this.character().name,
        hand: {
          slots: card?.stats?.slots ?? [],
          used: card?.health.slots_used ?? [],
          pactSlots: card?.stats?.pact_slots ?? 0,
          pactSlotLevel: card?.stats?.pact_slot_level ?? 0,
          pactUsed: card?.health.pact_slots_used ?? 0,
        },
        withoutSlot: !!card?.can_cast_without_slot,
        canDraw: false,
      })
      .subscribe((choice) => choice && this.send(this.castOf(spell, choice)));
  }

  protected onSlots(change: DndSlotsChange): void {
    this.send({
      type: 'slots.update',
      character_id: this.character().id,
      ...(change.slotsUsed ? { slots_used: change.slotsUsed } : {}),
      ...(change.pactSlotsUsed === null ? {} : { pact_slots_used: change.pactSlotsUsed }),
    });
  }

  protected rest(kind: DndVttModels.Spells.DndRest): void {
    this.send(
      { type: 'rest', rest: kind, character_ids: [this.character().id] },
      `${kind === 'short' ? 'Short' : 'Long'} rest taken`,
    );
  }

  protected endSpell(spell: DndVttModels.Spells.VttActiveSpellSchema): void {
    this.send({ type: spell.placement === 'waiting' ? 'spell.cancel' : 'spell.end', active_spell_id: spell.id });
  }

  protected spellLine(spell: DndVttModels.Spells.VttActiveSpellSchema): string {
    const parts = [spell.level ? `${this.ordinal(spell.level)} level` : 'cantrip'];
    if (spell.concentration) parts.push('concentration');
    const left = DndVttModels.Spells.spellRoundsLeft(spell, null);
    if (left !== null) parts.push(`${left} ${left === 1 ? 'round' : 'rounds'} left`);
    else if (spell.duration) parts.push(`${spell.duration.amount} ${spell.duration.unit}`);
    if (spell.placement === 'waiting') parts.push('place it on the table');
    return parts.join(', ');
  }

  /** "Wizard", "Magic Initiate · 1/long rest", "in the spellbook, not prepared" */
  protected fromLine(spell: Spell): string {
    const from = spell.from === 'class' ? (this.sheet().spellcasting?.source ?? '') : (spell.from ?? '');
    return [from, spell.limited ?? '', spell.in_book ? 'in the spellbook, not prepared' : '']
      .filter(Boolean)
      .join(' · ');
  }

  private castOf(spell: Spell, choice: DndVttCastChoice): DndVttModels.Spells.DndSpellCast & { type: 'spell.cast' } {
    return {
      type: 'spell.cast',
      character_id: this.character().id,
      spell_id: spell.spell_id,
      level: choice.level,
      slot: choice.slot,
      concentration: spell.concentration,
      ...(spell.duration ? { duration_amount: spell.duration.amount, duration_unit: spell.duration.unit } : {}),
      ...(spell.uses === 'longer' ? {} : { uses: spell.uses }),
      ...(choice.map === 'waiting' ? { waiting: true } : {}),
    };
  }

  /** a table command for the character, made on its campaign's table; the card is read again after */
  private send(body: DndVttModels.Spells.DndTurnCommand, done?: string): void {
    const campaignId = this.campaignId();
    if (!campaignId || this.busy()) return;
    this.busy.set(true);
    this.transport.command(campaignId, { ...body, command_id: newId() }).subscribe({
      next: (result) => {
        this.busy.set(false);
        const waiting = body.type === 'spell.cast' && body.waiting;
        const said = [done, waiting ? 'Place it on the table' : '', ...result.warnings].filter(Boolean).join('. ');
        if (said)
          this.notifications.open({ message: said, state: result.warnings.length ? 'warning' : 'info' }).subscribe();
        this.refresh();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const why = isVttError(error) && error.message ? error.message : 'Try again.';
        this.notifications.open({ message: `That didn't go through: ${why}`, state: 'error' }).subscribe();
        this.refresh();
      },
    });
  }

  private loadCard(campaignId: string | null, characterId: string): void {
    if (!campaignId) {
      this.card.set(null);
      return;
    }
    this.transport.character(campaignId, characterId).subscribe({
      next: (card) => this.card.set(card),
      // not at the table (not a member any more): slot totals only
      error: () => this.card.set(null),
    });
  }
}
