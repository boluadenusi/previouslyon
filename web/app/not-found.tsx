import Link from "next/link";
import { Flaps } from "@/components/Scoreboard";

export default function NotFound() {
  return (
    <div className="space-y-6 pbs-16">
      <Flaps groups={["404"]} label="404" />
      <h1 className="font-display text-4xl uppercase">no record of that page</h1>
      <p className="max-w-prose text-muted">The link may be old, or the page never existed. The questions are all still there.</p>
      <Link href="/" className="press inline-block rounded-sm bg-accent px-3 py-2 font-display text-base font-semibold tracking-wide text-on-accent uppercase">
        ask a question
      </Link>
    </div>
  );
}
