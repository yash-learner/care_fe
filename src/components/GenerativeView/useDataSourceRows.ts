import { useQuery } from "@tanstack/react-query";
import type { VariantProps } from "class-variance-authority";
import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { badgeVariants } from "@/components/ui/badge";

import { formatDosage } from "@/components/Medicine/utils";

import { useEncounter } from "@/pages/Encounters/utils/EncounterProvider";
import {
  ALLERGY_CLINICAL_STATUS_COLORS,
  ALLERGY_CRITICALITY_COLORS,
  ALLERGY_VERIFICATION_STATUS_COLORS,
  type AllergyIntolerance,
} from "@/types/emr/allergyIntolerance/allergyIntolerance";
import allergyIntoleranceApi from "@/types/emr/allergyIntolerance/allergyIntoleranceApi";
import type { Diagnosis } from "@/types/emr/diagnosis/diagnosis";
import diagnosisApi from "@/types/emr/diagnosis/diagnosisApi";
import {
  displayMedicationName,
  fhirDosageToFrequencyValue,
  type MedicationRequestRead,
} from "@/types/emr/medicationRequest/medicationRequest";
import medicationRequestApi from "@/types/emr/medicationRequest/medicationRequestApi";
import {
  SERVICE_REQUEST_PRIORITY_COLORS,
  SERVICE_REQUEST_STATUS_COLORS,
  type ServiceRequestReadSpec,
} from "@/types/emr/serviceRequest/serviceRequest";
import serviceRequestApi from "@/types/emr/serviceRequest/serviceRequestApi";
import type { Symptom } from "@/types/emr/symptom/symptom";
import symptomApi from "@/types/emr/symptom/symptomApi";
import type { DataSourceId } from "@/types/generativeView/dataSources";
import type { UserReadMinimal } from "@/types/user/user";
import query from "@/Utils/request/query";
import type { PaginatedResponse } from "@/Utils/request/types";
import { formatDateTime, formatName } from "@/Utils/utils";

/** Records a data block reads at most; it says so when a source has more. */
export const DATA_SOURCE_PAGE_SIZE = 100;

type Tone = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

/** One value of a record, ready to draw. */
export interface DataCell {
  text: string;
  /** The raw value of a groupable field, to count rows by. */
  value?: string;
  tone?: Tone;
  person?: UserReadMinimal;
}

export interface DataRow {
  id: string;
  cells: Record<string, DataCell | undefined>;
}

interface Scope {
  patientId: string;
  encounterId: string;
  facilityId: string;
}

interface CellTools {
  label: (
    value: string | null | undefined,
    tones?: object,
  ) => DataCell | undefined;
  date: (value: string | null | undefined) => DataCell | undefined;
  text: (value: string | null | undefined) => DataCell | undefined;
  person: (user: UserReadMinimal | null | undefined) => DataCell | undefined;
}

interface SourceRuntime<T> {
  fetch: (
    scope: Scope,
  ) => (context: { signal: AbortSignal }) => Promise<PaginatedResponse<T>>;
  cells: (item: T, tools: CellTools) => DataRow["cells"];
}

const SEVERITY_TONES = {
  severe: "destructive",
  moderate: "yellow",
  mild: "secondary",
} as const;
const CONDITION_STATUS_TONES = {
  active: "primary",
  recurrence: "yellow",
  relapse: "yellow",
  inactive: "secondary",
  remission: "blue",
  resolved: "green",
} as const;
const MEDICATION_STATUS_TONES = {
  active: "primary",
  on_hold: "yellow",
  ended: "secondary",
  stopped: "secondary",
  completed: "green",
  cancelled: "destructive",
  entered_in_error: "destructive",
  draft: "secondary",
  unknown: "secondary",
} as const;

const page = { limit: DATA_SOURCE_PAGE_SIZE };

const conditionCells = (
  item: Diagnosis | Symptom,
  { label, date, text, person }: CellTools,
): DataRow["cells"] => ({
  name: text(item.code?.display),
  clinical_status: label(item.clinical_status, CONDITION_STATUS_TONES),
  verification_status: label(item.verification_status),
  severity: label(item.severity, SEVERITY_TONES),
  onset: date(item.onset?.onset_datetime),
  note: text(item.note),
  recorded_by: person(item.created_by),
});

/** How each data source is read and turned into cells. */
const SOURCE_RUNTIME: {
  medications: SourceRuntime<MedicationRequestRead>;
  investigations: SourceRuntime<ServiceRequestReadSpec>;
  diagnoses: SourceRuntime<Diagnosis>;
  symptoms: SourceRuntime<Symptom>;
  allergies: SourceRuntime<AllergyIntolerance>;
} = {
  medications: {
    fetch: ({ patientId, encounterId }) =>
      query(medicationRequestApi.list, {
        pathParams: { patientId },
        queryParams: { encounter: encounterId, ...page },
        silent: true,
      }),
    cells: (item, { label, date, text, person }) => ({
      name: text(displayMedicationName(item)),
      dosage: text(
        item.dosage_instruction
          .map((instruction) =>
            [formatDosage(instruction), fhirDosageToFrequencyValue(instruction)]
              .filter(Boolean)
              .join(" · "),
          )
          .filter(Boolean)
          .join("; "),
      ),
      status: label(item.status, MEDICATION_STATUS_TONES),
      priority: label(item.priority),
      prescribed_on: date(item.authored_on),
      prescribed_by: person(item.requester ?? item.created_by),
      note: text(item.note),
    }),
  },
  investigations: {
    fetch: ({ facilityId, encounterId }) =>
      query(serviceRequestApi.listServiceRequest, {
        pathParams: { facilityId },
        queryParams: { encounter: encounterId, ...page },
        silent: true,
      }),
    cells: (item, { label, date, text, person }) => ({
      name: text(item.title || item.code?.display),
      status: label(item.status, SERVICE_REQUEST_STATUS_COLORS),
      priority: label(item.priority, SERVICE_REQUEST_PRIORITY_COLORS),
      category: label(item.category),
      requested_on: date(item.created_date),
      requested_by: person(item.requester ?? item.created_by),
      note: text(item.note),
    }),
  },
  diagnoses: {
    fetch: ({ patientId, encounterId }) =>
      query(diagnosisApi.listDiagnosis, {
        pathParams: { patientId },
        queryParams: {
          encounter: encounterId,
          category: "encounter_diagnosis,chronic_condition",
          exclude_verification_status: "entered_in_error",
          ...page,
        },
        silent: true,
      }),
    cells: (item, tools) => ({
      ...conditionCells(item, tools),
      category: tools.label(item.category),
    }),
  },
  symptoms: {
    fetch: ({ patientId, encounterId }) =>
      query(symptomApi.listSymptoms, {
        pathParams: { patientId },
        queryParams: {
          encounter: encounterId,
          exclude_verification_status: "entered_in_error",
          ...page,
        },
        silent: true,
      }),
    cells: conditionCells,
  },
  allergies: {
    // As the allergies widget does for an open encounter: all of the patient's.
    fetch: ({ patientId }) =>
      query(allergyIntoleranceApi.getAllergy, {
        pathParams: { patientId },
        queryParams: {
          exclude_verification_status: "entered_in_error",
          ...page,
        },
        silent: true,
      }),
    cells: (item, { label, date, text, person }) => ({
      name: text(item.code?.display),
      category: label(item.category),
      criticality: label(item.criticality, ALLERGY_CRITICALITY_COLORS),
      clinical_status: label(
        item.clinical_status,
        ALLERGY_CLINICAL_STATUS_COLORS,
      ),
      verification_status: label(
        item.verification_status,
        ALLERGY_VERIFICATION_STATUS_COLORS,
      ),
      last_occurrence: date(item.last_occurrence),
      note: text(item.note),
      recorded_by: person(item.created_by),
    }),
  },
};

const humanize = (value: string) =>
  value.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());

function cellTools(t: TFunction): CellTools {
  return {
    label: (value, tones) =>
      value
        ? {
            text: t(value, { defaultValue: humanize(value) }),
            value,
            tone:
              tones && Object.hasOwn(tones, value)
                ? (tones as Record<string, Tone>)[value]
                : "secondary",
          }
        : undefined,
    date: (value) => (value ? { text: formatDateTime(value) } : undefined),
    text: (value) => (value?.trim() ? { text: value.trim() } : undefined),
    person: (user) =>
      user ? { text: formatName(user), person: user } : undefined,
  };
}

/**
 * The records of one data source for the selected encounter, read through
 * CARE's usual APIs with the user's own access. Blocks that name the same
 * source share one request.
 */
export function useDataSourceRows(sourceId: DataSourceId) {
  const { t } = useTranslation();
  const {
    patientId,
    selectedEncounter,
    selectedEncounterId,
    canReadClinicalData,
  } = useEncounter();
  const facilityId = selectedEncounter?.facility.id;
  // The same guard the encounter widgets use: a loaded encounter of this patient.
  const canRead =
    canReadClinicalData &&
    !!facilityId &&
    selectedEncounter?.id === selectedEncounterId &&
    selectedEncounter?.patient.id === patientId;
  // Each source has its own record type; past this line only `id` matters.
  const runtime = SOURCE_RUNTIME[sourceId] as unknown as SourceRuntime<{
    id: string;
  }>;

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["generative-view", sourceId, patientId, selectedEncounterId],
    queryFn: runtime.fetch({
      patientId,
      encounterId: selectedEncounterId,
      facilityId: facilityId ?? "",
    }),
    enabled: canRead,
  });

  const rows = useMemo<DataRow[]>(() => {
    const tools = cellTools(t);
    return (data?.results ?? []).map((item) => ({
      id: item.id,
      cells: runtime.cells(item, tools),
    }));
  }, [data, runtime, t]);

  return {
    canRead,
    rows,
    /** Every record of the source, which can be more than were read. */
    total: data?.count ?? 0,
    isLoading,
    isError,
    isFetching,
    refetch,
  };
}
