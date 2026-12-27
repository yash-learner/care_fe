import { useMutation, useQuery } from "@tanstack/react-query";
import { SparklesIcon, XIcon } from "lucide-react";
import { useId, useMemo, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { GroupTitle, Muted } from "@/components/ui/typography";

import { plotsConfigQueryOptions } from "@/pages/Encounters/utils/plotsConfigQuery";
import { buildViewCatalog } from "@/types/generativeView/catalog";
import { checkRecipe } from "@/types/generativeView/checkRecipe";
import generativeViewApi, {
  type ComposeViewResponse,
} from "@/types/generativeView/generativeViewApi";
import {
  menuFromCatalog,
  recipeJsonSchema,
  type Recipe,
} from "@/types/generativeView/recipe";
import { sampleRecipes } from "@/types/generativeView/samples";
import mutate from "@/Utils/request/mutate";
import { HTTPError } from "@/Utils/request/types";

import { GeneratedView } from "./GeneratedView";

const MAX_REQUEST_LENGTH = 500;
const SIMULATED_PROVIDER = "simulated";

interface ShownView {
  recipe: Recipe;
  /** A ready-made example, or the answer of a composer. */
  origin: "sample" | "composer";
  simulated: boolean;
  dropped: number;
}

interface Notice {
  tone: "info" | "destructive";
  message: string;
}

/**
 * "Ask for a view": a clinician describes what they want to see of this
 * encounter, and CARE draws it from its own blocks. Only the words they type
 * and the list of available blocks go to the composer; patient data does not.
 * The view is read-only, is not saved, and sits above the usual overview.
 */
export function AskViewCard() {
  const { t } = useTranslation();
  const inputId = useId();
  const hintId = useId();
  const [request, setRequest] = useState("");
  const [view, setView] = useState<ShownView>();
  const [notice, setNotice] = useState<Notice>();

  const { data: plots, isLoading: isPlotsLoading } = useQuery(
    plotsConfigQueryOptions,
  );
  const catalog = useMemo(() => buildViewCatalog(t, plots), [t, plots]);
  const samples = useMemo(() => sampleRecipes(t), [t]);

  const show = (
    recipe: unknown,
    origin: ShownView["origin"],
    simulated = false,
  ) => {
    const check = checkRecipe(recipe, catalog);
    if (!check.ok) {
      setNotice({
        tone: "destructive",
        message: t("generative_view_error_invalid"),
      });
      return false;
    }
    setNotice(undefined);
    setView({
      recipe: check.recipe,
      origin,
      simulated,
      dropped: check.dropped,
    });
    return true;
  };

  const { mutate: compose, isPending } = useMutation({
    mutationFn: mutate(generativeViewApi.compose, { silent: true }),
    onSuccess: (response: ComposeViewResponse) => {
      if (response.outcome !== "view") {
        setNotice({
          tone: "info",
          message: t(`generative_view_outcome_${response.outcome}`),
        });
        return;
      }
      const simulated = response.provider === SIMULATED_PROVIDER;
      if (show(response.recipe, "composer", simulated)) setRequest("");
    },
    onError: (error) => {
      const status = error instanceof HTTPError ? error.status : undefined;
      const key =
        status === 429
          ? "generative_view_error_rate_limited"
          : status === 404
            ? "generative_view_error_disabled"
            : status === 502 &&
                error instanceof HTTPError &&
                error.cause?.reason === "invalid_answer"
              ? "generative_view_error_invalid"
              : "generative_view_error_unavailable";
      setNotice({ tone: "destructive", message: t(key) });
    },
  });

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = request.trim();
    if (!text || isPending) return;
    setNotice(undefined);
    compose({
      request: text,
      menu: menuFromCatalog(catalog),
      recipe_schema: recipeJsonSchema(catalog),
      // With a view on screen, the request may change it ("add allergies").
      ...(view ? { previous: view.recipe } : {}),
    });
  };

  const handleClose = () => {
    setView(undefined);
    setNotice(undefined);
  };

  return (
    <div className="flex flex-col gap-3">
      <Card size="sm">
        <section aria-labelledby={`${inputId}-title`}>
          <CardHeader>
            <CardTitle
              id={`${inputId}-title`}
              className="flex flex-wrap items-center gap-2"
            >
              <SparklesIcon
                className="size-4 text-primary"
                aria-hidden="true"
              />
              {t("generative_view_title")}
              <Badge variant="secondary">
                {t("generative_view_experimental")}
              </Badge>
            </CardTitle>
            <CardDescription>
              {t("generative_view_description")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-2 @md:flex-row @md:items-end"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Label htmlFor={inputId}>
                  {view
                    ? t("generative_view_refine_label")
                    : t("generative_view_request_label")}
                </Label>
                <Input
                  id={inputId}
                  value={request}
                  onChange={(event) => setRequest(event.target.value)}
                  maxLength={MAX_REQUEST_LENGTH}
                  placeholder={
                    view
                      ? t("generative_view_refine_placeholder")
                      : t("generative_view_placeholder")
                  }
                  aria-describedby={hintId}
                  autoComplete="off"
                  disabled={isPending}
                />
              </div>
              <Button
                type="submit"
                disabled={!request.trim() || isPending || isPlotsLoading}
              >
                {isPending && <Spinner aria-hidden="true" />}
                {isPending
                  ? t("generative_view_composing")
                  : t("generative_view_submit")}
              </Button>
            </form>
            <Muted id={hintId} className="text-xs">
              {t("generative_view_privacy_hint")}
            </Muted>
            <div
              role="group"
              aria-label={t("generative_view_examples")}
              className="flex flex-wrap items-center gap-2"
            >
              <Muted className="text-xs">{t("generative_view_examples")}</Muted>
              {samples.map((sample) => (
                <Button
                  key={sample.id}
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={isPending || isPlotsLoading}
                  onClick={() => show(sample.recipe, "sample")}
                >
                  {sample.label}
                </Button>
              ))}
            </div>
            <div role="status" aria-live="polite">
              {notice && (
                <Alert
                  variant={notice.tone}
                  // The live region above announces it; an alert would repeat it.
                  role="presentation"
                >
                  <AlertDescription>{notice.message}</AlertDescription>
                </Alert>
              )}
            </div>
          </CardContent>
        </section>
      </Card>

      {isPending && !view && (
        <div role="status" aria-label={t("generative_view_composing")}>
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      )}

      {view && (
        <section
          aria-label={view.recipe.title}
          className="flex flex-col gap-3 rounded-xl border border-dashed border-strong-border bg-muted-background/40 p-3"
        >
          <header className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <GroupTitle className="[overflow-wrap:anywhere]">
                {view.recipe.title}
              </GroupTitle>
              <div className="flex flex-wrap items-center gap-2">
                <ViewOrigin view={view} />
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={handleClose}
            >
              <XIcon aria-hidden="true" />
              {t("generative_view_close")}
            </Button>
          </header>
          {view.dropped > 0 && (
            <Alert>
              <AlertDescription>
                {t("generative_view_dropped", { count: view.dropped })}
              </AlertDescription>
            </Alert>
          )}
          <GeneratedView recipe={view.recipe} />
        </section>
      )}
    </div>
  );
}

/** Says plainly who arranged the view: an example, the simulator, or a model. */
function ViewOrigin({ view }: { view: ShownView }) {
  const { t } = useTranslation();
  const [label, hint, variant] =
    view.origin === "sample"
      ? ([
          t("generative_view_origin_sample"),
          t("generative_view_origin_sample_hint"),
          "secondary",
        ] as const)
      : view.simulated
        ? ([
            t("generative_view_origin_simulated"),
            t("generative_view_origin_simulated_hint"),
            "yellow",
          ] as const)
        : ([
            t("generative_view_origin_ai"),
            t("generative_view_origin_ai_hint"),
            "indigo",
          ] as const);
  return (
    <>
      <Badge variant={variant}>{label}</Badge>
      <Muted className="text-xs">{hint}</Muted>
    </>
  );
}
