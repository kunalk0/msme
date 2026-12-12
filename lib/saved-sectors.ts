export const savedSectors = {
  manufacturing: "Manufacturing",
  services: "Services",
  trading: "Trading",
} as const;

export type SavedSector = keyof typeof savedSectors;

export function isSavedSector(value: string): value is SavedSector {
  return Object.hasOwn(savedSectors, value);
}
