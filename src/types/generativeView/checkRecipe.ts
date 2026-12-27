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
          .max(RECIPE_LIMITS.columns),
      }),
    )
    .min(1)
    .max(RECIPE_LIMITS.rows),
});

const unique = <T>(values: T[]) => [...new Set(values)];

/**
 * Widths that fill the row, in the proportions the composer gave. A composer
 * cannot be held to "the spans add up to 12" by a JSON Schema, and a column
 * may be dropped by the check. A row is never left part empty or too wide.
 */
export function fitSpans(spans: number[]): number[] {
  const width = RECIPE_LIMITS.spanTotal;
  const total = spans.reduce((sum, span) => sum + span, 0);
  if (total === width) return spans;
  const exact = spans.map((span) => (span * width) / total);
  const fitted = exact.map((value) => Math.max(1, Math.floor(value)));
  let spare = width - fitted.reduce((sum, span) => sum + span, 0);
  // Hand the spare units to the columns that lost most to rounding.
  const byLoss = exact
    .map((value, index) => ({ index, loss: value - Math.floor(value) }))
    .sort((a, b) => b.loss - a.loss);
  for (let turn = 0; spare > 0; turn += 1, spare -= 1) {
    fitted[byLoss[turn % byLoss.length].index] += 1;
  }
  // Rounding a narrow column up to 1 can overshoot: take from the widest.
  for (; spare < 0; spare += 1) {
    fitted[fitted.indexOf(Math.max(...fitted))] -= 1;
  }
  return fitted;
}

/**
 * A composer sometimes puts a blank piece of text in a line of a card, as a
 * spacer. It shows nothing, so it is taken out instead of failing the block.
 */
function withoutBlankPieces(value: unknown): unknown {
  if (!isRecord(value) || value.kind !== "cards") return value;
  if (!Array.isArray(value.layout)) return value;
  const lines = value.layout.flatMap((line: unknown) => {
    if (!isRecord(line) || !Array.isArray(line.pieces)) return [line];
    const pieces = line.pieces.filter(
      (piece: unknown) =>
        !(
          isRecord(piece) &&
          piece.piece === "text" &&
          typeof piece.text === "string" &&
          !piece.text.trim()
        ),
    );
    return pieces.length ? [{ ...line, pieces }] : [];
  });
  const { layout: _blank, ...rest } = value;
  return lines.length ? { ...rest, layout: lines } : rest;
}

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
  // A composer sometimes places the very same block twice, side by side.
  // The second one only repeats the first, so it is left out.
  const seen = new Set<string>();
  const REPEATABLE = new Set(["title", "caption", "divider"]);

  const checkLeaf = (value: unknown): LeafBlock | undefined => {
    const parsed = leafSchema.safeParse(withoutBlankPieces(value));
    if (!parsed.success) {
      dropped += 1;
      return undefined;
    }
    const block = parsed.data as LeafBlock;
    if (!REPEATABLE.has(block.kind)) {
      const key = JSON.stringify(block);
      if (seen.has(key)) return undefined;
      seen.add(key);
    }
    leaves += 1;
    // A chart or a column named twice would only be drawn twice.
    if (block.kind === "readings_chart")
      return { ...block, readings: unique(block.readings) };
    if (block.kind === "table")
      return { ...block, columns: unique(block.columns) };
    if (block.kind === "cards" && block.fields) {
      // The heading and the badge are on the card already.
      const fields = unique(block.fields).filter(
        (field) => field !== block.primary && field !== block.badge,
      );
      const { fields: _listed, ...rest } = block;
      return fields.length ? { ...rest, fields } : rest;
    }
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
    if (!columns.length) return [];
    const spans = fitSpans(columns.map((column) => column.span));
    return [
      {
        columns: columns.map((column, at) => ({ ...column, span: spans[at] })),
      },
    ];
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
