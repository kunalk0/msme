import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard";

const sections = {
  explore: "Explore MSMEs",
  industries: "Industries",
  states: "States",
  settings: "Settings",
} as const;

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return { title: sections[section as keyof typeof sections] ?? "Page not found" };
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!Object.hasOwn(sections, section)) notFound();
  return <Dashboard section={section as keyof typeof sections} />;
}
