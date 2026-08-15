export type Service = {
  id: string;
  slug: string;
  title: string;
  vendorId: string;
  category: string;
  priceFrom: number;
  durationHours: number;
  locationCoverage: string[];
  images: string[];
  gallery?: string[];
  includes: string[];
  rating: number;
  bookingLeadDays: number;
  description: string;
  details?: string;
  featured?: boolean;
};
