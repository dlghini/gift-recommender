import type { DueOccasion } from "@/lib/reminders";
import { MAILING_ADDRESS, SITE_URL } from "@/lib/site";

// The daily reminders for saved Loved Ones. Everything that touches the database,
// sign-in service or email provider is passed in, so this can be run against fakes.

export type AccountOccasion = DueOccasion & { clerkUserId: string };

export interface ReminderEmail {
  to: string;
  subject: string;
  html: string;
  unsubUrl: string;
}

export interface ReminderDeps {
  /** Marks a date as sent. False means an earlier run already did. */
  claim(occasion: DueOccasion): Promise<boolean>;
  /** Removes that mark, so the next run tries again. */
  release(occasion: DueOccasion): Promise<void>;
  /** The account's address, or null if it has none. Throws if the lookup fails. */
  getEmail(clerkUserId: string): Promise<string | null>;
  unsubscribeUrl(clerkUserId: string): Promise<string>;
  /** Throws if the email was not accepted. */
  send(email: ReminderEmail): Promise<void>;
  pause(): Promise<void>;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const formatDay = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

function finderUrl(o: DueOccasion): string {
  return `${SITE_URL}/wizard?lovedOneId=${o.lovedOneId}&occasion=${encodeURIComponent(o.occasionKey)}`;
}

/** One email for everything an account has coming up. */
export function renderReminder(occasions: DueOccasion[], unsubUrl: string) {
  const list = [...occasions].sort((a, b) => a.date.getTime() - b.date.getTime());
  const single = list.length === 1;
  const people = new Set(list.map((o) => o.lovedOneId)).size;
  const button = (o: DueOccasion) =>
    `<a href="${escapeHtml(finderUrl(o))}" style="display:inline-block;background:#a8543a;color:#ffffff;font-weight:600;font-size:14px;padding:10px 20px;border-radius:6px;text-decoration:none;">Get gift ideas &rarr;</a>`;
  const rows = list
    .map(
      (o, i) => `
        <tr><td style="padding:20px 24px;text-align:center;border-top:${i === 0 ? "none" : "1px solid #f0ece5"};">
          <p style="font-size:16px;color:#2f3a33;margin:0 0 4px 0;">${escapeHtml(capitalize(o.label))}${single ? " is coming up." : ""}</p>
          <p style="font-size:14px;color:#6c756b;margin:0 0 14px 0;">${formatDay(o.date)}</p>
          ${button(o)}
        </td></tr>`
    )
    .join("");
  const address = MAILING_ADDRESS ? `<br>${escapeHtml(MAILING_ADDRESS)}` : "";

  return {
    subject: single ? `${capitalize(list[0].label)} is coming up` : `${list.length} gift dates are coming up`,
    html: `
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#e9eee6;">
      <h1 style="font-family:Georgia,serif;font-size:22px;color:#2f3a33;text-align:center;margin-bottom:4px;">The Gift Whisperer</h1>
      <p style="text-align:center;color:#6c756b;font-size:14px;margin-bottom:24px;">A heads up on ${single ? "an upcoming occasion" : "upcoming occasions"}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #e4d9cf;">${rows}</table>
      <p style="font-size:12px;color:#8f978d;text-align:center;margin:24px 0 0 0;line-height:1.6;">
        You get occasion reminders because you saved ${people === 1 ? "this person" : "these people"} in your Gift Whisperer account.
        <a href="${unsubUrl}" style="color:#8f978d;">Unsubscribe from reminders</a>${address}
      </p>
    </div>`,
  };
}

export async function sendAccountReminders(due: AccountOccasion[], deps: ReminderDeps) {
  const byAccount = new Map<string, AccountOccasion[]>();
  for (const occasion of due) {
    byAccount.set(occasion.clerkUserId, [...(byAccount.get(occasion.clerkUserId) ?? []), occasion]);
  }

  let sent = 0;
  let failed = 0;
  for (const [clerkUserId, occasions] of byAccount) {
    const claimed: AccountOccasion[] = [];
    try {
      // Marking first means a second run the same day can't send twice.
      for (const occasion of occasions) {
        if (await deps.claim(occasion)) claimed.push(occasion);
      }
      if (claimed.length === 0) continue;

      const to = await deps.getEmail(clerkUserId);
      if (!to) throw new Error("The account has no email address.");
      const unsubUrl = await deps.unsubscribeUrl(clerkUserId);
      if (sent + failed > 0) await deps.pause();
      await deps.send({ to, unsubUrl, ...renderReminder(claimed, unsubUrl) });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error("[send-reminders] failed to send", clerkUserId, error);
      // An account that no longer exists can never be sent to, so its dates stay marked.
      if ((error as { status?: number } | null)?.status === 404) continue;
      for (const occasion of claimed) {
        await deps.release(occasion).catch((releaseError) => {
          console.error("[send-reminders] could not release", occasion.lovedOneId, releaseError);
        });
      }
    }
  }
  return { sent, failed };
}
