import type { TFunction } from "i18next";

import type { Recipe } from "./recipe";

export interface SampleRecipe {
  id: string;
  label: string;
  recipe: Recipe;
}

/**
 * Ready-made recipes, drawn without asking a composer. They show what a
 * generated view is, and they pass through `checkRecipe` like any other: a
 * block that this deployment's catalog lacks is left out.
 */
export function sampleRecipes(t: TFunction): SampleRecipe[] {
  return [
    {
      id: "summary",
      label: t("generative_view_sample_summary"),
      recipe: {
        version: 1,
        title: t("generative_view_sample_summary"),
        rows: [
          {
            columns: [
              {
                span: 12,
                blocks: [
                  {
                    kind: "tiles",
                    items: [
                      { source: "diagnoses" },
                      { source: "medications" },
                      { source: "allergies" },
                      { source: "investigations" },
                    ],
                  },
                ],
              },
            ],
          },
          {
            columns: [
              {
                span: 7,
                blocks: [
                  { kind: "widget", type: "diagnosis" },
                  { kind: "widget", type: "symptoms" },
                ],
              },
              {
                span: 5,
                blocks: [
                  { kind: "widget", type: "current_medications" },
                  { kind: "widget", type: "allergies" },
                  { kind: "people" },
                ],
              },
            ],
          },
        ],
      },
    },
    {
      id: "vitals_trend",
      label: t("generative_view_sample_vitals"),
      recipe: {
        version: 1,
        title: t("generative_view_sample_vitals"),
        rows: [
          {
            columns: [
              {
                span: 7,
                blocks: [
                  {
                    kind: "readings_chart",
                    readings: ["blood-pressure", "pulse", "spo2"],
                    height: 200,
                  },
                ],
              },
              {
                span: 5,
                blocks: [
                  { kind: "widget", type: "vitals" },
                  {
                    kind: "list",
                    source: "medications",
                    primary: "name",
                    secondary: "dosage",
                    badge: "status",
                    limit: 8,
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    {
      id: "investigations",
      label: t("generative_view_investigations"),
      recipe: {
        version: 1,
        title: t("generative_view_investigations"),
        rows: [
          {
            columns: [
              {
                span: 8,
                blocks: [
                  {
                    kind: "tabs",
                    tabs: [
                      {
                        label: t("generative_view_sample_recent"),
                        blocks: [
                          { kind: "widget", type: "outstanding_orders" },
                        ],
                      },
                      {
                        label: t("generative_view_sample_all"),
                        blocks: [
                          {
                            kind: "table",
                            source: "investigations",
                            columns: [
                              "name",
                              "status",
                              "priority",
                              "requested_on",
                              "requested_by",
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
              {
                span: 4,
                blocks: [
                  {
                    kind: "chart",
                    source: "investigations",
                    group_by: "status",
                  },
                  { kind: "widget", type: "reports" },
                ],
              },
            ],
          },
        ],
      },
    },
  ];
}
