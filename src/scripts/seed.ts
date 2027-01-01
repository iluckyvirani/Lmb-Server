import bcrypt from "bcryptjs";
import { sql } from "../db/pool";
import { runMigration } from "./migrate";

async function seed() {
  await runMigration();

  const vendorPass = await bcrypt.hash("demo123", 10);
  const adminPass = await bcrypt.hash("lmbadmin", 10);

  await sql`
    INSERT INTO vendors (
      id, slug, name, email, phone, password_hash, logo, bio, city,
      category, subcategory, rating, verified, status, upi_id, bank_account
    ) VALUES
      (
        'v-lmb', 'lmb-official-store', 'Luxury Wedding Official Store', 'store@lmb.demo',
        '9582810267', ${vendorPass}, '/logo.jpg',
        'Flagship kits and molecular tools.', 'Delhi NCR',
        'ultimate-bar-kits', 'pro', 4.9, true, 'approved', 'lmb@upi', 'XXXX1001'
      ),
      (
        'v-crystal', 'crystal-pour-supplies', 'Crystal Pour Supplies', 'vendor@lmb.demo',
        '9812345678', ${vendorPass}, '/assets/banner_glassware.png',
        'Precision glassware for home bars.', 'Mumbai',
        'glassware', 'coupe', 4.7, true, 'approved', 'crystal@upi', 'XXXX1234'
      ),
      (
        'v-shake', 'shakecraft-tools', 'ShakeCraft Tools', 'shake@lmb.demo',
        '9900112233', ${vendorPass}, '/assets/banner_kits.png',
        'Shakers and tools for daily service.', 'Bengaluru',
        'mixing-tools', 'shakers', 4.6, true, 'approved', 'shake@upi', 'XXXX5678'
      )
    ON CONFLICT (id) DO UPDATE SET
      password_hash = EXCLUDED.password_hash,
      status = 'approved',
      verified = true
  `;

  await sql`
    INSERT INTO admin_users (id, name, email, password_hash, role, active, last_active_at)
    VALUES
      ('a1', 'Anika Shah', 'anika@lmb.demo', ${adminPass}, 'super_admin', true, NOW()),
      ('a2', 'Meera Ops', 'meera@lmb.demo', ${adminPass}, 'ops', true, NOW()),
      ('a3', 'Support Riya', 'riya@lmb.demo', ${adminPass}, 'support', true, NOW()),
      ('a4', 'Finance Kabir', 'finance@lmb.demo', ${adminPass}, 'finance', true, NOW())
    ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash, active = true
  `;

  await sql`
    INSERT INTO categories (slug, label, description, image, subcategories, visible, sort_order)
    VALUES
      ('glassware', 'Glassware', 'Coupe, highball, rocks, martini.', '/assets/banner_glassware.png',
       ${JSON.stringify([{ slug: "coupe", label: "Coupe" }, { slug: "highball", label: "Highball" }, { slug: "martini", label: "Martini" }])}::jsonb,
       true, 1),
      ('mixing-tools', 'Mixing Tools', 'Shakers, spoons, jiggers.', '/assets/banner_kits.png',
       ${JSON.stringify([{ slug: "shakers", label: "Shakers" }, { slug: "jiggers", label: "Jiggers" }])}::jsonb,
       true, 2),
      ('ultimate-bar-kits', 'Bar Kits', 'Complete kits.', '/assets/banner_kits.png',
       ${JSON.stringify([{ slug: "pro", label: "Pro kits" }, { slug: "starter", label: "Starters" }])}::jsonb,
       true, 3),
      ('molecular-tools', 'Molecular', 'Smoke and foam tools.', '/assets/banner_molecular.png',
       ${JSON.stringify([{ slug: "smoke", label: "Smoke" }, { slug: "foam", label: "Foam" }])}::jsonb,
       true, 4)
    ON CONFLICT (slug) DO NOTHING
  `;

  await sql`
    INSERT INTO products (
      id, slug, title, vendor_id, category, subcategory, price, mrp, images, stock,
      rating, reviews_count, specs, description, tags, delivery_days_min, delivery_days_max,
      cod_available, featured, status
    ) VALUES
      (
        'p-coupe-set', 'crystal-coupe-set-6', 'Crystal Coupe Set (6)', 'v-crystal',
        'glassware', 'coupe', 3499, 4499,
        ${JSON.stringify(["/assets/banner_glassware.png"])}::jsonb,
        42, 4.8, 126,
        ${JSON.stringify({ Material: "Lead-free crystal", Capacity: "180 ml", Pieces: "6" })}::jsonb,
        'Hand-finished coupe glasses with a thin rim.',
        ${JSON.stringify(["glassware", "coupe", "set"])}::jsonb,
        2, 5, true, true, 'active'
      ),
      (
        'p-highball', 'highball-glass-set-4', 'Highball Glass Set (4)', 'v-crystal',
        'glassware', 'highball', 1899, 2499,
        ${JSON.stringify(["/assets/banner_glassware.png"])}::jsonb,
        60, 4.6, 88,
        ${JSON.stringify({ Material: "Tempered glass", Capacity: "350 ml" })}::jsonb,
        'Tall highballs for long drinks and mocktails.',
        ${JSON.stringify(["glassware", "highball"])}::jsonb,
        2, 5, true, true, 'active'
      ),
      (
        'p-boston', 'boston-shaker-tin-set', 'Boston Shaker Tin Set', 'v-shake',
        'mixing-tools', 'shakers', 2199, 2799,
        ${JSON.stringify(["/assets/banner_kits.png"])}::jsonb,
        35, 4.7, 64,
        ${JSON.stringify({ Material: "Stainless steel" })}::jsonb,
        'Pro Boston shaker for daily service.',
        ${JSON.stringify(["shaker", "tools"])}::jsonb,
        2, 6, true, true, 'active'
      ),
      (
        'p-kit-pro', 'ultimate-bar-kit-pro', 'Ultimate Bar Kit Pro', 'v-lmb',
        'ultimate-bar-kits', 'pro', 14999, 18999,
        ${JSON.stringify(["/assets/banner_kits.png"])}::jsonb,
        12, 4.9, 210,
        ${JSON.stringify({ Pieces: "24+" })}::jsonb,
        'Complete pro kit for home and hospitality.',
        ${JSON.stringify(["kit", "pro"])}::jsonb,
        3, 7, true, true, 'active'
      ),
      (
        'p-smoke', 'handheld-smoke-infuser', 'Handheld Smoke Infuser', 'v-lmb',
        'molecular-tools', 'smoke', 4299, 5499,
        ${JSON.stringify(["/assets/banner_molecular.png"])}::jsonb,
        18, 4.5, 41,
        ${JSON.stringify({ Power: "USB" })}::jsonb,
        'Theatre-ready smoke gun for cocktails.',
        ${JSON.stringify(["smoke", "molecular"])}::jsonb,
        2, 5, true, false, 'active'
      )
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      price = EXCLUDED.price,
      stock = EXCLUDED.stock,
      status = 'active'
  `;

  await sql`
    INSERT INTO couriers (id, name, code, kind, active, tracking_prefix, avg_eta_days, support_phone)
    VALUES
      ('c-rocket', 'Rocket Express', 'ROCKET', 'rocket', true, 'LMBTRACK', 2, '1800-200-7645'),
      ('c-delhivery', 'Delhivery', 'DLV', 'surface', true, 'DLV', 4, '1800-123-4567'),
      ('c-ekart', 'Ekart Logistics', 'EKART', 'express', true, 'EKO', 3, '1800-208-9898')
    ON CONFLICT (id) DO NOTHING
  `;

  await sql`
    INSERT INTO shipping_zones (id, name, pincode_prefixes, eta_min_days, eta_max_days, base_rate, free_above)
    VALUES
      ('z-metro', 'Metro', ${JSON.stringify(["11", "12", "40", "56", "50"])}::jsonb, 1, 3, 0, 2999),
      ('z-tier1', 'Tier-1', ${JSON.stringify(["60", "70", "38"])}::jsonb, 2, 5, 149, 4999),
      ('z-rest', 'Rest of India', ${JSON.stringify(["*"])}::jsonb, 4, 8, 299, 7999)
    ON CONFLICT (id) DO NOTHING
  `;

  await sql`
    INSERT INTO shipping_rates (id, zone_id, zone_name, weight_kg_max, rate, rocket_surcharge)
    VALUES
      ('r1', 'z-metro', 'Metro', 1, 0, 99),
      ('r2', 'z-metro', 'Metro', 5, 99, 149),
      ('r3', 'z-tier1', 'Tier-1', 1, 149, 129),
      ('r4', 'z-rest', 'Rest of India', 1, 299, 199)
    ON CONFLICT (id) DO NOTHING
  `;

  await sql`
    INSERT INTO store_settings (id, data)
    VALUES (1, ${JSON.stringify({
      storeName: "Luxury Wedding",
      tagline: "Premium bar equipment & event services",
      supportEmail: "care@lmb.demo",
      supportPhone: "9582810267",
      whatsapp: "919582810267",
      gstin: "07AABCL1234A1Z5",
      taxPercent: 18,
      codEnabled: true,
      codMaxAmount: 15000,
      otpDemoMode: true,
      otpFixedCode: "123456",
      defaultDeliveryDaysMin: 2,
      defaultDeliveryDaysMax: 5,
      metroPincodePrefixes: "11,12,40,56,50",
      productCommissionPercent: 10,
    })}::jsonb)
    ON CONFLICT (id) DO NOTHING
  `;

  await sql`
    INSERT INTO payouts (id, vendor_id, period_label, amount, orders_count, status, scheduled_for)
    VALUES
      ('PO-441', 'v-crystal', '1–7 Aug 2026', 42000, 11, 'scheduled', '2026-08-15'),
      ('PO-440', 'v-lmb', '1–7 Aug 2026', 125000, 28, 'processing', '2026-08-14'),
      ('PO-439', 'v-shake', '25–31 Jul 2026', 18500, 9, 'paid', '2026-08-07')
    ON CONFLICT (id) DO NOTHING
  `;

  console.log("Seed OK");
  console.log("Admin: anika@lmb.demo / lmbadmin");
  console.log("Vendor: vendor@lmb.demo / demo123");
}

seed().catch((err) => {
  console.error("Seed failed", err);
  process.exit(1);
});
