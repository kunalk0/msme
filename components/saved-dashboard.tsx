"use client";

import { ArrowRight, ChevronLeft, ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { downloadCsv } from "@/lib/csv";
import { savedSectors, type SavedSector } from "@/lib/saved-sectors";
import { Button } from "./ui/button";

type Catalog = {
  name: string; source: string; state: string; district: string; total: number;
  sectors: { sector: SavedSector; rows: number }[];
  districtId: string; districts: { id: string; label: string }[];
  activities: { code: string; description: string; rows: number }[];
};
type Page = { total: number; page: number; pageSize: number; columns: string[]; rows: string[][] };
const format = new Intl.NumberFormat("en-IN");
const labels: Record<string, string> = { Activities: "Business activity", RegistrationDate: "Registration date", EnterpriseName: "Enterprise name", CommunicationAddress: "Address", Pincode: "PIN code" };

function useSaved<T>(url: string | null) {
  const [result, setResult] = useState<{ url: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal }).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!controller.signal.aborted) setResult(response.ok ? { url, data } :
        { url, error: data.error ?? "Sign in to access the saved snapshot." });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ url, error: "Could not load the saved snapshot." });
    });
    return () => controller.abort();
  }, [url]);
  return result?.url === url ? result : undefined;
}

export function SavedDashboard() {
  const [activity, setActivity] = useState("");
  const [sector, setSector] = useState<SavedSector | "">("");
  const [district, setDistrict] = useState("");
  const [page, setPage] = useState(1);
  const baseCatalog = useSaved<Catalog>("/api/saved-data");
  const districtCatalog = useSaved<Catalog>(district ? "/api/saved-data?district=" + district : null);
  const catalog = district ? districtCatalog : baseCatalog;
  const query = new URLSearchParams({ page: String(page) });
  if (district) query.set("district", district);
  if (activity) query.set("activity", activity);
  if (sector) query.set("sector", sector);
  const saved = useSaved<Page>("/api/saved-data?" + query);
  const data = catalog?.data;
  const districtOptions = data?.districts ?? baseCatalog?.data?.districts ?? [];
  const current = saved?.data;
  const selection = data?.activities.find((item) => item.code === activity);
  const error = catalog?.error ?? saved?.error;
  const pageCount = current ? Math.ceil(current.total / current.pageSize) : 1;

  return <>
    <div className="page-heading">
      <div><h1>Saved data</h1><p>Browse your private UDYAM snapshot.</p></div>
      <Button asChild><Link href="/live">Switch to Live API <ArrowRight size={16} /></Link></Button>
    </div>
    {error && <div className="notice" role="alert">{error}</div>}
    <section className="panel local-results saved-results">
      <div className="panel-heading"><div><h2>{data?.name ?? "UDYAM records"}</h2>
        <p>{data ? `${data.district}, ${data.state} · ${data.source}` : "Private snapshot"}</p>
      </div>{current && <Button onClick={() => downloadCsv((data?.districtId ?? "district") + "-saved-page.csv", current.columns, current.rows)}><Download size={16} /> Export page</Button>}</div>
      {districtOptions.length > 1 && <div className="filter-bar">
        <label>District
          <select value={district || baseCatalog?.data?.districtId || ""} onChange={(event) => {
            setDistrict(event.target.value);
            setActivity("");
            setSector("");
            setPage(1);
          }}>
            {districtOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>}
      {data && <>
        <dl className="local-stats" aria-live="polite">
          <div><dt>Rows in the snapshot</dt><dd>{format.format(data.total)}</dd></div>
          <div><dt>Distinct NIC activities</dt><dd>{format.format(data.activities.length)}</dd></div>
          {selection && <div><dt>Rows with selected activity</dt><dd>{format.format(selection.rows)}</dd></div>}
        </dl>
        {data.sectors?.length > 0 && <div className="filter-bar saved-sector-filter">
          <fieldset>
            <legend>NIC sector across snapshot</legend>
            <div className="saved-sector-options">
              {data.sectors.map((item) => <Button key={item.sector} type="button" aria-pressed={sector === item.sector}
                disabled={!item.rows} onClick={() => {
                  setSector(sector === item.sector ? "" : item.sector);
                  setActivity("");
                  setPage(1);
                }}>
                <span>{savedSectors[item.sector]}</span><strong>{format.format(item.rows)}</strong>
              </Button>)}
            </div>
          </fieldset>
          <p>A row can count in multiple sectors. Select a sector or a specific NIC activity to filter the records.</p>
        </div>}
        <div className="filter-bar">
          <label>Business activity across snapshot
            <select value={activity} onChange={(event) => { setActivity(event.target.value); setSector(""); setPage(1); }}>
              <option value="">All activities</option>
              {data.activities.map((item) => <option key={item.code} value={item.code}>
                {item.code} · {item.description} ({format.format(item.rows)})
              </option>)}
            </select>
          </label>
          <p>Counts cover the entire selected district file. A row can report more than one activity.</p>
        </div>
      </>}
      {!current && !error && <div className="table-skeleton" aria-label="Loading snapshot"><div className="skeleton" /></div>}
      {current && <>
        <div className="table-scroll" role="region" aria-label="Saved enterprise records" tabIndex={0}>
          <table>
            <thead><tr>{current.columns.map((name) => <th key={name} scope="col">{labels[name] ?? name}</th>)}</tr></thead>
            <tbody>{current.rows.map((row, index) => <tr key={index}>{row.map((value, column) =>
              <td key={column}>{value || "—"}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <div className="pagination"><span>Page {format.format(current.page)} of {format.format(pageCount)}</span>
          <div className="actions">
            <Button variant="icon" aria-label="Previous page" disabled={current.page <= 1} onClick={() => setPage(current.page - 1)}><ChevronLeft size={17} /></Button>
            <Button variant="icon" aria-label="Next page" disabled={current.page >= pageCount} onClick={() => setPage(current.page + 1)}><ChevronRight size={17} /></Button>
          </div>
        </div>
      </>}
    </section>
  </>;
}
