import { activityText, normalizeField } from "./record-fields";
import { businessFields } from "./schema";

export const localFields = ["state", "district", "city", "activity"] as const;
export type LocalField = typeof localFields[number];
export type LocalRow = { cells: string[]; values: Record<LocalField, string[]> };
export type LocalDataset = { name: string; headers: string[]; rows: LocalRow[]; fields: LocalField[] };

const maxRows = 100_000;
const maxColumns = 160;
const maxSize = 20 * 1024 * 1024;

function asText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return typeof value === "object" ? JSON.stringify(value) : String(value).trim();
}

function jsonRows(payload: unknown): unknown[][] {
  const records = Array.isArray(payload) ? payload : (payload as { records?: unknown })?.records;
  if (!Array.isArray(records) || records.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
    throw new Error("Use a JSON array of records or an object with a records array.");
  }
  if (records.length > maxRows) throw new Error("Split the file into files of 100,000 rows or fewer.");
  const headers = [...new Set(records.flatMap(Object.keys))];
  if (headers.length > maxColumns) throw new Error("Use a file with at most 160 columns.");
  return [headers, ...records.map((row) => headers.map((header) => Object.hasOwn(row, header) ? row[header] : undefined))];
}

export function toLocalDataset(name: string, table: unknown[][]): LocalDataset {
  const headerIndex = table.findIndex((row) => row.some((value) => asText(value)));
  if (headerIndex < 0) throw new Error("The file is empty.");
  const header = table[headerIndex];
  const body = table.slice(headerIndex + 1);
  if (body.length > maxRows) throw new Error("Split the file into files of 100,000 rows or fewer.");
  const width = body.reduce((max, row) => Math.max(max, row.length), header.length);
  if (width > maxColumns) throw new Error("Use a file with at most 160 columns.");
  const headers = Array.from({ length: width }, (_, index) => asText(header[index]).replace(/^\uFEFF/, "") || `Column ${index + 1}`);
  const columns = localFields.map((field) => {
    const aliases: readonly string[] = businessFields[field].aliases;
    return headers.findIndex((label) => aliases.includes(normalizeField(label)));
  });
  const rows = body.filter((row) => row.some((value) => asText(value))).map((row) => {
    const cells = headers.map((_, index) => asText(row[index]));
    const values = Object.fromEntries(localFields.map((field, index) => {
      const column = columns[index];
      const text = field === "activity" ? activityText(row[column]) : cells[column];
      const values = text ? (field === "activity" ? text.split("\n") : [text]) : [];
      return [field, [...new Set(values.map((value) => value.trim()).filter(Boolean))]];
    })) as LocalRow["values"];
    if (columns[3] >= 0) cells[columns[3]] = values.activity.join("\n");
    return { cells, values };
  });
  if (!rows.length) throw new Error("Add at least one data row below the header.");
  return { name, headers, rows, fields: localFields.filter((_, index) => columns[index] >= 0) };
}

export async function readLocalFile(file: File): Promise<LocalDataset> {
  if (file.size > maxSize) throw new Error("Choose a file up to 20 MB, or split it into smaller files.");
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  let table: unknown[][];
  switch (extension) {
    case "csv":
    case "tsv": {
      const { default: Papa } = await import("papaparse");
      const parsed = Papa.parse<string[]>(await file.text(), { skipEmptyLines: "greedy", delimiter: extension === "tsv" ? "\t" : "" });
      if (parsed.errors.some((error) => error.code !== "UndetectableDelimiter")) throw new Error("The delimited file could not be read. Check the quoting and delimiter.");
      table = parsed.data;
      break;
    }
    case "xlsx": {
      const { readSheet } = await import("read-excel-file/browser");
      table = await readSheet(file);
      break;
    }
    case "json":
      table = jsonRows(JSON.parse(await file.text()));
      break;
    default:
      throw new Error("Choose a CSV, TSV, Excel (.xlsx), or JSON file.");
  }
  return toLocalDataset(file.name, table);
}
