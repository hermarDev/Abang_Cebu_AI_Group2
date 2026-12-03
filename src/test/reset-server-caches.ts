import { afterEach } from "vitest";
import { invalidateLandlordPortfolioCache, resetSignedPhotoCache } from "@/server/landlord-portfolio-cache";

afterEach(() => {
  invalidateLandlordPortfolioCache();
  resetSignedPhotoCache();
});
