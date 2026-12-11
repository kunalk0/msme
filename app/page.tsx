import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default function Page() {
  if (process.env.MSME_SAVED_PASSWORD?.length && process.env.MSME_SAVED_PASSWORD.length >= 20 &&
      process.env.MSME_SAVED_GITHUB_TOKEN?.trim()) redirect("/saved-data");

  return <section className="panel">
    <div className="panel-heading"><div><h1>Saved data</h1><p>The private snapshot is awaiting owner setup.</p></div>
      <Button asChild><Link href="/live">Open Live API</Link></Button>
    </div>
  </section>;
}
