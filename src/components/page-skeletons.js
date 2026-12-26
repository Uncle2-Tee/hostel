export function LoginPageSkeleton() {
  return (
    <main aria-busy="true">
      <section className="login-page signin-page">
        <div className="login-card signin-card login-skeleton-card">
          <div className="login-brand-mark login-skeleton-mark" aria-hidden="true">
            <span className="page-skeleton" />
          </div>
          <div className="page-skeleton login-skeleton-title" aria-hidden="true" />
          <div className="page-skeleton login-skeleton-subtitle" aria-hidden="true" />
          <div className="login-input-wrap" aria-hidden="true">
            <span className="page-skeleton login-skeleton-input" />
          </div>
          <div className="login-input-wrap" aria-hidden="true">
            <span className="page-skeleton login-skeleton-input" />
          </div>
          <div className="page-skeleton login-skeleton-aux" aria-hidden="true" />
          <div className="page-skeleton login-skeleton-submit" aria-hidden="true" />
          <div className="page-skeleton login-skeleton-link" aria-hidden="true" />
          <span className="page-skeleton-status" role="status">Loading sign-in</span>
        </div>
      </section>
    </main>
  );
}

export function BookingPageSkeleton({
  loadingLabel = "Loading room details",
  actionLabel,
}) {
  return (
    <main className="booking-page" aria-busy="true">
      <div className="booking-content">
        <span className="page-skeleton-status" role="status">{loadingLabel}</span>
        <div className="page-skeleton booking-skeleton-back" aria-hidden="true" />
        <div className="booking-layout">
          <article className="booking-room-card" aria-hidden="true">
            <div className="booking-room-image">
              <span className="page-skeleton booking-skeleton-image" />
            </div>
            <div className="booking-room-info">
              <span className="page-skeleton booking-skeleton-status" />
              <span className="page-skeleton booking-skeleton-title" />
              <span className="page-skeleton booking-skeleton-copy" />
              <span className="page-skeleton booking-skeleton-price" />
            </div>
          </article>
          <section className="booking-card booking-skeleton-form">
            <div aria-hidden="true">
              <span className="page-skeleton booking-skeleton-kicker" />
              <span className="page-skeleton booking-skeleton-form-title" />
              <span className="page-skeleton booking-skeleton-copy" />
              <span className="page-skeleton booking-skeleton-field" />
              <span className="page-skeleton booking-skeleton-field" />
            </div>
            {actionLabel && (
              <button className="btn btn-primary booking-skeleton-action" type="button" disabled>
                {actionLabel}
              </button>
            )}
            {!actionLabel && <span className="page-skeleton booking-skeleton-submit" aria-hidden="true" />}
            <span className="page-skeleton booking-skeleton-note" aria-hidden="true" />
          </section>
        </div>
      </div>
    </main>
  );
}

export function PaymentStatusSkeleton() {
  return (
    <main className="booking-page" aria-busy="true">
      <div className="booking-content">
        <span className="page-skeleton-status" role="status">Checking payment status</span>
        <section className="payment-card payment-status-skeleton" aria-hidden="true">
          <span className="page-skeleton booking-skeleton-kicker" />
          <span className="page-skeleton payment-skeleton-title" />
          <span className="page-skeleton payment-skeleton-copy" />
          <span className="page-skeleton payment-skeleton-copy payment-skeleton-copy-short" />
          <span className="page-skeleton payment-skeleton-button" />
        </section>
      </div>
    </main>
  );
}
