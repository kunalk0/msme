export function normalizeField(id: string) {
  return id.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

export function activityText(value: unknown): string {
  let entries = value;
  if (typeof value === "string") {
    if (!value.trimStart().startsWith("[")) return value;
    try {
      entries = JSON.parse(value);
    } catch {
      return value;
    }
  }
  if (!Array.isArray(entries)) return "";
  const descriptions = entries.flatMap((entry) => {
    const description = typeof entry === "string" ? entry : (entry as { Description?: unknown } | null)?.Description;
    return typeof description === "string" && description.trim() ? [description.trim()] : [];
  });
  return [...new Set(descriptions)].join("\n");
}
