import { computed, inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
/**
 * A character's play from its sheet, in a campaign or not (DECISIONS.md, "The sheet stands alone"): what changes its
 * rolls, its Always on switches, its card (hit points, slots, uses, active spells) and its commands. In a campaign
 * the character routes run the campaign's table, so an open table sees each change; with none, the character's own
 * play state.
 */
@Injectable({ providedIn: 'root' })
export class DndCharacterPlayApiService {
  private readonly config = inject(DND_API_CONFIG);
  private readonly http = inject(HttpClient);
  private readonly base = computed(() => `${this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH}/characters`);
  private url(characterId: string, path: string): string {
    return `${this.base()}/${encodeURIComponent(characterId)}${path}`;
  }
  situation(characterId: string): Observable<DndCharacterModels.Situation.RollSituation> {
    return this.http.get<DndCharacterModels.Situation.RollSituation>(this.url(characterId, '/roll-situation'));
  }
  /** an Always on switch (Guidance, True Strike), the character's own */
  switchAlwaysOn(characterId: string, spellId: string, on: boolean): Observable<unknown> {
    const url = this.url(characterId, `/always-on/${encodeURIComponent(spellId)}`);
    return on ? this.http.put(url, null) : this.http.delete(url);
  }
  /** the character's card as the caller may see it */
  play(characterId: string): Observable<DndVttModels.Vtt.VttCharacterCardSchema> {
    return this.http.get<DndVttModels.Vtt.VttCharacterCardSchema>(this.url(characterId, '/play'));
  }
  /**
   * A command on the character; command_id makes a retry harmless. In a campaign the answer is the table's; with
   * none, its `state` is the play state after it
   */
  command(
    characterId: string,
    body: DndVttModels.Vtt.VttCommandBody,
  ): Observable<DndVttModels.Vtt.VttCommandResultSchema> {
    return this.http.post<DndVttModels.Vtt.VttCommandResultSchema>(this.url(characterId, '/commands'), body);
  }
}
