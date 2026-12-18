export default function BookingLoading() {
  return (
    <main className="booking-page" aria-busy="true">
      <div className="booking-content">
        <div className="booking-layout">
          <article className="booking-room-card">
            <span className="page-skeleton booking-loading-image" />
            <div className="booking-room-info">
              <span className="page-skeleton rooms-loading-line" />
              <span className="page-skeleton rooms-loading-line rooms-loading-line-short" />
            </div>
          </article>
          <section className="booking-card">
            <span className="page-skeleton rooms-loading-line" />
            <span className="page-skeleton rooms-loading-line rooms-loading-line-short" />
            <span className="page-skeleton booking-loading-input" />
            <span className="page-skeleton booking-loading-input" />
          </section>
        </div>
      </div>
    </main>
  );
}
