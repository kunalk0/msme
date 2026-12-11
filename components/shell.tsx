"use client";

import { ArrowUpRight, Building2, ChevronsLeft, Database, Factory, FileSpreadsheet, LayoutGrid, MapPin, Menu, Moon, Search, Settings, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "./ui/button";

const nav = [
  { href: "/saved-data", label: "Saved data", icon: LayoutGrid },
  { href: "/live", label: "Live API", icon: Database },
  { href: "/explore", label: "Explore MSMEs", icon: Search },
  { href: "/industries", label: "Industries", icon: Factory },
  { href: "/states", label: "States", icon: MapPin },
  { href: "/local-data", label: "Local data", icon: FileSpreadsheet },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  const [mobile, setMobile] = useState(false);
  const current = nav.find((item) => item.href === pathname)?.label ?? "MSME Explorer";

  function toggleTheme() {
    const theme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("msme-theme", theme); } catch {}
  }

  return <div className={compact ? "shell compact" : "shell"}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    {mobile && <button className="mobile-overlay" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <aside className={mobile ? "sidebar mobile-open" : "sidebar"}>
      <Link className="brand" href="/" prefetch={false} onNavigate={(event) => { event.preventDefault(); window.location.assign(new URL("/", window.location.origin)); }} onClick={() => setMobile(false)}>
        <span className="brand-mark"><Building2 size={21} strokeWidth={2.2} /></span>
        <span className="brand-text">MSME <strong>Explorer</strong></span>
      </Link>
      <nav aria-label="Main navigation">

        {nav.map(({ href, label, icon: Icon }) =>
          <Link key={href} href={href} prefetch={href === "/saved-data" ? false : undefined}
            onNavigate={href === "/saved-data" ? (event) => { event.preventDefault(); window.location.assign(new URL(href, window.location.origin)); } : undefined} title={label} aria-current={pathname === href ? "page" : undefined} onClick={() => setMobile(false)}>
            <Icon size={18} /><span>{label}</span>
          </Link>)}
      </nav>
      <div className="sidebar-bottom">
        <a className="source-link" href="https://www.data.gov.in/" target="_blank" rel="noreferrer" aria-label="Open Data.gov.in">
          <Database size={18} /><span>Data.gov.in<small>Official open data</small></span><ArrowUpRight size={14} />
        </a>
        <Button className="collapse-button" onClick={() => setCompact(!compact)} aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}>
          <ChevronsLeft size={17} /><span>Collapse sidebar</span>
        </Button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb">
          <Button className="mobile-toggle" variant="icon" aria-label={mobile ? "Close menu" : "Open menu"} aria-expanded={mobile} onClick={() => setMobile(!mobile)}>
            {mobile ? <X size={20} /> : <Menu size={20} />}
          </Button>
          <strong>{current}</strong>
        </div>
        <Button variant="icon" aria-label="Toggle colour theme" title="Toggle colour theme" onClick={toggleTheme}>
          <Sun size={18} className="sun-icon" /><Moon size={18} className="moon-icon" />
        </Button>
      </header>
      <main id="main-content" className="main-content">{children}</main>
    </div>
  </div>;
}
