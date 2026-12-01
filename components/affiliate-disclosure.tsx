import Link from "next/link";

/**
 * The one-line affiliate disclosure, shown under any block of affiliate links
 * (homepage examples, finder results, guide pages, shared lists). Amazon's
 * required phrasing is in the first half; the full version is at /disclosure.
 */
export function AffiliateDisclosure({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  return (
    <p className={`text-xs text-stone-400 leading-relaxed ${className}`}>
      As an Amazon Associate we earn from qualifying purchases, and some other links pay us too.{" "}
      <Link href="/disclosure" className="underline hover:text-stone-600">
        More
      </Link>
      .{children}
    </p>
  );
}
