import { Component, inject, input, ChangeDetectionStrategy, ViewChild } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { MatTableDataSource } from '@angular/material/table';
import { SharedDownloadService } from '@ttrpg-ui/shared/download/data-access';

@Component({
  selector: 'lib-shared-table-tools-download',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './shared-table-tools-download.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './shared-table-tools-download.component.scss',
})
export class SharedTableToolsDownloadComponent<T> {
  private readonly sharedDownloadService = inject(SharedDownloadService);

  dataSource = input<MatTableDataSource<T>>();
  displayedColumns = input<string[]>([]);

  /** Download as JSON or CSV; the parent menu's "Save Data" item opens it */
  @ViewChild(MatMenu, { static: true }) menu!: MatMenu;

  downloadJson() {
    this.sharedDownloadService.downloadFileJson(this.getFilteredData(), undefined);
  }

  downloadCsv() {
    this.sharedDownloadService.downloadFileCsv(this.getFilteredData(), this.displayedColumns(), undefined);
  }

  private getFilteredData(): T[] {
    const dataSource = this.dataSource();
    if (!dataSource) return [] as T[];
    return dataSource.sort ? dataSource.sortData(dataSource.filteredData, dataSource.sort) : dataSource.filteredData;
  }
}
