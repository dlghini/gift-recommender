import WizardClient from "./wizard-client";
import { routeMeta } from "@/lib/site";
import { JsonLd } from "@/components/json-ld";
import { finderSchema } from "@/lib/schema";

// Thin server wrapper: the wizard itself is a client component, but the route
// still needs its own metadata (title, description, self-referencing canonical +
// matching og:url). The canonical also collapses the `?share=` / `?lovedOneId=`
// variants of this URL onto the clean /wizard path for indexing.
export const metadata = routeMeta(
  "/wizard",
  "Free Gift Finder: Gift Ideas in 4 Questions",
  "A free gift finder. Say who it's for, the occasion, what they're into and your budget, and get a short list of gift ideas matched to them. No sign-up."
);

export default function Page() {
  return (
    <>
      <JsonLd data={finderSchema} />
      <WizardClient />
    </>
  );
}
