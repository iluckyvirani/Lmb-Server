/* eslint-disable @typescript-eslint/no-explicit-any */

export function mapVendor(row: any, counts?: { products?: number; services?: number }) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    logo: row.logo ?? "",
    bio: row.bio ?? "",
    city: row.city ?? "",
    rating: Number(row.rating ?? 0),
    productCount: counts?.products ?? Number(row.product_count ?? 0),
    serviceCount: counts?.services ?? Number(row.service_count ?? 0),
    verified: Boolean(row.verified),
    email: row.email,
    phone: row.phone,
    category: row.category,
    subcategory: row.subcategory,
    status: row.status,
    upiId: row.upi_id,
    bankAccount: row.bank_account,
    notifyEmail: row.notify_email,
    notifyWhatsapp: row.notify_whatsapp,
    idProofUrl: row.id_proof_url ?? "",
    createdAt: row.created_at,
  };
}

export function mapProduct(row: any) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    vendorId: row.vendor_id,
    vendorName: row.vendor_name,
    category: row.category,
    subcategory: row.subcategory || undefined,
    price: Number(row.price),
    mrp: Number(row.mrp),
    images: row.images ?? [],
    stock: Number(row.stock),
    rating: Number(row.rating),
    reviewsCount: Number(row.reviews_count),
    specs: row.specs ?? {},
    description: row.description ?? "",
    tags: row.tags ?? [],
    deliveryDaysMin: Number(row.delivery_days_min),
    deliveryDaysMax: Number(row.delivery_days_max),
    codAvailable: Boolean(row.cod_available),
    featured: Boolean(row.featured),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCategory(row: any) {
  return {
    slug: row.slug,
    label: row.label,
    description: row.description,
    image: row.image,
    subcategories: row.subcategories ?? [],
    visible: Boolean(row.visible),
    sortOrder: Number(row.sort_order),
  };
}

export function mapBanner(row: any) {
  return {
    id: row.id,
    placement: row.placement,
    sortOrder: Number(row.sort_order),
    eyebrow: row.eyebrow ?? "",
    title: row.title,
    subtitle: row.subtitle ?? "",
    href: row.href ?? "/shop",
    image: row.image ?? "",
    status: row.status,
    publishAt: row.publish_at,
    unpublishAt: row.unpublish_at,
  };
}

export function mapUser(row: any) {
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    email: row.email,
    profile: row.profile ?? {},
    address: row.address,
    status: row.status,
    createdAt: row.created_at,
  };
}
