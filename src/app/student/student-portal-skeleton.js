export default function StudentPortalSkeleton() {
  return (
    <section className="info-content student-portal">
      <span className="section-kicker">Request</span>
      <h1>Maintenance request</h1>
      <p className="info-intro">Describe a maintenance issue and send it to the hostel team.</p>
      <div className="student-maintenance-layout">
        <section className="student-maintenance-card" aria-hidden="true">
          <span className="page-skeleton student-skeleton-heading" />
          <span className="page-skeleton student-skeleton-copy" />
          <span className="page-skeleton student-skeleton-field" />
          <span className="page-skeleton student-skeleton-field student-skeleton-field-tall" />
          <span className="page-skeleton student-skeleton-button" />
        </section>
      </div>
    </section>
  );
}
