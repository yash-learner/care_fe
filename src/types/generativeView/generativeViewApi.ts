import { HttpMethod, Type } from "@/Utils/request/types";
import type { JSONSchema2020 } from "@/Utils/schema/types";

import type { ViewMenu } from "./recipe";

/** What the composer did with a request. Only "view" comes with a recipe. */
export type ComposeOutcome =
  "view" | "action_request" | "unrelated" | "unclear";

export interface ComposeViewRequest {
  /** The clinician's own words. Never patient data. */
  request: string;
  menu: ViewMenu;
  recipe_schema: JSONSchema2020;
  /** The recipe on screen, when the request changes it. */
  previous?: unknown;
}

export interface ComposeViewResponse {
  outcome: ComposeOutcome;
  /** Unchecked: pass it through `checkRecipe` before drawing it. */
  recipe: unknown;
  /** "simulated" when no model was called. */
  provider: string;
  model: string | null;
}

export default {
  compose: {
    path: "/api/v1/generative_view/compose/",
    method: HttpMethod.POST,
    TRes: Type<ComposeViewResponse>(),
    TBody: Type<ComposeViewRequest>(),
  },
} as const;
