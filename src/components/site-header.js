"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2, Menu, X } from "lucide-react";

export default function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <header className="site-header">
      <Link href="/" className="brand" aria-label="HostelSync home" onClick={closeMenu}>
        <span className="brand-mark"><Building2 size={20} /></span>
        <span>Hostel<span>Sync</span></span>
      </Link>
      <nav
        id="primary-navigation"
        className={`nav-links${menuOpen ? " open" : ""}`}
        aria-label="Main navigation"
      >
        <Link href="/rooms" onClick={closeMenu}>Rooms</Link>
        <Link href="/how-it-works" onClick={closeMenu}>How it works</Link>
        <Link href="/reviews" onClick={closeMenu}>Reviews</Link>
        <div className="mobile-nav-actions">
          <Link href="/login" className="btn btn-ghost" onClick={closeMenu}>Log in</Link>
          <Link href="/register" className="btn btn-primary" onClick={closeMenu}>Get started</Link>
        </div>
      </nav>
      <div className="header-actions">
        <Link href="/login" className="btn btn-ghost">Log in</Link>
        <Link href="/register" className="btn btn-primary">Get started</Link>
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
      </div>
    </header>
  );
}
