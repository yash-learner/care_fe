import { useQuery } from "@tanstack/react-query";
import { UsersIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "@/components/ui/empty";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DenseTitle,
  GroupTitle,
  Muted,
  SubsectionTitle,
} from "@/components/ui/typography";

import { Avatar } from "@/components/Common/Avatar";
import ErrorBoundary from "@/components/Common/ErrorBoundary";
import { WorkspaceWidget } from "@/components/Workspace/WorkspaceWidget";

import {
  ReadOnlyEncounterScope,
  useEncounter,
} from "@/pages/Encounters/utils/EncounterProvider";
import { plotsConfigQueryOptions } from "@/pages/Encounters/utils/plotsConfigQuery";
import { readingGroups } from "@/types/generativeView/catalog";
import type {
  LeafBlock,
  ReadingsChartBlock,
  Recipe,
  RecipeBlock,
} from "@/types/generativeView/recipe";
import type { WorkspaceWidgetContext } from "@/types/workspace/widgetAvailability";
import { chartToConfig } from "@/types/workspace/widgetMeasurements";
import { formatName } from "@/Utils/utils";

import { DataBlock } from "./DataBlock";

/**
 * Draws a checked recipe. Every block is a CARE component that reads its own
 * data with the user's access; the recipe only says which blocks, and where.
 * Nothing inside can change a record: the encounter is re-provided read-only.
 */
export function GeneratedView({ recipe }: { recipe: Recipe }) {
  return (
    <ReadOnlyEncounterScope>
      <GeneratedRows recipe={recipe} />
    </ReadOnlyEncounterScope>
  );
}

function GeneratedRows({ recipe }: { recipe: Recipe }) {
  const encounter = useEncounter();
  const context: WorkspaceWidgetContext = {
    ...encounter,
    canReadPatientResponses:
      encounter.patientPermissions.canViewPatientQuestionnaireResponses,
    // The plugin slot is not on the composer's menu.
    hasEncounterExtensions: false,
  };
  // A block keeps its state while the same recipe stays on screen for the
  // same encounter, and starts afresh otherwise.
  const scope = `${encounter.patientId}:${encounter.selectedEncounterId}`;

  return (
    <div className="@container space-y-3">
      {recipe.rows.map((row, rowIndex) => {
        const layout = ROW_LAYOUTS[Math.min(row.columns.length, 4) - 1];
        return (
          <div
            key={rowIndex}
            className={cn(
              "grid min-w-0 grid-cols-1 items-start gap-3",
              layout.row,
            )}
          >
            {row.columns.map((column, columnIndex) => (
              <div
                key={columnIndex}
                className={cn("min-w-0 space-y-3", layout.column)}
                style={{ "--span": column.span } as CSSProperties}
              >
                {column.blocks.map((block, blockIndex) => (
                  <Block
                    key={`${scope}:${blockIndex}:${JSON.stringify(block)}`}
                    block={block}
                    context={context}
                  />
                ))}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/**
 * How a row of one to four columns lays out. A row is 12 units wide once its
 * container has room for that many columns side by side; narrower, the columns
 * pair up or stack. Each class is written out whole so Tailwind finds it.
 */
const ROW_LAYOUTS = [
  {
    row: "@2xl:grid-cols-12",
    column: "@2xl:[grid-column:span_var(--span)/span_var(--span)]",
  },
  {
    row: "@2xl:grid-cols-12",
    column: "@2xl:[grid-column:span_var(--span)/span_var(--span)]",
  },
  {
    row: "@xl:grid-cols-2 @3xl:grid-cols-12",
    column: "@3xl:[grid-column:span_var(--span)/span_var(--span)]",
  },
  {
    row: "@xl:grid-cols-2 @5xl:grid-cols-12",
    column: "@5xl:[grid-column:span_var(--span)/span_var(--span)]",
  },
];

interface BlockProps<T> {
  block: T;
  context: WorkspaceWidgetContext;
}

function Blocks({
  blocks,
  context,
}: {
  blocks: LeafBlock[];
  context: WorkspaceWidgetContext;
}) {
  return (
    <div className="min-w-0 space-y-3">
      {blocks.map((block, index) => (
        <Block key={index} block={block} context={context} />
      ))}
    </div>
  );
}

function Block({ block, context }: BlockProps<RecipeBlock>) {
  const { t } = useTranslation();
  switch (block.kind) {
    case "section":
      return (
        <Card size="sm" className="min-w-0">
          <CardHeader>
            <CardTitle>{block.title}</CardTitle>
            {block.description && (
              <CardDescription>{block.description}</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <Blocks blocks={block.blocks} context={context} />
          </CardContent>
        </Card>
      );
    case "tabs":
      return (
        <Tabs defaultValue="0" className="min-w-0">
          <div className="overflow-x-auto">
            <TabsList>
              {block.tabs.map((tab, index) => (
                <TabsTrigger key={index} value={String(index)}>
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {block.tabs.map((tab, index) => (
            <TabsContent key={index} value={String(index)}>
              <Blocks blocks={tab.blocks} context={context} />
            </TabsContent>
          ))}
        </Tabs>
      );
    case "accordion":
      return (
        <Accordion
          type="multiple"
          defaultValue={["0"]}
          className="min-w-0 rounded-lg border border-border bg-card px-4"
        >
          {block.items.map((item, index) => (
            <AccordionItem key={index} value={String(index)}>
              <AccordionTrigger>{item.label}</AccordionTrigger>
              <AccordionContent>
                <Blocks blocks={item.blocks} context={context} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      );
    case "title": {
      const Heading =
        block.level === 1
          ? SubsectionTitle
          : block.level === 3
            ? DenseTitle
            : GroupTitle;
      return <Heading>{block.text}</Heading>;
    }
    case "caption":
      return <Muted>{block.text}</Muted>;
    case "divider":
      return <Separator />;
  }
  return (
    <ErrorBoundary
      fallback={
        <Alert variant="destructive">
          <AlertDescription>
            {t("generative_view_block_error")}
          </AlertDescription>
        </Alert>
      }
    >
      <DataLeaf block={block} context={context} />
    </ErrorBoundary>
  );
}

type DataLeafBlock = Exclude<
  LeafBlock,
  { kind: "title" | "caption" | "divider" }
>;

function DataLeaf({ block, context }: BlockProps<DataLeafBlock>) {
  switch (block.kind) {
    case "widget":
      return (
        <WorkspaceWidget
          type={block.type}
          title={block.title}
          config={block.config}
          context={context}
          showEmpty
        />
      );
    case "readings_chart":
      return <ReadingsChart block={block} context={context} />;
    case "people":
      return <CareTeam title={block.title} />;
    default:
      return <DataBlock block={block} />;
  }
}

/**
 * Charts of the readings a recipe names. The recipe holds only their ids:
 * the codes, units and normal ranges come from the deployment's plots config.
 */
function ReadingsChart({ block, context }: BlockProps<ReadingsChartBlock>) {
  const { t } = useTranslation();
  const { data: plots, isLoading, isError } = useQuery(plotsConfigQueryOptions);
  if (isLoading) {
    return (
      <div role="status" aria-label={t("loading")}>
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );
  }
  const groups = readingGroups(plots);
  const charts = block.readings.flatMap((id) => {
    const group = groups.get(id);
    return group ? [chartToConfig(group)] : [];
  });
  if (isError || !charts.length) {
    return (
      <Alert>
        <AlertDescription>{t("generative_view_block_error")}</AlertDescription>
      </Alert>
    );
  }
  return (
    <WorkspaceWidget
      type="observation_chart"
      title={block.title ?? t("generative_view_trends")}
      config={{
        charts,
        ...(block.height ? { height: block.height } : {}),
        ...(block.columns ? { columns: block.columns } : {}),
      }}
      context={context}
    />
  );
}

function CareTeam({ title }: { title?: string }) {
  const { t } = useTranslation();
  const { selectedEncounter, canReadSelectedEncounter, canReadClinicalData } =
    useEncounter();
  if (!selectedEncounter || !(canReadSelectedEncounter || canReadClinicalData))
    return null;
  const heading = title ?? t("care_team");
  const members = selectedEncounter.care_team;
  return (
    <Card size="sm" className="min-w-0">
      <section aria-label={heading}>
        <CardHeader>
          <CardTitle>{heading}</CardTitle>
        </CardHeader>
        <CardContent>
          {members.length ? (
            <ItemGroup className="gap-1">
              {members.map(({ member, role }) => (
                <Item
                  key={`${member.id}:${role.code}`}
                  size="sm"
                  variant="muted"
                  role="listitem"
                >
                  <ItemMedia>
                    <Avatar
                      name={formatName(member)}
                      imageUrl={member.profile_picture_url}
                      className="size-8"
                    />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>{formatName(member)}</ItemTitle>
                    <ItemDescription>{role.display}</ItemDescription>
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
          ) : (
            <Empty className="py-6">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersIcon aria-hidden="true" />
                </EmptyMedia>
                <EmptyDescription>
                  {t("generative_view_care_team_empty")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </section>
    </Card>
  );
}
