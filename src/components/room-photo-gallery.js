"use client";

import { useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";

const fallbackRoomImage =
  "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85";

export default function RoomPhotoGallery({ images, image, alt, compact = false }) {
  const uploadedPhotos = Array.isArray(images)
    ? [...new Set(images.filter((image) => typeof image === "string" && image.trim()))]
    : [];
  const fallback = typeof image === "string" && image.trim() ? image : fallbackRoomImage;
  const photos = uploadedPhotos.length ? uploadedPhotos : [fallback];
  const [selectedIndex, setSelectedIndex] = useState(0);
  const currentIndex = selectedIndex % photos.length;

  function selectPreviousPhoto() {
    setSelectedIndex((index) => (index - 1 + photos.length) % photos.length);
  }

  function selectNextPhoto() {
    setSelectedIndex((index) => (index + 1) % photos.length);
  }

  return (
    <div className={`room-photo-gallery${compact ? " room-photo-gallery-compact" : ""}`}>
      <div className="room-photo-gallery-main">
        <Image
          src={photos[currentIndex]}
          alt={alt}
          fill
          sizes={compact ? "(max-width: 700px) 100vw, 180px" : "(max-width: 760px) 100vw, 50vw"}
          loading="eager"
        />
        {photos.length > 1 && (
          <>
            <div className="room-photo-gallery-controls">
              <button type="button" onClick={selectPreviousPhoto} aria-label="Show previous room photo">
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <button type="button" onClick={selectNextPhoto} aria-label="Show next room photo">
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </div>
            <span className="room-photo-gallery-count" aria-live="polite">
              {currentIndex + 1} / {photos.length}
            </span>
          </>
        )}
      </div>
      {!compact && photos.length > 1 && (
        <div className="room-photo-gallery-thumbnails" aria-label="Choose a room photo">
          {photos.map((photo, index) => (
            <button
              className={index === currentIndex ? "active" : ""}
              type="button"
              key={photo}
              aria-label={`Show room photo ${index + 1}`}
              aria-pressed={index === currentIndex}
              onClick={() => setSelectedIndex(index)}
            >
              <Image src={photo} alt="" width={80} height={56} sizes="80px" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
