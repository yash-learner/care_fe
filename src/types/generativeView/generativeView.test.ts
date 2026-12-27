import i18next from "i18next";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";

import { normalizePlotConfig } from "@/types/emr/observation/plotConfig";
import { ENCOUNTER_WIDGET_TYPES } from "@/types/workspace/widgetConfigSchemas";

import { buildViewCatalog, COMPOSER_WIDGETS, readingGroups } from "./catalog";
import { checkRecipe, fitSpans } from "./checkRecipe";
import { DATA_SOURCES } from "./dataSources";
import {
  BRICK_DESCRIPTIONS,
  menuFromCatalog,
  RECIPE_LIMITS,
  recipeJsonSchema,
  type Recipe,
  type ViewCatalog,
} from "./recipe";
import { sampleRecipes } from "./samples";

const translations = JSON.parse(
  readFileSync(
    new URL("../../../public/locale/en.json", import.meta.url),
    "utf8",
  ),
) as Record<string, string>;
const plots = normalizePlotConfig(
  JSON.parse(
    readFileSync(
      new URL("../../../public/config/plots.json", import.meta.url),
      "utf8",
    ),
  ),
);

let catalog: ViewCatalog;

before(async () => {
  await i18next.init({
    lng: "en",
    resources: { en: { translation: translations } },
  });
  catalog = buildViewCatalog(i18next.t, plots);
});

const recipe = (blocks: unknown[], span = 12): unknown => ({
  version: 1,
  title: "A view",
  rows: [{ columns: [{ span, blocks }] }],
});

const kept = (input: unknown) => {
  const result = checkRecipe(input, catalog);
  assert.equal(result.ok, true, "the recipe should be accepted");
  if (!result.ok) throw new Error("unreachable");
  return result;
};

const firstBlocks = (result: { recipe: Recipe }) =>
  result.recipe.rows[0].columns[0].blocks;

test("the catalog offers only known, read-only widgets", () => {
  const types = catalog.widgets.map((widget) => widget.type);
  assert.deepEqual(new Set(types), new Set(Object.keys(COMPOSER_WIDGETS)));
  for (const type of types) assert.ok(ENCOUNTER_WIDGET_TYPES.includes(type));
  for (const action of [
    "quick_actions",
    "favorite_forms",
    "draft_forms",
    "encounter_actions",
    "observation_chart",
  ]) {
    assert.ok(!types.includes(action), `${action} must not be offered`);
  }
  for (const widget of catalog.widgets) {
    assert.ok(widget.label && widget.description, widget.type);
  }
});

test("every label of the data menu has an English translation", () => {
  for (const source of DATA_SOURCES) {
    assert.ok(translations[source.labelKey], source.labelKey);
    for (const field of source.fields) {
      assert.ok(translations[field.labelKey], field.labelKey);
    }
  }
});

test("readings come from the plots config", () => {
  assert.deepEqual(
    catalog.readings.map((reading) => reading.id),
    [...readingGroups(plots).keys()],
  );
  assert.ok(
    catalog.readings.some((reading) => reading.id === "blood-pressure"),
  );
});

test("the menu describes every brick and gives widget settings as JSON Schema", () => {
  const menu = menuFromCatalog(catalog);
  assert.deepEqual(
    new Set(menu.bricks.map((brick) => brick.kind)),
    new Set(Object.keys(BRICK_DESCRIPTIONS)),
  );
  const requests = menu.widgets.find(
    (widget) => widget.type === "service_requests",
  );
  assert.equal(requests?.config?.type, "object");
  assert.equal(requests?.config?.additionalProperties, false);
  assert.equal(
    menu.widgets.find((widget) => widget.type === "allergies")?.config,
    undefined,
  );
  // The whole menu is sent on every request: keep it small.
  assert.ok(JSON.stringify(menu).length < 30_000);
});

test("the recipe JSON Schema is self-contained and closed", () => {
  const schema = recipeJsonSchema(catalog);
  const json = JSON.stringify(schema);
  assert.equal(schema.type, "object");
  assert.equal(schema.additionalProperties, false);
  assert.ok(json.length < 100_000, `schema is ${json.length} bytes`);
  for (const [, ref] of json.matchAll(/"\$ref":"([^"]+)"/g)) {
    assert.ok(ref.startsWith("#/"), `${ref} must be a local reference`);
  }
  // No block may carry free-form keys.
  assert.ok(!json.includes('"additionalProperties":{}'));
  assert.ok(!json.includes('"additionalProperties":true'));
});

test("the sample recipes pass the check untouched", () => {
  for (const sample of sampleRecipes(i18next.t)) {
    const result = kept(sample.recipe);
    assert.equal(result.dropped, 0, sample.id);
    assert.deepEqual(result.recipe, sample.recipe, sample.id);
  }
});

test("a block the catalog does not know is dropped, the rest is kept", () => {
  const result = kept(
    recipe([
      { kind: "widget", type: "allergies" },
      { kind: "widget", type: "quick_actions" },
      { kind: "widget", type: "made_up" },
      { kind: "html", html: "<script>alert(1)</script>" },
      { kind: "table", source: "passwords", columns: ["name"] },
      { kind: "table", source: "allergies", columns: ["name", "secret"] },
      { kind: "readings_chart", readings: ["made-up"] },
      "not a block",
    ]),
  );
  assert.equal(result.dropped, 7);
  assert.deepEqual(firstBlocks(result), [
    { kind: "widget", type: "allergies" },
  ]);
});

test("a block with an unknown key is dropped", () => {
  const result = checkRecipe(
    recipe([
      { kind: "widget", type: "allergies", onClick: "steal()" },
      { kind: "caption", text: "ok", href: "https://example.com" },
      { kind: "divider", className: "fixed inset-0" },
    ]),
    catalog,
  );
  assert.deepEqual(result, { ok: false, reason: "empty" });
});

test("a composer cannot give a widget medical codes or record ids", () => {
  const code = { system: "http://loinc.org", code: "8480-6", display: "BP" };
  const result = checkRecipe(
    recipe([
      { kind: "widget", type: "vitals", config: { codes: [code] } },
      {
        kind: "widget",
        type: "questionnaire_responses",
        config: { questionnaire: "5b3c1c0e-8d2c-4c59-9d0c-0c7d2a3f1b11" },
      },
      {
        kind: "widget",
        type: "recent_encounters",
        config: { care_team_user: "someone" },
      },
      {
        kind: "widget",
        type: "encounter_summary",
        config: { tabs: ["actions"] },
      },
      {
        kind: "widget",
        type: "encounter_summary",
        config: { tabs: ["details"], default_tab: "reports" },
      },
    ]),
    catalog,
  );
  assert.deepEqual(result, { ok: false, reason: "empty" });
});

test("widget settings within the allowed options are kept", () => {
  const blocks = [
    {
      kind: "widget",
      type: "service_requests",
      title: "Active tests",
      config: { status: "active", limit: 5 },
    },
    {
      kind: "widget",
      type: "current_medications",
      config: { sources: "prescriptions" },
    },
    {
      kind: "widget",
      type: "encounter_summary",
      config: { tabs: ["details", "reports"], default_tab: "reports" },
    },
    { kind: "widget", type: "recent_encounters", config: { limit: 3 } },
  ];
  const result = kept(recipe(blocks));
  assert.equal(result.dropped, 0);
  assert.deepEqual(firstBlocks(result), blocks);
});

test("text is trimmed and capped", () => {
  const result = kept(
    recipe([
      { kind: "title", text: "  Heading  ", level: 2 },
      { kind: "title", text: "x".repeat(RECIPE_LIMITS.title + 1) },
      { kind: "caption", text: "   " },
      { kind: "title", text: "Level", level: 7 },
    ]),
  );
  assert.equal(result.dropped, 3);
  assert.deepEqual(firstBlocks(result), [
    { kind: "title", text: "Heading", level: 2 },
  ]);
});

test("duplicate readings and columns are merged", () => {
  const result = kept(
    recipe([
      { kind: "readings_chart", readings: ["pulse", "pulse", "spo2"] },
      {
        kind: "table",
        source: "medications",
        columns: ["name", "name", "status"],
      },
    ]),
  );
  assert.deepEqual(firstBlocks(result), [
    { kind: "readings_chart", readings: ["pulse", "spo2"] },
    { kind: "table", source: "medications", columns: ["name", "status"] },
  ]);
});

test("a chart may only count by a groupable field of its source", () => {
  const result = kept(
    recipe([
      { kind: "chart", source: "investigations", group_by: "status" },
      { kind: "chart", source: "investigations", group_by: "name" },
      { kind: "chart", source: "symptoms", group_by: "priority" },
      { kind: "list", source: "allergies", primary: "name", badge: "note" },
    ]),
  );
  assert.equal(result.dropped, 3);
  assert.equal(firstBlocks(result).length, 1);
});

test("containers keep their valid blocks and do not nest", () => {
  const result = kept(
    recipe([
      {
        kind: "section",
        title: "Problems",
        blocks: [
          { kind: "widget", type: "diagnosis" },
          { kind: "widget", type: "nope" },
          { kind: "section", title: "Inner", blocks: [{ kind: "divider" }] },
        ],
      },
      {
        kind: "tabs",
        tabs: [
          { label: "One", blocks: [{ kind: "widget", type: "symptoms" }] },
          { label: "Two", blocks: [{ kind: "widget", type: "nope" }] },
        ],
      },
      { kind: "accordion", items: [{ label: "Empty", blocks: [] }] },
      { kind: "section", blocks: [{ kind: "people" }] },
    ]),
  );
  assert.deepEqual(firstBlocks(result), [
    {
      kind: "section",
      title: "Problems",
      blocks: [{ kind: "widget", type: "diagnosis" }],
    },
    // One tab left: shown as a section.
    {
      kind: "section",
      title: "One",
      blocks: [{ kind: "widget", type: "symptoms" }],
    },
    // A section without a title still shows its blocks.
    { kind: "people" },
  ]);
  assert.equal(result.dropped, 4);
});

test("a broken frame rejects the whole recipe", () => {
  const block = { kind: "widget", type: "allergies" };
  const column = (span: number) => ({ span, blocks: [block] });
  const invalid: unknown[] = [
    null,
    "recipe",
    [],
    {},
    { ...(recipe([block]) as object), version: 2 },
    { ...(recipe([block]) as object), title: "" },
    { ...(recipe([block]) as object), extra: true },
    { ...(recipe([block]) as object), __proto__: { polluted: true }, rows: [] },
    { version: 1, title: "t", rows: [{ columns: [column(0)] }] },
    { version: 1, title: "t", rows: [{ columns: [column(2.5)] }] },
    {
      version: 1,
      title: "t",
      rows: [{ columns: Array.from({ length: 5 }, () => column(2)) }],
    },
    {
      version: 1,
      title: "t",
      rows: Array.from({ length: RECIPE_LIMITS.rows + 1 }, () => ({
        columns: [column(12)],
      })),
    },
    { version: 1, title: "t", rows: [{ columns: [column(12)], style: "x" }] },
  ];
  for (const input of invalid) {
    assert.deepEqual(
      checkRecipe(input, catalog),
      { ok: false, reason: "invalid" },
      JSON.stringify(input),
    );
  }
});

test("the columns of a row always fill it", () => {
  assert.deepEqual(fitSpans([6, 6]), [6, 6]);
  assert.deepEqual(fitSpans([4]), [12], "a lone narrow column is stretched");
  assert.deepEqual(fitSpans([4, 4]), [6, 6]);
  assert.deepEqual(fitSpans([8, 8]), [6, 6], "a row too wide is narrowed");
  assert.deepEqual(fitSpans([6, 6, 6]), [4, 4, 4]);
  assert.deepEqual(fitSpans([8, 2]), [10, 2], "proportions are kept");
  assert.deepEqual(fitSpans([12, 12, 12, 1]), [4, 4, 3, 1]);
  for (const spans of [
    [1, 1, 1],
    [5, 2],
    [12, 1],
    [3, 3, 3, 2],
    [7, 7, 7, 7],
  ]) {
    const fitted = fitSpans(spans);
    assert.equal(
      fitted.reduce((sum, span) => sum + span, 0),
      RECIPE_LIMITS.spanTotal,
      JSON.stringify(spans),
    );
    assert.ok(fitted.every((span) => span >= 1 && Number.isInteger(span)));
  }

  // Each column shows something different: the same block twice is dropped.
  const column = (span: number, type: string) => ({
    span,
    blocks: [type === "html" ? { kind: "html" } : { kind: "widget", type }],
  });
  const spansOf = (columns: unknown[]) =>
    kept({
      version: 1,
      title: "t",
      rows: [{ columns }],
    }).recipe.rows[0].columns.map((item) => item.span);
  // What a real model sent for "how many ...": one third of the row.
  assert.deepEqual(spansOf([column(4, "allergies")]), [12]);
  assert.deepEqual(
    spansOf([column(8, "allergies"), column(8, "symptoms")]),
    [6, 6],
  );
  // A column whose blocks were all dropped leaves no hole behind.
  assert.deepEqual(
    spansOf([column(4, "allergies"), column(4, "html"), column(4, "symptoms")]),
    [6, 6],
  );
});

test("the menu tells the composer when to pick the widgets that are easy to mix up", () => {
  const menu = menuFromCatalog(catalog);
  const hint = (type: string) =>
    menu.widgets.find((widget) => widget.type === type)?.hint ?? "";
  assert.match(hint("questionnaire_responses"), /notes/);
  assert.match(hint("reports"), /Not lab results/);
  assert.match(hint("vitals"), /readings_chart/);
  assert.equal(hint("allergies"), "", "a clear widget needs no hint");
});

test("a recipe with too many blocks is rejected whole", () => {
  const blocks = Array.from({ length: RECIPE_LIMITS.blocksPerColumn }, () => ({
    kind: "divider",
  }));
  const rows = Array.from({ length: 4 }, () => ({
    columns: [{ span: 12, blocks }],
  }));
  assert.deepEqual(checkRecipe({ version: 1, title: "t", rows }, catalog), {
    ok: false,
    reason: "invalid",
  });
});

test("an empty catalog accepts only layout and text blocks", () => {
  const empty: ViewCatalog = { widgets: [], readings: [], sources: [] };
  const result = checkRecipe(
    recipe([
      { kind: "widget", type: "allergies" },
      { kind: "tiles", items: [{ source: "medications" }] },
      { kind: "title", text: "Only this" },
    ]),
    empty,
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.dropped, 2);
    assert.deepEqual(firstBlocks(result), [
      { kind: "title", text: "Only this" },
    ]);
  }
});
