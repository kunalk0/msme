"use client";

import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileUp, Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { downloadCsv } from "@/lib/csv";
import { localFields, readLocalFile, type LocalDataset, type LocalField, type LocalRow } from "@/lib/local-data";
import { businessFields } from "@/lib/schema";
import { Button } from "./ui/button";

type Filters = Partial<Record<LocalField, string>>;
const emptyRows: LocalRow[] = [];
const locations: LocalField[] = ["state", "district", "city"];
const number = new Intl.NumberFormat("en-IN");
const pageSize = 25;

function matches(row: LocalRow, field: LocalField, value: string | undefined) {
  return !value || row.values[field].includes(value);
}

export function LocalDashboard() {
  const [dataset, setDataset] = useState<LocalDataset>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const [page, setPage] = useState(0);
  const term = useDeferredValue(search.trim().toLocaleLowerCase("en-IN"));
  const rows = dataset?.rows ?? emptyRows;
  const matchingRows = useMemo(() => rows.filter((row) =>
    localFields.every((field) => matches(row, field, filters[field])) &&
    (!term || row.cells.some((value) => value.toLocaleLowerCase("en-IN").includes(term)))
  ), [rows, filters, term]);
  const options = useMemo(() => Object.fromEntries(localFields.map((field) => {
    const parents = field === "activity" ? locations : locations.slice(0, locations.indexOf(field));
    const values = new Set<string>();
    for (const row of rows) {
      if (parents.every((parent) => matches(row, parent, filters[parent]))) {
        for (const value of row.values[field]) values.add(value);
      }
    }
    return [field, [...values].sort((a, b) => a.localeCompare(b, "en-IN"))];
  })) as Record<LocalField, string[]>, [rows, filters]);
  const activityCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of matchingRows) {
      for (const value of row.values.activity) {
        if (!filters.activity || filters.activity === value) counts.set(value, (counts.get(value) ?? 0) + 1);
      }
    }
    return [...counts].sort(([a, first], [b, second]) => second - first || a.localeCompare(b, "en-IN"));
  }, [matchingRows, filters.activity]);
  const pageCount = Math.max(1, Math.ceil(matchingRows.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);

  function clearFilters() {
    setSearch("");
    setFilters({});
    setPage(0);
  }

  function changeFilter(field: LocalField, value: string) {
    setFilters((previous) => {
      const updated = { ...previous, [field]: value };
      for (const dependent of localFields.slice(localFields.indexOf(field) + 1)) delete updated[dependent];
      return updated;
    });
    setPage(0);
  }

  async function importFile(file: File) {
    setError("");
    setLoading(true);
    try {
      const result = await readLocalFile(file);
      clearFilters();
      setDataset(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The file could not be read.");
    } finally {
      setLoading(false);
    }
  }

  return <>
    <div className="page-heading"><div><h1>Local data</h1><p>Explore a spreadsheet or data file from your device.</p></div></div>
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>{dataset ? dataset.name : "Import a file"}</h2>
          <p>Files stay in this browser tab. Each import supports up to 20 MB and 100,000 rows.</p>
        </div>
        {dataset && <Button disabled={loading} onClick={() => { setDataset(undefined); setError(""); clearFilters(); }}>Remove file</Button>}
      </div>
      <div className="local-file-picker">
        <label htmlFor="local-file"><FileUp size={17} /> {dataset ? "Choose another file" : "Choose a file"}</label>
        <input id="local-file" type="file" accept=".csv,.tsv,.xlsx,.json" disabled={loading} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void importFile(file);
        }} />
        <p>CSV, TSV, JSON, or the first sheet of an Excel (.xlsx) workbook.</p>
        {loading && <p role="status">Reading file…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </section>

    {dataset && <>
      <section className="panel local-results">
        <div className="panel-heading">
          <div><h2>File dashboard</h2><p>Counts cover all matching rows in the imported file.</p></div>
          <Button disabled={!matchingRows.length || term !== search.trim().toLocaleLowerCase("en-IN")} onClick={() => downloadCsv(
            dataset.name.replace(/\.[^.]+$/, "") + "-filtered.csv", dataset.headers, matchingRows.map((row) => row.cells)
          )}><Download size={16} /> Export filtered CSV</Button>
        </div>
        <div className="directory-controls">
          <div className="filter-bar page-filters">
            <label className="name-filter">Search file<span><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder="Search any column" /></span></label>
            {dataset.fields.filter((field) => options[field].length > 0 || filters[field]).map((field) => <label key={field}>
              {businessFields[field].label}
              <select value={filters[field] ?? ""} onChange={(event) => changeFilter(field, event.target.value)}>
                <option value="">All</option>
                {options[field].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>)}
            {(search || Object.values(filters).some(Boolean)) && <Button onClick={clearFilters}>Clear filters</Button>}
          </div>
        </div>
        <dl className="local-stats" aria-live="polite">
          <div><dt>Rows in file</dt><dd>{number.format(rows.length)}</dd></div>
          <div><dt>Matching rows</dt><dd>{number.format(matchingRows.length)}</dd></div>
          {dataset.fields.includes("activity") && <div><dt>{filters.activity ? "Rows with selected activity" : "Distinct activities in matching rows"}</dt>
            <dd>{number.format(filters.activity ? matchingRows.length : activityCounts.length)}</dd></div>}
        </dl>
        {matchingRows.length ? <div className="table-scroll" role="region" aria-label="Imported records" tabIndex={0}>
          <table><thead><tr>{dataset.headers.map((header, index) => <th key={index} scope="col">{header}</th>)}</tr></thead>
            <tbody>{matchingRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map((row, index) => <tr key={index}>
              {row.cells.map((cell, column) => <td key={column}>{cell || "—"}</td>)}
            </tr>)}</tbody>
          </table>
        </div> : <div className="empty"><span><FileSpreadsheet size={22} /></span><strong>No matching rows</strong><p>Change the search or filters to see more rows.</p></div>}
        {pageCount > 1 && <div className="pagination"><span>Page {currentPage + 1} of {number.format(pageCount)}</span>
          <div className="actions">
            <Button variant="icon" aria-label="Previous page" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={17} /></Button>
            <Button variant="icon" aria-label="Next page" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight size={17} /></Button>
          </div>
        </div>}
      </section>
      {activityCounts.length > 0 && <section className="panel local-results">
        <div className="panel-heading"><div><h2>Rows by business activity</h2><p>A row can report more than one activity.</p></div></div>
        <div className="table-scroll" role="region" aria-label="Activity counts" tabIndex={0}>
          <table><thead><tr><th scope="col">Activity</th><th scope="col">Matching rows</th></tr></thead>
            <tbody>{activityCounts.slice(0, 20).map(([activity, count]) => <tr key={activity}><td>{activity}</td><td>{number.format(count)}</td></tr>)}</tbody>
          </table>
        </div>
        {activityCounts.length > 20 && <p className="local-count-note">Showing the top 20 activities. Use the activity filter to check another activity.</p>}
      </section>}
    </>}
  </>;
}
