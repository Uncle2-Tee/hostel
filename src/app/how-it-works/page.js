import Link from "next/link";
import { CalendarDays, CheckCircle2, Search } from "lucide-react";
import SiteFooter from "@/components/site-footer";
import SiteHeader from "@/components/site-header";

export const metadata = { title: "How It Works" };

const steps = [
  {
    icon: Search,
    number: "01",
    title: "Explore rooms",
    description:
      "Browse room photos and check each room's current availability.",
  },
  {
    icon: CalendarDays,
    number: "02",
    title: "Reserve your space",
    description:
      "Choose an available room or bed space and submit your reservation details. Unpaid reservations expire after 48 hours (2 days).",
  },
  {
    icon: CheckCircle2,
    number: "03",
    title: "Confirm your stay",
    description:
      "Review your accommodation details and follow the hostel's instructions for payment and check-in.",
  },
];

export default function HowItWorksPage() {
  return (
    <>
    <main className="info-page">
      <SiteHeader />
      <section className="info-content">
        <span className="section-kicker">Simple and secure</span>
        <h1 className="how-it-works-title">How Tripple Blessed Hostel works</h1>
        <p className="info-intro">Find and arrange your student accommodation in three straightforward steps.</p>
        <div className="info-step-grid">
          {steps.map(({ icon: Icon, number, title, description }) => (
            <article className="info-step-card" key={number}>
              <span className="process-number">{number}</span>
              <div className="process-icon"><Icon size={22} /></div>
              <h2>{title}</h2>
              <p>{description}</p>
            </article>
          ))}
        </div>
        <Link href="/rooms" className="btn btn-primary info-action">Browse rooms</Link>
      </section>
    </main>
    <SiteFooter />
    </>
  );
}
