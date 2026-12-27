/**
 * The "data menu" of generated views: the lists of clinical records a data
 * block (table, list, tiles, chart) may show, and the fields of each. A recipe
 * names a source and its fields; CARE reads the records through its usual
 * APIs. Nothing here fetches: see `useDataSourceRows`.
 */

/** How a field's values are drawn: plain text, a date, a coloured label, or a person. */
export type DataFieldKind = "text" | "date" | "badge" | "person";

export interface DataFieldSpec {
  id: string;
  labelKey: string;
  kind: DataFieldKind;
  /** A field with few distinct values, which a chart can count rows by. */
  groupable?: boolean;
}

export interface DataSourceSpec {
  id: string;
  labelKey: string;
  /** For the composer, in English: what the rows are. */
  description: string;
  fields: readonly DataFieldSpec[];
}

const recordedBy: DataFieldSpec = {
  id: "recorded_by",
  labelKey: "recorded_by",
  kind: "person",
};
const note: DataFieldSpec = { id: "note", labelKey: "note", kind: "text" };
const clinicalStatus: DataFieldSpec = {
  id: "clinical_status",
  labelKey: "clinical_status",
  kind: "badge",
  groupable: true,
};
const verification: DataFieldSpec = {
  id: "verification_status",
  labelKey: "verification",
  kind: "badge",
  groupable: true,
};
const severity: DataFieldSpec = {
  id: "severity",
  labelKey: "severity",
  kind: "badge",
  groupable: true,
};
const onset: DataFieldSpec = { id: "onset", labelKey: "onset", kind: "date" };

export const DATA_SOURCES = [
  {
    id: "medications",
    labelKey: "medications",
    description:
      "Medicines prescribed in this encounter, one row per medicine.",
    fields: [
      { id: "name", labelKey: "medicine", kind: "text" },
      { id: "dosage", labelKey: "dosage", kind: "text" },
      { id: "status", labelKey: "status", kind: "badge", groupable: true },
      { id: "priority", labelKey: "priority", kind: "badge", groupable: true },
      { id: "prescribed_on", labelKey: "prescribed_on", kind: "date" },
      { id: "prescribed_by", labelKey: "prescribed_by", kind: "person" },
      note,
    ],
  },
  {
    id: "investigations",
    labelKey: "generative_view_investigations",
    description:
      "Investigations and other service requests ordered in this encounter, such as lab tests and scans.",
    fields: [
      { id: "name", labelKey: "generative_view_investigation", kind: "text" },
      { id: "status", labelKey: "status", kind: "badge", groupable: true },
      { id: "priority", labelKey: "priority", kind: "badge", groupable: true },
      { id: "category", labelKey: "category", kind: "badge", groupable: true },
      { id: "requested_on", labelKey: "requested_on", kind: "date" },
      { id: "requested_by", labelKey: "requested_by", kind: "person" },
      note,
    ],
  },
  {
    id: "diagnoses",
    labelKey: "diagnoses",
    description: "Diagnoses and chronic conditions recorded in this encounter.",
    fields: [
      { id: "name", labelKey: "diagnosis", kind: "text" },
      { id: "category", labelKey: "category", kind: "badge", groupable: true },
      clinicalStatus,
      verification,
      severity,
      onset,
      note,
      recordedBy,
    ],
  },
  {
    id: "symptoms",
    labelKey: "symptoms",
    description: "Symptoms recorded in this encounter.",
    fields: [
      { id: "name", labelKey: "symptom", kind: "text" },
      clinicalStatus,
      verification,
      severity,
      onset,
      note,
      recordedBy,
    ],
  },
  {
    id: "allergies",
    labelKey: "allergies",
    description: "The patient's allergies and intolerances.",
    fields: [
      { id: "name", labelKey: "allergen", kind: "text" },
      { id: "category", labelKey: "category", kind: "badge", groupable: true },
      {
        id: "criticality",
        labelKey: "criticality",
        kind: "badge",
        groupable: true,
      },
      clinicalStatus,
      verification,
      {
        id: "last_occurrence",
        labelKey: "generative_view_last_occurrence",
        kind: "date",
      },
      note,
      recordedBy,
    ],
  },
] as const satisfies readonly DataSourceSpec[];

export type DataSourceId = (typeof DATA_SOURCES)[number]["id"];

export function getDataSource(id: string): DataSourceSpec | undefined {
  return DATA_SOURCES.find((source) => source.id === id);
}
