import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttStatusPanelComponent } from '../status-panel/dnd-vtt-status-panel.component';
import { DndVttTokenCardComponent } from '../token-card/dnd-vtt-token-card.component';

type Data = DndVttModels.Vtt.DndTokenData;
type Card = DndVttModels.Vtt.VttCharacterCardSchema;
type Target = DndVttModels.Vtt.DndPlayTarget;

/**
 * A character's card away from the map: the token card works on a token, so the character gets one that's
 * on no scene. Its changes go to the character, the same on every scene.
 */
function standIn(card: Card, name: string): VttToken<Data> {
  return {
    id: `character-${card.character_id}`,
    sceneId: '',
    name,
    imageUrl: null,
    cell: { x: 0, y: 0 },
    sizeCells: 1,
    layer: 'tokens',
    canMove: false,
    data: {
      kind: 'character',
      characterId: card.character_id,
      controllerCharacterId: null,
      number: null,
      disposition: 'party',
      playerName: null,
      playerDisposition: null,
      monsterId: null,
      seenBy: 'everyone',
      away: false,
      awayIn: [],
      health: card.health,
      combat: null,
      casts: null,
    },
  };
}

/**
 * What a player sees behind the DM's curtain: no map, a note that the DM is setting the scene, and their own
 * characters' cards, which they can still change (hit points, statuses, death saves, concentration).
 */
@Component({
  selector: 'lib-dnd-vtt-curtain',
  imports: [DndVttStatusPanelComponent, DndVttTokenCardComponent],
  templateUrl: './dnd-vtt-curtain.component.html',
  styleUrl: './dnd-vtt-curtain.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttCurtainComponent {
  readonly cards = input<readonly Card[]>([]);
  /** the campaign's characters, for their names and as casters */
  readonly characters = input<readonly DndCampaignModels.Campaigns.CampaignCharacter[]>([]);
  readonly userId = input<string | null>(null);
  readonly busy = input(false);
  readonly healthChange = output<{ target: Target; change: DndVttModels.Vtt.DndHealthChange }>();
  readonly undo = output<Target>();
  readonly concentrationDrop = output<string>();
  /** the add-status dialog for this character (its stand-in token and card) */
  readonly statusAdd = output<{ token: VttToken<Data>; card: Card }>();
  readonly effectRemove = output<{ target: Target; effectId: string }>();
  readonly effectsClear = output<{ target: Target; effects: readonly { id: string }[] }>();

  protected readonly shown = computed(() => {
    const names = new Map(this.characters().map((character) => [character.id, character.name]));
    return this.cards().map((card) => ({
      card,
      token: standIn(card, names.get(card.character_id) ?? 'Your character'),
    }));
  });

  /** whose statuses are open: one character at a time */
  protected readonly statusesOf = signal<string | null>(null);

  protected readonly mine = computed(() =>
    this.characters().filter((character) => character.owner_id === this.userId()),
  );

  constructor() {
    void inject(LiveAnnouncer).announce('The DM is setting the scene', 'polite');
  }
}
