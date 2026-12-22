"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiPost } from "@/lib/apiClient";
import ResponsiveTables from "@/components/ResponsiveTables";
import type { Role } from "@prisma/client";

interface NavItem {
  href: string;
  label: string;
  icon: string;
}

const HR_NAV: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: "📊" },
  { href: "/admin/daily", label: "Daily Meal Roster", icon: "🍱" },
  { href: "/admin/employees", label: "Employees", icon: "👥" },
  { href: "/admin/payments", label: "Payments", icon: "💳" },
  { href: "/admin/settlement", label: "Settlement", icon: "🧾" },
  { href: "/admin/catering", label: "Catering & Menu", icon: "🚚" },
  { href: "/admin/expenses", label: "Expenses & Funds", icon: "💼" },
  { href: "/admin/meal-costs", label: "Meal Costs", icon: "📉" },
  { href: "/admin/reports", label: "Reports", icon: "📑" }
];

const SUPER_ADMIN_ONLY_NAV: NavItem[] = [
  { href: "/admin/calendar", label: "Calendar & Holidays", icon: "📅" },
  { href: "/admin/settings", label: "Settings", icon: "⚙️" },
  { href: "/admin/users", label: "Users & Access", icon: "👤" },
  { href: "/admin/audit", label: "Audit Log", icon: "🕵️" }
];

const HR_CALENDAR_NAV: NavItem[] = [{ href: "/admin/calendar", label: "Calendar & Holidays", icon: "📅" }];

const CATERING_NAV: NavItem[] = [{ href: "/catering/orders", label: "Orders & Delivery", icon: "🚚" }];

const EMPLOYEE_NAV: NavItem[] = [
  { href: "/dashboard", label: "Today's Meal", icon: "🍽" },
  { href: "/my-calendar", label: "Meal Calendar", icon: "📅" },
  { href: "/my-meals", label: "My Meals & Payments", icon: "🧾" }
];

const ACCOUNT_NAV: NavItem[] = [{ href: "/account/password", label: "Change Password", icon: "🔑" }];
const EMPLOYEE_ACCOUNT_NAV: NavItem[] = [{ href: "/account/alerts", label: "Meal Alarms", icon: "🔔" }, ...ACCOUNT_NAV];

/** The four or five places people use most, shown as tabs at the bottom of a phone (the rest live under "More"). */
const BOTTOM_NAV: Record<string, NavItem[]> = {
  EMPLOYEE: [
    { href: "/dashboard", label: "Today", icon: "🍽" },
    { href: "/my-calendar", label: "Calendar", icon: "📅" },
    { href: "/my-meals", label: "My Meals", icon: "🧾" }
  ],
  HR_ADMIN: [
    { href: "/admin/dashboard", label: "Home", icon: "📊" },
    { href: "/admin/daily", label: "Roster", icon: "🍱" },
    { href: "/admin/payments", label: "Payments", icon: "💳" },
    { href: "/admin/catering", label: "Catering", icon: "🚚" }
  ],
  SUPER_ADMIN: [
    { href: "/admin/dashboard", label: "Home", icon: "📊" },
    { href: "/admin/daily", label: "Roster", icon: "🍱" },
    { href: "/admin/payments", label: "Payments", icon: "💳" },
    { href: "/admin/catering", label: "Catering", icon: "🚚" }
  ],
  CATERING: [{ href: "/catering/orders", label: "Orders", icon: "🚚" }]
};

export default function Shell({
  role,
  name,
  children
}: {
  // Typed as the full Prisma `Role` so it never drifts out of sync with the schema.
  role: Role;
  name: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const baseNav = role === "EMPLOYEE" ? EMPLOYEE_NAV : role === "CATERING" ? CATERING_NAV : HR_NAV;
  const nav = role === "SUPER_ADMIN" ? [...baseNav, ...SUPER_ADMIN_ONLY_NAV] : role === "HR_ADMIN" ? [...baseNav, ...HR_CALENDAR_NAV] : baseNav;
  const bottomNav = BOTTOM_NAV[role] ?? [];
  const accountNav = role === "EMPLOYEE" ? EMPLOYEE_ACCOUNT_NAV : ACCOUNT_NAV;

  // The page title shown in the phone's top bar: the longest nav entry that matches the current URL.
  const current = [...nav, ...accountNav]
    .filter((item) => !!pathname && pathname.startsWith(item.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const pageTitle = current ? current.label : "Meal System";

  // Close the drawer automatically whenever the route changes, and lock background scroll while it is open.
  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  async function logout() {
    await apiPost("/api/auth/logout");
    router.push("/login");
    router.refresh();
  }

  const consoleLabel =
    role === "EMPLOYEE" ? "Employee Portal" : role === "CATERING" ? "Catering Vendor Portal" : role === "SUPER_ADMIN" ? "Super Admin Console" : "HR / Admin Console";
  const initial = (name || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen flex">
      <ResponsiveTables />

      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-60 flex-col bg-ink-950 text-white shrink-0">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <img src="/brand/logo.png" alt="Smile Food Products Limited" className="w-9 h-9 shrink-0" />
          <div className="min-w-0">
            <div className="text-base font-semibold truncate">Meal &amp; Cost Management</div>
            <div className="text-xs text-white/50 mt-0.5 truncate">Smile Food Products Limited</div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {nav.map((item) => (
            <NavLink key={item.href} item={item} active={!!pathname?.startsWith(item.href)} />
          ))}
        </nav>
        <div className="px-3 py-3 border-t border-white/10 space-y-1">
          {accountNav.map((item) => (
            <NavLink key={item.href} item={item} active={!!pathname?.startsWith(item.href)} />
          ))}
        </div>
        <div className="px-5 py-3 border-t border-white/10 text-[11px] leading-snug text-white/40">
          <div>Developed by the IT Department, Smile Food Products Limited</div>
          <div>Designed &amp; Developed by Md. Shanjeed Saif, Officer &ndash; IT</div>
        </div>
      </aside>

      {/* Mobile slide-in drawer + backdrop ("More") */}
      <div
        className={`md:hidden fixed inset-0 z-40 bg-ink-950/50 transition-opacity ${menuOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden={!menuOpen}
      />
      <aside
        className={`md:hidden fixed inset-y-0 right-0 z-50 w-72 max-w-[85vw] flex flex-col bg-ink-950 text-white transition-transform duration-200 ${
          menuOpen ? "translate-x-0" : "translate-x-full"
        }`}
        style={{ paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-brand-600 flex items-center justify-center text-base font-semibold shrink-0">{initial}</div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{name}</div>
              <span className="badge bg-white/10 text-white/80 mt-1">{role.replaceAll("_", " ")}</span>
            </div>
          </div>
          <button className="p-2 -mr-2 text-white/70 hover:text-white" onClick={() => setMenuOpen(false)} aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {nav.map((item) => (
            <NavLink key={item.href} item={item} active={!!pathname?.startsWith(item.href)} onClick={() => setMenuOpen(false)} />
          ))}
        </nav>
        <div className="px-3 py-3 border-t border-white/10 space-y-1">
          {accountNav.map((item) => (
            <NavLink key={item.href} item={item} active={!!pathname?.startsWith(item.href)} onClick={() => setMenuOpen(false)} />
          ))}
          <button className="w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium text-red-300 hover:bg-white/10" onClick={logout}>
            <span aria-hidden>🚪</span> Logout
          </button>
        </div>
        <div className="px-5 py-3 border-t border-white/10 text-[11px] leading-snug text-white/40">
          <div>Developed by the IT Department, Smile Food Products Limited</div>
          <div>Designed &amp; Developed by Md. Shanjeed Saif, Officer &ndash; IT</div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar: an app bar on phones (logo + page title + profile), the console header on desktop */}
        <header className="border-b border-ink-100 bg-white sticky top-0 z-30" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
          <div className="h-14 md:h-16 flex items-center justify-between px-3 sm:px-4 md:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/brand/logo.png" alt="Smile Food Products Limited" className="md:hidden w-8 h-8 shrink-0" />
              <span className="md:hidden font-semibold text-ink-900 truncate">{pageTitle}</span>
              <span className="hidden md:block text-sm text-ink-500 truncate">{consoleLabel}</span>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <span className="hidden md:inline text-sm font-medium text-ink-800 truncate max-w-[10rem]">{name}</span>
              <span className="hidden md:inline badge bg-ink-100 text-ink-600">{role.replaceAll("_", " ")}</span>
              <button className="hidden md:inline-flex btn btn-ghost" onClick={logout}>
                Logout
              </button>
              <button
                className="md:hidden w-9 h-9 rounded-full bg-brand-600 text-white text-sm font-semibold flex items-center justify-center"
                onClick={() => setMenuOpen(true)}
                aria-label="Open menu"
              >
                {initial}
              </button>
            </div>
          </div>
        </header>
        <main className="flex-1 p-3 sm:p-4 md:p-6 max-w-7xl w-full mx-auto overflow-x-hidden app-main">{children}</main>
      </div>

      {/* Bottom tab bar (phones only) */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-ink-100"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        aria-label="Main"
      >
        <div className="flex items-stretch justify-around">
          {bottomNav.map((item) => {
            const active = !!pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-16 text-[11px] font-medium select-none ${active ? "text-brand-600" : "text-ink-500"}`}
              >
                <span className={`text-xl leading-none transition-transform ${active ? "scale-110" : ""}`} aria-hidden>
                  {item.icon}
                </span>
                <span>{item.label}</span>
                <span className={`h-0.5 w-6 rounded-full ${active ? "bg-brand-600" : "bg-transparent"}`} />
              </Link>
            );
          })}
          <button className="flex-1 flex flex-col items-center justify-center gap-0.5 h-16 text-[11px] font-medium text-ink-500 select-none" onClick={() => setMenuOpen(true)}>
            <span className="text-xl leading-none" aria-hidden>☰</span>
            <span>More</span>
            <span className="h-0.5 w-6 rounded-full bg-transparent" />
          </button>
        </div>
      </nav>
    </div>
  );
}

function NavLink({ item, active, onClick }: { item: NavItem; active: boolean; onClick?: () => void }) {
  return (
    <Link
      href={item.href}
      onClick={onClick}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${active ? "bg-brand-600 text-white" : "text-white/70 hover:bg-white/10"}`}
    >
      <span aria-hidden>{item.icon}</span>
      {item.label}
    </Link>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </svg>
  );
}
