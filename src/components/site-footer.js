import Link from "next/link";
import { Building2 } from "lucide-react";

export default function SiteFooter() {
  return (
    <footer className="footer">
      <div className="footer-brand">
        <Link href="/" className="brand light">
          <span className="brand-mark"><Building2 size={20} /></span>
          <span>Hostel<span>Sync</span></span>
        </Link>
        <p>Smart accommodation. Seamless living.</p>
      </div>
      <div className="footer-links">
        <div><strong>Platform</strong><Link href="/rooms">Rooms</Link><Link href="/dashboard">Admin</Link></div>
        <div><strong>Company</strong><Link href="/how-it-works">How it works</Link><Link href="/reviews">Reviews</Link></div>
        <div><strong>Support</strong><Link href="/login">Sign in</Link><a href="mailto:support@hostelsync.app">Contact support</a></div>
      </div>
    </footer>
  );
}
