import { Star } from "lucide-react";
import SiteFooter from "@/components/site-footer";
import SiteHeader from "@/components/site-header";

export const metadata = { title: "Student Reviews" };

export default function ReviewsPage() {
  return (
    <>
    <main className="info-page">
      <SiteHeader />
      <section className="info-content reviews-content">
        <span className="section-kicker">Student experiences</span>
        <h1>Reviews</h1>
        <p className="info-intro">Hear from students who have used HostelSync to explore and arrange their accommodation.</p>
        <article className="student-review">
          <div className="review-stars" aria-label="5 out of 5 stars">
            {Array.from({ length: 5 }, (_, index) => <Star key={index} size={16} fill="currentColor" />)}
          </div>
          <blockquote>
            “HostelSync made finding accommodation incredibly easy. I could see the room, check availability, and complete my reservation without any stress.”
          </blockquote>
          <div className="review-author">
            <div className="author-avatar">EA</div>
            <div><strong>Emmanuel A.</strong><span>University of Ghana</span></div>
          </div>
        </article>
      </section>
    </main>
    <SiteFooter />
    </>
  );
}
