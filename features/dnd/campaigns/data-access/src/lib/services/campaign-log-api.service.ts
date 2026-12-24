import { computed, inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

type Entry = DndCampaignModels.Log.CampaignLogEntry;

/**
 * The campaign log's API (docs/vtt/lld-dnd.md, "Campaign log"): pages of entries the caller may see, messages and
 * whispers, edits and deletes, a DM's clear, and the caller's own settings. New entries come on the campaign's
 * stream and the table's.
 */
@Injectable({ providedIn: 'root' })
export class DndCampaignLogApiService {
  private readonly config = inject(DND_API_CONFIG);
  private readonly http = inject(HttpClient);
  private readonly base = computed(() => `${this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH}/campaigns`);

  private url(campaignId: string, path = ''): string {
    return `${this.base()}/${encodeURIComponent(campaignId)}/log${path}`;
  }

  page(
    campaignId: string,
    query: DndCampaignModels.Log.CampaignLogQuery = {},
  ): Observable<DndCampaignModels.Log.CampaignLogPage> {
    let params = new HttpParams();
    if (query.before) params = params.set('before', query.before);
    if (query.after) params = params.set('after', query.after);
    if (query.kinds?.length) params = params.set('kinds', query.kinds.join(','));
    if (query.campaignOnly) params = params.set('campaign_only', true);
    if (query.limit) params = params.set('limit', query.limit);
    return this.http.get<DndCampaignModels.Log.CampaignLogPage>(this.url(campaignId), { params });
  }

  /** opId: so a send retried is written once */
  send(campaignId: string, message: DndCampaignModels.Log.CampaignLogMessage, opId: string): Observable<Entry> {
    return this.http.post<Entry>(this.url(campaignId), message, { headers: { 'Op-Id': opId } });
  }

  /** A roll the server builds from a character's sheet; opId: so a roll retried is written once */
  rollFromSheet(campaignId: string, request: DndCampaignModels.Log.SheetRollRequest, opId: string): Observable<Entry> {
    return this.http.post<Entry>(this.url(campaignId, '/rolls'), request, { headers: { 'Op-Id': opId } });
  }

  /** What a sheet roll would add, nothing rolled or written */
  previewFromSheet(
    campaignId: string,
    request: DndCampaignModels.Log.SheetRollRequest,
  ): Observable<DndCampaignModels.Log.SheetRollPreview> {
    return this.http.post<DndCampaignModels.Log.SheetRollPreview>(this.url(campaignId, '/rolls/preview'), request);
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
