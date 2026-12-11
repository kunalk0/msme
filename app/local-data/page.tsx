import type { Metadata } from "next";
import { LocalDashboard } from "@/components/local-dashboard";

export const metadata: Metadata = { title: "Local data" };

export default function Page() {
  return <LocalDashboard />;
}
