/**
 * A recipe is the plain JSON that describes a generated view: rows, columns
 * and blocks. A composer (a model, or the backend's simulator) writes it; CARE
 * checks it with `checkRecipe` and draws it with `GeneratedView`. A recipe
 * never holds patient data, markup or code: a block only names something from
 * the catalog, and CARE fills it in.
 */
import { z } from "zod";

import type { JSONSchema2020 } from "@/Utils/schema/types";

import type { DataFieldSpec } from "./dataSources";

export const RECIPE_VERSION = 1;

export const RECIPE_LIMITS = {
  rows: 6,
  columns: 4,
  /** A row is twelve units wide, as a workspace page is. */
  spanTotal: 12,
  blocksPerColumn: 8,
  /** Blocks inside a section, a tab or an accordion item. */
  nestedBlocks: 6,
  tabs: 5,
  accordionItems: 6,
  tiles: 4,
  tableColumns: 6,
  tableRows: 50,
  listRows: 20,
  /** The fields listed on one card, under its heading. */
  cardFields: 5,
  cards: 24,
  cardsPerRow: 4,
  /** A card designed by the composer: its lines, and the pieces on a line. */
  cardLines: 6,
  cardPieces: 4,
  readings: 6,
  /** Blocks that show something, across the whole recipe. */
  leafBlocks: 24,
  title: 80,
  label: 40,
  caption: 200,
} as const;

/** An existing encounter widget the composer may place. */
export interface CatalogWidget {
  type: string;
  label: string;
  description: string;
  /** When to pick it, in English, for the composer. */
  hint?: string;
  /** The settings the composer may give it. Absent: it takes none. */
  config?: z.ZodType<Record<string, unknown>>;
}

/** An observation chart of the deployment, such as blood pressure. */
export interface CatalogReading {
  id: string;
  label: string;
}

export interface CatalogSource {
  id: string;
  label: string;
  description: string;
  fields: (Pick<DataFieldSpec, "id" | "kind" | "groupable"> & {
    label: string;
  })[];
}

/** Everything a recipe may name, for this user on this deployment. */
export interface ViewCatalog {
  widgets: CatalogWidget[];
  readings: CatalogReading[];
  sources: CatalogSource[];
}

interface Titled {
  title?: string;
}

export interface WidgetBlock extends Titled {
  kind: "widget";
  type: string;
  config?: Record<string, unknown>;
}
export interface ReadingsChartBlock extends Titled {
  kind: "readings_chart";
  readings: string[];
  height?: number;
  columns?: number;
}
export interface TableBlock extends Titled {
  kind: "table";
  source: string;
  columns: string[];
  limit?: number;
}
export interface ListBlock extends Titled {
  kind: "list";
  source: string;
  primary: string;
  secondary?: string;
  badge?: string;
  limit?: number;
}
/** How a piece of text on a card looks. */
export const CARD_TEXT_STYLES = [
  "heading",
  "strong",
  "normal",
  "muted",
  "small",
] as const;
export type CardTextStyle = (typeof CARD_TEXT_STYLES)[number];

/** One small part of a card: a field's value, fixed words, or a divider. */
export type CardPiece =
  | { piece: "value"; field: string; style?: CardTextStyle; label?: boolean }
  | { piece: "text"; text: string; style?: CardTextStyle }
  | { piece: "divider" };

/** One line of a card: its pieces, left to right. */
export interface CardLine {
  pieces: CardPiece[];
  /** The first piece sits at the left edge and the last at the right. */
  spread?: boolean;
}

export interface CardsBlock extends Titled {
  kind: "cards";
  source: string;
  /** The field shown as the heading of each card. */
  primary: string;
  /** Fields listed on each card, each with its label. */
  fields?: string[];
  badge?: string;
  /** The inside of a card, line by line. It replaces the standard card. */
  layout?: CardLine[];
  per_row?: number;
  limit?: number;
}
export interface ChartBlock extends Titled {
  kind: "chart";
  source: string;
  group_by: string;
}
export interface TilesBlock {
  kind: "tiles";
  items: { source: string; label?: string }[];
}
export interface PeopleBlock extends Titled {
  kind: "people";
}
export interface TitleBlock {
  kind: "title";
  text: string;
  level?: number;
}
export interface CaptionBlock {
  kind: "caption";
  text: string;
}
export interface DividerBlock {
  kind: "divider";
}

/** A block that shows something itself. */
export type LeafBlock =
  | WidgetBlock
  | ReadingsChartBlock
  | TableBlock
  | ListBlock
  | CardsBlock
  | ChartBlock
  | TilesBlock
  | PeopleBlock
  | TitleBlock
  | CaptionBlock
  | DividerBlock;

export interface SectionBlock {
  kind: "section";
  title: string;
  description?: string;
  blocks: LeafBlock[];
}
export interface TabsBlock {
  kind: "tabs";
  tabs: { label: string; blocks: LeafBlock[] }[];
}
export interface AccordionBlock {
  kind: "accordion";
  items: { label: string; blocks: LeafBlock[] }[];
}

/** A block that groups leaf blocks. Containers do not nest. */
export type ContainerBlock = SectionBlock | TabsBlock | AccordionBlock;
export type RecipeBlock = LeafBlock | ContainerBlock;

export interface RecipeColumn {
  span: number;
  blocks: RecipeBlock[];
}
export interface RecipeRow {
  columns: RecipeColumn[];
}
export interface Recipe {
  version: typeof RECIPE_VERSION;
  title: string;
  rows: RecipeRow[];
}

/** What each kind of block is for, in English, for the composer. */
export const BRICK_DESCRIPTIONS = {
  widget:
    "An existing CARE encounter widget, named by `type`. It brings its own heading, data and empty state.",
  readings_chart:
    "Charts of readings over time, one per id in `readings`. The clinician can switch them to a table and change the time span.",
  table:
    "A table of one data source. `columns` are field ids of that source, in order: six at most, the most useful first.",
  list: "A compact list of one data source: `primary` and `secondary` text, and a `badge` field as a coloured label.",
  cards:
    'A grid of cards, one per record of a data source. Standard card: `primary` is its heading, `fields` (the two to four most useful) are listed under it with their labels, and a `badge` field shows as a coloured label. Designed card: when the clinician describes how a card should look, give `layout` instead of `fields` and `badge`. It lists the lines of a card from top to bottom. A line holds pieces from left to right: a field\'s `value` in a text style (a coloured label or a person draws as one), fixed `text` such as "Ordered by", or a `divider`. `spread` pushes the last piece to the right edge.',
  chart:
    "A bar chart that counts the rows of one data source by a groupable field (`group_by`), such as investigations by status.",
  tiles:
    "Number tiles: how many rows each named data source has. Good as a first row.",
  people: "The care team of the encounter, with names and roles.",
  title: "A heading. `level` 1 is the largest, 3 the smallest.",
  caption:
    "One short line of plain helper text. Never a statement about the patient.",
  divider: "A horizontal line between blocks.",
  section: "A titled card that groups a few blocks.",
  tabs: "Tabs; each has a label and its own blocks. Use for alternatives the clinician switches between.",
  accordion: "Fold-out items; each has a label and its own blocks.",
} as const satisfies Record<RecipeBlock["kind"], string>;

/** The catalog as plain JSON, as the composer reads it. */
export interface ViewMenu {
  widgets: {
    type: string;
    label: string;
    description: string;
    hint?: string;
    config?: JSONSchema2020;
  }[];
  readings: CatalogReading[];
  sources: CatalogSource[];
  bricks: { kind: string; description: string }[];
}

const text = (max: number) => z.string().trim().min(1).max(max);
const blockTitle = text(RECIPE_LIMITS.title).optional();

/** The schema of each leaf block the catalog allows; a kind it cannot fill is left out. */
function leafSchemas(catalog: ViewCatalog): z.ZodType[] {
  const schemas: z.ZodType[] = [];
  const plain = catalog.widgets.filter((widget) => !widget.config);
  if (plain.length) {
    schemas.push(
      z.strictObject({
        kind: z.literal("widget"),
        type: z.enum(plain.map((widget) => widget.type)),
        title: blockTitle,
      }),
    );
  }
  for (const widget of catalog.widgets) {
    if (!widget.config) continue;
    schemas.push(
      z.strictObject({
        kind: z.literal("widget"),
        type: z.literal(widget.type),
        title: blockTitle,
        config: widget.config.optional(),
      }),
    );
  }
  if (catalog.readings.length) {
    schemas.push(
      z.strictObject({
        kind: z.literal("readings_chart"),
        readings: z
          .array(z.enum(catalog.readings.map((reading) => reading.id)))
          .min(1)
          .max(RECIPE_LIMITS.readings),
        title: blockTitle,
        height: z
          .number()
          .int()
          .min(120)
          .max(600)
          .optional()
          .describe("Height of each chart in pixels. A taller chart: more."),
        columns: z
          .number()
          .int()
          .min(1)
          .max(2)
          .optional()
          .describe("How many charts sit side by side."),
      }),
    );
  }
  const sources = catalog.sources.filter((source) => source.fields.length);
  for (const source of sources) {
    const field = z.enum(source.fields.map(({ id }) => id));
    const badges = source.fields.filter(({ kind }) => kind === "badge");
    const groupable = source.fields.filter(({ groupable }) => groupable);
    schemas.push(
      z.strictObject({
        kind: z.literal("table"),
        source: z.literal(source.id),
        columns: z.array(field).min(1).max(RECIPE_LIMITS.tableColumns),
        limit: z.number().int().min(1).max(RECIPE_LIMITS.tableRows).optional(),
        title: blockTitle,
      }),
      z.strictObject({
        kind: z.literal("list"),
        source: z.literal(source.id),
        primary: field,
        secondary: field.optional(),
        ...(badges.length
          ? { badge: z.enum(badges.map(({ id }) => id)).optional() }
          : {}),
        limit: z.number().int().min(1).max(RECIPE_LIMITS.listRows).optional(),
        title: blockTitle,
      }),
      z.strictObject({
        kind: z.literal("cards"),
        source: z.literal(source.id),
        primary: field,
        fields: z.array(field).min(1).max(RECIPE_LIMITS.cardFields).optional(),
        ...(badges.length
          ? { badge: z.enum(badges.map(({ id }) => id)).optional() }
          : {}),
        layout: z
          .array(
            z.strictObject({
              pieces: z
                .array(
                  z.union([
                    z.strictObject({
                      piece: z.literal("value"),
                      field,
                      style: z.enum(CARD_TEXT_STYLES).optional(),
                      label: z
                        .boolean()
                        .optional()
                        .describe("Show the name of the field before it."),
                    }),
                    z.strictObject({
                      piece: z.literal("text"),
                      text: text(RECIPE_LIMITS.label),
                      style: z.enum(CARD_TEXT_STYLES).optional(),
                    }),
                    z.strictObject({ piece: z.literal("divider") }),
                  ]),
                )
                .min(1)
                .max(RECIPE_LIMITS.cardPieces),
              spread: z.boolean().optional(),
            }),
          )
          .min(1)
          .max(RECIPE_LIMITS.cardLines)
          .optional(),
        per_row: z
          .number()
          .int()
          .min(1)
          .max(RECIPE_LIMITS.cardsPerRow)
          .optional()
          .describe(
            'How many cards sit side by side on a wide screen. "Two per row" is 2 here, in one block: not two columns of the view.',
          ),
        limit: z.number().int().min(1).max(RECIPE_LIMITS.cards).optional(),
        title: blockTitle,
      }),
    );
    if (groupable.length) {
      schemas.push(
        z.strictObject({
          kind: z.literal("chart"),
          source: z.literal(source.id),
          group_by: z.enum(groupable.map(({ id }) => id)),
          title: blockTitle,
        }),
      );
    }
  }
  if (sources.length) {
    schemas.push(
      z.strictObject({
        kind: z.literal("tiles"),
        items: z
          .array(
            z.strictObject({
              source: z.enum(sources.map(({ id }) => id)),
              label: text(RECIPE_LIMITS.label).optional(),
            }),
          )
          .min(1)
          .max(RECIPE_LIMITS.tiles),
      }),
    );
  }
  schemas.push(
    z.strictObject({ kind: z.literal("people"), title: blockTitle }),
    z.strictObject({
      kind: z.literal("title"),
      text: text(RECIPE_LIMITS.title),
      level: z.number().int().min(1).max(3).optional(),
    }),
    z.strictObject({
      kind: z.literal("caption"),
      text: text(RECIPE_LIMITS.caption),
    }),
    z.strictObject({ kind: z.literal("divider") }),
  );
  return schemas;
}

/**
 * The schemas of a recipe built only from this catalog. `checkRecipe` uses the
 * parts to keep the valid blocks of a recipe that has a bad one; `recipe` is
 * the whole, as the composer is given it.
 */
export function buildRecipeSchemas(catalog: ViewCatalog) {
  const leaf = z.union(leafSchemas(catalog));
  const nested = z.array(leaf).min(1).max(RECIPE_LIMITS.nestedBlocks);
  const section = z.strictObject({
    kind: z.literal("section"),
    title: text(RECIPE_LIMITS.title),
    description: text(RECIPE_LIMITS.caption).optional(),
    blocks: nested,
  });
  const tabs = z.strictObject({
    kind: z.literal("tabs"),
    tabs: z
      .array(
        z.strictObject({ label: text(RECIPE_LIMITS.label), blocks: nested }),
      )
      .min(2)
      .max(RECIPE_LIMITS.tabs),
  });
  const accordion = z.strictObject({
    kind: z.literal("accordion"),
    items: z
      .array(
        z.strictObject({ label: text(RECIPE_LIMITS.title), blocks: nested }),
      )
      .min(1)
      .max(RECIPE_LIMITS.accordionItems),
  });
  const block = z.union([leaf, section, tabs, accordion]);
  const recipe = z.strictObject({
    version: z.literal(RECIPE_VERSION),
    title: text(RECIPE_LIMITS.title),
    rows: z
      .array(
        z.strictObject({
          columns: z
            .array(
              z.strictObject({
                span: z
                  .number()
                  .int()
                  .min(1)
                  .max(RECIPE_LIMITS.spanTotal)
                  .describe(
                    "Width in twelfths of the row. The spans of a row add up to 12.",
                  ),
                blocks: z
                  .array(block)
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
  return { leaf, recipe };
}

function toJsonSchema(schema: z.ZodType): JSONSchema2020 {
  return z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io: "input",
    reused: "ref",
  }) as JSONSchema2020;
}

/** The JSON Schema of a recipe, for the composer to answer in. */
export function recipeJsonSchema(catalog: ViewCatalog): JSONSchema2020 {
  return toJsonSchema(buildRecipeSchemas(catalog).recipe);
}

/** The catalog as the composer reads it: labels, descriptions and settings. */
export function menuFromCatalog(catalog: ViewCatalog): ViewMenu {
  const kinds = new Set<string>([
    "widget",
    "people",
    "title",
    "caption",
    "divider",
  ]);
  if (catalog.readings.length) kinds.add("readings_chart");
  if (catalog.sources.length) {
    for (const kind of ["table", "list", "cards", "tiles"]) kinds.add(kind);
    if (catalog.sources.some(({ fields }) => fields.some((f) => f.groupable)))
      kinds.add("chart");
  }
  for (const kind of ["section", "tabs", "accordion"]) kinds.add(kind);
  return {
    widgets: catalog.widgets.map(
      ({ type, label, description, hint, config }) => ({
        type,
        label,
        description,
        ...(hint ? { hint } : {}),
        ...(config ? { config: toJsonSchema(config) } : {}),
      }),
    ),
    readings: catalog.readings,
    sources: catalog.sources,
    bricks: Object.entries(BRICK_DESCRIPTIONS)
      .filter(([kind]) => kinds.has(kind))
      .map(([kind, description]) => ({ kind, description })),
  };
}
