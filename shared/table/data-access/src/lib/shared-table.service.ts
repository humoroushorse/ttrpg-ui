import { Injectable, signal, Signal, inject } from '@angular/core';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';

/** What the cell menu's copies put between values: tabs paste into a spreadsheet's cells, commas are CSV */
export type CopySeparator = 'tab' | 'comma';

const COPY_SEPARATOR_KEY = 'SharedTableService.copySeparator';

@Injectable({
  providedIn: 'root',
})
export class SharedTableService {
  private readonly sharedLocalStorageService = inject(SharedLocalStorageService);

  private pageSizeOptions = signal<number[]>([10, 25, 100]);

  public selectedPageSize = signal<number>(this.getSelectedPageSize());

  public showFirstLastButtons = signal<boolean>(true);

  private filterDebounceTime = signal<number>(300);

  public readonly copySeparator = signal<CopySeparator>(
    this.sharedLocalStorageService.get<CopySeparator>(COPY_SEPARATOR_KEY) === 'comma' ? 'comma' : 'tab',
  );

  public setCopySeparator(separator: CopySeparator) {
    this.copySeparator.set(separator);
    this.sharedLocalStorageService.set<CopySeparator>(COPY_SEPARATOR_KEY, separator);
  }

  getPageSizeOptions(): Signal<number[]> {
    return this.pageSizeOptions.asReadonly();
  }

  getFilterDebounceTime(): Signal<number> {
    return this.filterDebounceTime.asReadonly();
  }

  public setSelectedPageSize(pageSize: number) {
    this.selectedPageSize.set(pageSize);
    this.sharedLocalStorageService.set<number>('SharedTableService.selectedPageSize', pageSize);
  }

  private getSelectedPageSize(): number {
    const storagePageSize = this.sharedLocalStorageService.get<number>('SharedTableService.selectedPageSize');
    return storagePageSize ?? this.pageSizeOptions()[0];
  }
}
