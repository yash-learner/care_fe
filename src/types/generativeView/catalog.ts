import type { TFunction } from "i18next";
import { z } from "zod";

import { CORE_WIDGET_CATALOG } from "@/components/Workspace/workspaceEditorCatalog";
import type {
  ObservationPlotConfig,
  PlotGroup,
} from "@/types/emr/observation/plotConfig";
import {
  currentMedicationsConfigSchema,
  outstandingOrdersConfigSchema,
  recentEncountersConfigSchema,
  responsesConfigSchema,
  serviceRequestsConfigSchema,
  type CoreWidgetConfigType,
} from "@/types/workspace/widgetConfigSchemas";

import { DATA_SOURCES } from "./dataSources";
import type { ViewCatalog } from "./recipe";

/** A deployment may chart many readings; the composer's menu stays short. */
const MAX_READINGS = 40;

const SUMMARY_TABS = ["details", "reports"] as const;
// The summary without its actions tab: a generated view only shows.
const summaryConfigSchema = z
  .strictObject({
    tabs: z.array(z.enum(SUMMARY_TABS)).min(1).max(2).optional(),
    default_tab: z.enum(SUMMARY_TABS).optional(),
  })
  .refine(
    ({ tabs, default_tab }) =>
      !tabs || !default_tab || tabs.includes(default_tab),
  );

type ComposerConfig = z.ZodType<Record<string, unknown>> | null;

/**
 * The encounter widgets a composer may place, and the settings it may give
 * each (null: none). Widgets that act (quick actions, forms), that need a
 * grant of their own, or that take medical codes or record ids are left out:
 * a composer picks from named options and never types a code or an id.
 */
export const COMPOSER_WIDGETS: Partial<
  Record<CoreWidgetConfigType, ComposerConfig>
> = {
  vitals: null,
  diagnosis: null,
  symptoms: null,
  allergies: null,
  procedures: null,
  current_medications: currentMedicationsConfigSchema,
  service_requests: serviceRequestsConfigSchema,
  outstanding_orders: outstandingOrdersConfigSchema,
  questionnaire_responses: responsesConfigSchema.pick({
    only_unstructured: true,
    authored_by: true,
    limit: true,
  }),
  recent_encounters: recentEncountersConfigSchema.omit({
    care_team_user: true,
  }),
  reports: null,
  encounter_summary: summaryConfigSchema,
  hospitalization: null,
  discharge: null,
  locations: null,
  departments: null,
  encounter_tags: null,
};

/**
 * When to pick a widget, in English, for the composer. The catalog describes
 * widgets for people who edit workspaces. These add the words a clinician
 * uses, and the block to pick instead when another one is close.
 */
const COMPOSER_HINTS: Partial<Record<CoreWidgetConfigType, string>> = {
  vitals:
    "The latest vital signs. For a trend over time, use a readings_chart block.",
  questionnaire_responses:
    'Pick this for "notes", "latest notes", "assessments" or "forms".',
  service_requests:
    'Investigations and other orders: lab tests and scans. For pending ones, set `status` to "active".',
  outstanding_orders:
    'Pick this for "orders" or "recent orders". For pending orders only, set `include_completed` to false.',
  reports:
    "Printable documents, such as a discharge summary. Not lab results and not notes.",
  encounter_summary:
    'Pick this for a "summary" or an "overview" of the encounter.',
  recent_encounters: "The patient's other visits, not this one.",
};

/** The charts a deployment configures, by id. The first chart with an id wins. */
export function readingGroups(
  plots: ObservationPlotConfig | undefined,
): Map<string, PlotGroup> {
  const groups = new Map<string, PlotGroup>();
  for (const plot of plots ?? []) {
    for (const group of plot.groups) {
      if (groups.size < MAX_READINGS && !groups.has(group.id))
        groups.set(group.id, group);
    }
  }
  return groups;
}

/** Everything a recipe may name: widgets, readings and data sources. */
export function buildViewCatalog(
  t: TFunction,
  plots: ObservationPlotConfig | undefined,
): ViewCatalog {
  return {
    widgets: CORE_WIDGET_CATALOG.flatMap((item) => {
      if (!Object.hasOwn(COMPOSER_WIDGETS, item.type)) return [];
      const config = COMPOSER_WIDGETS[item.type];
      const hint = COMPOSER_HINTS[item.type];
      return [
        {
          type: item.type,
          label: t(item.labelKey),
          description: t(item.descriptionKey),
          ...(hint ? { hint } : {}),
          ...(config ? { config } : {}),
        },
      ];
    }),
    readings: [...readingGroups(plots)].map(([id, group]) => ({
      id,
      label: group.title,
    })),
    sources: DATA_SOURCES.map((source) => ({
      id: source.id,
      label: t(source.labelKey),
      description: source.description,
      fields: source.fields.map((field) => ({
        id: field.id,
        label: t(field.labelKey),
        kind: field.kind,
        ...("groupable" in field && field.groupable ? { groupable: true } : {}),
      })),
    })),
  };
}
