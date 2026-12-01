import { clerkClient } from "@clerk/nextjs/server";
import { getDb } from "@/lib/db";
import { getResend } from "@/lib/resend";
import { findDueOccasions, type LovedOneRow } from "@/lib/reminders";
import { ensureUnsubToken, unsubscribeUrl } from "@/lib/email-prefs";
import { sendDateReminders } from "@/lib/date-reminders";
import { sendAccountReminders } from "@/lib/account-reminders";
import { pauseBetweenSends } from "@/lib/send-pause";

// Always run fresh — this reads "today" and hits the DB/email provider, never cacheable.
export const dynamic = "force-dynamic";

async function handleReminderRun(request: Request): Promise<Response> {
  try {
    const authHeader = request.headers.get("authorization");
    // Vercel Cron auto-injects `Authorization: Bearer $CRON_SECRET`; accept either
    // env var name so a manual curl using REMINDER_CRON_SECRET still works too.
    const validSecrets = [process.env.CRON_SECRET, process.env.REMINDER_CRON_SECRET].filter(Boolean);
    if (!validSecrets.some((secret) => authHeader === `Bearer ${secret}`)) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }

    const sql = getDb();
    // Reminders asked for without an account. Run first and caught on its own, so
    // neither kind can block the other.
    const dateReminders = await sendDateReminders(sql).catch((error) => {
      console.error("[send-reminders] date reminders failed", error);
      return null;
    });
    const lovedOnes = (await sql`
      SELECT id, clerk_user_id, name, relationship,
        birthday_month, birthday_day, anniversary_month, anniversary_day,
        birthday_reminder_enabled, anniversary_reminder_enabled
      FROM loved_ones
    `) as (LovedOneRow & { clerk_user_id: string })[];

    const prefRows = (await sql`
      SELECT loved_one_id, holiday_key FROM holiday_reminder_prefs WHERE enabled = false
    `) as { loved_one_id: string; holiday_key: string }[];
    const disabledHolidayKeys = new Set(prefRows.map((r) => `${r.loved_one_id}:${r.holiday_key}`));

    const dueOccasions = findDueOccasions(lovedOnes, disabledHolidayKeys);
    const ownerById = new Map(lovedOnes.map((lo) => [lo.id, lo.clerk_user_id]));

    const remindersOptedOut = new Set(
      (
        (await sql`
          SELECT clerk_user_id FROM user_email_prefs WHERE reminders_enabled = false
        `) as { clerk_user_id: string }[]
      ).map((r) => r.clerk_user_id)
    );

    const clerk = await clerkClient();
    const owned = dueOccasions.flatMap((occasion) => {
      const clerkUserId = ownerById.get(occasion.lovedOneId);
      // Filtered before anything is marked, so an opted-out account isn't recorded as sent.
      return !clerkUserId || remindersOptedOut.has(clerkUserId) ? [] : [{ ...occasion, clerkUserId }];
    });
    if (dateReminders?.sent) await pauseBetweenSends();

    const { sent, failed } = await sendAccountReminders(owned, {
      async claim(occasion) {
        const [logged] = await sql`
          INSERT INTO reminder_log (loved_one_id, occasion_key, occasion_year)
          VALUES (${occasion.lovedOneId}, ${occasion.occasionKey}, ${occasion.occasionYear})
          ON CONFLICT (loved_one_id, occasion_key, occasion_year) DO NOTHING
          RETURNING id
        `;
        return Boolean(logged);
      },
      async release(occasion) {
        await sql`
          DELETE FROM reminder_log
          WHERE loved_one_id = ${occasion.lovedOneId} AND occasion_key = ${occasion.occasionKey}
            AND occasion_year = ${occasion.occasionYear}
        `;
      },
      async getEmail(clerkUserId) {
        const user = await clerk.users.getUser(clerkUserId);
        return (
          user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
          user.emailAddresses[0]?.emailAddress ??
          null
        );
      },
      async unsubscribeUrl(clerkUserId) {
        return unsubscribeUrl(await ensureUnsubToken(sql, clerkUserId), "reminders");
      },
      async send({ to, subject, html, unsubUrl }) {
        const { error } = await getResend().emails.send({
          from: "The Gift Whisperer <hello@thegiftwhisperer.gifts>",
          to,
          subject,
          html,
          headers: {
            "List-Unsubscribe": `<${unsubUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        });
        if (error) throw new Error(error.message);
      },
      pause: () => pauseBetweenSends(),
    });

    console.log(`[send-reminders] due ${owned.length}, account emails sent ${sent}, failed ${failed}`);
    return Response.json({ ok: true, due: dueOccasions.length, sent, failed, dateReminders });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[/api/send-reminders]", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}

// GET is what Vercel Cron actually calls; POST is kept for manual/external triggering.
export const GET = handleReminderRun;
export const POST = handleReminderRun;
