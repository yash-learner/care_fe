import { createTestEncounter } from "tests/helper/encounter";
import { createTestPatient } from "tests/helper/patient";
import { getFacilityId } from "tests/support/facilityId";
import { expect, test, type Page, type Route } from "tests/test";

/**
 * "Ask for a view" on the encounter overview (proof of concept): a clinician
 * describes a view, a composer answers with a recipe, and CARE draws it from
 * its own blocks.
 *
 * The composer's answers are scripted here, so the specs cover what the page
 * does with an answer: draw it, leave out what it cannot draw, or refuse it.
 * The feature is behind REACT_ENABLE_GENERATIVE_VIEW, off by default: without
 * it these specs are skipped.
 */

test.use({ storageState: "tests/.auth/user.json" });

test.skip(
  process.env.REACT_ENABLE_GENERATIVE_VIEW !== "true",
  "REACT_ENABLE_GENERATIVE_VIEW is off",
);

const COMPOSE_URL = "**/api/v1/generative_view/compose/";
const facilityId = getFacilityId();

let patientId: string;
let encounterId: string;

test.beforeAll(async () => {
  patientId = await createTestPatient("E2E Generated View");
  encounterId = await createTestEncounter(facilityId, patientId);
});

const widget = (type: string) => ({ kind: "widget", type });

const recipe = (title: string, ...columns: unknown[][]) => ({
  version: 1,
  title,
  rows: [
    {
      columns: columns.map((blocks) => ({
        span: 12 / columns.length,
        blocks,
      })),
    },
  ],
});

const answer = (body: object, provider = "openai_compatible") => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify({ provider, model: "test-model", ...body }),
});

/** Answers every compose call with `reply`, and keeps what the page sent. */
async function scriptComposer(
  page: Page,
  reply: (body: Record<string, unknown>) => Parameters<Route["fulfill"]>[0],
) {
  const sent: Record<string, unknown>[] = [];
  await page.route(COMPOSE_URL, async (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    await route.fulfill(reply(body));
  });
  return sent;
}

const askCard = (page: Page) =>
  page.getByRole("region", { name: "Ask for a view" });

/** The view on screen. Its accessible name is the recipe's title. */
const shownView = (page: Page, title: string) =>
  page.getByRole("region", { name: title, exact: true });

async function openOverview(page: Page) {
  await page.goto(
    `/facility/${facilityId}/patient/${patientId}/encounter/${encounterId}/updates`,
  );
  await expect(askCard(page)).toBeVisible();
}

async function ask(page: Page, request: string) {
  await askCard(page).getByRole("textbox").fill(request);
  await askCard(page).getByRole("button", { name: "Show view" }).click();
}

test.describe("Ask for a view", () => {
  test("an example opens without asking the composer, and closes", async ({
    page,
  }) => {
    const sent = await scriptComposer(page, () => answer({}));
    await openOverview(page);

    await askCard(page)
      .getByRole("button", { name: "Encounter summary", exact: true })
      .click();

    const view = shownView(page, "Encounter summary");
    await expect(view.getByText("Example", { exact: true })).toBeVisible();
    // Tiles count the records of this encounter, read by CARE itself.
    await expect(view.getByRole("group", { name: "Diagnoses" })).toBeVisible();
    await expect(view.getByRole("group", { name: "Allergies" })).toBeVisible();

    await view.getByRole("button", { name: "Close view" }).click();
    await expect(view).toBeHidden();
    expect(sent).toHaveLength(0);
  });

  test("a described view is drawn, and no patient data is sent", async ({
    page,
  }) => {
    const sent = await scriptComposer(page, () =>
      answer({
        outcome: "view",
        recipe: recipe(
          "Allergies and symptoms",
          [widget("allergies")],
          [
            widget("symptoms"),
            { kind: "caption", text: "Arranged for rounds" },
          ],
        ),
      }),
    );
    await openOverview(page);

    await ask(page, "Allergies next to symptoms");

    const view = shownView(page, "Allergies and symptoms");
    await expect(view.getByText("AI-arranged", { exact: true })).toBeVisible();
    await expect(view.getByText("Arranged for rounds")).toBeVisible();
    await expect(view.getByText("Allergies", { exact: true })).toBeVisible();
    await expect(view.getByText("Symptoms", { exact: true })).toBeVisible();
    // The request box is ready for a follow-up.
    await expect(askCard(page).getByRole("textbox")).toHaveValue("");
    await expect(
      askCard(page).getByLabel("Change this view, or describe a new one"),
    ).toBeVisible();

    expect(sent).toHaveLength(1);
    const [body] = sent;
    expect(Object.keys(body).sort()).toEqual([
      "menu",
      "recipe_schema",
      "request",
    ]);
    expect(body.request).toBe("Allergies next to symptoms");
    // Only the words and the list of blocks leave the page.
    const wire = JSON.stringify(body);
    expect(wire).not.toContain(patientId);
    expect(wire).not.toContain(encounterId);
    expect(wire).not.toContain(facilityId);
    expect(wire).not.toContain("E2E Generated View");
  });

  test("the view is read-only", async ({ page }) => {
    await scriptComposer(page, () =>
      answer({
        outcome: "view",
        recipe: recipe("Read only", [widget("allergies"), widget("diagnosis")]),
      }),
    );
    await openOverview(page);
    // The ordinary overview below can edit: that is the comparison.
    await expect(
      page.getByRole("link", { name: "Edit", exact: true }).first(),
    ).toBeVisible();

    await ask(page, "Allergies and diagnoses");

    const view = shownView(page, "Read only");
    await expect(view.getByText("Allergies", { exact: true })).toBeVisible();
    await expect(view.getByRole("link", { name: /edit|add/i })).toHaveCount(0);
    await expect(
      view.getByRole("button", { name: /edit|add|save|delete/i }),
    ).toHaveCount(0);
  });

  test("a follow-up sends the view on screen", async ({ page }) => {
    const first = recipe("Allergy view", [widget("allergies")]);
    const sent = await scriptComposer(page, (body) =>
      answer({
        outcome: "view",
        recipe: body.previous
          ? recipe("Allergies and symptoms", [
              widget("allergies"),
              widget("symptoms"),
            ])
          : first,
      }),
    );
    await openOverview(page);

    await ask(page, "Allergies");
    await expect(shownView(page, "Allergy view")).toBeVisible();
    await ask(page, "add symptoms");

    await expect(shownView(page, "Allergies and symptoms")).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[0].previous).toBeUndefined();
    expect(sent[1].previous).toEqual(first);
  });

  test("a block CARE cannot draw is left out, and said so", async ({
    page,
  }) => {
    await scriptComposer(page, () =>
      answer({
        outcome: "view",
        recipe: recipe("Mixed answer", [
          widget("allergies"),
          { kind: "html", html: "<img src=x onerror=alert(1)>" },
          // Widgets that act are not on the composer's menu.
          widget("quick_actions"),
        ]),
      }),
    );
    await openOverview(page);

    await ask(page, "Allergies");

    const view = shownView(page, "Mixed answer");
    await expect(view.getByText("Allergies", { exact: true })).toBeVisible();
    await expect(
      view.getByText("2 blocks were left out because CARE cannot show them."),
    ).toBeVisible();
    await expect(view.locator("img[src='x']")).toHaveCount(0);
  });

  test("a broken answer changes nothing", async ({ page }) => {
    let broken = false;
    await scriptComposer(page, () =>
      broken
        ? answer({
            outcome: "view",
            recipe: { version: 1, title: "Broken", rows: "<script>" },
          })
        : answer({
            outcome: "view",
            recipe: recipe("Allergy view", [widget("allergies")]),
          }),
    );
    await openOverview(page);
    await ask(page, "Allergies");
    await expect(shownView(page, "Allergy view")).toBeVisible();

    broken = true;
    await ask(page, "something else");

    await expect(
      askCard(page).getByText(
        "The answer could not be used, so nothing was changed.",
        { exact: false },
      ),
    ).toBeVisible();
    // The view that was on screen stays, and the words stay to edit.
    await expect(shownView(page, "Allergy view")).toBeVisible();
    await expect(askCard(page).getByRole("textbox")).toHaveValue(
      "something else",
    );
  });

  test("a request that is not a view gets a plain answer", async ({ page }) => {
    const outcomes: Record<string, string> = {
      "Order a CT scan":
        "This only arranges views. To order, prescribe or edit, use the usual actions.",
      "Write a poem":
        "That is not something this can show. Ask for a view of this encounter.",
      "asdf qwer": "CARE could not match that to anything it can show.",
    };
    const outcomeOf: Record<string, string> = {
      "Order a CT scan": "action_request",
      "Write a poem": "unrelated",
      "asdf qwer": "unclear",
    };
    await scriptComposer(page, (body) =>
      answer({ outcome: outcomeOf[String(body.request)], recipe: null }),
    );
    await openOverview(page);

    for (const [request, message] of Object.entries(outcomes)) {
      await ask(page, request);
      await expect(
        askCard(page).getByRole("status").getByText(message, { exact: false }),
      ).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Close view" })).toHaveCount(
      0,
    );
  });

  test("a failure of the service is explained", async ({ page }) => {
    const failures: [number, object, string][] = [
      [429, { detail: "Too many requests" }, "Too many requests."],
      [
        502,
        { detail: "x", reason: "provider_unavailable" },
        "The view could not be arranged right now.",
      ],
      [
        502,
        { detail: "x", reason: "invalid_answer" },
        "The answer could not be used, so nothing was changed.",
      ],
      [404, { detail: "x" }, "Generated views are not enabled on this server."],
    ];
    let next = 0;
    await scriptComposer(page, () => ({
      status: failures[next][0],
      contentType: "application/json",
      body: JSON.stringify(failures[next][1]),
    }));
    await openOverview(page);

    for (const [index, failure] of failures.entries()) {
      next = index;
      await ask(page, "Allergies");
      await expect(
        askCard(page)
          .getByRole("status")
          .getByText(failure[2], { exact: false }),
      ).toBeVisible();
    }
  });

  test("the request box works from the keyboard", async ({ page }) => {
    await scriptComposer(page, () =>
      answer(
        {
          outcome: "view",
          recipe: recipe("Allergy view", [widget("allergies")]),
        },
        "simulated",
      ),
    );
    await openOverview(page);

    const box = askCard(page).getByRole("textbox", {
      name: "Describe the view you want",
    });
    await expect(
      askCard(page).getByRole("button", { name: "Show view" }),
    ).toBeDisabled();
    // The privacy note is read out with the box.
    await expect(box).toHaveAccessibleDescription(/Do not type patient names/);
    await box.focus();
    await page.keyboard.type("Allergies");
    await page.keyboard.press("Enter");

    const view = shownView(page, "Allergy view");
    // A view the built-in rules arranged says so.
    await expect(view.getByText("Simulated", { exact: true })).toBeVisible();
  });
});
