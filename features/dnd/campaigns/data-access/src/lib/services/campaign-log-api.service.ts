import { computed, inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';
type Entry = DndCampaignModels.Log.CampaignLogEntry;
/**
 * The campaign log's API (docs/vtt/lld-dnd.md, "Campaign log"): pages of entries the caller may see, messages and
 * whispers, edits and deletes, a DM's clear, and the caller's own settings. New entries come on the campaign's
 * stream and the table's. A character's sheet reads and rolls through the character's routes, which work with no
 * campaign too (its own log).
 */
@Injectable({ providedIn: 'root' })
export class DndCampaignLogApiService {
  private readonly config = inject(DND_API_CONFIG);
  private readonly http = inject(HttpClient);
  private readonly api = computed(() => this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH);
  private url(campaignId: string, path = ''): string {
    return `${this.api()}/campaigns/${encodeURIComponent(campaignId)}/log${path}`;
  }
  private characterUrl(characterId: string, path: string): string {
    return `${this.api()}/characters/${encodeURIComponent(characterId)}${path}`;
  }
  page(
    campaignId: string,
    query: DndCampaignModels.Log.CampaignLogQuery = {},
  ): Observable<DndCampaignModels.Log.CampaignLogPage> {
    return this.http.get<DndCampaignModels.Log.CampaignLogPage>(this.url(campaignId), { params: paramsOf(query) });
  }
  /**
   * A page of the log a character's sheet shows, newest first: its campaign's in a campaign, else its own (the rolls
   * made from its sheet, campaign_id null). `campaignOnly` doesn't apply here
   */
  characterPage(
    characterId: string,
    query: DndCampaignModels.Log.CampaignLogQuery = {},
  ): Observable<DndCampaignModels.Log.CampaignLogPage> {
    const params = paramsOf({ ...query, campaignOnly: false });
    return this.http.get<DndCampaignModels.Log.CampaignLogPage>(this.characterUrl(characterId, '/log'), { params });
  }
  /**
   * A roll the server builds from a character's sheet, into its campaign's log or, with none, its own; opId: so a
   * roll retried is written once
   */
  characterRoll(characterId: string, request: DndCampaignModels.Log.SheetRollRequest, opId: string): Observable<Entry> {
    return this.http.post<Entry>(this.characterUrl(characterId, '/rolls'), request, { headers: { 'Op-Id': opId } });
  }
  /** one of a sheet roll's offered dice, added after the roll; in a campaign the log's stream sends it too */
  addToRoll(characterId: string, entryId: string, key: string): Observable<Entry> {
    return this.http.post<Entry>(this.characterUrl(characterId, `/rolls/${entryId}/add`), { key });
  }
  /** What a roll from a character's sheet would add, nothing rolled or written */
  characterPreview(
    characterId: string,
    request: DndCampaignModels.Log.SheetRollRequest,
  ): Observable<DndCampaignModels.Log.SheetRollPreview> {
    return this.http.post<DndCampaignModels.Log.SheetRollPreview>(
      this.characterUrl(characterId, '/rolls/preview'),
      request,
    );
  }
  /** opId: so a send retried is written once */
  send(campaignId: string, message: DndCampaignModels.Log.CampaignLogMessage, opId: string): Observable<Entry> {
    return this.http.post<Entry>(this.url(campaignId), message, { headers: { 'Op-Id': opId } });
  }
  edit(campaignId: string, entryId: string, body: string): Observable<Entry> {
    return this.http.patch<Entry>(this.url(campaignId, `/${encodeURIComponent(entryId)}`), { body });
  }
  remove(campaignId: string, entryId: string): Observable<void> {
    return this.http.delete<void>(this.url(campaignId, `/${encodeURIComponent(entryId)}`));
  }
  clear(campaignId: string, clear: DndCampaignModels.Log.CampaignLogClear): Observable<{ removed: number }> {
    return this.http.post<{ removed: number }>(this.url(campaignId, '/clear'), clear);
  }
  settings(campaignId: string): Observable<DndCampaignModels.Log.CampaignLogSettings> {
    return this.http.get<DndCampaignModels.Log.CampaignLogSettings>(this.url(campaignId, '/settings'));
  }
  saveSettings(
    campaignId: string,
    settings: DndCampaignModels.Log.CampaignLogSettings,
  ): Observable<DndCampaignModels.Log.CampaignLogSettings> {
    return this.http.put<DndCampaignModels.Log.CampaignLogSettings>(this.url(campaignId, '/settings'), settings);
  }
}

function paramsOf(query: DndCampaignModels.Log.CampaignLogQuery): HttpParams {
  let params = new HttpParams();
  if (query.before) params = params.set('before', query.before);
  if (query.after) params = params.set('after', query.after);
  if (query.kinds?.length) params = params.set('kinds', query.kinds.join(','));
  if (query.campaignOnly) params = params.set('campaign_only', true);
  if (query.limit) params = params.set('limit', query.limit);
  return params;
}
