"use client";

import { useState } from "react";
import {
  Armchair, Backpack, BookOpen, Camera, ChefHat, CupSoda, Dumbbell, Flower2, Gamepad2, Gift, Headphones,
  NotebookPen, Palette, Plane, Shirt, Smartphone, Sparkles, Tent, Ticket, ToyBrick, Watch, type LucideIcon,
} from "lucide-react";
import { PHOTO_TYPES, isPhotoType, usableImage, type ArtKind } from "@/lib/gift-photos";
import { cn } from "@/lib/utils";

const ART: Record<ArtKind, { icon: LucideIcon; tone: string }> = {
  audio: { icon: Headphones, tone: "bg-violet-50 text-violet-700" },
  reading: { icon: BookOpen, tone: "bg-sky-50 text-sky-700" },
  writing: { icon: NotebookPen, tone: "bg-stone-100 text-stone-700" },
  wearable: { icon: Watch, tone: "bg-slate-100 text-slate-700" },
  bags: { icon: Backpack, tone: "bg-orange-50 text-orange-800" },
  home: { icon: Armchair, tone: "bg-rose-50 text-rose-700" },
  art: { icon: Palette, tone: "bg-fuchsia-50 text-fuchsia-700" },
  kitchen: { icon: ChefHat, tone: "bg-amber-50 text-amber-800" },
  drink: { icon: CupSoda, tone: "bg-teal-50 text-teal-700" },
  games: { icon: Gamepad2, tone: "bg-indigo-50 text-indigo-700" },
  style: { icon: Shirt, tone: "bg-pink-50 text-pink-700" },
  tech: { icon: Smartphone, tone: "bg-blue-50 text-blue-700" },
  photo: { icon: Camera, tone: "bg-zinc-100 text-zinc-700" },
  garden: { icon: Flower2, tone: "bg-green-50 text-green-700" },
  fitness: { icon: Dumbbell, tone: "bg-red-50 text-red-700" },
  outdoors: { icon: Tent, tone: "bg-emerald-50 text-emerald-700" },
  kids: { icon: ToyBrick, tone: "bg-yellow-50 text-yellow-800" },
  travel: { icon: Plane, tone: "bg-cyan-50 text-cyan-700" },
  care: { icon: Sparkles, tone: "bg-purple-50 text-purple-700" },
  gift: { icon: Gift, tone: "bg-amber-50 text-amber-700" },
};

/** An approved or listing photo when there is one, otherwise a category graphic. */
export function GiftArt({
  imageUrl,
  photoType,
  experience,
  size = "lg",
}: {
  imageUrl?: string | null;
  photoType?: string | null;
  experience?: boolean;
  size?: "lg" | "sm";
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = usableImage(imageUrl);
  const box = cn(size === "lg" ? "w-14 h-14" : "w-10 h-10", "shrink-0 rounded-lg");

  if (src && src !== failedSrc) {
    // The name sits right beside it, and the photo shows a kind of item, so no alt text.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={cn(box, "object-cover bg-stone-100")} onError={() => setFailedSrc(src)} />;
  }

  const { icon: Icon, tone } = experience
    ? { icon: Ticket, tone: "bg-indigo-50 text-indigo-600" }
    : ART[isPhotoType(photoType) ? PHOTO_TYPES[photoType].art : "gift"];

  return (
    <div className={cn(box, tone, "flex items-center justify-center")} aria-hidden="true">
      <Icon className={size === "lg" ? "w-7 h-7" : "w-5 h-5"} />
    </div>
  );
}
