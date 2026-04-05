"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type NavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  isActive: (pathname: string) => boolean;
};

function IconHome({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
    </svg>
  );
}

function IconNorthStar({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 3v3m0 12v3M4.5 12h3m9 0h3m-10.5-6.364 2.121 2.121m6.364 6.364 2.121 2.121M6.621 17.485l2.121-2.121m6.364-6.364 2.121-2.121M12 8.25a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5Z"
      />
    </svg>
  );
}

/** Target / alignment metaphor for OKRs */
function IconOkrs({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" strokeWidth={0} />
    </svg>
  );
}

function IconCioObjectives({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5M6 6.75v.75m0 4.5v.75m0 4.5v.75"
      />
    </svg>
  );
}

function IconPortfolios({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 7.125A2.25 2.25 0 0 1 4.5 4.875h15a2.25 2.25 0 0 1 2.25 2.25v9.75a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25v-9.75ZM6 10.5h.008v.008H6V10.5Zm0 3h.008v.008H6V13.5Zm0 3h.008v.008H6V16.5Z" />
    </svg>
  );
}

function IconProjects({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25ZM6.75 12h.008v.008H6.75V12Zm0 3h.008v.008H6.75V15Zm0 3h.008v.008H6.75V18Z" />
    </svg>
  );
}

function IconReport({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"
      />
    </svg>
  );
}

function IconFocus({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 6.75h16.5M4.5 12h6m3 0h6M6 18.75h12M8.25 4.5v3m7.5-3v3"
      />
    </svg>
  );
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Home",
    icon: <IconHome className="h-5 w-5 shrink-0" />,
    isActive: (p) => p === "/",
  },
  {
    href: "/north-star",
    label: "North Star",
    icon: <IconNorthStar className="h-5 w-5 shrink-0" />,
    isActive: (p) => p === "/north-star" || p.startsWith("/north-star/"),
  },
  {
    href: "/cio-objectives",
    label: "CIO Objectives",
    icon: <IconCioObjectives className="h-5 w-5 shrink-0" />,
    isActive: (p) => p === "/cio-objectives" || p.startsWith("/cio-objectives/"),
  },
  {
    href: "/okrs",
    label: "OKRs",
    icon: <IconOkrs className="h-5 w-5 shrink-0" />,
    isActive: (p) => p === "/okrs" || p.startsWith("/okrs/"),
  },
  {
    href: "/portfolios",
    label: "Portfolios",
    icon: <IconPortfolios className="h-5 w-5 shrink-0" />,
    isActive: (p) => p === "/portfolios" || p.startsWith("/portfolios/"),
  },
  {
    href: "/projects",
    label: "Projects",
    icon: <IconProjects className="h-5 w-5 shrink-0" />,
    isActive: (p) => p === "/projects" || p.startsWith("/projects/"),
  },
];

const REPORT_NAV_ITEMS: NavItem[] = [
  {
    href: "/reports/weekly-executive",
    label: "CIO Huddle Report",
    icon: <IconReport className="h-5 w-5 shrink-0" />,
    isActive: (p) => p.startsWith("/reports/weekly-executive"),
  },
  {
    href: "/cio-focus",
    label: "CIO Focus Time line",
    icon: <IconFocus className="h-5 w-5 shrink-0" />,
    isActive: (p) => p === "/cio-focus" || p.startsWith("/cio-focus/"),
  },
];

const PROJECTS_HREF = "/projects";

function navLinkClass(active: boolean, primaryHighlight: boolean): string {
  if (primaryHighlight && active) {
    return "bg-slate-900 text-white shadow-sm";
  }
  if (active) {
    return "bg-slate-100/90 text-slate-900 ring-1 ring-slate-200/80";
  }
  return "text-slate-600 hover:bg-slate-50 hover:text-slate-900";
}

function navIconClass(active: boolean, primaryHighlight: boolean): string {
  if (primaryHighlight && active) return "text-white";
  if (active) return "text-slate-700";
  return "text-slate-500";
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside
        className="no-print sticky top-0 flex h-screen w-[15rem] shrink-0 flex-col border-r border-slate-200/80 bg-white"
        aria-label="Main navigation"
      >
        <div className="border-b border-slate-100 px-5 py-5">
          <p className="text-[11px] font-semibold tracking-wide text-slate-500">CIO Office</p>
          <p className="mt-1 text-[15px] font-semibold tracking-tight text-slate-900">Strategic System</p>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3 py-5">
          {NAV_ITEMS.map((item) => {
            const active = item.isActive(pathname);
            const primary = item.href === PROJECTS_HREF;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${navLinkClass(active, primary)}`}
                aria-current={active ? "page" : undefined}
              >
                <span className={navIconClass(active, primary)}>{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
          <p className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Reports
          </p>
          {REPORT_NAV_ITEMS.map((item) => {
            const active = item.isActive(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${navLinkClass(active, false)}`}
                aria-current={active ? "page" : undefined}
              >
                <span className={navIconClass(active, false)}>{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
