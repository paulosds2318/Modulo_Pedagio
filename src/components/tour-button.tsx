"use client";

import { openTour } from "@/components/tour";

export function TourButton() {
  return (
    <button type="button" className="button secondary" onClick={openTour}>
      Rever o tour guiado
    </button>
  );
}
