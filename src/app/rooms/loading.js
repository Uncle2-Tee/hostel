export default function RoomsLoading() {
  return (
    <main className="rooms-page" aria-busy="true">
      <div className="rooms-content">
        <span className="page-skeleton rooms-loading-title" />
        <div className="rooms-list" aria-hidden="true">
          {[1, 2, 3, 4].map((item) => (
            <article className="room-result" key={item}>
              <span className="page-skeleton rooms-loading-image" />
              <div className="room-result-body">
                <span className="page-skeleton rooms-loading-line" />
                <span className="page-skeleton rooms-loading-line rooms-loading-line-short" />
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
