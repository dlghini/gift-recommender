"use client";

import { useState } from "react";
import { Bell, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

type DateFields = { month: string; day: string };
const EMPTY: DateFields = { month: "", day: "" };

const selectClass =
  "h-9 rounded-md border border-stone-200 bg-white px-2 text-sm text-stone-700 outline-none focus:border-amber-400";

function DatePicker({ label, value, onChange }: { label: string; value: DateFields; onChange: (v: DateFields) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-semibold text-stone-700">
        {label} <span className="font-normal text-stone-400">(optional)</span>
      </legend>
      <div className="flex gap-2">
        <select
          aria-label={`${label} month`}
          value={value.month}
          onChange={(e) => onChange({ ...value, month: e.target.value })}
          className={cn(selectClass, "flex-1")}
        >
          <option value="">Month</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={i + 1}>{name}</option>
          ))}
        </select>
        <select
          aria-label={`${label} day`}
          value={value.day}
          onChange={(e) => onChange({ ...value, day: e.target.value })}
          className={cn(selectClass, "w-24")}
        >
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i} value={i + 1}>{i + 1}</option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

export interface ReminderSent {
  hasBirthday: boolean;
  hasAnniversary: boolean;
}

// The results-page offer for shoppers without an account: today's picks by
// email, plus date reminders that start once they confirm from that email.
export function ReminderCard({
  relationship,
  runId,
  onSent,
  onError,
}: {
  relationship: string;
  runId: string | undefined;
  onSent: (sent: ReminderSent) => void;
  onError: (message: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [birthday, setBirthday] = useState<DateFields>(EMPTY);
  const [anniversary, setAnniversary] = useState<DateFields>(EMPTY);
  const [parent, setParent] = useState<"Mother" | "Father" | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const isPartner = relationship === "Partner";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || status === "sending") return;
    const dates = isPartner ? [birthday, anniversary] : [birthday];
    if (dates.some((d) => Boolean(d.month) !== Boolean(d.day))) {
      setError("Pick both a month and a day, or leave the date blank.");
      return;
    }
    const toDate = (d: DateFields) => (d.month ? { month: Number(d.month), day: Number(d.day) } : null);
    const reminder = {
      birthday: toDate(birthday),
      anniversary: isPartner ? toDate(anniversary) : null,
      parent,
    };
    setStatus("sending");
    setError(null);
    try {
      const res = await fetch("/api/send-results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, runId, reminder }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Something went wrong. Please try again.");
      setStatus("sent");
      onSent({ hasBirthday: Boolean(reminder.birthday), hasAnniversary: Boolean(reminder.anniversary) });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong. Please try again.";
      setStatus("idle");
      setError(message);
      onError(message);
    }
  };

  return (
    <Card className="bg-white border-0 shadow-sm mt-6">
      <CardContent className="p-5">
        {status === "sent" ? (
          <div role="status" className="flex items-start gap-2 text-sm text-green-700">
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Check your email to turn reminders on. Today&apos;s picks are in the same message.</span>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-stone-700">
                <Bell className="w-4 h-4 shrink-0 text-amber-500" />
                Want a reminder before the next gift date?
              </h2>
              <p className="mt-2 text-stone-500 text-sm leading-relaxed">
                We&apos;ll email you two weeks ahead of the dates when you might want to get them
                something, like birthdays, anniversaries and holidays, with a link to fresh ideas.
              </p>
            </div>
            <Input
              type="email"
              required
              aria-label="Your email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="border-stone-200 focus:border-amber-400"
            />
            {relationship === "Parent" && (
              <div role="group" aria-label="Mom or dad" className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-stone-700">
                  For Mom or Dad? <span className="font-normal text-stone-400">(optional)</span>
                </span>
                {([["Mother", "Mom"], ["Father", "Dad"]] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={parent === value}
                    onClick={() => setParent(parent === value ? null : value)}
                    className={cn(
                      "px-3 py-1 rounded-full text-sm border transition-colors cursor-pointer",
                      parent === value
                        ? "bg-amber-500 text-white border-amber-500"
                        : "bg-white text-stone-700 border-stone-200 hover:border-amber-300"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <DatePicker label="Birthday" value={birthday} onChange={setBirthday} />
            {isPartner && <DatePicker label="Anniversary" value={anniversary} onChange={setAnniversary} />}
            <Button
              type="submit"
              disabled={!email || status === "sending"}
              className="bg-amber-500 hover:bg-amber-600 text-white font-semibold"
            >
              {status === "sending" ? "Sending…" : "Remind me"}
            </Button>
            {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
            <p className="text-xs text-stone-400">
              We&apos;ll send today&apos;s picks too. Confirm in that email to turn reminders on.{" "}
              <a href="/privacy" className="underline underline-offset-2 hover:text-stone-600">Privacy</a>
            </p>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
