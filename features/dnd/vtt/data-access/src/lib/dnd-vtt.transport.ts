import { computed, inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { catchError, map, Observable, throwError } from 'rxjs';
import { VttCommand, VttCommandResult, VttEvent, VttTableLoad, VttTransport } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { toEvent, toLoad, toToken, toVttError } from './dnd-vtt.mapping';

type Data = DndVttModels.Vtt.DndTokenData;

/**
 * go_dnd's tabletop routes (ttrpg-api/go_dnd/api/openapi/src/tabletop.yaml) behind the core's
 * VttTransport, plus the DM's own: scenes and tokens. Errors are VttErrors. Same-origin through the
 * app's proxy, so the session cookie goes with every request and the stream.
 */
@Injectable()
export class DndVttTransport implements VttTransport<Data> {
  private readonly http = inject(HttpClient);
  private readonly config = inject(DndVttModels.Service.DND_VTT_API_SERVICE_CONFIG_TOKEN);
  // a signal: app.config.json can load after this service is made
  private readonly api = computed(() => this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH);
  private readonly base = computed(() => `${this.api()}/vtt`);

  /** go_dnd reads the replica, and the primary when the replica is behind minSeq */
  load(campaignId: string, sceneId: string | null, minSeq: number): Observable<VttTableLoad<Data>> {
    let params = new HttpParams();
    if (sceneId) params = params.set('scene', sceneId);
    if (minSeq > 0) params = params.set('min_seq', minSeq);
    return this.http
      .get<DndVttModels.Vtt.VttStateSchema>(`${this.campaign(campaignId)}/state`, { params })
      .pipe(map(toLoad), catchError(fail));
  }

  /**
   * One EventSource. It reconnects by itself after a drop, sending Last-Event-ID; when it gives up (an
   * HTTP error: an expired session, a campaign the user left) the observable errors and the store loads
   * the state again through HttpClient, where the session is refreshed.
   */
  events(campaignId: string, afterSeq: number): Observable<VttEvent<Data>> {
    const url = `${this.campaign(campaignId)}/events?after=${afterSeq}`;
    return new Observable<VttEvent<Data>>((subscriber) => {
      const source = new EventSource(url);
      for (const type of DndVttModels.Vtt.VTT_EVENT_TYPES) {
        source.addEventListener(type, (message: MessageEvent<string>) => {
          let data: DndVttModels.Vtt.VttEventSchema;
          try {
            data = JSON.parse(message.data) as DndVttModels.Vtt.VttEventSchema;
          } catch {
            return;
          }
          const event = toEvent(type, data);
          if (event) subscriber.next(event);
        });
      }
      source.onerror = () => {
        // CONNECTING: EventSource is retrying on its own; CLOSED: it gave up
        if (source.readyState === EventSource.CLOSED) {
          subscriber.error({ status: 0, message: 'The table stream closed.' });
        }
      };
      return () => source.close();
    });
  }

  send(campaignId: string, command: VttCommand): Observable<VttCommandResult> {
    return this.command(campaignId, commandBody(command)).pipe(map(({ seq }) => ({ seq })));
  }

  /** A D&D command; the token comes back for token.add, the tokens for monster.place */
  command(campaignId: string, body: DndVttModels.Vtt.VttCommandBody) {
    return this.http.post<DndVttModels.Vtt.VttCommandResultSchema>(`${this.campaign(campaignId)}/commands`, body).pipe(
      map((r) => ({ seq: r.seq, token: r.token ? toToken(r.token) : null, tokens: (r.tokens ?? []).map(toToken) })),
      catchError(fail),
    );
  }

  /** One page of the monsters of an edition, by name: the SRD's, or every one */
  monsters(
    query: DndVttModels.Monster.DndMonsterQuery,
    edition: DndVttModels.Monster.DndEdition,
    srdOnly: boolean,
  ): Observable<DndVttModels.Monster.DndMonsterList> {
    const filter: Record<string, object> = {
      dnd_version_year: { filterType: 'date', type: 'equals', dateFrom: `${edition}-01-01` },
    };
    if (srdOnly) filter['is_srd'] = { filterType: 'boolean', type: 'true' };
    if (query.challengeRating) filter['challenge_rating'] = { filterType: 'set', values: [query.challengeRating] };
    if (query.creatureType) filter['creature_type'] = { filterType: 'set', values: [query.creatureType] };
    let params = new HttpParams()
      .set('fields', DndVttModels.Monster.MONSTER_LIST_FIELDS)
      .set('filter', JSON.stringify(filter))
      .set('limit', DndVttModels.Monster.MONSTER_PAGE_SIZE);
    const name = query.name.trim();
    if (name) params = params.set('name', name);
    return this.http
      .get<DndVttModels.Monster.DndMonsterList>(`${this.api()}/monsters/query`, { params })
      .pipe(catchError(fail));
  }

  /** A monster with its stat block (DMs read it from the frame) */
  monster(monsterId: string): Observable<DndVttModels.Monster.DndMonster> {
    const params = new HttpParams().set('fields', DndVttModels.Monster.MONSTER_FIELDS);
    return this.http
      .get<DndVttModels.Monster.DndMonster>(`${this.api()}/monsters/${encodeURIComponent(monsterId)}`, { params })
      .pipe(catchError(fail));
  }

  /** DMs get the tree (parent_id, sort_order); a player only the scene they're on */
  scenes(campaignId: string): Observable<DndVttModels.Vtt.VttSceneListSchema> {
    return this.http
      .get<DndVttModels.Vtt.VttSceneListSchema>(`${this.campaign(campaignId)}/scenes`)
      .pipe(catchError(fail));
  }

  createScene(
    campaignId: string,
    fields: DndVttModels.Vtt.VttSceneFields,
  ): Observable<DndVttModels.Vtt.VttSceneSchema> {
    return this.http
      .post<DndVttModels.Vtt.VttSceneSchema>(`${this.campaign(campaignId)}/scenes`, fields)
      .pipe(catchError(fail));
  }

  /** Only the fields sent change; everyone on the scene gets scene.updated */
  updateScene(sceneId: string, fields: DndVttModels.Vtt.VttSceneFields): Observable<DndVttModels.Vtt.VttSceneSchema> {
    return this.http.patch<DndVttModels.Vtt.VttSceneSchema>(this.scene(sceneId), fields).pipe(catchError(fail));
  }

  /** To the trash with everything under it; the ids trashed. A 409 while anyone is on one of them */
  deleteScene(sceneId: string): Observable<string[]> {
    return this.http.delete<string[]>(this.scene(sceneId)).pipe(catchError(fail));
  }

  /** The campaign's trashed scenes, newest first, and how long they're kept (DMs) */
  /** The campaign's saved markers, in the DMs' order */
  savedMarkers(campaignId: string): Observable<DndVttModels.Vtt.VttSavedMarkerListSchema> {
    return this.http
      .get<DndVttModels.Vtt.VttSavedMarkerListSchema>(`${this.campaign(campaignId)}/saved-markers`)
      .pipe(catchError(fail));
  }

  createSavedMarker(
    campaignId: string,
    marker: DndVttModels.Vtt.VttSavedMarkerInput,
  ): Observable<DndVttModels.Vtt.VttSavedMarkerSchema> {
    return this.http
      .post<DndVttModels.Vtt.VttSavedMarkerSchema>(`${this.campaign(campaignId)}/saved-markers`, marker)
      .pipe(catchError(fail));
  }

  updateSavedMarker(
    markerId: string,
    changes: DndVttModels.Vtt.VttSavedMarkerInput,
  ): Observable<DndVttModels.Vtt.VttSavedMarkerSchema> {
    return this.http
      .patch<DndVttModels.Vtt.VttSavedMarkerSchema>(this.savedMarker(markerId), changes)
      .pipe(catchError(fail));
  }

  deleteSavedMarker(markerId: string): Observable<void> {
    return this.http.delete<void>(this.savedMarker(markerId)).pipe(catchError(fail));
  }

  trash(campaignId: string): Observable<DndVttModels.Vtt.VttTrashSchema> {
    return this.http.get<DndVttModels.Vtt.VttTrashSchema>(`${this.campaign(campaignId)}/trash`).pipe(catchError(fail));
  }

  /** Back from the trash, with what was trashed with it */
  restoreScene(sceneId: string): Observable<DndVttModels.Vtt.VttSceneSchema> {
    return this.http
      .post<DndVttModels.Vtt.VttSceneSchema>(`${this.scene(sceneId)}/restore`, null)
      .pipe(catchError(fail));
  }

  /** Where the scene's tokens are now becomes its start layout; the scene comes back with start_saved_at */
  saveSceneStart(sceneId: string): Observable<DndVttModels.Vtt.VttSceneSchema> {
    return this.http.put<DndVttModels.Vtt.VttSceneSchema>(`${this.scene(sceneId)}/start`, null).pipe(catchError(fail));
  }

  /** Back to the start layout; everyone on the scene gets scene.reset and loads it again */
  resetScene(sceneId: string): Observable<VttCommandResult> {
    return this.http.post<VttCommandResult>(`${this.scene(sceneId)}/reset`, null).pipe(catchError(fail));
  }

  /** How characters arrive and who places summons (DMs); only the fields sent change */
  updateTableSettings(
    campaignId: string,
    patch: Partial<DndVttModels.Vtt.VttTableSettingsSchema>,
  ): Observable<DndVttModels.Vtt.VttTableSettingsSchema> {
    return this.http
      .patch<DndVttModels.Vtt.VttTableSettingsSchema>(`${this.campaign(campaignId)}/settings`, patch)
      .pipe(catchError(fail));
  }

  /** A character's card as the caller may see it */
  character(campaignId: string, characterId: string): Observable<DndVttModels.Vtt.VttCharacterCardSchema> {
    return this.http
      .get<DndVttModels.Vtt.VttCharacterCardSchema>(
        `${this.campaign(campaignId)}/characters/${encodeURIComponent(characterId)}`,
      )
      .pipe(catchError(fail));
  }

  /** One player to a scene (a split party); null sends them back to the scene everyone's on */
  setMemberScene(campaignId: string, userId: string, sceneId: string | null): Observable<VttCommandResult> {
    return this.http
      .put<VttCommandResult>(`${this.campaign(campaignId)}/members/${encodeURIComponent(userId)}/scene`, {
        scene_id: sceneId,
      })
      .pipe(catchError(fail));
  }

  /** The DM's curtain, whole: down for every player but those it's lifted for, or up */
  setCurtain(campaignId: string, curtain: DndVttModels.Vtt.VttCurtainSchema): Observable<VttCommandResult> {
    return this.http.put<VttCommandResult>(`${this.campaign(campaignId)}/curtain`, curtain).pipe(catchError(fail));
  }
  /** Everyone to this scene (null takes the table down) */
  setActiveScene(campaignId: string, sceneId: string | null): Observable<VttCommandResult> {
    return this.http
      .put<VttCommandResult>(`${this.campaign(campaignId)}/active-scene`, { scene_id: sceneId })
      .pipe(catchError(fail));
  }

  private savedMarker(markerId: string): string {
    return `${this.base()}/saved-markers/${encodeURIComponent(markerId)}`;
  }

  private campaign(campaignId: string): string {
    return `${this.base()}/campaigns/${encodeURIComponent(campaignId)}`;
  }

  private scene(sceneId: string): string {
    return `${this.base()}/scenes/${encodeURIComponent(sceneId)}`;
  }
}

function fail(error: unknown): Observable<never> {
  return throwError(() => toVttError(error));
}
function commandBody(command: VttCommand): DndVttModels.Vtt.VttCommandBody {
  switch (command.type) {
    case 'token.move':
      return {
        type: 'token.move',
        command_id: command.commandId,
        scene_id: command.sceneId,
        token_id: command.tokenId,
        x: command.cell.x,
        y: command.cell.y,
      };
    case 'tokens.move':
      return {
        type: 'tokens.move',
        command_id: command.commandId,
        scene_id: command.sceneId,
        moves: command.moves.map((move) => ({ token_id: move.tokenId, x: move.cell.x, y: move.cell.y })),
      };
    case 'ping':
      return { type: 'ping', scene_id: command.sceneId, x: command.at.x, y: command.at.y };
  }
}
