import { max, min, PathKind, SchemaPath, SchemaPathRules, validate } from '@angular/forms/signals';

/**
 * A Signal Forms rule: a whole number, within `limits` when given. Empty (`null`) passes; add `required()` when
 * it must be filled. The limits also become the input's `min` and `max` attributes.
 *
 *     form(model, (scene) => wholeNumber(scene.widthCells, { min: 1, max: 500 }));
 */
export function wholeNumber<TPathKind extends PathKind = PathKind.Root>(
  path: SchemaPath<number | null, SchemaPathRules.Supported, TPathKind>,
  limits: { min?: number; max?: number } = {},
): void {
  validate(path, ({ value }) => {
    const amount = value();
    return amount === null || Number.isInteger(amount) ? undefined : { kind: 'wholeNumber' };
  });
  if (limits.min !== undefined) min(path, limits.min);
  if (limits.max !== undefined) max(path, limits.max);
}
