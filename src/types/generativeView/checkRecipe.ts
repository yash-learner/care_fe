import { z } from "zod";

import {
  buildRecipeSchemas,
  RECIPE_LIMITS,
  RECIPE_VERSION,
  type ContainerBlock,
  type LeafBlock,
  type Recipe,
  type RecipeBlock,
  type RecipeColumn,
  type RecipeRow,
  type ViewCatalog,
} from "./recipe";

export type RecipeCheck =
  | {
      ok: true;
      recipe: Recipe;
      /** Blocks left out because the catalog does not allow them as written. */
      dropped: number;
    }
  | {
      ok: false;
      /** "invalid": the frame is broken. "empty": no block survived. */
      reason: "invalid" | "empty";
    };

const text = (max: number) => z.string().trim().min(1).max(max);

// The frame of a recipe, with every block still unchecked. A recipe whose
// frame is wrong is rejected whole; a wrong block inside a sound frame is
// dropped on its own.
const frameSchema = z.strictObject({
  version: z.literal(RECIPE_VERSION),
  title: text(RECIPE_LIMITS.title),
  rows: z
    .array(
      z.strictObject({
        columns: z
          .array(
            z.strictObject({
              span: z.number().int().min(1).max(RECIPE_LIMITS.spanTotal),
              blocks: z
                .array(z.unknown())
                .min(1)
                .max(RECIPE_LIMITS.blocksPerColumn),
            }),
          )
          .min(1)
          .max(RECIPE_LIMITS.columns)
          .refine(
            (columns) =>
              columns.reduce((sum, column) => sum + column.span, 0) <=
              RECIPE_LIMITS.spanTotal,
          ),
      }),
    )
    .min(1)
    .max(RECIPE_LIMITS.rows),
});

const unique = <T>(values: T[]) => [...new Set(values)];

/**
 * Check a recipe from a composer against the catalog. Nothing in a recipe is
 * trusted: a block must match a schema built from the catalog, key for key,
 * or it is dropped. The result holds only checked values.
 */
export function checkRecipe(input: unknown, catalog: ViewCatalog): RecipeCheck {
  const frame = frameSchema.safeParse(input);
  if (!frame.success) return { ok: false, reason: "invalid" };

  const { leaf: leafSchema } = buildRecipeSchemas(catalog);
  let dropped = 0;
  let leaves = 0;

  const checkLeaf = (value: unknown): LeafBlock | undefined => {
    const parsed = leafSchema.safeParse(value);
    if (!parsed.success) {
      dropped += 1;
      return undefined;
    }
    leaves += 1;
    const block = parsed.data as LeafBlock;
    // A chart or a column named twice would only be drawn twice.
    if (block.kind === "readings_chart")
      return { ...block, readings: unique(block.readings) };
    if (block.kind === "table")
      return { ...block, columns: unique(block.columns) };
    return block;
  };

  const checkNested = (value: unknown): LeafBlock[] => {
    if (!Array.isArray(value)) return [];
    if (value.length > RECIPE_LIMITS.nestedBlocks) {
      dropped += value.length - RECIPE_LIMITS.nestedBlocks;
    }
    return value
      .slice(0, RECIPE_LIMITS.nestedBlocks)
      .flatMap((item) => checkLeaf(item) ?? []);
  };

  // The parts of a container: a label (or title) and the blocks under it.
  const checkParts = (value: unknown, labelMax: number, max: number) => {
    if (!Array.isArray(value)) return [];
    return value.slice(0, max).flatMap((part) => {
      if (!isRecord(part)) return [];
      const label = text(labelMax).safeParse(part.label);
      const blocks = checkNested(part.blocks);
      return label.success && blocks.length
        ? [{ label: label.data, blocks }]
        : [];
    });
  };

  const checkContainer = (
    value: Record<string, unknown>,
  ): ContainerBlock | LeafBlock[] | undefined => {
    if (value.kind === "section") {
      const title = text(RECIPE_LIMITS.title).safeParse(value.title);
      const description = text(RECIPE_LIMITS.caption).safeParse(
        value.description,
      );
      const blocks = checkNested(value.blocks);
      if (!blocks.length) return undefined;
      // A section that lost its title still shows its blocks.
      if (!title.success) return blocks;
      return {
        kind: "section",
        title: title.data,
        ...(description.success ? { description: description.data } : {}),
        blocks,
      };
    }
    if (value.kind === "tabs") {
      const tabs = checkParts(
        value.tabs,
        RECIPE_LIMITS.label,
        RECIPE_LIMITS.tabs,
      );
      if (!tabs.length) return undefined;
      // One tab is not a choice: show it as a section instead.
      if (tabs.length === 1)
        return {
          kind: "section",
          title: tabs[0].label,
          blocks: tabs[0].blocks,
        };
      return { kind: "tabs", tabs };
    }
    const items = checkParts(
      value.items,
      RECIPE_LIMITS.title,
      RECIPE_LIMITS.accordionItems,
    );
    return items.length ? { kind: "accordion", items } : undefined;
  };

  const checkBlock = (value: unknown): RecipeBlock[] => {
    if (
      isRecord(value) &&
      (value.kind === "section" ||
        value.kind === "tabs" ||
        value.kind === "accordion")
    ) {
      const container = checkContainer(value);
      if (!container) {
        dropped += 1;
        return [];
      }
      return Array.isArray(container) ? container : [container];
    }
    const leaf = checkLeaf(value);
    return leaf ? [leaf] : [];
  };

  const rows: RecipeRow[] = frame.data.rows.flatMap((row) => {
    const columns: RecipeColumn[] = row.columns.flatMap((column) => {
      const blocks = column.blocks
        .flatMap(checkBlock)
        .slice(0, RECIPE_LIMITS.blocksPerColumn);
      return blocks.length ? [{ span: column.span, blocks }] : [];
    });
    return columns.length ? [{ columns }] : [];
  });

  if (leaves > RECIPE_LIMITS.leafBlocks)
    return { ok: false, reason: "invalid" };
  if (!rows.length) return { ok: false, reason: "empty" };
  return {
    ok: true,
    recipe: { version: RECIPE_VERSION, title: frame.data.title, rows },
    dropped,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
