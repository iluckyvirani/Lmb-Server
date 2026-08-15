import type { Service } from "./serviceTypes";

/** In-memory services catalog (mock — no Neon tables). */
export const MOCK_SERVICES: Service[] = [
  {
    id: "s-wedding-bar",
    slug: "luxury-wedding-bartending",
    title: "Luxury Wedding Bartending",
    vendorId: "v-lmb",
    category: "wedding",
    priceFrom: 45000,
    durationHours: 6,
    locationCoverage: ["Delhi NCR", "Agra", "Jaipur", "Chandigarh"],
    images: ["/assets/banner_glassware.png", "/assets/cat_mixing_tools.png"],
    includes: [
      "2–4 professional bartenders",
      "Signature bride & groom cocktails",
      "Bar setup & glassware styling",
      "Menu consultation",
    ],
    rating: 4.9,
    bookingLeadDays: 14,
    description:
      "Elegant wedding bar service with tailored menus and polished presentation.",
    details:
      "Luxury wedding bartending built around your reception timeline across Delhi NCR and nearby cities.",
    featured: true,
  },
  {
    id: "s-wedding-package",
    slug: "full-wedding-bar-package",
    title: "Full Wedding Bar Package",
    vendorId: "v-lmb",
    category: "wedding",
    priceFrom: 125000,
    durationHours: 8,
    locationCoverage: ["Delhi NCR", "Agra", "Jaipur", "Udaipur"],
    images: ["/assets/banner_molecular.png"],
    includes: ["Molecular + classic stations", "Full staffing", "Tasting session"],
    rating: 5,
    bookingLeadDays: 30,
    description: "End-to-end wedding bar — from tasting to late-night last call.",
    featured: true,
  },
  {
    id: "s-kitty",
    slug: "kitty-party-bar-service",
    title: "Kitty Party Bar Service",
    vendorId: "v-lmb",
    category: "kitty-party",
    priceFrom: 12000,
    durationHours: 3,
    locationCoverage: ["Delhi NCR", "Agra", "Jaipur"],
    images: ["/assets/banner_glassware.png"],
    includes: ["Mocktail & cocktail station", "1 bartender", "Light garnish setup"],
    rating: 4.7,
    bookingLeadDays: 5,
    description: "Chic kitty-party bars with elegant serves and easy hosting.",
    featured: true,
  },
  {
    id: "s-birthday",
    slug: "birthday-cocktail-experience",
    title: "Birthday Cocktail Experience",
    vendorId: "v-lmb",
    category: "birthday",
    priceFrom: 18000,
    durationHours: 4,
    locationCoverage: ["Delhi NCR", "Mumbai", "Bengaluru"],
    images: ["/assets/banner_kits.png"],
    includes: ["Signature birthday cocktail", "2 bartenders", "Photo-ready garnish"],
    rating: 4.8,
    bookingLeadDays: 7,
    description: "Birthday bar pop-up with signature drinks and host-friendly flow.",
    featured: true,
  },
  {
    id: "s-corporate",
    slug: "corporate-networking-bar",
    title: "Corporate Networking Bar",
    vendorId: "v-lmb",
    category: "corporate",
    priceFrom: 35000,
    durationHours: 3,
    locationCoverage: ["Delhi NCR", "Mumbai", "Hyderabad", "Bengaluru"],
    images: ["/assets/banner_kits.png"],
    includes: ["Branded menus", "2–3 bartenders", "Non-alc options"],
    rating: 4.6,
    bookingLeadDays: 10,
    description: "Polished networking bars for launches, offsites, and conferences.",
  },
  {
    id: "s-molecular",
    slug: "molecular-bar-activation",
    title: "Molecular Bar Activation",
    vendorId: "v-lmb",
    category: "molecular-bar",
    priceFrom: 55000,
    durationHours: 4,
    locationCoverage: ["Delhi NCR", "Mumbai"],
    images: ["/assets/banner_molecular.png"],
    includes: ["Smoke & foam station", "Chemist-style plating", "2 specialists"],
    rating: 4.9,
    bookingLeadDays: 14,
    description: "Theatre-forward molecular cocktails for premium events.",
    featured: true,
  },
  {
    id: "s-dj",
    slug: "dj-and-bar-combo",
    title: "DJ + Bar Combo",
    vendorId: "v-lmb",
    category: "dj",
    priceFrom: 28000,
    durationHours: 5,
    locationCoverage: ["Delhi NCR", "Jaipur"],
    images: ["/assets/banner_glassware.png"],
    includes: ["DJ set", "1 bartender", "Basic lighting cues"],
    rating: 4.5,
    bookingLeadDays: 7,
    description: "Music and bar paired for house parties and club nights.",
  },
  {
    id: "s-workshop",
    slug: "home-bartender-workshop",
    title: "Home Bartender Workshop",
    vendorId: "v-lmb",
    category: "workshops",
    priceFrom: 4500,
    durationHours: 2,
    locationCoverage: ["Delhi NCR", "Bengaluru"],
    images: ["/assets/banner_kits.png"],
    includes: ["3 recipes", "Tools demo", "Take-home cards"],
    rating: 4.8,
    bookingLeadDays: 3,
    description: "Hands-on cocktail class for hosts and hobbyists.",
  },
];

export const SERVICE_CATEGORIES = [
  { slug: "wedding", label: "Wedding" },
  { slug: "kitty-party", label: "Kitty party" },
  { slug: "birthday", label: "Birthday" },
  { slug: "catering", label: "Catering" },
  { slug: "dj", label: "DJ" },
  { slug: "molecular-bar", label: "Molecular bar" },
  { slug: "bartending", label: "Bartending" },
  { slug: "corporate", label: "Corporate" },
  { slug: "workshops", label: "Workshops" },
];

/** Vendor service enablement (mock). Default: all enabled for known vendors. */
export const vendorServiceFlags = new Map<string, Record<string, boolean>>();

export type MockBooking = {
  id: string;
  createdAt: string;
  serviceId: string;
  serviceSlug: string;
  serviceTitle: string;
  serviceCategory?: string;
  vendorId: string;
  vendorName: string;
  customerName: string;
  customerPhone: string;
  preferredDate: string;
  address: Record<string, string>;
  paymentMethod: string;
  amount: number;
  status: string;
  statusLabel: string;
  timeline: { status: string; label: string; at: string; done: boolean }[];
  note?: string;
  /** Lead assignment — LMB self or verified service partner */
  assignedTo: "lmb" | string;
  assignedName: string;
};

export const mockBookings: MockBooking[] = [];

export function buildServiceTimeline(createdAt: string) {
  return [
    { status: "booked", label: "Booked", at: createdAt, done: true },
    { status: "vendor_confirmed", label: "Vendor confirmed", at: "", done: false },
    { status: "team_assigned", label: "Team assigned", at: "", done: false },
    { status: "completed", label: "Completed", at: "", done: false },
  ];
}

export const BOOKING_ADVANCE: Record<string, string> = {
  booked: "vendor_confirmed",
  vendor_confirmed: "team_assigned",
  team_assigned: "completed",
};

export function bookingStatusLabel(status: string) {
  const map: Record<string, string> = {
    booked: "Booked",
    vendor_confirmed: "Vendor confirmed",
    team_assigned: "Team assigned",
    completed: "Completed",
    cancelled: "Cancelled",
  };
  return map[status] ?? status;
}
