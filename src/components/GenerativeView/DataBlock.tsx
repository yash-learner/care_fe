import { DatabaseIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts";

import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "@/components/ui/empty";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { GroupTitle, Muted } from "@/components/ui/typography";

import { cn } from "@/lib/utils";

import { Avatar } from "@/components/Common/Avatar";

import {
  getDataSource,
  type DataFieldSpec,
  type DataSourceId,
} from "@/types/generativeView/dataSources";
import type {
  CardLine,
  CardPiece,
  CardsBlock,
  CardTextStyle,
  ChartBlock,
  ListBlock,
  TableBlock,
  TilesBlock,
} from "@/types/generativeView/recipe";

import {
  useDataSourceRows,
  type DataCell,
  type DataRow,
} from "./useDataSourceRows";

type SourceBlock = TableBlock | ListBlock | CardsBlock | ChartBlock;

const DEFAULT_TABLE_ROWS = 10;
const DEFAULT_LIST_ROWS = 6;
const DEFAULT_CARDS = 12;
const DEFAULT_CARDS_PER_ROW = 3;
const DEFAULT_CARD_FIELDS = 3;
// How many cards sit side by side, by the width of the block itself. Written
// out in full: Tailwind only finds class names it can read as they are.
const CARD_GRIDS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 @md:grid-cols-2",
  3: "grid-cols-1 @md:grid-cols-2 @2xl:grid-cols-3",
  4: "grid-cols-1 @md:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4",
};
const DEFAULT_ROWS = {
  table: DEFAULT_TABLE_ROWS,
  list: DEFAULT_LIST_ROWS,
  cards: DEFAULT_CARDS,
} as const;
/** Bars beyond this count are folded into one "Other" bar. */
const MAX_BARS = 8;

/** A block that reads records of a data source: a table, list, chart or tiles. */
export function DataBlock({ block }: { block: SourceBlock | TilesBlock }) {
  if (block.kind === "tiles") {
    return (
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        {block.items.map((item, index) => (
          <Tile key={`${item.source}:${index}`} {...item} />
        ))}
      </div>
    );
  }
  return <SourcePanel block={block} />;
}

function Tile({ source, label }: { source: string; label?: string }) {
  const { t } = useTranslation();
  const spec = getDataSource(source);
  const { canRead, total, isLoading, isError } = useDataSourceRows(
    source as DataSourceId,
  );
  if (!spec || !canRead) return null;
  const name = label ?? t(spec.labelKey);
  return (
    <Card size="sm" role="group" aria-label={name}>
      <CardContent className="flex flex-col gap-1 pt-4">
        <Muted>{name}</Muted>
        {isLoading ? (
          <Skeleton className="h-8 w-12" />
        ) : (
          <span className="text-2xl leading-8 font-semibold tabular-nums">
            {isError ? "–" : total}
          </span>
        )}
        {/* A widget beside it may show active records only: say what this counts. */}
        <Muted className="text-xs">{t("generative_view_tile_hint")}</Muted>
      </CardContent>
    </Card>
  );
}

function SourcePanel({ block }: { block: SourceBlock }) {
  const { t } = useTranslation();
  const spec = getDataSource(block.source);
  const { canRead, rows, total, isLoading, isError, isFetching, refetch } =
    useDataSourceRows(block.source as DataSourceId);
  if (!spec || !canRead) return null;

  const fieldLabel = (id: string) => {
    const field = spec.fields.find((candidate) => candidate.id === id);
    return field ? t(field.labelKey) : id;
  };
  const heading =
    block.title ??
    (block.kind === "chart"
      ? t("generative_view_count_by", {
          source: t(spec.labelKey),
          field: fieldLabel(block.group_by),
        })
      : t(spec.labelKey));

  let content: ReactNode;
  let footer: ReactNode = null;
  if (isLoading) {
    content = (
      <div role="status" aria-label={t("loading")} className="space-y-2">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-2/3" />
      </div>
    );
  } else if (isError) {
    content = (
      <Alert variant="destructive">
        <AlertDescription>{t("generative_view_block_error")}</AlertDescription>
        <AlertAction>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {t("retry")}
          </Button>
        </AlertAction>
      </Alert>
    );
  } else if (!rows.length) {
    content = (
      <Empty className="py-6">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <DatabaseIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyDescription>{t("no_records_found")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else if (block.kind === "chart") {
    content = (
      <CountChart
        rows={rows}
        field={block.group_by}
        fieldLabel={fieldLabel(block.group_by)}
        heading={heading}
      />
    );
    // The bars count the rows that were read, which may not be all of them.
    if (total > rows.length) {
      footer = t("generative_view_rows_counted", {
        shown: rows.length,
        total,
      });
    }
  } else {
    const shown = rows.slice(0, block.limit ?? DEFAULT_ROWS[block.kind]);
    content =
      block.kind === "cards" ? (
        <RecordCards
          block={withCardDefaults(block, spec.fields)}
          rows={shown}
          heading={heading}
          fieldLabel={fieldLabel}
        />
      ) : block.kind === "table" ? (
        <Table aria-label={heading}>
          <TableHeader>
            <TableRow>
              {block.columns.map((column) => (
                <TableHead key={column}>{fieldLabel(column)}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((row) => (
              <TableRow key={row.id}>
                {block.columns.map((column) => (
                  <TableCell key={column} className="align-top">
                    <CellValue cell={row.cells[column]} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <ItemGroup aria-label={heading} className="gap-1">
          {shown.map((row) => (
            <Item key={row.id} size="sm" variant="muted" role="listitem">
              <ItemContent>
                <ItemTitle>{row.cells[block.primary]?.text ?? "–"}</ItemTitle>
                {block.secondary && row.cells[block.secondary] && (
                  <ItemDescription>
                    {row.cells[block.secondary]?.text}
                  </ItemDescription>
                )}
              </ItemContent>
              {block.badge && row.cells[block.badge] && (
                <ItemActions>
                  <CellValue cell={row.cells[block.badge]} />
                </ItemActions>
              )}
            </Item>
          ))}
        </ItemGroup>
      );
    if (total > shown.length) {
      footer = t("generative_view_rows_shown", {
        shown: shown.length,
        total,
      });
    }
  }

  // Cards are not put inside another card: a plain heading goes above them.
  if (block.kind === "cards" && rows.length && !isLoading && !isError) {
    return (
      <section
        aria-label={heading}
        className="@container flex min-w-0 flex-col gap-3"
      >
        <GroupTitle>{heading}</GroupTitle>
        {content}
        {footer && <Muted className="text-xs">{footer}</Muted>}
      </section>
    );
  }

  return (
    <Card size="sm" className="min-w-0">
      <section aria-label={heading}>
        <CardHeader>
          <CardTitle>{heading}</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0 overflow-x-auto">
          {content}
          {footer && <Muted className="mt-3 text-xs">{footer}</Muted>}
        </CardContent>
      </section>
    </Card>
  );
}

/**
 * A recipe that names only the heading of a card ("service requests as
 * cards") still gets a useful card: the source's first coloured label, and
 * its next few fields.
 */
function withCardDefaults(
  block: CardsBlock,
  fields: readonly DataFieldSpec[],
): CardsBlock {
  if (block.fields || block.badge || block.layout) return block;
  const badge = fields.find((field) => field.kind === "badge")?.id;
  const listed = fields
    .filter((field) => field.kind !== "badge" && field.id !== block.primary)
    .slice(0, DEFAULT_CARD_FIELDS)
    .map((field) => field.id);
  return {
    ...block,
    ...(badge ? { badge } : {}),
    ...(listed.length ? { fields: listed } : {}),
  };
}

/** One card per record: a heading, a coloured label, and labelled fields. */
function RecordCards({
  block,
  rows,
  heading,
  fieldLabel,
}: {
  block: CardsBlock;
  rows: DataRow[];
  heading: string;
  fieldLabel: (id: string) => string;
}) {
  return (
    <ul
      aria-label={heading}
      className={cn(
        "grid gap-3",
        CARD_GRIDS[block.per_row ?? DEFAULT_CARDS_PER_ROW],
      )}
    >
      {rows.map((row) => (
        <li key={row.id} className="min-w-0">
          {block.layout ? (
            <Card
              size="sm"
              role="group"
              aria-label={row.cells[block.primary]?.text}
              className="h-full"
            >
              <CardContent className="flex flex-col gap-2 pt-4 text-sm">
                {block.layout.map((line, index) => (
                  <DesignedLine
                    key={index}
                    line={line}
                    row={row}
                    fieldLabel={fieldLabel}
                  />
                ))}
              </CardContent>
            </Card>
          ) : (
            <Card size="sm" className="h-full">
              <CardHeader>
                <CardTitle className="wrap-break-word">
                  {row.cells[block.primary]?.text ?? "–"}
                </CardTitle>
                {block.badge && row.cells[block.badge] && (
                  <CardAction>
                    <CellValue cell={row.cells[block.badge]} />
                  </CardAction>
                )}
              </CardHeader>
              {block.fields && (
                <CardContent>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-sm">
                    {block.fields.map((field) => (
                      <Fragment key={field}>
                        <dt className="text-muted-foreground">
                          {fieldLabel(field)}
                        </dt>
                        <dd className="min-w-0">
                          <CellValue cell={row.cells[field]} />
                        </dd>
                      </Fragment>
                    ))}
                  </dl>
                </CardContent>
              )}
            </Card>
          )}
        </li>
      ))}
    </ul>
  );
}

const CARD_TEXT_CLASSES: Record<CardTextStyle, string> = {
  heading: "text-base font-semibold",
  strong: "font-medium",
  normal: "",
  muted: "text-muted-foreground",
  small: "text-xs text-muted-foreground",
};

/** One line of a card the composer designed: its pieces, left to right. */
function DesignedLine({
  line,
  row,
  fieldLabel,
}: {
  line: CardLine;
  row: DataRow;
  fieldLabel: (id: string) => string;
}) {
  // A divider alone on its line is a rule across the card.
  if (line.pieces.every((piece) => piece.piece === "divider")) {
    return <Separator />;
  }
  // A spread line keeps its last piece at the right edge: a long name wraps
  // inside its own space instead of pushing the status below it.
  const last = line.pieces.length - 1;
  return (
    <div
      className={cn(
        "flex min-w-0 gap-x-2 gap-y-1",
        line.spread ? "items-start justify-between" : "flex-wrap items-center",
      )}
    >
      {line.pieces.map((piece, index) => (
        <DesignedPiece
          key={index}
          piece={piece}
          row={row}
          fieldLabel={fieldLabel}
          className={
            line.spread && last > 0 && index === last ? "shrink-0" : "min-w-0"
          }
        />
      ))}
    </div>
  );
}

function DesignedPiece({
  piece,
  row,
  fieldLabel,
  className,
}: {
  piece: CardPiece;
  row: DataRow;
  fieldLabel: (id: string) => string;
  className: string;
}) {
  if (piece.piece === "divider") {
    return (
      <span aria-hidden="true" className="text-muted-foreground">
        ·
      </span>
    );
  }
  const style = CARD_TEXT_CLASSES[piece.style ?? "normal"];
  if (piece.piece === "text") {
    return (
      <span className={cn("wrap-break-word", style, className)}>
        {piece.text}
      </span>
    );
  }
  return (
    <span className={cn("flex items-center gap-1.5", style, className)}>
      {piece.label && (
        <span className="text-muted-foreground font-normal">
          {fieldLabel(piece.field)}
        </span>
      )}
      <span className="min-w-0 wrap-break-word">
        <CellValue cell={row.cells[piece.field]} />
      </span>
    </span>
  );
}

function CellValue({ cell }: { cell: DataCell | undefined }) {
  if (!cell) return <span className="text-muted-foreground">–</span>;
  if (cell.person) {
    return (
      <span className="flex items-center gap-2">
        <Avatar
          name={cell.text}
          imageUrl={cell.person.profile_picture_url}
          className="size-6 shrink-0"
        />
        <span>{cell.text}</span>
      </span>
    );
  }
  if (cell.tone) return <Badge variant={cell.tone}>{cell.text}</Badge>;
  return <span className="whitespace-pre-wrap">{cell.text}</span>;
}

/**
 * How many records have each value of a field, as ranked horizontal bars in
 * one colour, each with its count at the tip. The same numbers are in a table
 * for screen readers.
 */
function CountChart({
  rows,
  field,
  fieldLabel,
  heading,
}: {
  rows: DataRow[];
  field: string;
  fieldLabel: string;
  heading: string;
}) {
  const { t } = useTranslation();
  const counts = new Map<string, { label: string; count: number }>();
  for (const row of rows) {
    const cell = row.cells[field];
    const key = cell?.value ?? "";
    const entry = counts.get(key) ?? {
      label: cell?.text ?? t("generative_view_not_recorded"),
      count: 0,
    };
    entry.count += 1;
    counts.set(key, entry);
  }
  const ranked = [...counts.values()].sort((a, b) => b.count - a.count);
  const bars = ranked.slice(0, MAX_BARS);
  const rest = ranked.slice(MAX_BARS);
  if (rest.length) {
    bars.push({
      label: t("generative_view_other"),
      count: rest.reduce((sum, entry) => sum + entry.count, 0),
    });
  }
  const countLabel = t("generative_view_records");

  return (
    <>
      <ChartContainer
        aria-hidden="true"
        // One series: the key is fixed, never taken from the records.
        config={{ count: { label: countLabel, color: "var(--chart-1)" } }}
        className="aspect-auto w-full"
        style={{ height: bars.length * 36 + 8 }}
      >
        <BarChart
          data={bars}
          layout="vertical"
          margin={{ top: 4, right: 32, bottom: 4, left: 4 }}
          barCategoryGap={8}
        >
          {/* The longest bar spans the plot: lengths compare against it. */}
          <XAxis
            type="number"
            hide
            allowDecimals={false}
            domain={[0, "dataMax"]}
          />
          <YAxis
            type="category"
            dataKey="label"
            width="auto"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
          />
          <ChartTooltip
            cursor={{ fill: "var(--muted)" }}
            content={<ChartTooltipContent hideIndicator />}
          />
          <Bar
            dataKey="count"
            fill="var(--color-count)"
            radius={[0, 4, 4, 0]}
            barSize={20}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="count"
              position="right"
              offset={8}
              className="fill-foreground tabular-nums"
            />
          </Bar>
        </BarChart>
      </ChartContainer>
      <table className="sr-only">
        <caption>{heading}</caption>
        <thead>
          <tr>
            <th scope="col">{fieldLabel}</th>
            <th scope="col">{countLabel}</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.label}>
              <th scope="row">{bar.label}</th>
              <td>{bar.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
