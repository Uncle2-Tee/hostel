import Link from "next/link";
import Image from "next/image";
import SiteFooter from "@/components/site-footer";
import SiteHeader from "@/components/site-header";
import AvailableRoomCount from "@/components/available-room-count";
import { rooms } from "@/data/hostels";
import {
  ArrowRight,
  MapPin,
  ShieldCheck,
  Star,
} from "lucide-react";

export default function Home() {
  const initialAvailableRoomCount = new Set(
    rooms.filter((room) => room.status === "available").map((room) => room.roomId)
  ).size;

  return (
    <>
    <main>
      <SiteHeader />

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><ShieldCheck size={15} /> Verified student accommodation</div>
          <h1>Find a place to call <em>home.</em></h1>
          <p>Explore our rooms, check real-time availability, and reserve your space with confidence.</p>

          <div className="hero-actions">
            <Link href="/rooms" className="btn btn-primary">
              Browse available rooms <ArrowRight size={17} />
            </Link>
            <Link href="/how-it-works" className="btn btn-ghost">How it works</Link>
          </div>
          <div className="hero-hostel-location">
            <MapPin size={17} aria-hidden="true" />
            <span><strong>Golden Heights</strong> · East Legon, Accra</span>
          </div>

          <div className="hero-trust">
            <div className="avatar-stack" aria-hidden="true">
              <span>AK</span><span>JM</span><span>SA</span>
            </div>
            <div>
              <div className="stars"><Star size={13} fill="currentColor" /><Star size={13} fill="currentColor" /><Star size={13} fill="currentColor" /><Star size={13} fill="currentColor" /><Star size={13} fill="currentColor" /></div>
              <p>Trusted by 12,000+ students</p>
            </div>
          </div>
        </div>

        <div className="hero-visual">
          <div className="hero-image">
            <Image
              src="https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1400&q=88"
              alt="Modern student accommodation lounge"
              fill
              sizes="(max-width: 900px) 100vw, 49vw"
              priority
            />
          </div>
          <div className="availability-card">
            <div className="availability-head">
              <span className="live-dot" />
              <span>Live availability</span>
            </div>
            <AvailableRoomCount initialCount={initialAvailableRoomCount} />
            <div className="availability-status">
              <span><i className="status-dot green" />Available</span>
              <span><i className="status-dot yellow" />Reserved</span>
              <span><i className="status-dot red" />Paid</span>
            </div>
          </div>
        </div>
      </section>

    </main>
    <SiteFooter className="home-footer" />
    </>
  );
}
