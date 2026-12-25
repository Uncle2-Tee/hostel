"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BedDouble,
  Building2,
  CalendarCheck,
  Home,
  Layers,
  LogOut,
  Menu,
  X,
} from "lucide-react";

export default function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const pathname = usePathname();

  const navItems = [
    { href: "/", label: "Home" },
    { href: "/rooms", label: "Rooms" },
    { href: "/how-it-works", label: "How it works" },
    { href: "/student", label: "Request" },
  ];
  const mobileNavItems = [
    { href: "/", label: "Home", icon: Home },
    { href: "/rooms", label: "Rooms", icon: BedDouble },
    { href: "/how-it-works", label: "How it works", icon: Layers },
    { href: "/student", label: "Request", icon: CalendarCheck },
  ];

  function closeMenu() {
    setMenuOpen(false);
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError("");

    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not sign out.");
      window.location.replace("/login");
    } catch (error) {
      setSignOutError(error.message || "Could not sign out.");
      setSigningOut(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <Link href="/" className="brand" aria-label="Tripple Blessed Hostel home" onClick={closeMenu}>
          <span className="brand-mark"><Building2 size={20} /></span>
          <span className="brand-copy">
            <span className="brand-name">Tripple <span>Blessed Hostel</span></span>
            <span className="brand-tagline">Student Accommodation</span>
          </span>
        </Link>
        <nav
          id="primary-navigation"
          className={`nav-links${menuOpen ? " open" : ""}`}
          aria-label="Main navigation"
        >
          {navItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== "/" && pathname.startsWith(`${item.href}/`));

            return (
              <Link
                key={item.href}
                href={item.href}
                className={isActive ? "nav-link-active" : undefined}
                aria-current={isActive ? "page" : undefined}
                onClick={closeMenu}
              >
                {item.label}
              </Link>
            );
          })}
          <div className="mobile-nav-actions">
            <button className="btn btn-ghost site-header-logout" type="button" onClick={signOut} disabled={signingOut}>
              <LogOut size={16} aria-hidden="true" />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </nav>
        <div className="header-actions">
          {signOutError && <span className="site-header-error" role="alert">{signOutError}</span>}
          <button className="btn btn-ghost site-header-logout" type="button" onClick={signOut} disabled={signingOut}>
            <LogOut size={16} aria-hidden="true" />
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
          <button
            className="menu-button"
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="primary-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <button
            className="site-header-mobile-logout"
            type="button"
            onClick={signOut}
            disabled={signingOut}
            aria-label={signingOut ? "Signing out" : "Sign out"}
            title={signingOut ? "Signing out" : "Sign out"}
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {mobileNavItems.map(({ href, label, icon: Icon }) => {
          const isActive =
            pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

          return (
            <Link
              key={href}
              href={href}
              className={`mobile-bottom-link${isActive ? " active" : ""}`}
              aria-current={isActive ? "page" : undefined}
            >
              <Icon size={22} strokeWidth={2.2} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
