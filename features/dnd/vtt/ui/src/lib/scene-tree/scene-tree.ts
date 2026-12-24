import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Scene = DndVttModels.Vtt.VttSceneSchema;

/** The scene tree in order, each with its depth: children under their parent, by sort_order then name */
export function sceneTree(scenes: readonly Scene[]): { scene: Scene; depth: number }[] {
  const ids = new Set(scenes.map((s) => s.id));
  const children = new Map<string | null, Scene[]>();
  for (const s of scenes) {
    // a parent this list doesn't have (deleted) puts the scene at the top
    const parent = s.parent_id && ids.has(s.parent_id) ? s.parent_id : null;
    children.set(parent, [...(children.get(parent) ?? []), s]);
  }
  const rows: { scene: Scene; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    const level = [...(children.get(parent) ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
    );
    for (const scene of level) {
      rows.push({ scene, depth });
      walk(scene.id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

/** Each scene's place in the tree, "Castle Ravenloft › Floor 1", so scenes with the same name can be told apart */
export function scenePaths(scenes: readonly Scene[]): Map<string, string> {
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const paths = new Map<string, string>();
  for (const s of scenes) {
    const names = [s.name];
    const seen = new Set([s.id]);
    let parent = s.parent_id ? byId.get(s.parent_id) : undefined;
    // a deleted parent, or a cycle the API never makes, ends the path
    while (parent && !seen.has(parent.id)) {
      names.unshift(parent.name);
      seen.add(parent.id);
      parent = parent.parent_id ? byId.get(parent.parent_id) : undefined;
    }
    paths.set(s.id, names.join(' › '));
  }
  return paths;
}
