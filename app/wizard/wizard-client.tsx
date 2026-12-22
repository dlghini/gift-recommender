"use client";

import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { usePostHog } from "posthog-js/react";
import { applyInternalParam, getIsInternal, runEvent } from "@/lib/wizard-telemetry";
import { useUser } from "@clerk/nextjs";
import { useClerkLazy } from "@/components/lazy-clerk-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Heart, ExternalLink, ArrowLeft, Sparkles, Gift, AlertCircle, RefreshCw, Share2, Check, Ticket, Mail, Users, ThumbsUp, ThumbsDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { DoodleIcon, type DoodleName } from "@/components/doodle-icon";
import { AffiliateDisclosure } from "@/components/affiliate-disclosure";
import { AssignGiftDialog } from "@/components/assign-gift-dialog";
import { ReminderCard, type ReminderSent } from "@/components/reminder-card";
import { ResultsRating } from "@/components/results-rating";
import { pickRelationshipEmoji } from "@/components/relationship-emoji";
import { CLERK_ENABLED } from "@/lib/clerk-enabled";
import { INTERESTS } from "@/lib/interests";
import { GiftArt } from "@/components/gift-art";
import { buildAmazonUrl, buildViatorSearchLink } from "@/lib/affiliate";
import { RESUME_ANSWERS_KEY, RESUME_KEY, RESUME_NOTE_KEY, takeFinderRebuild } from "@/lib/sign-in-redirect";
import { NO_CAPTURE } from "@/lib/analytics-privacy";
import { searchErrorMessage } from "@/lib/search-error";

// The payload goes into the address bar, so it travels to shared links and
// analytics tools. What someone typed about a person stays out of it.
function encodeSharePayload(form: FormState, gifts: GiftResult[], progress?: SearchProgress): string {
  const picks = gifts.map((gift) => ({ ...gift, listing: undefined }));
  return btoa(encodeURIComponent(JSON.stringify({ form: { ...form, freetext: "" }, gifts: picks, ...progress })));
}

function decodeSharePayload(encoded: string): ({ form: FormState; gifts: GiftResult[] } & Partial<SearchProgress>) | null {
  try {
    return JSON.parse(decodeURIComponent(atob(encoded)));
  } catch {
    return null;
  }
}

// What has already been shown, so "Try different gifts" doesn't repeat itself
// after a reload. It sits in the address because a private tab that gets
// reopened keeps its address and loses its storage. The Share button leaves it out.
// Both lists are joined into one string each, which takes far less room once encoded.
type SearchProgress = { seen: string; seenActivities: string; attempt: number };

// Very long addresses get refused, so a long list loses its middle. The first names
// stay because they're the obvious picks, the ones most likely to come back.
const SEEN_FIRST = 15;
const SEEN_LAST = 30;
const SEEN_NAME_LENGTH = 40;

function packNames(names: string[]): string {
  const kept = names.length > SEEN_FIRST + SEEN_LAST ? [...names.slice(0, SEEN_FIRST), ...names.slice(-SEEN_LAST)] : names;
  // Array.from keeps an emoji whole; half of one can't be encoded.
  return kept.map((name) => Array.from(name.replaceAll("|", " ")).slice(0, SEEN_NAME_LENGTH).join("").trim()).join("|");
}

const unpackNames = (value: unknown): string[] => (typeof value === "string" ? value.split("|").filter(Boolean) : []);

// With no typed note, the third set of picks is when we ask for a detail.
const ASK_FOR_DETAIL_AT = 3;

// The note and city typed for the results at this address, if this tab is where they
// were typed. Anything else, like a friend's shared link, must not pick them up.
function readTypedNote(encoded: string): { freetext: string; city: string } {
  try {
    const note = sessionStorage.getItem(RESUME_KEY) === encoded ? JSON.parse(sessionStorage.getItem(RESUME_NOTE_KEY) ?? "{}") : {};
    return {
      freetext: typeof note.freetext === "string" ? note.freetext : "",
      city: typeof note.city === "string" ? note.city : "",
    };
  } catch {
    return { freetext: "", city: "" };
  }
}

// The questions answered so far, for someone who signs in before reaching results.
type Answers = {
  step: 1 | 2 | 3 | 4;
  form: FormState;
  city: string;
  lovedOne: { name: string } | null;
  prefilledSteps: { s1: boolean; s2: boolean; s3: boolean };
};

function readAnswers(): Answers | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RESUME_ANSWERS_KEY) ?? "null") as Answers | null;
    return saved && [1, 2, 3, 4].includes(saved.step) && Array.isArray(saved.form?.interests) ? saved : null;
  } catch {
    return null;
  }
}

// Maps a reminder's occasionKey (lib/reminders.ts: "birthday" | "anniversary" | a
// holiday key) to one of the wizard's own OCCASIONS labels below. Holiday keys
// don't have a matching entry, so they fall back to the generic "Holiday" option.
function occasionLabelForKey(key: string): string {
  if (key === "birthday") return "Birthday";
  if (key === "anniversary") return "Anniversary";
  return "Holiday";
}

type Step = 1 | 2 | 3 | 4 | "loading" | "results";

interface FormState {
  relationship: string;
  ageRange: string;
  occasion: string;
  interests: string[];
  freetext: string;
  budget: string;
  giftPreference: "experiences" | "gifts" | "both";
}

interface GiftResult {
  id: string;
  name: string;
  price: string;
  rationale: string;
  tags: string[];
  affiliateUrl: string;
  type: "product" | "experience";
  store: "amazon" | "etsy" | "viator";
  searchQuery: string;
  imageQuery?: string;
  imageUrl?: string;
  // One real Etsy listing or Amazon product for the idea, shown on the live results
  // page only. Amazon's are never saved anywhere (its price data may only be kept an hour).
  listing?: { title: string; priceLabel: string; url: string; imageUrl: string; store?: "amazon" | "etsy"; asin?: string; asOf?: string };
  photoType?: string;
  runId?: string;
  // Set on experiences backed by a checked listing: what it is and where.
  activity?: string;
  searchCity?: string;
  rating?: number;
  reviews?: number;
}

const RAKUTEN_ID = "wa9JRgUhXO8";
const ETSY_MID = "54027";

function buildBuyUrl(gift: GiftResult, budget = ""): string {
  if (gift.store === "viator") {
    // affiliateUrl is a real, pre-attributed Viator productUrl. The search link only
    // remains for results shared or saved before listings were checked.
    if (gift.affiliateUrl?.startsWith("https://www.viator.com/")) return gift.affiliateUrl;
    return buildViatorSearchLink(gift.searchQuery || gift.name);
  }
  if (gift.store === "etsy") {
    const etsyUrl = `https://www.etsy.com/search?q=${encodeURIComponent(gift.searchQuery || gift.name)}`;
    return `https://click.linksynergy.com/deeplink?id=${RAKUTEN_ID}&mid=${ETSY_MID}&murl=${encodeURIComponent(etsyUrl)}`;
  }
  return buildAmazonUrl("finder", gift.searchQuery || gift.name, budget);
}

const RELATIONSHIPS = ["Partner", "Friend", "Parent", "Sibling", "Child", "Grandparent", "Grandchild", "Colleague", "Other"];
// Saved profiles use closer words than the finder's buttons. The search keeps the saved
// word ("Father" says more than "Parent"); this only decides which button lights up.
const RELATIONSHIP_BUTTON: Record<string, string> = {
  Husband: "Partner",
  Wife: "Partner",
  Boyfriend: "Partner",
  Girlfriend: "Partner",
  Mother: "Parent",
  Father: "Parent",
  Brother: "Sibling",
  Sister: "Sibling",
  Son: "Child",
  Daughter: "Child",
};
const relationshipButton = (relationship: string) => RELATIONSHIP_BUTTON[relationship] ?? relationship;
const AGE_RANGES = ["Under 10", "10–17", "18–30", "31–60", "60+"];
const OCCASIONS: { label: string; icon: DoodleName }[] = [
  { label: "Birthday", icon: "cake" },
  { label: "Holiday", icon: "gift" },
  { label: "Anniversary", icon: "ring" },
  { label: "Graduation", icon: "gradcap" },
  { label: "Baby Shower", icon: "pram" },
  { label: "Just Because", icon: "heart" },
];
const GIFT_PREFERENCES: { label: string; value: FormState["giftPreference"] }[] = [
  { label: "Physical gifts", value: "gifts" },
  { label: "Experiences", value: "experiences" },
  { label: "Both", value: "both" },
];
const BUDGETS = [
  { label: "Under $25", value: "under-25" },
  { label: "$25 – $50", value: "25-50" },
  { label: "$50 – $100", value: "50-100" },
  { label: "$100 – $250", value: "100-250" },
  { label: "$250+", value: "250+" },
];

// "Where else?" on an experience card: runs the same checks for another city and
// swaps the listing only when one passes.
function CityCheck({ gift, onFound }: { gift: GiftResult; onFound: (changes: Partial<GiftResult>) => void }) {
  const [city, setCity] = useState("");
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!city.trim() || checking) return;
    setChecking(true);
    setMessage(null);
    try {
      const res = await fetch("/api/experience-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: gift.runId, activity: gift.activity, city }),
      });
      const data = await res.json();
      if (data.found) {
        onFound(data.gift);
        setCity("");
      } else {
        setMessage(data.message ?? "We couldn't check that city just now.");
      }
    } catch {
      setMessage("We couldn't check that city just now.");
    }
    setChecking(false);
  };

  return (
    <form onSubmit={check} className="mt-4">
      <label className="block">
        <span className="text-xs font-semibold text-stone-700">Do they live somewhere else?</span>
        <div className="mt-1 flex gap-2">
          <Input
            type="text"
            placeholder="City, State"
            maxLength={60}
            autoComplete="off"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="border-stone-200 focus:border-indigo-400"
          />
          <Button type="submit" variant="outline" disabled={!city.trim() || checking} className="shrink-0 h-9 text-sm">
            {checking ? "Checking…" : "Check"}
          </Button>
        </div>
      </label>
      {message && (
        <p role="status" className="mt-1.5 text-xs text-stone-500">
          {message}
        </p>
      )}
    </form>
  );
}

const pillClass = (selected: boolean) =>
  cn(
    "px-4 py-2 rounded-full text-sm font-medium border transition-all cursor-pointer",
    selected
      ? "bg-amber-500 text-white border-amber-500"
      : "bg-white text-stone-700 border-stone-200 hover:border-amber-300 hover:text-amber-700"
  );

function ageRangeFromBirthYear(year: number | null | undefined): string {
  if (!year) return "";
  const age = new Date().getFullYear() - year;
  if (age < 10) return "Under 10";
  if (age <= 17) return "10–17";
  if (age <= 30) return "18–30";
  if (age <= 60) return "31–60";
  return "60+";
}

// useUser() throws unless the real <ClerkProvider> is actually mounted above
// it, which now only happens once LazyClerkProvider decides it's worth it
// (an existing session, or someone asked to sign in) — not just because
// Clerk is configured at all. Isolating the hook call in its own component,
// only ever rendered once that's true, keeps this file safe to load either
// way, without conditionally calling a hook inside WizardPageContent itself.
// A fresh anonymous visitor (the common case, and the one that matters for
// the Messages-link crash this is meant to help with) never mounts this at
// all, so the wizard never pays for Clerk's script on their behalf.
function ClerkAwareWizardPage() {
  const { isSignedIn } = useUser();
  return <WizardPageContent isSignedIn={!!isSignedIn} />;
}

export default function WizardPage() {
  const { clerkReady } = useClerkLazy();
  return CLERK_ENABLED && clerkReady ? <ClerkAwareWizardPage /> : <WizardPageContent isSignedIn={false} />;
}

function WizardPageContent({ isSignedIn }: { isSignedIn: boolean }) {
  const posthog = usePostHog();
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [assigningGift, setAssigningGift] = useState<GiftResult | null>(null);
  const [savedGifts, setSavedGifts] = useState<GiftResult[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = localStorage.getItem("giftspark_saved");
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const savedIds = new Set(savedGifts.map((g) => g.id));
  const [attempt, setAttempt] = useState(0);
  const [seenGifts, setSeenGifts] = useState<string[]>([]);
  const [seenActivities, setSeenActivities] = useState<string[]>([]);
  const [gifts, setGifts] = useState<GiftResult[]>([]);
  // Where the recipient lives, so experiences can be checked there. Kept out of
  // the form object so what someone types never goes to analytics.
  const [recipientCity, setRecipientCity] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [pickRatings, setPickRatings] = useState<Record<string, "up" | "down">>({});
  const [apiError, setApiError] = useState<string | null>(null);
  // The answers behind the picks on hand, to go back to them after a failed search.
  const lastSearchRef = useRef<FormState | null>(null);
  const [form, setForm] = useState<FormState>({
    relationship: "",
    ageRange: "",
    occasion: "",
    interests: [],
    freetext: "",
    budget: "",
    giftPreference: "both",
  });
  // What's typed in the "tell us one thing about them" box on the results.
  const [detail, setDetail] = useState("");
  const detailPromptSeenRef = useRef(false);
  const [copied, setCopied] = useState(false);
  const [emailValue, setEmailValue] = useState("");
  const [emailStatus, setEmailStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [emailError, setEmailError] = useState<string | null>(null);
  // "Make this a group list" on the results screen (signed-in only — creating a
  // list needs an account). Seeds a new list with the 3 gifts just shown.
  const [groupListName, setGroupListName] = useState("");
  const [groupListStatus, setGroupListStatus] = useState<"idle" | "creating" | "error">("idle");
  const [groupListError, setGroupListError] = useState<string | null>(null);
  // Set when the wizard is opened from a Loved One profile (?lovedOneId=). We
  // prefill everything the profile already knows and skip those steps.
  const [lovedOne, setLovedOne] = useState<{ name: string } | null>(null);
  const [prefilledSteps, setPrefilledSteps] = useState<{ s1: boolean; s2: boolean; s3: boolean }>({
    s1: false,
    s2: false,
    s3: false,
  });
  const [loadingLovedOne, setLoadingLovedOne] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("lovedOneId")
  );
  // Signed-in users see their saved profiles on step 1 as a shortcut.
  const [savedProfiles, setSavedProfiles] = useState<{ id: string; name: string; relationship: string }[]>([]);
  // Wizard-run instrumentation: a fresh id per recommendation request, plus a
  // lightweight per-question trail. See lib/run-events.ts.
  const runIdRef = useRef<string | null>(null);
  const questionMetaRef = useRef<{ step: number; tMs: number; prefilled: boolean }[]>([]);

  // Prefill from a Loved One profile and skip the steps it already answers.
  // `occasionKey` is only passed when arriving from an occasion-reminder email
  // (?occasion=birthday etc.) — it isn't part of the saved profile itself.
  const applyLovedOne = (
    lo: {
      name: string;
      relationship: string;
      birthday_year: number | null;
      interests: unknown;
      interests_notes: string | null;
    },
    occasionKey?: string | null
  ) => {
    const age = ageRangeFromBirthYear(lo.birthday_year);
    const notes = (lo.interests_notes || "").trim();
    const savedInterests: string[] = Array.isArray(lo.interests) ? lo.interests : [];
    const occasionLabel = occasionKey ? occasionLabelForKey(occasionKey) : "";
    setForm((f) => ({
      ...f,
      relationship: lo.relationship,
      ageRange: age || f.ageRange,
      occasion: occasionLabel || f.occasion,
      interests: savedInterests.length ? savedInterests : f.interests,
      freetext: notes || f.freetext,
    }));
    setLovedOne({ name: lo.name });
    // Step 1 is relationship + age; relationship always comes from the profile,
    // so it's only "done" if we also got an age. Step 2 (occasion) is only
    // known when we arrived from a reminder email. Step 3 is covered if the
    // profile has interests checked or notes written.
    const s3Prefilled = savedInterests.length > 0 || !!notes;
    setPrefilledSteps({ s1: !!age, s2: !!occasionLabel, s3: s3Prefilled });
    let target: Step = age ? 2 : 1;
    if (target === 2 && occasionLabel) target = 3;
    if (target === 3 && s3Prefilled) target = 4;
    setStep(target);
  };

  const pickLovedOne = (id: string) => {
    setLoadingLovedOne(true);
    fetch(`/api/loved-ones/${id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.lovedOne) {
          applyLovedOne(data.lovedOne);
          posthog?.capture("wizard_loved_one_picked", { location: "step1" });
        }
        setLoadingLovedOne(false);
      })
      .catch(() => setLoadingLovedOne(false));
  };

  useEffect(() => {
    applyInternalParam();
    const params = new URLSearchParams(window.location.search);
    // "resume" is the way back to your results after signing in.
    const rebuilding = takeFinderRebuild();
    let resumed: string | null = null;
    if (params.get("resume") === "1") {
      try {
        resumed = sessionStorage.getItem(RESUME_KEY);
      } catch {
        // storage unavailable: start the finder fresh
      }
    }
    // A "+" in the address is read back as a space, which breaks the decoding.
    const r = params.get("r")?.replaceAll(" ", "+") ?? resumed;
    if (r) {
      const decoded = decodeSharePayload(r);
      if (decoded) {
        const typed = readTypedNote(r);
        setForm({ ...decoded.form, freetext: typed.freetext || decoded.form.freetext || "" });
        setRecipientCity(typed.city);
        setGifts(decoded.gifts);
        const seen = unpackNames(decoded.seen);
        setSeenGifts(seen.length > 0 ? seen : decoded.gifts.map((g) => g.name));
        setSeenActivities(unpackNames(decoded.seenActivities));
        if (Number.isInteger(decoded.attempt)) setAttempt(decoded.attempt as number);
        setStep("results");
      }
      setLoadingLovedOne(false);
      return;
    }
    const answers = rebuilding || params.get("resume") === "answers" ? readAnswers() : null;
    if (answers) {
      setForm(answers.form);
      setRecipientCity(answers.city);
      setLovedOne(answers.lovedOne);
      setPrefilledSteps(answers.prefilledSteps);
      setStep(answers.step);
      setLoadingLovedOne(false);
      return;
    }
    // A fresh start: answers left from an earlier search in this tab must not come back.
    try {
      sessionStorage.removeItem(RESUME_ANSWERS_KEY);
    } catch {
      // storage unavailable: nothing was kept
    }
    const lovedOneId = params.get("lovedOneId");
    if (lovedOneId) {
      const occasionKey = params.get("occasion");
      fetch(`/api/loved-ones/${lovedOneId}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.lovedOne) applyLovedOne(data.lovedOne, occasionKey);
          setLoadingLovedOne(false);
        })
        .catch(() => setLoadingLovedOne(false));
      return;
    }
    // A link from a reminder email: fill in what we know and skip those steps.
    const relationship = params.get("relationship") ?? "";
    if (!RELATIONSHIPS.includes(relationship)) return;
    const age = params.get("age") ?? "";
    const occasion = params.get("occasion") ?? "";
    const prefill = {
      ageRange: AGE_RANGES.includes(age) ? age : "",
      occasion: OCCASIONS.some((o) => o.label === occasion) ? occasion : "",
      interests: (params.get("interests") ?? "").split(",").filter((i) => INTERESTS.includes(i)),
    };
    setForm((f) => ({ ...f, relationship, ...prefill }));
    const done = { s1: !!prefill.ageRange, s2: !!prefill.occasion, s3: prefill.interests.length > 0 };
    setPrefilledSteps(done);
    setStep(!done.s1 ? 1 : !done.s2 ? 2 : !done.s3 ? 3 : 4);
  }, []);

  // The city box starts empty: the shopper's own approximate city is often not
  // where the recipient lives, and an unnoticed wrong city gets experiences booked
  // in the wrong place.

  // Load the user's saved profiles once Clerk reports them signed in (unless
  // they arrived via a share link or a specific profile already).
  useEffect(() => {
    if (!isSignedIn) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("r") || params.get("resume") === "1" || params.get("lovedOneId")) return;
    fetch("/api/loved-ones")
      .then((res) => res.json())
      .then((data) => setSavedProfiles(Array.isArray(data.lovedOnes) ? data.lovedOnes : []))
      .catch(() => {});
  }, [isSignedIn]);

  // Each new screen starts at the top. Without this the browser holds the footer
  // in place as the results appear above it, and they open at the bottom.
  const previousStepRef = useRef(step);
  useLayoutEffect(() => {
    const previous = previousStepRef.current;
    previousStepRef.current = step;
    if (previous === step) return;
    // A question jumping straight to results is a saved search being restored,
    // where the browser's own scroll position should stand.
    if (typeof previous === "number" && step === "results") return;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step]);

  useEffect(() => {
    if (step === "results" && gifts.length > 0) {
      const encoded = encodeSharePayload(form, gifts, {
        seen: packNames(seenGifts),
        seenActivities: packNames(seenActivities),
        attempt,
      });
      window.history.replaceState(null, "", `?r=${encoded}`);
      try {
        sessionStorage.setItem(RESUME_KEY, encoded);
        sessionStorage.setItem(RESUME_NOTE_KEY, JSON.stringify({ freetext: form.freetext, city: recipientCity }));
      } catch {
        // storage unavailable: signing in returns to an empty finder
      }
    } else if (step !== "results" && step !== "loading") {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [step, gifts, form, seenGifts, seenActivities, attempt, recipientCity]);

  // Kept while the questions are open, in case signing in interrupts them. The first
  // render is skipped: it's still blank, and would wipe the answers being restored.
  const answersReadyRef = useRef(false);
  useEffect(() => {
    if (!answersReadyRef.current) {
      answersReadyRef.current = true;
      return;
    }
    if (typeof step !== "number") return;
    try {
      sessionStorage.setItem(
        RESUME_ANSWERS_KEY,
        JSON.stringify({ step, form, city: recipientCity, lovedOne, prefilledSteps } satisfies Answers)
      );
    } catch {
      // storage unavailable: signing in starts the questions over
    }
  }, [step, form, recipientCity, lovedOne, prefilledSteps]);

  const handleShare = async () => {
    await navigator.clipboard.writeText(
      `${window.location.origin}${window.location.pathname}?r=${encodeSharePayload(form, gifts)}`
    );
    setCopied(true);
    posthog?.capture("results_shared");
    runEvent(runIdRef.current, "results_shared", {});
    setTimeout(() => setCopied(false), 2000);
  };

  const progress = typeof step === "number" ? (step / 4) * 100 : 100;

  // Experiences only needs a place to look; "both" and "gifts" can go without one.
  const cityMissing = form.giftPreference === "experiences" && recipientCity.trim() === "";

  const canProceed =
    step === 1
      ? form.relationship !== "" && form.ageRange !== ""
      : step === 2
        ? form.occasion !== ""
        : step === 3
          ? (form.interests.length > 0 || form.freetext.trim() !== "") && !cityMissing
          : step === 4
            ? form.budget !== ""
            : false;

  const askForDetail = step === "results" && attempt >= ASK_FOR_DETAIL_AT && form.freetext.trim() === "";
  useEffect(() => {
    if (!askForDetail || detailPromptSeenRef.current) return;
    detailPromptSeenRef.current = true;
    posthog?.capture("detail_prompt_shown", { attempt });
  }, [askForDetail, attempt, posthog]);

  // `addedDetail` is a note typed on the results; it joins the answers once the search works.
  const fetchRecommendations = async (isRegenerate = false, addedDetail?: string, button?: "top" | "bottom") => {
    const search = addedDetail ? { ...form, freetext: addedDetail } : form;
    const nextAttempt = attempt + 1;
    const exclude = [...seenGifts, ...gifts.map((g) => g.name)];
    setAttempt(nextAttempt);
    setApiError(null);
    setStep("loading");

    // A regenerate is a new run against the same inputs.
    const previousRunId = runIdRef.current;
    const runId = crypto.randomUUID();
    runIdRef.current = runId;
    const isInternal = getIsInternal();

    if (isRegenerate) {
      posthog?.capture("regenerate_clicked", { attempt: nextAttempt, added_detail: !!addedDetail, button, ...search });
      runEvent(runId, "regenerate_clicked", { attempt: nextAttempt, added_detail: !!addedDetail });
    } else {
      posthog?.capture("wizard_completed", { ...search, has_city: recipientCity.trim() !== "" });
    }
    let status: number | undefined;
    let serverError: unknown;
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...search,
          attempt: nextAttempt,
          exclude,
          excludeActivities: seenActivities,
          recipientCity,
          runId,
          isInternal,
          questionMeta: questionMetaRef.current,
        }),
      });
      status = res.status;
      const data = await res.json();
      serverError = data?.error;
      if (!res.ok) throw new Error(data?.error ?? "API error");
      const results = (data.gifts as Omit<GiftResult, "id">[]).map((g) => ({ ...g, id: crypto.randomUUID(), runId }));
      setSeenGifts((prev) => [...prev, ...results.map((g) => g.name)]);
      setSeenActivities((prev) => [...prev, ...results.flatMap((g) => (g.activity && g.type === "experience" ? [g.activity] : []))]);
      setNotice(data.notice ?? null);
      setGifts(results);
      lastSearchRef.current = search;
      if (addedDetail) {
        setForm(search);
        setDetail("");
      }
      setStep("results");
      posthog?.capture("recommendations_shown", { attempt: nextAttempt, gifts: results.map((g) => g.name) });
      runEvent(runId, "results_shown", { attempt: nextAttempt, count: results.length });
      if (data.etsyListings === "pending") void addEtsyListings(runId, nextAttempt, results.map((g) => g.id));
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      setApiError(searchErrorMessage(status, serverError));
      // Nothing was shown, so it doesn't count as a try.
      setAttempt(attempt);
      // Asking for different picks must never cost someone the ones they have.
      if (isRegenerate) {
        runIdRef.current = previousRunId;
        setStep("results");
      } else {
        setStep(4);
      }
      posthog?.capture("recommendations_error", { error: raw, status, ...search });
    }
  };

  // Etsy listings arrive just after the results. Only the cards from that search take one.
  const addEtsyListings = async (runId: string, forAttempt: number, ids: string[]) => {
    try {
      const res = await fetch(`/api/etsy-listings?runId=${runId}&attempt=${forAttempt}`);
      const { listings } = (await res.json()) as { listings: Record<string, NonNullable<GiftResult["listing"]>> };
      setGifts((prev) =>
        prev.map((g) => (ids.includes(g.id) && g.store === "etsy" && listings[g.name] ? { ...g, listing: listings[g.name] } : g))
      );
    } catch {
      // The cards already work without a listing.
    }
  };

  const next = async () => {
    if (step === 4) {
      fetchRecommendations(false);
    } else if (typeof step === "number") {
      posthog?.capture("wizard_step_completed", { step, ...form });
      const prefilled =
        (step === 1 && prefilledSteps.s1) || (step === 2 && prefilledSteps.s2) || (step === 3 && prefilledSteps.s3);
      questionMetaRef.current.push({ step, tMs: Date.now(), prefilled });
      let target = step + 1;
      if (target === 2 && prefilledSteps.s2) target = 3;
      if (target === 3 && prefilledSteps.s3) target = 4;
      setStep(target as Step);
    }
  };

  const showLastPicks = () => {
    if (lastSearchRef.current) setForm(lastSearchRef.current);
    setApiError(null);
    setStep("results");
  };

  const back = () => {
    setApiError(null);
    if (step === "results") { setStep(4); setAttempt(0); setSeenGifts([]); setSeenActivities([]); setDetail(""); detailPromptSeenRef.current = false; }
    else if (typeof step === "number" && step > 1) {
      let target = step - 1;
      if (target === 3 && prefilledSteps.s3) target = 2;
      if (target === 2 && prefilledSteps.s2) target = 1;
      setStep(target as Step);
    }
  };

  const toggleInterest = (interest: string) => {
    setForm((f) => ({
      ...f,
      interests: f.interests.includes(interest)
        ? f.interests.filter((i) => i !== interest)
        : [...f.interests, interest],
    }));
  };

  // Signed-out users keep the original local-only save. Signed-in users get
  // the "assign to a loved one" dialog instead of a flat local list.
  const handleHeartClick = (gift: GiftResult) => {
    if (isSignedIn) {
      setAssigningGift(gift);
      return;
    }
    setSavedGifts((prev) => {
      const isAlreadySaved = prev.some((g) => g.id === gift.id);
      const next = isAlreadySaved
        ? prev.filter((g) => g.id !== gift.id)
        : [...prev, gift.listing?.store === "amazon" ? { ...gift, listing: undefined } : gift];
      localStorage.setItem("giftspark_saved", JSON.stringify(next));
      posthog?.capture(isAlreadySaved ? "gift_unsaved" : "gift_saved", { gift: gift.name, store: gift.store });
      runEvent(gift.runId ?? runIdRef.current, isAlreadySaved ? "gift_unsaved" : "gift_saved", { gift: gift.name });
      return next;
    });
  };

  // Only used by the local "Saved gifts" section, which only exists for
  // signed-out users (or leftover local saves not yet migrated).
  const removeSavedLocally = (gift: GiftResult) => {
    setSavedGifts((prev) => {
      const next = prev.filter((g) => g.id !== gift.id);
      localStorage.setItem("giftspark_saved", JSON.stringify(next));
      posthog?.capture("gift_unsaved", { gift: gift.name, store: gift.store });
      return next;
    });
  };

  // Prefill the group-list recipient with the Loved One's name when the wizard
  // was opened from a profile; leave it blank otherwise so the placeholder shows.
  useEffect(() => {
    if (step === "results" && lovedOne?.name) {
      setGroupListName((n) => n || lovedOne.name);
    }
  }, [step, lovedOne]);

  const handleCreateGroupList = async () => {
    const recipientName = groupListName.trim();
    if (!recipientName || groupListStatus === "creating") return;
    setGroupListStatus("creating");
    setGroupListError(null);
    try {
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientName, occasion: form.occasion || null }),
      });
      const data = await res.json();
      if (!res.ok || !data.list?.share_id) {
        throw new Error(data?.error ?? "Couldn't create the list. Please try again.");
      }
      const shareId = data.list.share_id as string;
      // Seed the list with the gifts we just showed. Sequential and best-effort:
      // the list is already usable even if one insert fails.
      for (const gift of gifts) {
        await fetch(`/api/lists/${shareId}/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: gift.name,
            price: gift.price,
            rationale: gift.rationale,
            // A matched Amazon product is kept as a plain product link (ASINs may be stored);
            // its price and photo are not.
            url: gift.listing?.store === "amazon" && gift.listing.asin
              ? `https://www.amazon.com/dp/${encodeURIComponent(gift.listing.asin)}?tag=gwfinder-20`
              : buildBuyUrl(gift, form.budget),
            imageUrl: gift.imageUrl ?? null,
          }),
        }).catch(() => {});
      }
      posthog?.capture("group_list_created", { from: "wizard_results", items: gifts.length });
      runEvent(runIdRef.current, "group_list_created", { items: gifts.length });
      router.push(`/lists/${shareId}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Couldn't create the list. Please try again.";
      setGroupListError(msg);
      setGroupListStatus("error");
    }
  };

  const handleSendEmail = async () => {
    if (!emailValue || emailStatus === "sending") return;
    setEmailStatus("sending");
    setEmailError(null);
    try {
      const res = await fetch("/api/send-results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The server sends the picks it saved for this run, not what is in the page.
        body: JSON.stringify({
          email: emailValue,
          runId: gifts.find((g) => g.runId)?.runId ?? runIdRef.current,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Something went wrong. Please try again.");
      setEmailStatus("sent");
      posthog?.capture("results_emailed", { gifts: gifts.map((g) => g.name) });
      runEvent(runIdRef.current, "results_emailed", {});
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Something went wrong. Please try again.";
      setEmailError(msg);
      setEmailStatus("error");
      posthog?.capture("results_email_error", { error: msg });
    }
  };

  const handleReminderSent = ({ hasBirthday, hasAnniversary }: ReminderSent) => {
    posthog?.capture("results_emailed", { gifts: gifts.map((g) => g.name) });
    posthog?.capture("reminder_requested", { has_birthday: hasBirthday, has_anniversary: hasAnniversary });
    runEvent(runIdRef.current, "results_emailed", {});
  };

  // Updating the gift itself carries the new listing into the buy button, share
  // link, email and group list.
  const handleListingChange = (id: string, changes: Partial<GiftResult>) => {
    setGifts((prev) => prev.map((g) => (g.id === id ? { ...g, ...changes } : g)));
    posthog?.capture("experience_city_changed");
  };

  const handleBuyClick = (gift: GiftResult) => {
    posthog?.capture("buy_clicked", {
      gift: gift.name,
      store: gift.store,
      // Amazon's price may not be kept past a day, so analytics gets the finder's own estimate.
      price: gift.listing && gift.listing.store !== "amazon" ? gift.listing.priceLabel : gift.price,
      ...(gift.listing && (gift.listing.store === "amazon" ? { amazon_product: true, asin: gift.listing.asin } : { etsy_listing: true })),
      ...(gift.activity && gift.store === "viator" && { activity: gift.activity }),
      ...form,
    });
    runEvent(gift.runId ?? runIdRef.current, "buy_clicked", { gift: gift.name, store: gift.store });
    window.open(gift.listing?.url ?? buildBuyUrl(gift, form.budget), "_blank", "noopener,noreferrer");
  };

  if (loadingLovedOne) {
    return (
      <div className="min-h-screen bg-amber-50 flex flex-col items-center justify-center gap-4">
        <DoodleIcon name="gift" className="w-12 h-12 text-amber-600 animate-bounce" />
        <p className="font-heading text-2xl text-stone-800">Pulling up their profile…</p>
      </div>
    );
  }

  if (step === "loading") {
    return (
      <div className="min-h-screen bg-amber-50 flex flex-col items-center justify-center gap-4">
        <DoodleIcon name="gift" className="w-12 h-12 text-amber-600 animate-bounce" />
        <p className="font-heading text-2xl text-stone-800">Finding your perfect gifts…</p>
        <p className="text-stone-400 text-sm">Thinking through thousands of ideas for you…</p>
      </div>
    );
  }

  const handlePickRating = (gift: GiftResult, value: "up" | "down") => {
    const next = pickRatings[gift.id] === value ? undefined : value;
    setPickRatings((prev) => {
      const copy = { ...prev };
      if (next) copy[gift.id] = next;
      else delete copy[gift.id];
      return copy;
    });
    const rating = next ?? "cleared";
    posthog?.capture("pick_rated", { gift: gift.name, rating });
    runEvent(gift.runId ?? runIdRef.current, "pick_rated", { gift: gift.name, rating });
  };

  // Amazon's license (IP License 2(i), 2(k)) needs two notices wherever its titles and
  // prices show. No time stamp: prices are refreshed at least hourly (1-hour cache).
  const hasAmazon = gifts.some((g) => g.listing?.store === "amazon");

  if (step === "results") {
    return (
      <div className="min-h-screen bg-amber-50">
        <div className="max-w-2xl mx-auto px-4 py-10">
          <div className="flex items-center justify-between mb-8">
            <button
              onClick={back}
              className="flex items-center gap-1 text-stone-400 hover:text-stone-700 text-sm transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Start over
            </button>
            <div className="flex items-center gap-4">
              <button
                onClick={handleShare}
                className="flex items-center gap-1.5 text-sm font-medium text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Share2 className="w-3.5 h-3.5" />}
                {copied ? "Copied!" : "Share"}
              </button>
              <button
                onClick={() => fetchRecommendations(true, undefined, "top")}
                className="flex items-center gap-1.5 text-sm font-medium text-amber-600 hover:text-amber-700 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Try different gifts
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 mb-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span className="text-amber-600 text-xs font-semibold uppercase tracking-widest">Your picks</span>
          </div>
          <h1 className="font-heading text-3xl text-stone-900 mb-8">3 gifts they&apos;ll love</h1>
          {apiError && (
            <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>We couldn&apos;t get new picks. {apiError} Your last ones are still here.</span>
            </div>
          )}
          {notice && (
            <p role="status" className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-stone-700">
              {notice}
            </p>
          )}
          {askForDetail && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (detail.trim()) void fetchRecommendations(true, detail.trim());
              }}
              className={cn("mb-4 rounded-2xl border border-amber-200 bg-white px-5 py-4", NO_CAPTURE)}
            >
              <label htmlFor="results-detail" className="font-heading text-base text-stone-900">
                Not quite right? Tell us one thing about them.
              </label>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Input
                  id="results-detail"
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  maxLength={200}
                  autoComplete="off"
                  placeholder="For example, they just took up birdwatching"
                  className="border-stone-200 text-base focus:border-amber-400"
                />
                <Button type="submit" disabled={!detail.trim()} className="shrink-0 cursor-pointer bg-amber-600 text-white hover:bg-amber-700">
                  Try again with this
                </Button>
              </div>
            </form>
          )}

          <div className="flex flex-col gap-4">
            {gifts.map((gift, idx) => (
              <Card
                key={idx}
                className={cn(
                  "bg-white shadow-sm",
                  gift.type === "experience" ? "border-2 border-indigo-200" : "border-0"
                )}
              >
                <CardContent className="p-6">
                  <div className="flex items-start gap-4">
                    <GiftArt imageUrl={gift.listing?.imageUrl ?? gift.imageUrl} photoType={gift.photoType} experience={gift.type === "experience"} size="lg" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          {gift.type === "experience" && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100 mb-1.5">
                              <Ticket className="w-3 h-3" /> Experience
                            </span>
                          )}
                          <h2 className="font-heading text-lg text-stone-900 leading-tight">{gift.name}</h2>
                          <p className={cn("font-semibold text-sm mt-0.5", gift.type === "experience" ? "text-indigo-600" : "text-amber-600")}>{gift.listing?.priceLabel ?? gift.price}</p>
                          {gift.listing && (
                            <p className="text-xs text-stone-500 mt-1 line-clamp-2 break-words">
                              {gift.listing.store === "amazon" ? "On Amazon" : "On Etsy"}: {gift.listing.title}
                            </p>
                          )}
                          {gift.type === "experience" && gift.rating && (
                            <p className="text-xs text-stone-500 mt-1">
                              {gift.searchCity} · {gift.rating.toFixed(1)} out of 5 from {gift.reviews?.toLocaleString("en-US")} Viator reviews
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() => handleHeartClick(gift)}
                          className="shrink-0 p-1.5 rounded-full hover:bg-rose-50 transition-colors cursor-pointer"
                          aria-label={!isSignedIn && savedIds.has(gift.id) ? "Remove from wishlist" : "Save to wishlist"}
                        >
                          <Heart className={cn("w-5 h-5 transition-colors", !isSignedIn && savedIds.has(gift.id) ? "fill-rose-500 text-rose-500" : "text-stone-300")} />
                        </button>
                      </div>
                      <p className={cn(NO_CAPTURE, "text-stone-500 text-sm mt-3 leading-relaxed")}>{gift.rationale}</p>
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {gift.tags.map((tag) => (
                          <span key={tag} className="text-xs bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full border border-amber-100">{tag}</span>
                        ))}
                      </div>
                      {gift.store === "viator" && gift.activity && gift.runId && (
                        <CityCheck gift={gift} onFound={(changes) => handleListingChange(gift.id, changes)} />
                      )}
                      <div className="mt-4 flex gap-2">
                        <Button
                          className={cn(
                            "flex-1 text-white font-semibold h-9 text-sm",
                            gift.type === "experience" ? "bg-indigo-500 hover:bg-indigo-600" : "bg-amber-500 hover:bg-amber-600"
                          )}
                          onClick={() => handleBuyClick(gift)}
                        >
                          <ExternalLink className="w-3.5 h-3.5 mr-1" />
                          {gift.type === "experience" ? "Book now" : gift.listing ? (gift.listing.store === "amazon" ? "See it on Amazon" : "See it on Etsy") : "Buy now"}
                        </Button>
                        <button
                          type="button"
                          aria-label="This pick fits"
                          aria-pressed={pickRatings[gift.id] === "up"}
                          onClick={() => handlePickRating(gift, "up")}
                          className={cn(
                            "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors",
                            pickRatings[gift.id] === "up" ? "border-green-300 bg-green-50 text-green-700" : "border-stone-200 text-stone-400 hover:border-stone-300 hover:text-stone-600"
                          )}
                        >
                          <ThumbsUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="This pick misses"
                          aria-pressed={pickRatings[gift.id] === "down"}
                          onClick={() => handlePickRating(gift, "down")}
                          className={cn(
                            "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors",
                            pickRatings[gift.id] === "down" ? "border-red-300 bg-red-50 text-red-700" : "border-stone-200 text-stone-400 hover:border-stone-300 hover:text-stone-600"
                          )}
                        >
                          <ThumbsDown className="h-4 w-4" />
                        </button>
                      </div>
                      {gift.listing && gift.listing.store !== "amazon" && (
                        <a
                          href={buildBuyUrl(gift, form.budget)}
                          target="_blank"
                          rel="noopener noreferrer sponsored"
                          onClick={() => posthog?.capture("etsy_search_clicked", { gift: gift.name })}
                          className="mt-2 inline-block text-xs text-stone-500 underline underline-offset-2 hover:text-stone-700"
                        >
                          See more like this on Etsy
                        </a>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <AffiliateDisclosure className="mt-4" />
          {hasAmazon && (
            <div className="mt-2 text-xs text-stone-400">
              <p>
                Certain content that appears on this site comes from Amazon. This content is provided &quot;as is&quot; and is
                subject to change or removal at any time.
              </p>
              <details className="mt-1">
                <summary className="cursor-pointer underline underline-offset-2">Amazon price details</summary>
                <p className="mt-1">
                  Product prices and availability are accurate as of the date/time indicated and are subject to change. Any
                  price and availability information displayed on Amazon.com at the time of purchase will apply to the
                  purchase of this product.
                </p>
              </details>
            </div>
          )}

          {/* The one at the top is out of sight by the time the last gift has been read. */}
          <Button
            variant="outline"
            onClick={() => fetchRecommendations(true, undefined, "bottom")}
            className="mt-5 h-11 w-full cursor-pointer border-amber-300 bg-white text-amber-700 hover:bg-amber-50 hover:text-amber-800"
          >
            <RefreshCw className="w-4 h-4" /> Try different gifts
          </Button>

          {gifts.find((g) => g.runId)?.runId && (
            <ResultsRating key={gifts.find((g) => g.runId)?.runId} runId={gifts.find((g) => g.runId)!.runId!} attempt={attempt} />
          )}

          {isSignedIn ? (
            <Card className="bg-white border-0 shadow-sm mt-6">
              <CardContent className="p-5">
                {emailStatus === "sent" ? (
                  <div className="flex items-center gap-2 text-sm text-green-700">
                    <Check className="w-4 h-4" />
                    Sent! Check your inbox for these picks.
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 mb-2">
                      <Mail className="w-4 h-4 text-amber-500" />
                      <span className="text-sm font-semibold text-stone-700">Send these to your inbox</span>
                    </div>
                    <div className="flex gap-2">
                      <Input
                        type="email"
                        placeholder="you@example.com"
                        value={emailValue}
                        onChange={(e) => setEmailValue(e.target.value)}
                        className="border-stone-200 focus:border-amber-400"
                      />
                      <Button
                        onClick={handleSendEmail}
                        disabled={!emailValue || emailStatus === "sending"}
                        className="bg-amber-500 hover:bg-amber-600 text-white font-semibold shrink-0"
                      >
                        {emailStatus === "sending" ? "Sending…" : "Send"}
                      </Button>
                    </div>
                    {emailStatus === "error" && (
                      <p className="text-xs text-red-600 mt-2">{emailError}</p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          ) : (
            <ReminderCard
              relationship={form.relationship}
              runId={gifts.find((g) => g.runId)?.runId}
              onSent={handleReminderSent}
              onError={(msg) => posthog?.capture("results_email_error", { error: msg })}
            />
          )}

          {isSignedIn && (
            <Card className="bg-white border-0 shadow-sm mt-6">
              <CardContent className="p-5">
                <div className="flex items-center gap-2 mb-2">
                  <Users className="w-4 h-4 text-amber-500" />
                  <span className="text-sm font-semibold text-stone-700">Sharing the cost with family?</span>
                </div>
                <p className="text-stone-500 text-sm leading-relaxed mb-3">
                  Turn these into a group list. Everyone claims a gift with their name, so
                  nobody doubles up.
                </p>
                <div className="flex gap-2">
                  <Input
                    placeholder="Who's the list for? (e.g. Mom)"
                    value={groupListName}
                    onChange={(e) => setGroupListName(e.target.value)}
                    className="border-stone-200 focus:border-amber-400"
                  />
                  <Button
                    onClick={handleCreateGroupList}
                    disabled={!groupListName.trim() || groupListStatus === "creating"}
                    className="bg-amber-500 hover:bg-amber-600 text-white font-semibold shrink-0"
                  >
                    {groupListStatus === "creating" ? "Creating…" : "Make a list"}
                  </Button>
                </div>
                {groupListStatus === "error" && (
                  <p className="text-xs text-red-600 mt-2">{groupListError}</p>
                )}
              </CardContent>
            </Card>
          )}

          {savedGifts.length > 0 && (
            <div className="mt-10">
              <div className="flex items-center gap-2 mb-4">
                <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
                <span className="text-stone-700 text-sm font-semibold">Saved gifts ({savedGifts.length})</span>
              </div>
              <div className="flex flex-col gap-3">
                {savedGifts.map((gift, idx) => (
                  <Card key={idx} className="bg-white border-0 shadow-sm">
                    <CardContent className="p-4">
                      <div className="flex items-center gap-3">
                        <GiftArt imageUrl={gift.imageUrl} photoType={gift.photoType} experience={gift.type === "experience"} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="font-heading text-sm text-stone-900 truncate">{gift.name}</p>
                          <p className="text-amber-600 text-xs font-semibold">{gift.price}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => removeSavedLocally(gift)}
                            className="p-1.5 rounded-full hover:bg-rose-50 transition-colors cursor-pointer"
                            aria-label="Remove from saved"
                          >
                            <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
                          </button>
                          <Button
                            size="sm"
                            className="bg-amber-500 hover:bg-amber-600 text-white text-xs h-8 px-3"
                            onClick={() => handleBuyClick(gift)}
                          >
                            Buy
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
        <AssignGiftDialog
          gift={assigningGift}
          open={assigningGift !== null}
          onOpenChange={(open) => {
            if (!open) setAssigningGift(null);
          }}
          onAssigned={() => posthog?.capture("gift_saved", { gift: assigningGift?.name, store: assigningGift?.store })}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-amber-50 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl">
        <div className="flex items-center gap-2 mb-8 justify-center">
          <Gift className="w-5 h-5 text-amber-500" />
          <span className="font-heading text-xl font-bold text-stone-900 tracking-tight">The Gift Whisperer</span>
        </div>

        <Card className="bg-white border-0 shadow-sm">
          <CardContent className="p-8">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs text-stone-400 uppercase tracking-wider">Step {step} of 4</span>
              <span className="text-xs text-stone-400">{Math.round(progress)}%</span>
            </div>
            <div className="relative h-1.5 w-full rounded-full bg-amber-100 mb-8">
              <div className="h-full rounded-full bg-amber-500 transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>

            {lovedOne && (
              <div className={cn(NO_CAPTURE, "flex items-start gap-2 mb-6 rounded-lg bg-amber-50 border border-amber-100 px-3 py-2.5 text-sm text-amber-800")}>
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Shopping for <span className="font-semibold">{lovedOne.name}</span>. We&apos;ve filled in
                  what their profile tells us, so you can skip ahead.
                </span>
              </div>
            )}

            {apiError && (
              <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-4 py-3 mb-6">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  {apiError}
                  {gifts.length > 0 && (
                    <>
                      {" "}
                      <button type="button" onClick={showLastPicks} className="font-semibold underline underline-offset-2 cursor-pointer">
                        See your last picks
                      </button>
                    </>
                  )}
                </span>
              </div>
            )}

            {step === 1 && (
              <div>
                <h1 className="font-heading text-2xl text-stone-900 mb-1">Who are you buying for?</h1>
                <p className="text-stone-400 text-sm mb-6">Select their relationship and age range</p>
                {savedProfiles.length > 0 && !lovedOne && (
                  <div className={cn(NO_CAPTURE, "mb-6")}>
                    <p className="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2">
                      Shopping for someone you&apos;ve saved?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {savedProfiles.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => pickLovedOne(p.id)}
                          className="px-4 py-2 rounded-full text-sm font-medium border border-stone-200 bg-white text-stone-700 hover:border-amber-300 hover:bg-amber-50 transition-all cursor-pointer"
                        >
                          <span className="mr-1">{pickRelationshipEmoji(p.relationship)}</span>
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <p className="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2">Relationship</p>
                <div className="flex flex-wrap gap-2 mb-6">
                  {RELATIONSHIPS.map((r) => {
                    const selected = relationshipButton(form.relationship) === r;
                    return (
                      <button key={r} onClick={() => !selected && setForm((f) => ({ ...f, relationship: r }))} className={pillClass(selected)}>{r}</button>
                    );
                  })}
                </div>
                <p className="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2">Age range</p>
                <div className="flex flex-wrap gap-2">
                  {AGE_RANGES.map((a) => (
                    <button key={a} onClick={() => setForm((f) => ({ ...f, ageRange: a }))} className={pillClass(form.ageRange === a)}>{a}</button>
                  ))}
                </div>
                <div className="mt-10 border-t border-stone-100 pt-4">
                  <h2 className="font-heading text-sm text-stone-700 mb-1">About this gift finder</h2>
                  <p className="text-sm leading-relaxed text-stone-500">
                    This is a free gift finder. Pick who the gift is for and their age range, then
                    tell us the occasion, what they&apos;re into and your budget. You get three gift
                    ideas matched to that person. You don&apos;t need an account, and you can ask for
                    more ideas if the first three miss.
                  </p>
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <h1 className="font-heading text-2xl text-stone-900 mb-1">What&apos;s the occasion?</h1>
                <p className="text-stone-400 text-sm mb-6">Pick the one that fits best</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {OCCASIONS.map((o) => (
                    <button
                      key={o.label}
                      onClick={() => setForm((f) => ({ ...f, occasion: o.label }))}
                      className={cn(
                        "flex flex-col items-center gap-2 p-4 rounded-xl border text-sm font-medium transition-all cursor-pointer",
                        form.occasion === o.label
                          ? "bg-amber-50 border-amber-500 text-amber-700"
                          : "bg-white border-stone-200 text-stone-700 hover:border-amber-200 hover:bg-amber-50/50"
                      )}
                    >
                      <DoodleIcon
                        name={o.icon}
                        className={cn("w-7 h-7", form.occasion === o.label ? "text-amber-700" : "text-amber-600")}
                      />
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <h1 className="font-heading text-2xl text-stone-900 mb-1">What are they into?</h1>
                <p className="text-stone-400 text-sm mb-6">Select all that apply</p>
                <div className="flex flex-wrap gap-2 mb-5">
                  {INTERESTS.map((i) => (
                    <button key={i} onClick={() => toggleInterest(i)} className={pillClass(form.interests.includes(i))}>{i}</button>
                  ))}
                </div>
                <Input
                  placeholder="Anything else we should know? (optional)"
                  value={form.freetext}
                  onChange={(e) => setForm((f) => ({ ...f, freetext: e.target.value }))}
                  className="border-stone-200 focus:border-amber-400 mb-6"
                />
                <p className="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2">Do they prefer experiences or physical gifts?</p>
                <div className="flex flex-wrap gap-2">
                  {GIFT_PREFERENCES.map((p) => (
                    <button key={p.value} onClick={() => setForm((f) => ({ ...f, giftPreference: p.value }))} className={pillClass(form.giftPreference === p.value)}>{p.label}</button>
                  ))}
                </div>
                {form.giftPreference !== "gifts" && (
                  <label className="mt-5 block">
                    <span className="text-xs font-semibold text-stone-400 uppercase tracking-wider">Where do they live?</span>
                    <Input
                      type="text"
                      placeholder={form.giftPreference === "experiences" ? "Their city, so we can find experiences near them" : "Their city, for local experiences (optional)"}
                      maxLength={60}
                      autoComplete="off"
                      value={recipientCity}
                      onChange={(e) => setRecipientCity(e.target.value)}
                      className="mt-2 border-stone-200 focus:border-amber-400"
                    />
                    <span className={cn("mt-1.5 block text-xs", cityMissing ? "text-amber-700" : "text-stone-400")}>
                      {cityMissing
                        ? "Add a city to continue. We only suggest experiences you can book near them."
                        : "We only suggest experiences you can book near them."}
                    </span>
                  </label>
                )}
              </div>
            )}

            {step === 4 && (
              <div>
                <h1 className="font-heading text-2xl text-stone-900 mb-1">What&apos;s your budget?</h1>
                <p className="text-stone-400 text-sm mb-6">We&apos;ll find the best options within your range</p>
                <div className="flex flex-col gap-2">
                  {BUDGETS.map((b) => (
                    <button
                      key={b.value}
                      onClick={() => setForm((f) => ({ ...f, budget: b.value }))}
                      className={cn(
                        "w-full text-left px-5 py-3.5 rounded-xl border text-sm font-medium transition-all cursor-pointer",
                        form.budget === b.value
                          ? "bg-amber-50 border-amber-500 text-amber-700"
                          : "bg-white border-stone-200 text-stone-700 hover:border-amber-200 hover:bg-amber-50/30"
                      )}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between mt-8">
              {typeof step === "number" && step > 1 ? (
                <button onClick={back} className="flex items-center gap-1 text-stone-400 hover:text-stone-700 text-sm transition-colors cursor-pointer">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
              ) : (
                <div />
              )}
              <Button onClick={next} disabled={!canProceed} className="bg-amber-500 hover:bg-amber-600 text-white font-semibold h-9 px-5">
                {step === 4 ? "Find my perfect gifts" : "Next →"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
