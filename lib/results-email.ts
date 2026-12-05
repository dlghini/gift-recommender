// Renders the "send these to your inbox" email. Nothing a caller types reaches it:
// the route loads the picks the finder saved for a run, and every link is built
// here. Store links carry no affiliate IDs, because Amazon, Rakuten and Viator
// don't allow affiliate links in email.

export interface EmailGift {
  name: string;
  price: string;
  rationale: string;
  tags: string[];
  type: "product" | "experience";
  store: "amazon" | "etsy" | "viator";
  searchQuery: string;
  imageQuery?: string;
  imageUrl?: string;
  photoType?: string;
  /** City for an experience search. */
  city?: string;
  /** The checked listing, without affiliate parameters, and its photo. */
  listingUrl?: string;
  listingImageUrl?: string;
}

export const MAX_EMAIL_GIFTS = 4;

const CITY_RE = /^[\p{L}\p{M} .'’-]{1,60}$/u;

// Mail apps turn web and phone numbers into links even in plain text, and the
// finder's wording can be steered by what someone typed, so drop both.
function plainText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/\S*\b[a-z0-9-]+\.(?:com|net|org|info|biz|io|co|me|ly|app|link|xyz|top|ru|cn|uk|us|gifts|store|shop|site|online)\b\S*/gi, "")
    .replace(/\+?\d[\d ().-]{8,}\d/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, max);
}

// The city the finder (or the shopper) put in an experience link, if any.
function savedCity(affiliateUrl: unknown, searchQuery: string): string {
  if (typeof affiliateUrl !== "string") return "";
  try {
    const url = new URL(affiliateUrl);
    if (url.hostname !== "www.viator.com") return "";
    const text = url.searchParams.get("text") ?? "";
    return text.startsWith(`${searchQuery} `) ? text.slice(searchQuery.length + 1) : "";
  } catch {
    return "";
  }
}

// A Viator listing page, stripped of the affiliate parameters.
function savedListing(affiliateUrl: unknown): string | undefined {
  if (typeof affiliateUrl !== "string") return undefined;
  try {
    const url = new URL(affiliateUrl);
    return url.protocol === "https:" && url.hostname === "www.viator.com" && url.pathname.startsWith("/tours/")
      ? `${url.origin}${url.pathname}`
      : undefined;
  } catch {
    return undefined;
  }
}

function savedListingImage(imageUrl: unknown): string | undefined {
  if (typeof imageUrl !== "string") return undefined;
  try {
    const url = new URL(imageUrl);
    return url.protocol === "https:" && url.hostname.endsWith(".tripadvisor.com") ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Turns the saved JSON for a run into the gifts an email may contain. */
export function toEmailGifts(saved: unknown): EmailGift[] {
  if (!Array.isArray(saved)) return [];
  return saved.slice(0, MAX_EMAIL_GIFTS).flatMap((raw) => {
    const g = (raw ?? {}) as Record<string, unknown>;
    const name = plainText(g.name, 120);
    if (!name) return [];
    const searchQuery = (typeof g.searchQuery === "string" ? g.searchQuery : name).slice(0, 120);
    const store = g.store === "etsy" || g.store === "viator" ? g.store : "amazon";
    const city = savedCity(g.affiliateUrl, searchQuery);
    return [{
      name,
      price: plainText(g.price, 60),
      rationale: plainText(g.rationale, 600),
      tags: Array.isArray(g.tags) ? g.tags.filter((t): t is string => typeof t === "string").slice(0, 4) : [],
      type: g.type === "experience" ? ("experience" as const) : ("product" as const),
      store,
      searchQuery,
      imageQuery: typeof g.imageQuery === "string" ? g.imageQuery.slice(0, 120) : undefined,
      photoType: typeof g.photoType === "string" ? g.photoType.slice(0, 40) : undefined,
      city: store === "viator" && CITY_RE.test(city) ? city : undefined,
      listingUrl: store === "viator" ? savedListing(g.affiliateUrl) : undefined,
      listingImageUrl: store === "viator" ? savedListingImage(g.imageUrl) : undefined,
    }];
  });
}

export function storeSearchUrl(gift: EmailGift): string {
  if (gift.listingUrl) return gift.listingUrl;
  if (gift.store === "viator") {
    const text = [gift.searchQuery, gift.city].filter(Boolean).join(" ");
    return `https://www.viator.com/searchResults/all?text=${encodeURIComponent(text)}`;
  }
  const q = encodeURIComponent(gift.searchQuery);
  return gift.store === "etsy" ? `https://www.etsy.com/search?q=${q}` : `https://www.amazon.com/s?k=${q}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderGiftCard(gift: EmailGift): string {
  const isExperience = gift.type === "experience";
  const accent = isExperience ? "#6366f1" : "#f59e0b";
  const buttonLabel = isExperience ? "Book now" : "Buy now";
  const imageCell = gift.imageUrl?.startsWith("https://")
    ? `<td width="64" valign="top" style="padding-right:14px;">
         <img src="${escapeHtml(gift.imageUrl)}" width="64" height="64" alt="${escapeHtml(gift.name)}" style="width:64px;height:64px;border-radius:8px;object-fit:cover;display:block;background:#f5f0e6;" />
       </td>`
    : "";
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;margin-bottom:16px;border:1px solid #f0e6d2;">
      <tr><td style="padding:20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          ${imageCell}
          <td valign="top">
            ${isExperience ? `<span style="display:inline-block;font-size:11px;font-weight:600;color:${accent};background:#eef2ff;padding:2px 8px;border-radius:9999px;margin-bottom:8px;">EXPERIENCE</span><br/>` : ""}
            <span style="font-family:Georgia,serif;font-size:18px;color:#1c1917;">${escapeHtml(gift.name)}</span><br/>
            <span style="font-size:14px;font-weight:600;color:${accent};">${escapeHtml(gift.price)}</span>
          </td>
        </tr></table>
        <p style="font-size:14px;color:#78716c;line-height:1.6;margin:12px 0;">${escapeHtml(gift.rationale)}</p>
        <a href="${escapeHtml(storeSearchUrl(gift))}" style="display:inline-block;background:${accent};color:#ffffff;font-weight:600;font-size:14px;padding:10px 20px;border-radius:6px;text-decoration:none;">${buttonLabel} →</a>
      </td></tr>
    </table>`;
}

export interface ReminderInvite {
  confirmUrl: string;
  /** Lines such as "Your mom's birthday, March 4", built from checked values. */
  dates: string[];
}

function renderReminderInvite(invite: ReminderInvite): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;margin-bottom:20px;border:2px solid #f59e0b;">
      <tr><td style="padding:20px;text-align:center;">
        <p style="font-family:Georgia,serif;font-size:18px;color:#1c1917;margin:0 0 8px;">Turn on your reminders</p>
        <p style="font-size:14px;color:#78716c;line-height:1.6;margin:0 0 4px;">We'll email you two weeks before:</p>
        <p style="font-size:14px;color:#1c1917;line-height:1.6;margin:0 0 16px;">${invite.dates.map(escapeHtml).join("<br>")}</p>
        <a href="${escapeHtml(invite.confirmUrl)}" style="display:inline-block;background:#f59e0b;color:#ffffff;font-weight:600;font-size:14px;padding:10px 20px;border-radius:6px;text-decoration:none;">Turn on reminders</a>
        <p style="font-size:12px;color:#a8a29e;margin:14px 0 0;">Didn't ask for this? Ignore it and no reminders will be sent.</p>
      </td></tr>
    </table>`;
}

export function renderEmail(gifts: EmailGift[], invite?: ReminderInvite): string {
  return `
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#fffbeb;">
      <h1 style="font-family:Georgia,serif;font-size:22px;color:#1c1917;text-align:center;margin-bottom:4px;">🎁 The Gift Whisperer</h1>
      <p style="text-align:center;color:#78716c;font-size:14px;margin-bottom:24px;">Here are the gifts we picked for you</p>
      ${invite ? renderReminderInvite(invite) : ""}
      ${gifts.map(renderGiftCard).join("")}
      <p style="font-size:12px;color:#a8a29e;margin-top:24px;">Someone asked for these gift ideas to be sent to this address. <a href="https://www.thegiftwhisperer.gifts" style="color:#a8a29e;">Find more at The Gift Whisperer</a></p>
    </div>`;
}
