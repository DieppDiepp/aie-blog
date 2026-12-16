import Link from "next/link";
import type { ReactNode } from "react";
import StudioLight from "./StudioLight";
import "./author-room.css";

// Anchor each control to the same drawing coordinates as the lamp and LEDs.
// The entire plate crops as a unit when a phone is rotated.
export default function AuthorRoom({
  children,
  extract,
  cue,
}: {
  children: ReactNode;
  extract: () => void;
  cue: () => void;
}) {
  return (
    <div className="author-room">
      <div className="author-plate">
        {children}
        <StudioLight />
        <nav
          className="desk-hotspots"
          aria-label="Thiết bị trong phòng"
          onClick={cue}
        >
          <button type="button" className="desk-rack" onClick={extract}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M3 4h18v6H3zM3 14h18v6H3zM6 7h2m-2 10h2m6-10h4m-4 10h4" />
            </svg>
            Kho 3D
          </button>
          <Link className="desk-source" href="/projects" prefetch={false}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16" />
            </svg>
            Dự án
          </Link>
          <Link className="desk-graph" href="/graph" prefetch={false}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="m7 8 9 7m-8 2 8-8" />
              <circle cx="5" cy="6" r="3" />
              <circle cx="18" cy="7" r="3" />
              <circle cx="18" cy="17" r="3" />
              <circle cx="6" cy="18" r="2" />
            </svg>
            Đồ thị
          </Link>
        </nav>
      </div>
    </div>
  );
}
