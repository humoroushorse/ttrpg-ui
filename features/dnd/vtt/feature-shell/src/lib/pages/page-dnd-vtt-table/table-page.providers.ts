import { inject, Provider } from '@angular/core';
import { provideVttPanelOrder } from '@ttrpg-ui/shared/vtt/data-access';
import { VTT_PANEL_DOCK } from '@ttrpg-ui/shared/vtt/models';
import { VTT_TOOLS, VttPanelStack } from '@ttrpg-ui/shared/vtt/ui';
import { DndRollChoices, DndRollSituation } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { TableAreaPicker } from './table-area-picker';
import { TableAreas } from './table-areas';
import { castTool } from './table-cast.tool';
import { TableCasts } from './table-casts';
import { TableCurtain } from './table-curtain';
import { TableDice } from './table-dice';
import { TableDock } from './table-dock';
import { TableGridFit } from './table-grid-fit';
import { TableItems } from './table-items';
import { TableLinks } from './table-links';
import { TableLog } from './table-log';
import { TableMeasure } from './table-measure';
import { TablePanels } from './table-panels';
import { TablePlayerView } from './table-player-view';
import { TableRolls } from './table-rolls';
import { TableSceneActions } from './table-scene-actions';
import { TableSelection } from './table-selection';
import { linkTool, summonTool } from './table-cell-preview.tool';
import { TableSummons } from './table-summons';
import { TableTurn } from './table-turn';
import { TableWent } from './table-went';

/** The table page's own services: one table per tab, gone with the page */
export function tablePageProviders(): Provider[] {
  return [
    // which panel is in front of which, kept with their places: the stack here, where it sees the order's provider
    provideVttPanelOrder(),
    VttPanelStack,
    DndVttTableStore,
    TableGridFit,
    TableSceneActions,
    TableSelection,
    TableCurtain,
    TableAreas,
    TableAreaPicker,
    TableMeasure,
    TableCasts,
    TableSummons,
    TableLinks,
    TableWent,
    TablePlayerView,
    TableTurn,
    DndRollChoices,
    DndRollSituation,
    TableLog,
    TableRolls,
    TableDice,
    TablePanels,
    TableDock,
    // the panels' Dock and Float, and their drop strip
    { provide: VTT_PANEL_DOCK, useExisting: TableDock },
    TableItems,
    { provide: VTT_TOOLS, multi: true, useFactory: () => castTool(inject(TableCasts)) },
    { provide: VTT_TOOLS, multi: true, useFactory: () => linkTool(inject(TableLinks)) },
    { provide: VTT_TOOLS, multi: true, useFactory: () => summonTool(inject(TableSummons)) },
  ];
}
