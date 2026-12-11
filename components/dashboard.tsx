"use client";

import { Activity, ArrowDown, ArrowDownUp, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BarChart3, Building, Building2, ChevronLeft, ChevronRight, CircleAlert, Database, Download, Factory, Layers3, MapPin, RefreshCw, Search, Settings, Store, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { businessFields, type ApiError, type Business, type Dataset, type Field } from "@/lib/schema";
import { Button } from "./ui/button";

type Section = "overview" | "explore" | "industries" | "states" | "settings";
type Result = { data?: Dataset; error?: ApiError; loading: boolean };
const numberFormat = new Intl.NumberFormat("en-IN");
const filters = ["state", "district", "industry", "classification"] as const;
const descriptions = {
  overview: ["Explore India’s MSME landscape", "Discover registered enterprises through official Government of India data."],
  explore: ["Explore MSMEs", "Search and browse registered businesses in the connected government dataset."],
  industries: ["Industries", "Explore how enterprises are distributed across industries."],
  states: ["States", "Explore the geographic distribution of registered enterprises."],
  settings: ["Settings", "Manage your connection to the Government of India open data platform."],
} as const;

function formatCount(value: number | null | undefined) {
  return value == null ? "Data unavailable" : numberFormat.format(value);
}

function useDataset(endpoint: string, refresh: number): Result {
  const [result, setResult] = useState<{ endpoint: string; refresh: number; data?: Dataset; error?: ApiError }>();
  useEffect(() => {
    const controller = new AbortController();
    const url = new URL(endpoint, window.location.origin);
    if (refresh) url.searchParams.set("refresh", "1");
    fetch(url, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) {
        const error: ApiError = await response.json();
        if (!controller.signal.aborted) setResult({ endpoint, refresh, error });
        return;
      }
      const data: Dataset = await response.json();
      if (!controller.signal.aborted) setResult({ endpoint, refresh, data });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({
        endpoint, refresh, error: { code: "network", error: "The request failed. Check your connection and try again." },
      });
    });
    return () => controller.abort();
  }, [endpoint, refresh]);

  if (result?.endpoint !== endpoint || result.refresh !== refresh) return { loading: true };
  return { ...result, loading: false };
}

function ConnectionNotice({ error, settings = false }: { error: ApiError; settings?: boolean }) {
  const setup = error.code === "setup_required";
  const Icon = setup ? Database : CircleAlert;
  return <div className="notice" role="status">
    <span className="notice-icon"><Icon size={19} /></span>
    <div><strong>{setup ? "Connect a government dataset" : "Data connection unavailable"}</strong>
      <p>{setup && !settings ? "Add your Data.gov.in credentials to start exploring official MSME records." : error.error}</p>
    </div>
    {setup && !settings && <Button asChild><Link href="/settings">Open settings <ArrowUpRight size={15} /></Link></Button>}
  </div>;
}

function Empty({ title, detail, icon: Icon = Database }: { title: string; detail: string; icon?: typeof Database }) {
  return <div className="empty"><span><Icon size={22} /></span><strong>{title}</strong><p>{detail}</p></div>;
}

function Breakdown({ state, standalone = false }: { state: boolean; standalone?: boolean }) {
  const Icon = state ? MapPin : BarChart3;
  return <article className="panel">
    <div className="panel-heading"><div>
      <h2>{state ? "State distribution" : "Industry distribution"}</h2>
      <p>{state ? "Registered enterprises by state and union territory" : "Registered enterprises by industry"}</p>
    </div>{!standalone && <Link className="panel-link" href={state ? "/states" : "/industries"} aria-label={state ? "View states" : "View industries"}><ArrowUpRight size={18} /></Link>}</div>
    <Empty icon={Icon} title="Data unavailable" detail="A verified dataset-wide breakdown is required." />
  </article>;
}

const metrics = [
  ["Total accessible records", Database], ["Micro enterprises", Store], ["Small enterprises", Building],
  ["Medium enterprises", Building2], ["Manufacturing", Factory], ["Services", Activity], ["Trading", Layers3],
] as const;

function Overview() {
  const { data, error, loading } = useDataset("/api/health", 0);
  return <>
    {error && <ConnectionNotice error={error} />}
    {data?.kind === "summary" && <div className="notice">The connected dataset reports summary rows. Enterprise-level records are unavailable.</div>}
    <div className="section-heading"><h2>Dataset overview</h2><span>Data.gov.in</span></div>
    <div className="metric-grid">
      {metrics.map(([label, Icon], index) => <article className={index === 0 ? "metric metric-featured" : "metric"} key={label}>
        <div className="metric-top"><span>{label}</span><Icon size={17} /></div>
        {loading ? <div className="skeleton metric-skeleton" /> : <strong>{index === 0 ? formatCount(data?.total) : "Data unavailable"}</strong>}
      </article>)}
    </div>
    <div className="breakdown-grid"><Breakdown state={false} /><Breakdown state /></div>
    <footer className="source-footer"><Database size={14} /> Source: <a href="https://www.data.gov.in/" target="_blank" rel="noreferrer">Open Government Data Platform India <ArrowUpRight size={13} /></a></footer>
  </>;
}

function ApiSettings() {
  const [refresh, setRefresh] = useState(0);
  const { data, error, loading } = useDataset("/api/health", refresh);
  return <>
    {error && <ConnectionNotice error={error} settings />}
    <section className="panel">
      <div className="panel-heading"><div><h2>Data.gov.in connection</h2><p>Inspect the dataset and check API availability.</p></div>
        <Button onClick={() => setRefresh((value) => value + 1)} disabled={loading}><RefreshCw size={16} className={loading ? "spinning" : ""} /> Test API connection</Button>
      </div>
      <dl className="settings-details">
        <div><dt>Status</dt><dd>{loading ? "Checking…" : data ? "Connected" : error?.code === "setup_required" ? "Setup required" : "Unavailable"}</dd></div>
        <div><dt>Dataset title</dt><dd>{data?.title || "Data unavailable"}</dd></div>
        <div><dt>Total available records</dt><dd>{formatCount(data?.total)}</dd></div>
        <div><dt>Last successful request</dt><dd>{data ? new Date(data.lastSuccess).toLocaleString() : "Data unavailable"}</dd></div>
        <div><dt>Available API fields</dt><dd className="chips">{data?.fields.length ? data.fields.map((field, index) => <code key={index}>{field}</code>) : "Data unavailable"}</dd></div>
      </dl>
    </section>
    <section className="panel setup-panel"><span className="notice-icon"><Settings size={18} /></span><div>
      <h2>Server configuration</h2>
      <p>Set <code>DATA_GOV_API_KEY</code> and <code>DATA_GOV_RESOURCE_ID</code> in your Vercel project’s environment variables, then redeploy. For local development, copy <code>.env.example</code> to <code>.env.local</code> and fill in those values.</p>
    </div></section>
  </>;
}

function BusinessProfile({ record, close }: { record: Business; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="profile" aria-labelledby={heading} onClose={close} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <div className="profile-content">
      <div className="panel-heading"><div><h2 id={heading}>{record.enterprise ?? record.registration ?? "Enterprise profile"}</h2><p>Public fields provided by Data.gov.in</p></div>
        <Button variant="icon" aria-label="Close profile" onClick={() => dialog.current?.close()}><X size={19} /></Button>
      </div>
      <dl className="settings-details">{(Object.keys(businessFields) as Field[]).filter((field) => record[field]).map((field) =>
        <div key={field}><dt>{businessFields[field].label}</dt><dd className={field === "activity" ? "profile-activities" : undefined}>{record[field]}</dd></div>
      )}</dl>
    </div>
  </dialog>;
}

function exportCsv(records: Business[], fields: Field[]) {
  const cell = (value: string) => {
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const rows = [fields.map((field) => cell(businessFields[field].label)), ...records.map((record) => fields.map((field) => cell(record[field] ?? "")))];
  const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map((row) => row.join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "msme-explorer-page.csv";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const emptyRecords: Business[] = [];
const emptyFields: Field[] = [];

function Directory() {
  const [size, setSize] = useState(25);
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState<{ endpoint: string; request: number }>();
  const [search, setSearch] = useState("");
  const [localFilters, setLocalFilters] = useState<Partial<Record<Field, string>>>({});
  const [sorting, setSorting] = useState<SortingState>([]);
  const [profile, setProfile] = useState<Business>();
  const [serverField, setServerField] = useState("");
  const [serverValue, setServerValue] = useState("");
  const [serverFilter, setServerFilter] = useState<{ field: string; value: string }>();
  const query = new URLSearchParams({ offset: String(page * size), limit: String(size) });
  if (serverFilter) {
    query.set("field", serverFilter.field);
    query.set("value", serverFilter.value);
  }
  const endpoint = "/api/msme?" + query;
  const { data, error, loading } = useDataset(endpoint, refresh?.endpoint === endpoint ? refresh.request : 0);
  const records = data?.records ?? emptyRecords;
  const fields = data?.columns ?? emptyFields;
  const matched = useMemo(() => records.filter((record) =>
    (!fields.includes("enterprise") || (record.enterprise ?? "").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())) &&
    filters.every((field) => !fields.includes(field) || !localFilters[field] || record[field] === localFilters[field])
  ), [records, fields, search, localFilters]);
  const columns = useMemo<ColumnDef<Business>[]>(() => fields.map((field) => ({
    accessorKey: field, header: businessFields[field].label, cell: ({ row, getValue }) => {
      const value = getValue<string>();
      const identity = fields.includes("enterprise") ? "enterprise" : "registration";
      if (field === "activity" && value) {
        const [first, ...rest] = value.split("\n");
        return <>{first}{rest.length > 0 && <small className="more-activities"> +{rest.length} more</small>}</>;
      }
      return field === identity ? <button className="record-link" onClick={() => setProfile(row.original)}>{value ?? row.original.registration ?? "View profile"}</button> : value || "—";
    },
  })), [fields]);
  // TanStack owns sorting for the current page.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({ data: matched, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() });
  const hasNext = data?.total == null ? data?.fetched === size : (page + 1) * size < data.total;
  const isDirectory = data?.kind === "directory";
  const clearPageFilters = () => { setSearch(""); setLocalFilters({}); };
  function changePage(next: number) { setPage(next); setRefresh(undefined); clearPageFilters(); }

  return <>
    {error && <ConnectionNotice error={error} />}
    <section className="panel directory">
      <div className="panel-heading"><div><h2>Business directory</h2><p>{isDirectory ? formatCount(data.total) + (data.total == null ? "" : " matching records") : "Browse records from your connected dataset."}</p></div>
        <div className="actions">
          <Button aria-label="Refresh records" title="Refresh records" disabled={loading} onClick={() => setRefresh({ endpoint, request: Date.now() })}><RefreshCw size={16} className={loading ? "spinning" : ""} /></Button>
          <Button disabled={!records.length} onClick={() => exportCsv(records, fields)}><Download size={16} /> Export page</Button>
        </div>
      </div>
      {isDirectory && <>
        {!!data.filters.length && <form className="filter-bar" onSubmit={(event) => {
          event.preventDefault();
          setServerFilter({ field: serverField, value: serverValue.trim() });
          changePage(0);
        }}>
          <label>Dataset-wide exact match<select required value={serverField} onChange={(event) => setServerField(event.target.value)}>
            <option value="">Select field</option>{data.filters.map((field) => <option key={field} value={field}>{businessFields[field].label}</option>)}
          </select></label>
          <label>Filter value<input required maxLength={150} value={serverValue} onChange={(event) => setServerValue(event.target.value)} /></label>
          <Button type="submit" disabled={!serverField || !serverValue.trim()}>Apply filter</Button>
        </form>}
        <div className="filter-bar">
          {fields.includes("enterprise") && <label>Enterprise name <input placeholder="Search this page" value={search} onChange={(event) => setSearch(event.target.value)} /></label>}
          {filters.filter((field) => fields.includes(field)).map((field) => <label key={field}>{businessFields[field].label}
            <select value={localFilters[field] ?? ""} onChange={(event) => setLocalFilters({ ...localFilters, [field]: event.target.value })}>
              <option value="">All on this page</option>
              {[...new Set(records.map((record) => record[field]).filter(Boolean))].sort().map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>)}
          <p>These filters and column sorting apply to the current page.</p>
        </div>
      </>}
      {serverFilter && <div className="filter-bar"><span>{businessFields[serverFilter.field as Field].label}: {serverFilter.value}</span>
        <Button onClick={() => { setServerFilter(undefined); changePage(0); }}>Clear dataset filter</Button>
      </div>}
      {loading ? <div className="table-skeleton" aria-label="Loading records">{Array.from({ length: 5 }, (_, index) => <div key={index} className="skeleton" />)}</div>
        : data?.kind === "summary" ? <Empty title="Summary dataset connected" detail="This resource supplies aggregate data. Select an enterprise-level resource to browse individual businesses." />
        : !isDirectory ? <Empty title="No enterprise records available" detail={error ? "The directory will populate when the dataset is connected." : "This resource does not expose identifiable enterprise records."} />
        : !matched.length ? <Empty icon={Search} title="No matching enterprises" detail="Try changing your filters or going back a page." />
        : <div className="table-scroll"><table>
          <thead>{table.getHeaderGroups().map((group) => <tr key={group.id}>{group.headers.map((header) => {
            const order = header.column.getIsSorted();
            const Icon = order === "asc" ? ArrowUp : order === "desc" ? ArrowDown : ArrowDownUp;
            return <th key={header.id} aria-sort={order === "asc" ? "ascending" : order === "desc" ? "descending" : "none"}>
              <button onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header, header.getContext())}<Icon size={13} /></button>
            </th>;
          })}</tr>)}</thead>
          <tbody>{table.getRowModel().rows.map((row) => <tr key={row.id}>{row.getVisibleCells().map((cell) => <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody>
        </table></div>}
      <div className="pagination">
        <label>Records per page <select value={size} onChange={(event) => { setSize(Number(event.target.value)); changePage(0); }} disabled={loading || !isDirectory}>
          {[10, 25, 50, 100].map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <div className="actions"><span>Page {page + 1}</span>
          <Button variant="icon" aria-label="Previous page" onClick={() => changePage(page - 1)} disabled={!page || loading}><ChevronLeft size={17} /></Button>
          <Button variant="icon" aria-label="Next page" onClick={() => changePage(page + 1)} disabled={!hasNext || loading || !isDirectory}><ChevronRight size={17} /></Button>
        </div>
      </div>
    </section>
    {profile && <BusinessProfile record={profile} close={() => setProfile(undefined)} />}
  </>;
}

function SampleBreakdown({ state }: { state: boolean }) {
  const field = state ? "state" : "industry";
  const { data, loading, error } = useDataset("/api/msme", 0);
  const counts = new Map<string, number>();
  for (const record of data?.records ?? []) {
    const value = record[field];
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const entries = [...counts].sort(([a, first], [b, second]) => second - first || a.localeCompare(b));
  const highest = entries[0]?.[1] ?? 1;
  return <>
    {error && <ConnectionNotice error={error} />}
    <Breakdown state={state} standalone />
    {(loading || entries.length > 0) && <article className="panel sample-panel">
      <div className="panel-heading"><div>
        <h2>{state ? "States in the first page" : "Industries in the first page"}</h2>
        <p>Counts for fetched business records with a reported {field}. The full dataset may differ.</p>
      </div></div>
      {loading ? <div className="table-skeleton" aria-label="Loading records"><div className="skeleton" /></div>
        : <ul className="sample-bars">{entries.map(([name, value]) => <li key={name}>
          <span>{name}</span><div aria-hidden="true"><i style={{ width: (value / highest) * 100 + "%" }} /></div><strong>{value}</strong>
        </li>)}</ul>}
    </article>}
  </>;
}

export function Dashboard({ section }: { section: Section }) {
  const [title, subtitle] = descriptions[section];
  return <>
    <div className={section === "overview" ? "page-heading overview-heading" : "page-heading"}>
      <div>
        {section === "overview" && <div className="heading-tag"><span /> INDIA’S ENTERPRISE DIRECTORY</div>}
        <h1>{title}</h1><p>{subtitle}</p>
      </div>
      {section === "overview" && <Button asChild variant="primary"><Link href="/explore">Explore directory <ArrowRight size={17} /></Link></Button>}
      {(section === "industries" || section === "states") && <Button asChild><Link href="/explore"><ArrowLeft size={16} /> Business directory</Link></Button>}
    </div>
    {section === "overview" && <Overview />}
    {section === "explore" && <Directory />}
    {section === "settings" && <ApiSettings />}
    {(section === "industries" || section === "states") && <SampleBreakdown state={section === "states"} />}
  </>;
}
