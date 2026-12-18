export default function HowItWorksLoading() {
  return (
    <main className="info-page" aria-busy="true">
      <div className="info-content">
        <span className="page-skeleton rooms-loading-title" />
        <span className="page-skeleton rooms-loading-line" />
        <span className="page-skeleton rooms-loading-line rooms-loading-line-short" />
      </div>
    </main>
  );
}
