// Email reminders for gift dates, no account needed. The results page offered
// these from 2026-11-30 until January 2027, so nobody can ask for one now. This
// keeps serving requests already made: a row in `date_reminders` that gets
// confirmed is emailed two weeks before each date. Accounts use Loved Ones.

import type { getDb } from "@/lib/db";
import { findDueOccasions, REMINDER_LEAD_DAYS, type LovedOneRow } from "@/lib/reminders";
import { getResend } from "@/lib/resend";
import { MAILING_ADDRESS, SITE_URL } from "@/lib/site";
import { pauseBetweenSends } from "@/lib/send-pause";

type Sql = ReturnType<typeof getDb>;

/** Unconfirmed requests are deleted after this many days. */
export const UNCONFIRMED_DAYS = 30;

// How each stored relationship reads in an email, and which finder pill it maps back to.
const RELATIONSHIPS: Record<string, { you: string; finder: string }> = {
  Partner: { you: "your partner", finder: "Partner" },
  Husband: { you: "your husband", finder: "Partner" },
  Wife: { you: "your wife", finder: "Partner" },
  Boyfriend: { you: "your boyfriend", finder: "Partner" },
  Girlfriend: { you: "your girlfriend", finder: "Partner" },
  Friend: { you: "your friend", finder: "Friend" },
  Parent: { you: "your parent", finder: "Parent" },
  Mother: { you: "your mom", finder: "Parent" },
  Father: { you: "your dad", finder: "Parent" },
  Sibling: { you: "your sibling", finder: "Sibling" },
  Brother: { you: "your brother", finder: "Sibling" },
  Sister: { you: "your sister", finder: "Sibling" },
  Child: { you: "your child", finder: "Child" },
  Son: { you: "your son", finder: "Child" },
  Daughter: { you: "your daughter", finder: "Child" },
  Grandparent: { you: "your grandparent", finder: "Grandparent" },
  Grandchild: { you: "your grandchild", finder: "Grandchild" },
  Colleague: { you: "your colleague", finder: "Colleague" },
  Other: { you: "someone special", finder: "Other" },
};

export interface DateReminderRow {
  id: string;
  email: string;
  relationship: string;
  birthday_month: number | null;
  birthday_day: number | null;
  anniversary_month: number | null;
  anniversary_day: number | null;
  age_range: string | null;
  interests: unknown;
  token: string;
}

function toOccasionRow(row: DateReminderRow): LovedOneRow {
  return {
    id: row.id,
    name: (RELATIONSHIPS[row.relationship] ?? RELATIONSHIPS.Other).you,
    relationship: row.relationship,
    birthday_month: row.birthday_month,
    birthday_day: row.birthday_day,
    anniversary_month: row.anniversary_month,
    anniversary_day: row.anniversary_day,
    birthday_reminder_enabled: true,
    anniversary_reminder_enabled: true,
  };
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatDay(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
}

/** The next time each of this reminder's dates comes around, soonest first. */
export function upcomingDates(row: DateReminderRow, today = new Date()) {
  const seen = new Set<string>();
  return findDueOccasions([toOccasionRow(row)], new Set(), today, 366)
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .filter((o) => !seen.has(o.occasionKey) && seen.add(o.occasionKey))
    .map((o) => ({ label: capitalize(o.label), date: o.date }));
}

export function reminderUrl(token: string, action: "confirm" | "stop"): string {
  return `${SITE_URL}/api/reminders?token=${token}&action=${action}`;
}

function finderUrl(row: DateReminderRow, occasionKey: string): string {
  const url = new URL(`${SITE_URL}/wizard`);
  url.searchParams.set("relationship", (RELATIONSHIPS[row.relationship] ?? RELATIONSHIPS.Other).finder);
  if (row.age_range) url.searchParams.set("age", row.age_range);
  const interests = Array.isArray(row.interests) ? row.interests : [];
  if (interests.length) url.searchParams.set("interests", interests.join(","));
  url.searchParams.set(
    "occasion",
    occasionKey === "birthday" ? "Birthday" : occasionKey === "anniversary" ? "Anniversary" : "Holiday"
  );
  url.searchParams.set("utm_source", "reminder");
  url.searchParams.set("utm_medium", "email");
  return url.href;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderDueEmail(items: { label: string; date: Date; url: string }[], stopUrl: string): string {
  const address = MAILING_ADDRESS ? `<br>${escapeHtml(MAILING_ADDRESS)}` : "";
  const rows = items
    .map(
      (item) => `
        <tr><td style="padding:20px 24px;text-align:center;">
          <p style="font-size:16px;color:#2f3a33;margin:0 0 4px 0;">${escapeHtml(item.label)}</p>
          <p style="font-size:14px;color:#6c756b;margin:0 0 14px 0;">${formatDay(item.date)}</p>
          <a href="${escapeHtml(item.url)}" style="display:inline-block;background:#a8543a;color:#ffffff;font-weight:600;font-size:14px;padding:10px 20px;border-radius:6px;text-decoration:none;">Get gift ideas &rarr;</a>
        </td></tr>`
    )
    .join("");
  return `
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#e9eee6;">
      <h1 style="font-family:Georgia,serif;font-size:22px;color:#2f3a33;text-align:center;margin-bottom:4px;">The Gift Whisperer</h1>
      <p style="text-align:center;color:#6c756b;font-size:14px;margin-bottom:24px;">The reminder you asked for</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #e4d9cf;">${rows}</table>
      <p style="font-size:12px;color:#8f978d;text-align:center;margin:24px 0 0 0;line-height:1.6;">
        You asked The Gift Whisperer to remind you about these dates.
        <a href="${stopUrl}" style="color:#8f978d;">Stop these reminders</a>${address}
      </p>
    </div>`;
}

/**
 * The daily run: deletes stale unconfirmed requests, then sends each address one
 * email covering every date that has just come within the lead window.
 * `onlyEmail` limits a run to one address, for testing.
 */
export async function sendDateReminders(sql: Sql, options: { today?: Date; onlyEmail?: string } = {}) {
  const { today = new Date(), onlyEmail = null } = options;
  await sql`
    DELETE FROM date_reminders
    WHERE confirmed_at IS NULL AND created_at < NOW() - make_interval(days => ${UNCONFIRMED_DAYS})
  `;
  const rows = (await sql`
    SELECT * FROM date_reminders
    WHERE confirmed_at IS NOT NULL AND (${onlyEmail}::text IS NULL OR email = ${onlyEmail})
    ORDER BY created_at
  `) as DateReminderRow[];

  const byId = new Map(rows.map((r) => [r.id, r]));
  const due = findDueOccasions(rows.map(toOccasionRow), new Set(), today, REMINDER_LEAD_DAYS);
  const byEmail = new Map<string, typeof due>();
  for (const occasion of due) {
    const email = byId.get(occasion.lovedOneId)!.email;
    byEmail.set(email, [...(byEmail.get(email) ?? []), occasion]);
  }

  let sent = 0;
  let attempts = 0;
  for (const [email, occasions] of byEmail) {
    const claimed: typeof due = [];
    try {
      // Logging first means a second run the same day can't send twice.
      for (const o of occasions) {
        const [logged] = await sql`
          INSERT INTO date_reminder_log (reminder_id, occasion_key, occasion_year)
          VALUES (${o.lovedOneId}, ${o.occasionKey}, ${o.occasionYear})
          ON CONFLICT (reminder_id, occasion_key, occasion_year) DO NOTHING
          RETURNING reminder_id
        `;
        if (logged) claimed.push(o);
      }
      if (claimed.length === 0) continue;

      // Two saved people with the same description share one line.
      const items = new Map(
        claimed
          .sort((a, b) => a.date.getTime() - b.date.getTime())
          .map((o) => [
            `${o.label}:${o.date.getTime()}`,
            { label: capitalize(o.label), date: o.date, url: finderUrl(byId.get(o.lovedOneId)!, o.occasionKey) },
          ])
      );
      const list = [...items.values()];
      const stopUrl = reminderUrl(byId.get(claimed[0].lovedOneId)!.token, "stop");
      if (attempts++ > 0) await pauseBetweenSends();
      const { error } = await getResend().emails.send({
        from: "The Gift Whisperer <hello@thegiftwhisperer.gifts>",
        to: email,
        subject: list.length === 1 ? `${list[0].label} is coming up` : `${list.length} gift dates are coming up`,
        html: renderDueEmail(list, stopUrl),
        headers: {
          "List-Unsubscribe": `<${stopUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      });
      if (error) throw new Error(error.message);
      sent += 1;
    } catch (error) {
      console.error("[date reminders] failed to send", error);
      // Release the claim so tomorrow's run tries again.
      for (const o of claimed) {
        await sql`
          DELETE FROM date_reminder_log
          WHERE reminder_id = ${o.lovedOneId} AND occasion_key = ${o.occasionKey} AND occasion_year = ${o.occasionYear}
        `.catch(() => {});
      }
    }
  }
  return { due: due.length, sent };
}

/**
 * When someone with confirmed reminders signs in with the same verified address,
 * their reminders become Loved Ones profiles. One statement, so it can't half-run
 * or run twice.
 */
export async function moveRemindersToLovedOnes(sql: Sql, clerkUserId: string, email: string): Promise<void> {
  await sql`
    WITH moved AS (
      DELETE FROM date_reminders
      WHERE email = ${email.toLowerCase()} AND confirmed_at IS NOT NULL
      RETURNING *
    )
    INSERT INTO loved_ones (
      clerk_user_id, name, relationship,
      birthday_month, birthday_day, anniversary_month, anniversary_day, interests
    )
    SELECT ${clerkUserId},
      CASE relationship WHEN 'Mother' THEN 'Mom' WHEN 'Father' THEN 'Dad' WHEN 'Other' THEN 'Someone special' ELSE relationship END,
      CASE WHEN relationship IN ('Parent', 'Sibling', 'Colleague') THEN 'Other' ELSE relationship END,
      birthday_month, birthday_day, anniversary_month, anniversary_day, interests
    FROM moved
  `;
}
