"use client";

import { ArrowDown, ArrowDownUp, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BarChart3, Building2, ChevronLeft, ChevronRight, CircleAlert, Database, Download, Factory, MapPin, RefreshCw, SlidersHorizontal, Search, Settings, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { businessFields, type ApiError, type Business, type Dataset, type Field } from "@/lib/schema";
import { Button } from "./ui/button";

type Section = "overview" | "explore" | "industries" | "states" | "settings";
type Result = { data?: Dataset; error?: ApiError; loading: boolean };
const numberFormat = new Intl.NumberFormat("en-IN");
const filters = ["state", "district", "city", "activity", "industry", "classification"] as const;
const locationParents: Partial<Record<Field, Field[]>> = {
  district: ["state"],
  city: ["state", "district"],
};
const descriptions = {
  explore: ["Explore MSMEs", "Browse India’s registered enterprises by name, location and activity."],
  industries: ["Industries", "Explore how enterprises are distributed across industries."],
  states: ["States", "Explore the geographic distribution of registered enterprises."],
  settings: ["Settings", "Manage your connection to the Government of India open data platform."],
} as const;

function fieldValues(record: Business, field: Field): string[] {
  const value = record[field];
  if (!value) return [];
  return field === "activity" ? value.split("\n") : [value];
}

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

const metrics = [
  "Micro enterprises", "Small enterprises", "Medium enterprises", "Manufacturing", "Services", "Trading",
] as const;

const destinations = [
  { href: "/explore", title: "Business directory", detail: "Find enterprises and open their public profiles.", icon: Building2 },
  { href: "/states", title: "States and territories", detail: "See where enterprises in the current sample are registered.", icon: MapPin },
  { href: "/industries", title: "Business activities", detail: "See what enterprises in the current sample do.", icon: Factory },
];

function Overview() {
  const { data, error, loading } = useDataset("/api/health", 0);
  return <>
    <section className="landing">
      <div className="landing-copy">
        <h1>Discover India’s<br className="hero-break" /> small businesses.</h1>
        <p>Look up registered enterprises, explore their activities, and find where they operate.</p>
        <Button asChild variant="primary"><Link href="/explore"><Search size={17} /> Explore directory <ArrowRight size={17} /></Link></Button>
      </div>
      <div className="landing-data">
        <Database size={22} />
        <div>
          <span>Records reported by Data.gov.in</span>
          {loading ? <div className="skeleton" aria-label="Loading record count" /> : <strong>{formatCount(data?.total)}</strong>}
          {data?.title && <p>{data.title}</p>}
        </div>
      </div>
    </section>
    {error && <ConnectionNotice error={error} />}
    {data?.kind === "summary" && <div className="notice">The connected dataset reports summary rows. Enterprise-level records are unavailable.</div>}
    <section className="destination-grid" aria-label="Explore the data">
      {destinations.map(({ href, title, detail, icon: Icon }) => <Link key={href} href={href} className="destination">
        <span className="destination-icon"><Icon size={21} /></span><ArrowUpRight size={18} className="destination-arrow" />
        <div><h2>{title}</h2><p>{detail}</p></div>
      </Link>)}
    </section>
    <details className="panel dataset-metrics">
      <summary>Enterprise counts by size and activity</summary>
      <dl>{metrics.map((label) => <div key={label}><dt>{label}</dt><dd>Data unavailable</dd></div>)}</dl>
    </details>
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

const stateNames = [
  "ANDAMAN AND NICOBAR ISLANDS", "ANDHRA PRADESH", "ARUNACHAL PRADESH", "ASSAM", "BIHAR", "CHANDIGARH",
  "CHHATTISGARH", "DADRA AND NAGAR HAVELI AND DAMAN AND DIU", "DELHI", "GOA", "GUJARAT", "HARYANA",
  "HIMACHAL PRADESH", "JAMMU AND KASHMIR", "JHARKHAND", "KARNATAKA", "KERALA", "LADAKH", "LAKSHADWEEP",
  "MADHYA PRADESH", "MAHARASHTRA", "MANIPUR", "MEGHALAYA", "MIZORAM", "NAGALAND", "ODISHA", "PUDUCHERRY",
  "PUNJAB", "RAJASTHAN", "SIKKIM", "TAMIL NADU", "TELANGANA", "TRIPURA", "UTTAR PRADESH", "UTTARAKHAND", "WEST BENGAL",
];

function LocationFilters({ state, district, records, path = "/explore" }: { state: string; district: string; records: Business[]; path?: "/explore" | "/industries" }) {
  const router = useRouter();
  const [draftState, setDraftState] = useState(state);
  const [draftDistrict, setDraftDistrict] = useState(district);
  const stateList = useId();
  const districtList = useId();
  const states = [...new Set([...stateNames, ...records.flatMap((record) => record.state ? [record.state.toUpperCase()] : [])])].sort();
  const districts = [...new Set(records.flatMap((record) =>
    record.state?.toUpperCase() === draftState.trim().toUpperCase() && record.district ? [record.district.toUpperCase()] : []
  ))].sort();

  return <form className="filter-bar" onSubmit={(event) => {
    event.preventDefault();
    const next = new URLSearchParams();
    if (draftState.trim()) next.set("state", draftState.trim().toUpperCase());
    if (draftState.trim() && draftDistrict.trim()) next.set("district", draftDistrict.trim().toUpperCase());
    router.push(next.size ? path + "?" + next.toString() : path);
  }}>
    <label>State across dataset
      <input list={stateList} maxLength={150} value={draftState} placeholder="Select or enter state" onChange={(event) => {
        setDraftState(event.target.value);
        setDraftDistrict("");
      }} />
      <datalist id={stateList}>{states.map((value) => <option key={value} value={value} />)}</datalist>
    </label>
    <label>District across dataset
      <input list={districtList} maxLength={150} value={draftDistrict} disabled={!draftState.trim()} placeholder="Select or enter district" onChange={(event) => setDraftDistrict(event.target.value)} />
      <datalist id={districtList}>{districts.map((value) => <option key={value} value={value} />)}</datalist>
    </label>
    <Button type="submit">Apply location</Button>
    {state && <Button asChild><Link href={path}>Clear location</Link></Button>}
    <p>District suggestions come from loaded records in the selected state. You can also enter an exact district name.</p>
  </form>;
}

function Directory({ state, district }: { state: string; district: string }) {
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
  if (state) {
    query.set("state", state);
    if (district) query.set("district", district);
  } else if (serverFilter) {
    query.set("field", serverFilter.field);
    query.set("value", serverFilter.value);
  }
  const endpoint = "/api/msme?" + query;
  const { data, error, loading } = useDataset(endpoint, refresh?.endpoint === endpoint ? refresh.request : 0);
  const records = data?.records ?? emptyRecords;
  const fields = data?.columns ?? emptyFields;
  const matched = useMemo(() => records.filter((record) =>
    (!fields.includes("enterprise") || (record.enterprise ?? "").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())) &&
    filters.every((field) => !fields.includes(field) || !localFilters[field] || fieldValues(record, field).some((value) => value === localFilters[field]))
  ), [records, fields, search, localFilters]);
  const columns = useMemo<ColumnDef<Business>[]>(() => fields.map((field) => ({
    accessorKey: field, header: businessFields[field].label, cell: ({ row, getValue }) => {
      const value = getValue<string>();
      const identity = fields.includes("enterprise") ? "enterprise" : "registration";
      if (field === "activity" && value) {
        const [first, ...rest] = fieldValues(row.original, field);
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
  const hasLocation = Boolean(data?.filters.includes("state") && data.filters.includes("district"));
  const exactFilters = data?.filters.filter((field) => !hasLocation || (field !== "state" && field !== "district")) ?? [];
  const clearPageFilters = () => { setSearch(""); setLocalFilters({}); };
  function changeLocalFilter(field: Field, value: string) {
    setLocalFilters((previous) => {
      const updated = { ...previous, [field]: value };
      for (const child of filters) {
        if (locationParents[child]?.includes(field)) delete updated[child];
      }
      return updated;
    });
  }

  function filterOptions(field: Field) {
    const parents = locationParents[field] ?? [];
    const eligible = records.filter((record) => parents.every((parent) =>
      !localFilters[parent] || record[parent] === localFilters[parent]
    ));
    return [...new Set(eligible.flatMap((record) => fieldValues(record, field)))]
      .sort((a, b) => a.localeCompare(b));
  }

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
      {hasLocation && <LocationFilters state={state} district={district} records={records} />}
      {state && !hasLocation && !loading && <div className="filter-bar"><Button asChild><Link href="/explore">Clear location</Link></Button></div>}
      {isDirectory && <>
        {!state && !!exactFilters.length && <form className="filter-bar" onSubmit={(event) => {
          event.preventDefault();
          setServerFilter({ field: serverField, value: serverValue.trim() });
          changePage(0);
        }}>
          <label>Dataset-wide exact match<select required value={serverField} onChange={(event) => setServerField(event.target.value)}>
            <option value="">Select field</option>{exactFilters.map((field) => <option key={field} value={field}>{businessFields[field].label}</option>)}
          </select></label>
          <label>Filter value<input required maxLength={150} value={serverValue} onChange={(event) => setServerValue(event.target.value)} /></label>
          <Button type="submit" disabled={!serverField || !serverValue.trim()}>Apply filter</Button>
        </form>}
        <div className="directory-controls">
          <div className="filter-title"><SlidersHorizontal size={15} /> Filter this page</div>
          <div className="filter-bar page-filters">
          {fields.includes("enterprise") && <label className="name-filter">Enterprise name <span><Search size={16} /><input placeholder="Search this page" value={search} onChange={(event) => setSearch(event.target.value)} /></span></label>}
          {filters.filter((field) => fields.includes(field) && (!hasLocation || (field !== "state" && field !== "district"))).map((field) => <label key={field}>{businessFields[field].label}
            <select value={localFilters[field] ?? ""} onChange={(event) => changeLocalFilter(field, event.target.value)}>
              <option value="">All on this page</option>
              {filterOptions(field).map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>)}
          {(search || Object.values(localFilters).some(Boolean)) && <Button onClick={clearPageFilters}>Clear page filters</Button>}
          </div>
          <div className="results-caption">
            <p aria-live="polite">{numberFormat.format(matched.length)} of {numberFormat.format(records.length)} records shown on this page</p>
            <p>Column sorting applies to this page. {fields.includes("activity") && <Link href={"/industries" + (state ? "?" + new URLSearchParams(district ? { state, district } : { state }) : "")}>View activity counts</Link>}</p>
          </div>
        </div>
      </>}
      {serverFilter && <div className="filter-bar"><span>{businessFields[serverFilter.field as Field].label}: {serverFilter.value}</span>
        <Button onClick={() => { setServerFilter(undefined); changePage(0); }}>Clear dataset filter</Button>
      </div>}
      {loading ? <div className="table-skeleton" aria-label="Loading records">{Array.from({ length: 5 }, (_, index) => <div key={index} className="skeleton" />)}</div>
        : data?.kind === "summary" ? <Empty title="Summary dataset connected" detail="This resource supplies aggregate data. Select an enterprise-level resource to browse individual businesses." />
        : !isDirectory ? <Empty title="No enterprise records available" detail={error ? "The directory will populate when the dataset is connected." : "This resource does not expose identifiable enterprise records."} />
        : !matched.length ? <Empty icon={Search} title="No matching enterprises" detail="Try changing your filters or going back a page." />
        : <div className="table-scroll" role="region" aria-label="Enterprise results" tabIndex={0}><table>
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

function SampleBreakdown({ byState, state = "", district = "" }: { byState: boolean; state?: string; district?: string }) {
  const query = new URLSearchParams();
  if (state) query.set("state", state);
  if (state && district) query.set("district", district);
  const { data, loading, error } = useDataset(query.size ? "/api/msme?" + query : "/api/msme", 0);
  const [activity, setActivity] = useState("");
  const records = data?.records ?? emptyRecords;
  const useActivity = data?.columns.includes("activity");
  const hasLocation = data?.filters.includes("state") && data.filters.includes("district");
  const counts = new Map<string, number>();
  for (const record of records) {
    const values = fieldValues(record, byState ? "state" : useActivity ? "activity" : "industry");
    for (const value of new Set(values)) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const entries = [...counts].sort(([a, first], [b, second]) => second - first || a.localeCompare(b));
  const displayed = activity ? entries.filter(([name]) => name === activity) : entries;
  const highest = entries[0]?.[1] ?? 1;
  const Icon = byState ? MapPin : BarChart3;
  const scope = district ? district + ", " + state : state || "India";
  const locationQuery = query.size ? "?" + query.toString() : "";
  return <>
    {error && <ConnectionNotice error={error} />}
    <article className="panel sample-panel">
      <div className="panel-heading"><div>
        <h2>{byState ? "States in the first page" : "Business activity counts"}</h2>
        <p>{byState ? "Dataset-wide state counts are unavailable." : scope + " · First page of results"}</p>
      </div><span className="destination-icon"><Icon size={20} /></span></div>
      {!byState && hasLocation && <LocationFilters path="/industries" state={state} district={district} records={records} />}
      {!byState && state && !hasLocation && !loading && <div className="filter-bar"><Button asChild><Link href="/industries">Clear location</Link></Button></div>}
      {!byState && data && <dl className="activity-stats">
        <div><dt>All business records in {scope}</dt><dd>{formatCount(data.total)}</dd></div>
        <div><dt>Distinct {useActivity ? "activities" : "industries"} on this page</dt><dd>{numberFormat.format(counts.size)}</dd></div>
        <div><dt>{activity ? "Businesses with the selected " + (useActivity ? "activity" : "industry") + " on this page" : "Business records on this page"}</dt>
          <dd>{numberFormat.format(activity ? counts.get(activity) ?? 0 : records.length)}</dd></div>
      </dl>}
      {!byState && entries.length > 0 && <div className="filter-bar">
        <label>{useActivity ? "Business activity" : "Industry"}
          <select value={activity} onChange={(event) => setActivity(event.target.value)}>
            <option value="">All on this page</option>
            {[...counts.keys()].sort((a, b) => a.localeCompare(b)).map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <Button asChild><Link href={"/explore" + locationQuery}>Browse these records</Link></Button>
        <p>Each business is counted once per activity. Dataset-wide totals for individual activities are unavailable.</p>
      </div>}
      {loading ? <div className="table-skeleton" aria-label="Loading records"><div className="skeleton" /></div>
        : displayed.length ? <ul className="sample-bars">{displayed.map(([name, value]) => <li key={name}>
          <span>{name}</span><div aria-hidden="true"><i style={{ width: (value / highest) * 100 + "%" }} /></div><strong aria-label={`${value} enterprises`}>{value}</strong>
        </li>)}</ul> : <Empty icon={Icon} title="Data unavailable" detail="The first page does not contain records with this field." />}
    </article>
  </>;
}

function LocationRoute({ view }: { view: "directory" | "activities" }) {
  const params = useSearchParams();
  const state = params.get("state") ?? "";
  const district = state ? params.get("district") ?? "" : "";
  const key = JSON.stringify([state, district]);
  return view === "directory" ? <Directory key={key} state={state} district={district} />
    : <SampleBreakdown key={key} byState={false} state={state} district={district} />;
}

export function Dashboard({ section }: { section: Section }) {
  if (section === "overview") return <Overview />;
  const [title, subtitle] = descriptions[section];
  return <>
    <div className="page-heading">
      <div><h1>{title}</h1><p>{subtitle}</p></div>
      {(section === "industries" || section === "states") && <Button asChild><Link href="/explore"><ArrowLeft size={16} /> Business directory</Link></Button>}
    </div>
    {section === "explore" && <LocationRoute view="directory" />}
    {section === "settings" && <ApiSettings />}
    {section === "industries" && <LocationRoute view="activities" />}
    {section === "states" && <SampleBreakdown byState />}
  </>;
}
