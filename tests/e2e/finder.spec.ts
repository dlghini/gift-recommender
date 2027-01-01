import { test, expect, type Page } from "@playwright/test";
import fixture from "./fixtures/recommend.json";

// Walks the gift finder from the first question to the results and checks the
// store links. Nothing here costs money or touches real data:
// - /api/recommend is answered from a fixture inside the browser, so the paid
//   gift search never runs and the server never sees the request;
// - /api/run-event is answered in the browser too, so no rows reach the database;
// - PostHog traffic (/relay) is dropped, so test runs add no analytics events;
// - window.open is replaced, so no store link is ever opened. The test only
//   reads the address each button would have opened.

const FREE_TEXT = "Loves cooking for friends on Sundays";

type Opened = { url: string };

async function stubNetworkAndPopups(page: Page, results: unknown = fixture) {
  const recommendBodies: Record<string, unknown>[] = [];

  await page.route("**/api/recommend", async (route) => {
    recommendBodies.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(results) });
  });
  const runEvents: string[] = [];
  await page.route("**/api/run-event", (route) => {
    runEvents.push(route.request().postData() ?? "");
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  // Dropped, but counted: a request here shows PostHog started on the page.
  const relayRequests: string[] = [];
  await page.route("**/relay/**", (route) => {
    relayRequests.push(route.request().url());
    return route.abort();
  });

  // Any other API call from the finder would be a real request to the server
  // (and from there to paid services or the production database). Fail on it.
  const unexpected: string[] = [];
  page.on("request", (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith("/api/") && !["/api/recommend", "/api/run-event"].includes(path)) {
      unexpected.push(`${req.method()} ${path}`);
    }
  });

  await page.addInitScript(() => {
    // runEvent() sends with navigator.sendBeacon, which page.route is not
    // guaranteed to catch. Sent as fetch instead, it always hits the stub above
    // and never reaches the server (local runs share the production database).
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      void fetch(url, { method: "POST", body: data ?? null, keepalive: true });
      return true;
    };
    const w = window as unknown as { __opened: Opened[] };
    w.__opened = [];
    window.open = ((url?: string | URL) => {
      w.__opened.push({ url: String(url) });
      return null;
    }) as typeof window.open;
  });

  return { recommendBodies, unexpected, relayRequests, runEvents };
}

async function lastOpened(page: Page): Promise<URL> {
  const opened = await page.evaluate(() => (window as unknown as { __opened: Opened[] }).__opened);
  expect(opened.length, "a store button should call window.open").toBeGreaterThan(0);
  return new URL(opened[opened.length - 1].url);
}

test("gift finder reaches results with correct store links", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  const { recommendBodies, unexpected, relayRequests, runEvents } = await stubNetworkAndPopups(page);

  await page.goto("/wizard?internal=1");

  // Step 1: who
  await expect(page.getByRole("heading", { name: "Who are you buying for?" })).toBeVisible();
  const next = page.getByRole("button", { name: "Next →" });
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Friend", exact: true }).click();
  await page.getByRole("button", { name: "31–60", exact: true }).click();
  await next.click();

  // Step 2: occasion
  await expect(page.getByRole("heading", { name: "What's the occasion?" })).toBeVisible();
  await page.getByRole("button", { name: "Birthday" }).click();
  await next.click();

  // Step 3: interests, free text, gift type
  await expect(page.getByRole("heading", { name: "What are they into?" })).toBeVisible();
  await page.getByRole("button", { name: "Cooking", exact: true }).click();
  await page.getByPlaceholder("Anything else we should know? (optional)").fill(FREE_TEXT);
  await page.getByRole("button", { name: "Both", exact: true }).click();
  await next.click();

  // Step 4: budget
  await expect(page.getByRole("heading", { name: "What's your budget?" })).toBeVisible();
  await page.getByRole("button", { name: "$50 – $100" }).click();
  await page.getByRole("button", { name: "Find my perfect gifts" }).click();

  // Results
  await expect(page.getByRole("heading", { name: "3 gifts they'll love" })).toBeVisible();
  for (const gift of fixture.gifts) {
    await expect(page.getByRole("heading", { name: gift.name, level: 2 })).toBeVisible();
  }

  // What the finder sent to the search
  expect(recommendBodies).toHaveLength(1);
  expect(recommendBodies[0]).toMatchObject({
    relationship: "Friend",
    ageRange: "31–60",
    occasion: "Birthday",
    interests: ["Cooking"],
    freetext: FREE_TEXT,
    budget: "50-100",
    giftPreference: "both",
    isInternal: true,
  });

  // Amazon: finder tracking ID and the $50-$100 price filter (45.00 to 110.00 in cents)
  const buyButtons = page.getByRole("button", { name: "Buy now" });
  await expect(buyButtons).toHaveCount(2);
  await buyButtons.nth(0).click();
  const amazon = await lastOpened(page);
  expect(amazon.hostname).toBe("www.amazon.com");
  expect(amazon.searchParams.get("tag")).toBe("gwfinder-20");
  expect(amazon.searchParams.get("k")).toBe("cast iron skillet set");
  expect(amazon.search).toContain("rh=p_36%3A4500-11000");

  // Etsy: Rakuten deep link wrapping an Etsy search
  await buyButtons.nth(1).click();
  const etsy = await lastOpened(page);
  expect(etsy.hostname).toBe("click.linksynergy.com");
  expect(etsy.searchParams.get("id")).toBe("wa9JRgUhXO8");
  expect(etsy.searchParams.get("mid")).toBe("54027");
  expect(etsy.searchParams.get("murl")).toBe("https://www.etsy.com/search?q=hand%20stamped%20measuring%20spoons");

  // Viator: the checked listing's own address, with its tracking parameters
  await page.getByRole("button", { name: "Book now" }).click();
  const viator = await lastOpened(page);
  expect(viator.hostname).toBe("www.viator.com");
  expect(viator.searchParams.get("pid")).toBe("P00304135");
  expect(viator.searchParams.get("mcid")).toBe("42383");

  expect(unexpected, "finder made API calls the test does not stub").toEqual([]);
  expect(pageErrors, "uncaught errors on the page").toEqual([]);
  expect(relayRequests.length, "PostHog should start and try to send events").toBeGreaterThan(0);
  await expect
    .poll(() => runEvents.some((body) => body.includes("buy_clicked")), { message: "run events should hit the stub" })
    .toBe(true);
});

test("Amazon price filter is open-ended for the $250+ budget", async ({ page }) => {
  // The $250+ band has no upper bound, so the filter is open-ended ("22500-").
  await stubNetworkAndPopups(page);
  await page.goto("/wizard?internal=1");
  await page.getByRole("button", { name: "Parent", exact: true }).click();
  await page.getByRole("button", { name: "60+", exact: true }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "Holiday" }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByPlaceholder("Anything else we should know? (optional)").fill("Retired, gardens every morning");
  await page.getByRole("button", { name: "Physical gifts" }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "$250+" }).click();
  await page.getByRole("button", { name: "Find my perfect gifts" }).click();

  await expect(page.getByRole("heading", { name: "3 gifts they'll love" })).toBeVisible();
  await page.getByRole("button", { name: "Buy now" }).first().click();
  const amazon = await lastOpened(page);
  expect(amazon.searchParams.get("tag")).toBe("gwfinder-20");
  expect(amazon.search).toContain("rh=p_36%3A22500-");
});

test("a matched Amazon product shows its price, links to the product and is never kept", async ({ page }) => {
  const asOf = new Date().toISOString();
  const productUrl = "https://www.amazon.com/dp/B000TEST01?tag=gwfinder-20&linkCode=ogi";
  const results = {
    ...fixture,
    gifts: fixture.gifts.map((g, i) =>
      i === 0
        ? {
            ...g,
            listing: {
              store: "amazon",
              asin: "B000TEST01",
              title: "Test Cast Iron Skillet, 12 inch",
              priceLabel: "$64.99",
              url: productUrl,
              imageUrl: "https://m.media-amazon.com/images/I/test.jpg",
              asOf,
            },
          }
        : g
    ),
  };
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  await page.route("https://m.media-amazon.com/**", (route) => route.fulfill({ status: 404, body: "" }));
  await stubNetworkAndPopups(page, results);
  await page.goto("/wizard?internal=1");
  await page.getByRole("button", { name: "Friend", exact: true }).click();
  await page.getByRole("button", { name: "31–60", exact: true }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "Birthday" }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "Cooking", exact: true }).click();
  await page.getByRole("button", { name: "Both", exact: true }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "$50 – $100" }).click();
  await page.getByRole("button", { name: "Find my perfect gifts" }).click();

  await expect(page.getByRole("heading", { name: "3 gifts they'll love" })).toBeVisible();
  await expect(page.getByText("On Amazon: Test Cast Iron Skillet, 12 inch")).toBeVisible();
  await expect(page.getByText("$64.99")).toBeVisible();
  await expect(page.getByText(/Certain content that appears on this site comes from Amazon/)).toBeVisible();
  await expect(page.getByText(/Amazon prices as of/)).toHaveCount(0);
  await page.getByText("Amazon price details").click();
  await expect(page.getByText(/at the time of purchase will apply to the purchase of this product/)).toBeVisible();

  // The button opens Amazon's own product link, unchanged.
  await page.getByRole("button", { name: "See it on Amazon" }).click();
  expect((await lastOpened(page)).toString()).toBe(productUrl);

  // Nothing from Amazon is kept: not in the address bar (share link) and not in saved hearts.
  const payload = new URL(page.url()).searchParams.get("r") ?? "";
  expect(decodeURIComponent(Buffer.from(payload, "base64").toString("latin1"))).not.toContain("B000TEST01");
  await page.getByRole("button", { name: /save/i }).first().click();
  const saved = await page.evaluate(() => localStorage.getItem("giftspark_saved") ?? "");
  expect(saved).toContain(fixture.gifts[0].name);
  expect(saved).not.toContain("m.media-amazon.com");
  expect(saved).not.toContain("$64.99");
  expect(pageErrors).toEqual([]);
});

test("a reload keeps the shown list, and repeat tries ask for a detail", async ({ page }) => {
  const { recommendBodies, unexpected } = await stubNetworkAndPopups(page);
  let call = 0;
  let fail = false;
  await page.route("**/api/recommend", async (route) => {
    recommendBodies.push(route.request().postDataJSON());
    if (fail) return route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
    call += 1;
    const gifts = fixture.gifts.map((g, i) => ({ ...g, name: `Set ${call} gift ${i + 1}` }));
    // An emoji sitting right on the cut must not break the address.
    gifts[1].name = `${gifts[1].name} ${"x".repeat(26)}🎁 boxed`;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...fixture, gifts }) });
  });
  await page.goto("/wizard?internal=1");
  await page.getByRole("button", { name: "Parent", exact: true }).click();
  await page.getByRole("button", { name: "60+", exact: true }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "Holiday" }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "Travel", exact: true }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "$25 – $50" }).click();
  await page.getByRole("button", { name: "Find my perfect gifts" }).click();

  const another = page.getByRole("button", { name: "Try different gifts" }).first();
  const box = page.getByLabel("Not quite right? Tell us one thing about them.");
  await expect(page.getByRole("heading", { name: "Set 1 gift 1" })).toBeVisible();
  await another.click();
  await expect(page.getByRole("heading", { name: "Set 2 gift 1" })).toBeVisible();
  await expect(box).toHaveCount(0);

  // A reopened private tab keeps only the address: storage is gone.
  await page.evaluate(() => {
    sessionStorage.clear();
    localStorage.clear();
    localStorage.setItem("gw_internal", "1");
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Set 2 gift 1" })).toBeVisible();
  await another.click();
  await expect(page.getByRole("heading", { name: "Set 3 gift 1" })).toBeVisible();
  expect(recommendBodies.at(-1)).toMatchObject({ attempt: 3 });
  expect(recommendBodies.at(-1)?.exclude).toEqual(expect.arrayContaining(["Set 1 gift 1", "Set 2 gift 3"]));

  // Third set with no note: the box appears. A failed search keeps what was typed.
  await box.fill("Just took up birdwatching");
  fail = true;
  await page.getByRole("button", { name: "Try again with this" }).click();
  await expect(page.getByText(/We couldn't get new picks/)).toBeVisible();
  await expect(box).toHaveValue("Just took up birdwatching");
  fail = false;
  await page.getByRole("button", { name: "Try again with this" }).click();
  await expect(page.getByRole("heading", { name: "Set 4 gift 1" })).toBeVisible();
  // The failed try isn't counted.
  expect(recommendBodies.at(-1)).toMatchObject({ freetext: "Just took up birdwatching", attempt: 4 });
  await expect(box).toHaveCount(0);

  // The typed note never reaches the address bar.
  const payload = new URL(page.url()).searchParams.get("r") ?? "";
  const decoded = decodeURIComponent(Buffer.from(payload, "base64").toString("latin1"));
  expect(decoded).toContain("Set 1 gift 1");
  expect(decoded).not.toContain("birdwatching");
  expect(unexpected).toEqual([]);
});

test("signing in or reloading keeps the typed note and city, a shared link doesn't", async ({ page }) => {
  // "~" can put a "+" in the address, which must survive the round trip.
  const gifts = fixture.gifts.map((g) => ({ ...g, rationale: `${g.rationale} Costs ~~~$40.` }));
  const { recommendBodies } = await stubNetworkAndPopups(page, { ...fixture, gifts });
  await page.goto("/wizard?internal=1");
  await page.getByRole("button", { name: "Parent", exact: true }).click();
  await page.getByRole("button", { name: "31–60", exact: true }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "Holiday" }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByPlaceholder("Anything else we should know? (optional)").fill("sailing, barbecue");
  await page.getByLabel(/Where do they live/).fill("Denver");
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "$25 – $50" }).click();
  await page.getByRole("button", { name: "Find my perfect gifts" }).click();
  const results = page.getByRole("heading", { name: "3 gifts they'll love" });
  const another = page.getByRole("button", { name: "Try different gifts" }).first();
  const kept = { freetext: "sailing, barbecue", recipientCity: "Denver" };
  await expect(results).toBeVisible();

  // Sign in rebuilds the finder around the sign-in code, from the address.
  await page.route(/clerk\.(accounts\.dev|thegiftwhisperer\.gifts)/, (route) => route.abort());
  await page.evaluate(() => document.querySelector("h1")?.setAttribute("data-before", "1"));
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await expect(page.locator("h1[data-before]")).toHaveCount(0);
  await expect(results).toBeVisible();
  await another.click();
  await expect.poll(() => recommendBodies.length).toBe(2);
  expect(recommendBodies[1]).toMatchObject(kept);
  await expect(results).toBeVisible();
  await page.unroute(/clerk\.(accounts\.dev|thegiftwhisperer\.gifts)/);

  expect(page.url()).toContain("+");
  await page.reload();
  await expect(results).toBeVisible();
  await another.click();
  await expect.poll(() => recommendBodies.length).toBe(3);
  expect(recommendBodies[2]).toMatchObject(kept);
  await expect(results).toBeVisible();

  // Someone else's link opened in the same tab must not pick up this note.
  const payload = JSON.parse(
    decodeURIComponent(Buffer.from((new URL(page.url()).searchParams.get("r") ?? "").replaceAll(" ", "+"), "base64").toString("latin1"))
  );
  expect(JSON.stringify(payload)).not.toContain("barbecue");
  expect(JSON.stringify(payload)).not.toContain("Denver");
  const shared = { form: { ...payload.form, relationship: "Friend" }, gifts: payload.gifts };
  const encoded = Buffer.from(encodeURIComponent(JSON.stringify(shared))).toString("base64");
  await page.goto(`/wizard?r=${encoded}`);
  await expect(results).toBeVisible();
  await another.click();
  await expect.poll(() => recommendBodies.length).toBe(4);
  expect(recommendBodies[3]).toMatchObject({ relationship: "Friend", freetext: "", recipientCity: "" });
});

test("signing in partway through the questions keeps the answers", async ({ page }) => {
  const { recommendBodies } = await stubNetworkAndPopups(page);
  const question = page.getByRole("heading", { name: "What are they into?" });
  const note = page.getByPlaceholder("Anything else we should know? (optional)");
  const next = page.getByRole("button", { name: "Next →" });
  const signIn = page.getByRole("button", { name: "Sign in" }).first();
  await page.goto("/wizard?internal=1");
  await page.getByRole("button", { name: "Parent", exact: true }).click();
  await page.getByRole("button", { name: "60+", exact: true }).click();
  await next.click();
  await page.getByRole("button", { name: "Holiday" }).click();
  await next.click();
  await page.getByRole("button", { name: "Travel", exact: true }).click();
  await note.fill("sailing");
  await page.getByLabel(/Where do they live/).fill("Denver");

  await page.route(/clerk\.(accounts\.dev|thegiftwhisperer\.gifts)/, (route) => route.abort());
  await question.evaluate((el) => el.setAttribute("data-before", "1"));
  await signIn.click();
  await expect(page.locator("h1[data-before]")).toHaveCount(0);
  await expect(question).toBeVisible();
  await expect(note).toHaveValue("sailing");
  await expect(page.getByLabel(/Where do they live/)).toHaveValue("Denver");
  await page.unroute(/clerk\.(accounts\.dev|thegiftwhisperer\.gifts)/);

  // Where a finished sign-in lands.
  await page.goto("/wizard?resume=answers");
  await expect(note).toHaveValue("sailing");
  await next.click();
  await page.getByRole("button", { name: "$25 – $50" }).click();
  await page.getByRole("button", { name: "Find my perfect gifts" }).click();
  await expect(page.getByRole("heading", { name: "3 gifts they'll love" })).toBeVisible();
  expect(recommendBodies[0]).toMatchObject({
    relationship: "Parent",
    ageRange: "60+",
    occasion: "Holiday",
    interests: ["Travel"],
    freetext: "sailing",
    recipientCity: "Denver",
  });

  // Opening the finder normally still starts fresh.
  await page.goto("/wizard");
  const first = page.getByRole("heading", { name: "Who are you buying for?" });
  await expect(first).toBeVisible();
  await expect(next).toBeDisabled();

  // Signing in before answering anything must not bring back the earlier search.
  await page.route(/clerk\.(accounts\.dev|thegiftwhisperer\.gifts)/, (route) => route.abort());
  await first.evaluate((el) => el.setAttribute("data-before", "1"));
  await signIn.click();
  await expect(page.locator("h1[data-before]")).toHaveCount(0);
  await expect(first).toBeVisible();
  await expect(next).toBeDisabled();
});

test("signed-out shoppers can email their picks, and again after trying different gifts", async ({ page }) => {
  await stubNetworkAndPopups(page);
  const emailed: unknown[] = [];
  await page.route("**/api/send-results", (route) => {
    emailed.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });
  await page.goto("/wizard?internal=1");
  await page.getByRole("button", { name: "Friend", exact: true }).click();
  await page.getByRole("button", { name: "31–60", exact: true }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "Birthday" }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "Cooking", exact: true }).click();
  await page.getByRole("button", { name: "Both", exact: true }).click();
  await page.getByRole("button", { name: "Next →" }).click();
  await page.getByRole("button", { name: "$50 – $100" }).click();
  await page.getByRole("button", { name: "Find my perfect gifts" }).click();

  await expect(page.getByText("Want a reminder before the next gift date?")).toHaveCount(0);
  await page.getByLabel("Your email").fill("test@example.com");
  await page.getByLabel("Your email").press("Enter");
  await expect(page.getByText("Sent! Check your inbox for these picks.")).toBeVisible();
  expect(emailed).toHaveLength(1);
  expect(Object.keys(emailed[0] as object).sort()).toEqual(["email", "runId"]);

  await page.getByRole("button", { name: "Try different gifts" }).last().click();
  const send = page.getByRole("button", { name: "Send", exact: true });
  await expect(send).toBeVisible();

  // A send that finishes after the next search starts says nothing about the new picks.
  let finishSend = () => {};
  const held = new Promise<void>((resolve) => (finishSend = resolve));
  await page.unroute("**/api/send-results");
  await page.route("**/api/send-results", async (route) => {
    await held;
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });
  await send.click();
  await expect(page.getByRole("button", { name: "Sending…" })).toBeVisible();
  await page.getByRole("button", { name: "Try different gifts" }).last().click();
  await expect(send).toBeVisible();
  const answered = page.waitForResponse("**/api/send-results");
  finishSend();
  await answered;
  await page.waitForTimeout(300);
  await expect(send).toBeVisible();
});
