import { computed, inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/**
 * What changes a character's sheet rolls; its Always on switches; and the sheet's End, which goes through the table's
 * commands like the table's own, so an open table sees it
 */
@Injectable({ providedIn: 'root' })
export class DndRollSituationApiService {
  private readonly config = inject(DND_API_CONFIG);
  private readonly http = inject(HttpClient);
  private readonly base = computed(() => this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH);

  situation(campaignId: string, characterId: string): Observable<DndCharacterModels.Situation.RollSituation> {
    const campaign = encodeURIComponent(campaignId);
    return this.http.get<DndCharacterModels.Situation.RollSituation>(
      `${this.base()}/campaigns/${campaign}/characters/${encodeURIComponent(characterId)}/roll-situation`,
    );
  }

  /** an Always on switch (Guidance, True Strike), the character's own */
  switchAlwaysOn(characterId: string, spellId: string, on: boolean): Observable<unknown> {
    const url = `${this.base()}/characters/${encodeURIComponent(characterId)}/always-on/${encodeURIComponent(spellId)}`;
    return on ? this.http.put(url, null) : this.http.delete(url);
  }
  /** effect.remove on the character; command_id makes a retry harmless */
  effectCommand(campaignId: string, body: DndVttModels.Vtt.VttCommandBody): Observable<unknown> {
    return this.http.post(`${this.base()}/vtt/campaigns/${encodeURIComponent(campaignId)}/commands`, body);
  }
}
