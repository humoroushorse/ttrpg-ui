import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCatalogLinkComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndSheetStatComponent } from '@ttrpg-ui/features/dnd/characters/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import {
  DndSlotsChange,
  DndCastChoice,
  DndCastService,
  DndSlotPipsComponent,
  spellMeta,
} from '@ttrpg-ui/features/dnd/play/ui';
import { DndSheetPlay, type SheetChange, type SheetCommand } from '../sheet/sheet-play';

type Spell = DndVttModels.Spells.VttSpellEntrySchema;

/** A level's spells, cantrips first */
interface SpellLevel {
  level: number;
  label: string;
  spells: Spell[];
}

/**
 * The sheet's Spells card (docs/vtt/lld-dnd.md, "The sheet's Spells card"): its spellcasting numbers, then the
 * spells it has by level, each level's slots used, Cast (the dialog the table uses too) and its active spells, from the
 * character's card (its play state), in a campaign or not (DECISIONS.md, "The sheet stands alone"). In a campaign
 * the card and the commands are its table's, and a spell with an area waits to be placed there; with none, an area
 * has no map. The card is the page's (DndSheetPlay), read again after each change and with Refresh; while the
 * character concentrates, the spell and Drop. The prepared-spells picker is projected
 * (`[sheetPrepare]`), behind Change prepared spells.
 */
@Component({
  selector: 'lib-dnd-character-spells',
  imports: [
    DndCatalogLinkComponent,
    DndSheetStatComponent,
    DndSlotPipsComponent,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatTooltipModule,
  ],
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
  private readonly play = inject(DndSheetPlay);
  private readonly castDialog = inject(DndCastService);
  private readonly notifications = inject(SharedNotificationService);

  protected readonly meta = spellMeta;
  protected readonly ordinal = DndVttModels.Spells.ordinal;
  protected readonly preparing = signal(false);
  protected readonly busy = signal(false);
  /** the character's card: slots used and active spells; null while loading or when the viewer can't read it */
  protected readonly card = this.play.card;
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

  /** the sheet's slots of a level, when it has any */
  protected slotsAt(level: number): number {
    return this.sheet().spellcasting?.slots?.[level - 1] ?? 0;
  }

  protected readonly pactSlots = computed(() => this.sheet().spellcasting?.pact_slots ?? 0);
  protected readonly canCast = computed(() => this.canEdit() && !!this.card()?.can_edit);
  protected readonly activeSpells = computed(() => this.card()?.active_spells ?? []);
  protected readonly concentratingOn = computed(() => this.card()?.health.concentrating_on ?? null);

  protected refresh(): void {
    this.play.reload();
  }

  protected cast(spell: Spell): void {
    if (spell.level === 0) {
      const map = this.campaignId() && spell.area_shapes.length ? 'waiting' : 'none';
      this.castDialog
        .askCantrip(spell, this.concentratingOn())
        .subscribe((yes) => yes && this.send(this.castOf(spell, { level: 0, slot: 'none', map })));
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
        withMap: !!this.campaignId(),
        concentratingOn: this.concentratingOn(),
      })
      .subscribe((choice) => choice && this.send(this.castOf(spell, choice)));
  }

  /** Undo, with no campaign, sets the slots back as they were */
  protected onSlots(change: DndSlotsChange): void {
    const characterId = this.character().id;
    const health = this.card()?.health;
    this.send(
      {
        type: 'slots.update',
        character_id: characterId,
        ...(change.slotsUsed ? { slots_used: change.slotsUsed } : {}),
        ...(change.pactSlotsUsed === null ? {} : { pact_slots_used: change.pactSlotsUsed }),
      },
      {
        what: 'the spell slots',
        reverse: {
          type: 'slots.update',
          character_id: characterId,
          ...(change.slotsUsed ? { slots_used: health?.slots_used ?? [] } : {}),
          ...(change.pactSlotsUsed === null ? {} : { pact_slots_used: health?.pact_slots_used ?? 0 }),
        },
      },
    );
  }
  protected dropConcentration(): void {
    this.send({ type: 'concentration.drop', character_id: this.character().id });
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

  /** with no campaign there's no turn to spend (`uses`) and no map (`waiting`) */
  private castOf(spell: Spell, choice: DndCastChoice): DndVttModels.Spells.DndSpellCast & { type: 'spell.cast' } {
    const atTable = !!this.campaignId();
    return {
      type: 'spell.cast',
      character_id: this.character().id,
      spell_id: spell.spell_id,
      level: choice.level,
      slot: choice.slot,
      concentration: spell.concentration,
      ...(spell.duration ? { duration_amount: spell.duration.amount, duration_unit: spell.duration.unit } : {}),
      ...(atTable && spell.uses !== 'longer' ? { uses: spell.uses } : {}),
      ...(atTable && choice.map === 'waiting' ? { waiting: true } : {}),
    };
  }

  /** a command for the character (in a campaign, its table's); the card and the strip are read again after */
  private send(body: SheetCommand, change: SheetChange | null = null): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.play.command(body, change).subscribe({
      next: (result) => {
        this.busy.set(false);
        const warnings = result.warnings ?? [];
        const waiting = body.type === 'spell.cast' && body.waiting;
        const said = [waiting ? 'Place it on the table' : '', ...warnings].filter(Boolean).join('. ');
        if (said) this.notifications.open({ message: said, state: warnings.length ? 'warning' : 'info' }).subscribe();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const why = getErrorMessage(error);
        this.notifications.open({ message: `That didn't go through: ${why}`, state: 'error' }).subscribe();
      },
    });
  }
}
