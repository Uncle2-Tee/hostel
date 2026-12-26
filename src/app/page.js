import Link from "next/link";
import Image from "next/image";
import SiteFooter from "@/components/site-footer";
import SiteHeader from "@/components/site-header";
import AvailableRoomCount from "@/components/available-room-count";
import AccommodatedStudents from "@/components/accommodated-students";
import { rooms } from "@/data/hostels";
import {
  ArrowRight,
  BedDouble,
  CirclePlay,
  Coins,
  MapPin,
  ShieldCheck,
} from "lucide-react";

const mobileBenefits = [
  { icon: ShieldCheck, title: "Safe & Secure", description: "24/7 security", tone: "green" },
  { icon: Coins, title: "Affordable", description: "Student-friendly rates", tone: "gold" },
  { icon: MapPin, title: "Prime Location", description: "In Accra", tone: "blue" },
];

const desktopHeroImage =
  "https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1400&q=88";
const mobileHeroImage = "/images/mobile-hostel-hero.png";

export default function Home() {
  const initialAvailableRoomCount = new Set(
    rooms.filter((room) => room.status === "available").map((room) => room.roomId)
  ).size;
  const featuredRooms = Array.from(
    new Map(rooms.map((room) => [room.roomId, room])).values()
  ).slice(0, 2);

  return (
    <>
      <main className="home-page">
        <SiteHeader />

        <section className="hero">
          <div className="hero-copy">
            <div className="hero-verification"><span>Verified</span> Student Accommodation</div>
            <h1>Find a place to call <em>home.</em></h1>
            <p className="hero-description-desktop">Explore our rooms, check real-time availability, and reserve your space with confidence.</p>
            <p className="hero-description-mobile">Comfortable, secure and affordable hostel rooms for students in Accra.</p>

            <div className="hero-hostel-location">
              <MapPin size={19} aria-hidden="true" />
              <span>Accra</span>
            </div>

            <AccommodatedStudents />
            <div className="hero-actions">
              <Link href="/rooms" className="btn btn-primary">
                <BedDouble className="hero-cta-icon" size={22} aria-hidden="true" />
                <span>Browse available rooms</span>
                <ArrowRight size={19} aria-hidden="true" />
              </Link>
              <Link href="/how-it-works" className="btn btn-ghost">
                <CirclePlay size={19} aria-hidden="true" />
                <span>How it works</span>
              </Link>
            </div>
          </div>

          <section className="home-benefits" aria-label="Hostel benefits">
            {mobileBenefits.map(({ icon: Icon, title, description, tone }) => (
              <div className="home-benefit" key={title}>
                <span className={`home-benefit-icon ${tone}`}>
                  <Icon size={28} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <strong>{title}</strong>
                <span>{description}</span>
              </div>
            ))}
          </section>

          <div className="hero-visual">
            <div className="hero-image">
              <picture>
                <source media="(max-width: 620px)" srcSet={mobileHeroImage} />
                <Image
                  src={desktopHeroImage}
                  alt="A hostel bedroom with metal bunk beds and large windows"
                  fill
                  sizes="(max-width: 900px) 100vw, 49vw"
                  loading="eager"
                />
              </picture>
            </div>
          </div>

          <Link
            href="/rooms"
            className="availability-card"
            aria-label="Browse rooms and check live availability"
          >
            <span className="availability-icon"><BedDouble size={34} aria-hidden="true" /></span>
            <div className="availability-copy">
              <div className="availability-head">
                <span className="live-dot" />
                <span>Live availability</span>
              </div>
              <AvailableRoomCount initialCount={initialAvailableRoomCount} />
            </div>
            <ArrowRight className="availability-arrow" size={25} aria-hidden="true" />
            <div className="availability-status">
              <span><i className="status-dot green" />Available</span>
              <span><i className="status-dot yellow" />Reserved</span>
              <span><i className="status-dot red" />Paid</span>
            </div>
          </Link>

          <div className="hero-actions hero-actions-mobile">
            <Link href="/rooms" className="btn btn-primary">
              <BedDouble className="hero-cta-icon" size={22} aria-hidden="true" />
              <span>Browse available rooms</span>
              <ArrowRight size={19} aria-hidden="true" />
            </Link>
            <Link href="/how-it-works" className="btn btn-ghost">
              <CirclePlay size={19} aria-hidden="true" />
              <span>How it works</span>
            </Link>
          </div>
        </section>

        <section className="mobile-home-extras" aria-label="Featured rooms">
          <section className="home-room-section" aria-labelledby="home-rooms-heading">
            <div className="home-room-heading">
              <h2 id="home-rooms-heading">Explore Our Rooms</h2>
              <Link href="/rooms">
                View All <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
            <div className="home-room-grid">
              {featuredRooms.map((room) => (
                <Link
                  href="/rooms"
                  className="home-room-preview"
                  key={room.id}
                  aria-label={`Browse ${room.type} Room ${room.roomNumber}`}
                >
                  <div className="home-room-image">
                    <Image
                      src={room.image}
                      alt={`${room.type} room ${room.roomNumber} at Tripple Blessed Hostel`}
                      fill
                      sizes="(max-width: 620px) 44vw, 1px"
                    />
                  </div>
                  <div className="home-room-details">
                    <strong>{room.type} Room</strong>
                    <span>Room {room.roomNumber} · {room.blockName}</span>
                    <span className="home-room-price">
                      <strong>GHS {room.price.toLocaleString()}</strong>
                      <i><ArrowRight size={16} aria-hidden="true" /></i>
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </section>
      </main>
      <SiteFooter className="home-footer" />
    </>
  );
}
