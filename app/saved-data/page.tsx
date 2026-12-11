import type { Metadata } from "next";
import { SavedDashboard } from "@/components/saved-dashboard";

export const metadata: Metadata = { title: "Saved data", robots: { index: false, follow: false } };

export default function Page() {
  return <SavedDashboard />;
}
