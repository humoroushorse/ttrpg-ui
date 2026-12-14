import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/** DM tools → Players: the party (or those ticked) takes a Short rest (pact slots back) or a Long rest (every slot) */
@Component({
  selector: 'lib-dnd-vtt-rest-party',
  imports: [MatButtonModule, MatCheckboxModule],
  templateUrl: './dnd-vtt-rest-party.component.html',
  styleUrl: './dnd-vtt-rest-party.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttRestPartyComponent {
  readonly characters = input<readonly { id: string; name: string }[]>([]);
  readonly busy = input(false);
  readonly rest = output<{ kind: DndVttModels.Spells.DndRest; characterIds: string[] }>();
  /** those unticked: everyone rests unless left out */
  protected readonly leftOut = signal<ReadonlySet<string>>(new Set());
  protected readonly resting = computed(() => this.characters().filter((c) => !this.leftOut().has(c.id)));

  protected tick(id: string, on: boolean): void {
    const next = new Set(this.leftOut());
    if (on) next.delete(id);
    else next.add(id);
    this.leftOut.set(next);
  }

  protected onRest(kind: DndVttModels.Spells.DndRest): void {
    const ids = this.resting().map((c) => c.id);
    if (ids.length) this.rest.emit({ kind, characterIds: ids });
  }
}
