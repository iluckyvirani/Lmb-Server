# LMB API Plan

**Principle:** Real Neon APIs for products / orders / auth / vendor / admin. **Services + bookings stay mock** until a later phase.

Base URL: `http://localhost:4000/api`

| Prefix | Audience |
|--------|----------|
| `/api/auth/*` | Customers (OTP) |
| `/api/vendor/auth/*`, `/api/vendor/*` | Vendor portal |
| `/api/admin/auth/*`, `/api/admin/*` | Admin panel |
| `/api/*` public | Website catalog / checkout |

Auth: `Authorization: Bearer <jwt>` with `role: customer | vendor | admin`.

---

## Setup

```bash
cd server
cp .env.example .env   # set DATABASE_URL + JWT_SECRET
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Demo after seed:
- Admin: `anika@lmb.demo` / `lmbadmin`
- Vendor: `vendor@lmb.demo` / `demo123`
- Customer OTP: any `6XXXXXXXXX` phone, code `123456` (demo mode)

---

## MOCK (in-memory — no Neon tables)

| Method | Path | Notes |
|--------|------|--------|
| GET | `/api/services` | Catalog + categories |
| GET | `/api/services/:idOrSlug` | Detail |
| GET | `/api/service-categories` | Category list |
| POST | `/api/bookings` | Customer book (JWT) |
| GET | `/api/bookings` | Customer list (JWT) |
| GET | `/api/bookings/:id` | Detail |
| GET/PATCH | `/api/vendor/services*` | Toggle flags |
| GET/POST | `/api/vendor/bookings*` | Vendor mock bookings |
| GET/POST | `/api/admin/services`, `/api/admin/bookings*` | Admin mock |
| GET | `/api/admin/payments?refType=booking` | Includes mock booking pays |
| GET | `/api/admin/reviews?targetType=service` | Mock service reviews |

---

## REAL (Neon)

### Auth — customer
- `POST /api/auth/otp/request` `{ phone }`
- `POST /api/auth/otp/verify` `{ phone, code, name? }` → token
- `GET/PATCH /api/auth/me`

### Catalog / checkout (website)
- `GET /api/categories`
- `GET /api/products` `?q&category&subcategory&vendorId&featured&limit`
- `GET /api/products/:idOrSlug`
- `GET /api/vendors`, `GET /api/vendors/:idOrSlug`
- `POST /api/quote` `{ lines, pincode? }`
- `POST /api/orders` JWT customer — place product order
- `GET /api/orders`, `GET /api/orders/:id`
- `GET/POST/DELETE /api/wishlist/:productId`

### Vendor
- `POST /api/vendor/auth/register|login`, `GET /api/vendor/auth/me`
- `GET /api/vendor/dashboard`
- `PATCH /api/vendor/settings`
- `GET/POST /api/vendor/products`, `PATCH/DELETE /api/vendor/products/:id`
- `GET /api/vendor/orders`
- `POST /api/vendor/orders/:shipmentId/advance`
- `PATCH /api/vendor/orders/:shipmentId/tracking`
- `GET/PATCH /api/vendor/returns*`
- `GET /api/vendor/payouts`

### Admin
- `POST /api/admin/auth/login`, `GET /api/admin/auth/me`
- `GET /api/admin/dashboard`
- Catalog: `/api/admin/products`, `/api/admin/categories`
- People: `/api/admin/users`, `/api/admin/vendors`
- Orders: `/api/admin/orders`, advance shipment
- Money: `/api/admin/payments`, `/api/admin/payouts`, `/api/admin/returns`
- Shipping: `/api/admin/shipping/couriers|zones|rates`
- Growth: `/api/admin/coupons`, `/api/admin/banners`, `/api/admin/reviews`
- Platform: `/api/admin/support`, `/api/admin/settings`, `/api/admin/staff`

---

## Build order

1. Schema + seed + JWT auth ✅
2. Public catalog + checkout + orders ✅
3. Vendor APIs ✅
4. Admin APIs ✅
5. Mock services/bookings routes ✅
6. Wire clients (`API_BASE_URL`) ✅
   - Website: `NEXT_PUBLIC_API_BASE_URL` in `.env.local`
   - Admin: `VITE_API_BASE_URL` in `.env`

## Success

- Website: browse/checkout/track **products** from Neon
- Vendor: register, products, fulfill shipments
- Admin: catalog/people/orders/payments without local-only seeds for those modules
- Service/booking UIs keep working via **mock API**
