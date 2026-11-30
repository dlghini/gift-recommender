import { getDb } from "@/lib/db";
import { formatDay, upcomingDates, type DateReminderRow } from "@/lib/date-reminders";
import { REMINDER_LEAD_DAYS } from "@/lib/reminders";

// The two links in reminder emails: turn them on, or stop them. A GET only shows
// a button, because mail scanners open links on their own. The POST acts, which
// also covers one-click unsubscribe from the mail app.

function page(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>${title} | The Gift Whisperer</title></head>
    <body style="font-family:Helvetica,Arial,sans-serif;background:#e9eee6;margin:0;padding:48px 16px;color:#2f3a33;">
      <main style="max-width:420px;margin:0 auto;background:#fff;border:1px solid #e4d9cf;border-radius:12px;padding:28px;text-align:center;">
        <p style="font-family:Georgia,serif;font-size:20px;margin:0 0 12px;">The Gift Whisperer</p>
        ${body}
      </main>
    </body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );
}

const note = (text: string) => `<p style="font-size:14px;color:#6c756b;line-height:1.6;">${text}</p>`;

const button = (label: string) =>
  `<form method="post"><button type="submit" style="background:#a8543a;color:#fff;border:0;border-radius:6px;font-weight:600;font-size:15px;padding:12px 22px;cursor:pointer;">${label}</button></form>`;

const expired = () => page("Link expired", note("This link has expired or has already been used."), 404);

function read(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const action = url.searchParams.get("action");
  if (!/^[0-9a-f]{32}$/.test(token) || (action !== "confirm" && action !== "stop")) return null;
  return { token, action, url };
}

export async function GET(request: Request) {
  try {
    const params = read(request);
    if (!params) return expired();
    const [row] = await getDb()`SELECT id FROM date_reminders WHERE token = ${params.token}`;
    if (!row) return expired();
    return params.action === "confirm"
      ? page("Turn on reminders", `${note("One click and your reminders are on.")}${button("Turn on reminders")}`)
      : page("Stop reminders", `${note("Stop all gift date reminders to your email and delete the dates?")}${button("Stop reminders")}`);
  } catch (error) {
    console.error("[/api/reminders GET]", error instanceof Error ? error.message : error);
    return page("Something went wrong", note("Please try the link in your email again."), 500);
  }
}

export async function POST(request: Request) {
  try {
    const params = read(request);
    if (!params) return expired();
    const sql = getDb();

    if (params.action === "stop") {
      const deleted = await sql`
        DELETE FROM date_reminders
        WHERE email = (SELECT email FROM date_reminders WHERE token = ${params.token})
        RETURNING id
      `;
      if (deleted.length === 0) return expired();
      return page("Reminders stopped", note("Your reminders are off and we've deleted your dates."));
    }

    // Asked for twice with the same dates: keep the reminder that's already on,
    // so nobody gets the same note twice.
    const [existing] = (await sql`
      SELECT kept.* FROM date_reminders asked
      JOIN date_reminders kept
        ON kept.email = asked.email AND kept.relationship = asked.relationship AND kept.id <> asked.id
        AND kept.confirmed_at IS NOT NULL
        AND kept.birthday_month IS NOT DISTINCT FROM asked.birthday_month
        AND kept.birthday_day IS NOT DISTINCT FROM asked.birthday_day
        AND kept.anniversary_month IS NOT DISTINCT FROM asked.anniversary_month
        AND kept.anniversary_day IS NOT DISTINCT FROM asked.anniversary_day
      WHERE asked.token = ${params.token} AND asked.confirmed_at IS NULL
      LIMIT 1
    `) as DateReminderRow[];
    if (existing) await sql`DELETE FROM date_reminders WHERE token = ${params.token}`;

    const [row] = existing
      ? [existing]
      : ((await sql`
          UPDATE date_reminders SET confirmed_at = COALESCE(confirmed_at, NOW())
          WHERE token = ${params.token}
          RETURNING *
        `) as DateReminderRow[]);
    if (!row) return expired();

    const soon = Date.now() + REMINDER_LEAD_DAYS * 86_400_000;
    const dates = upcomingDates(row)
      .map(({ label, date }) => {
        const sendOn = new Date(date.getTime() - REMINDER_LEAD_DAYS * 86_400_000);
        const when = date.getTime() <= soon ? "we'll write within a day" : `we'll write on ${formatDay(sendOn)}`;
        return `<li style="margin-bottom:8px;"><strong>${label}</strong>, ${formatDay(date)}: ${when}</li>`;
      })
      .join("");
    const stop = `${params.url.pathname}?token=${row.token}&action=stop`;

    return page(
      "Reminders on",
      `<p style="font-size:16px;">Your reminders are on.</p>
       <ul style="font-size:14px;color:#2f3a33;line-height:1.5;text-align:left;padding-left:20px;">${dates}</ul>
       ${note(`Want to add more people and keep track of what you've given? <a href="/loved-ones" style="color:#7a3a28;">Make a free account</a> with this email. It's optional.`)}
       <p style="font-size:12px;color:#8f978d;"><a href="${stop}" style="color:#8f978d;">Stop these reminders</a></p>`
    );
  } catch (error) {
    console.error("[/api/reminders POST]", error instanceof Error ? error.message : error);
    return page("Something went wrong", note("Please try the link in your email again."), 500);
  }
}
