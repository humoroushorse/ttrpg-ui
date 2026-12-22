# shared-table-ui

This library was generated with [Nx](https://nx.dev).

## Compact tables

A table goes compact by its own width (under 40rem, `@ttrpg-ui/shared/layout/models`), so one in a narrow panel acts
as on a phone. Compact, only columns with `keepPinned: true` (a row's actions) stay pinned, on their own side or the
right; the others draw unpinned and the column menu hides Pin and Unpin. The pins are worked out as the table draws,
so the saved layout keeps them and they come back when there's room. Mark a table's actions column `keepPinned`.

## Running unit tests

Run `nx test shared-table-ui` to execute the unit tests.
