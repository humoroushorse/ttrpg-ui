/** Where a link goes: router commands, plus query params when it has them (`?source=`) */
export interface Link {
  commands: readonly string[];
  queryParams?: Record<string, string>;
}
