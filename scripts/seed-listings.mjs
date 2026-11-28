import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const BUCKET = "property-images";
const PREFIX = "seed";
const LANDLORD_EMAIL = "seed.landlord@example.com";
const ASSETS_DIR = new URL("../supabase/seed-assets/listings/", import.meta.url);

const SEED_LISTINGS = [
  {
    id: "5eed0000-0000-4000-8000-000000000001",
    slug: "it-park-studio",
    title: "Bright Studio Near Cebu IT Park",
    description:
      "Furnished studio unit within walking distance of IT Park offices, cafes, and 24/7 transport. Includes air conditioning, fiber-ready Wi-Fi, and a private en-suite bathroom. Sample listing for demonstration purposes.",
    price: 12000,
    property_type: "studio",
    latitude: 10.3305,
    longitude: 123.906,
    address: "Jose Maria del Mar St, Apas / IT Park, Lahug",
    city: "Cebu City",
    max_occupants: 2,
    bathroom_type: "private",
    cooking_allowed: true,
    laundry_allowed: true,
    curfew_type: "none",
    wifi_available: true,
    aircon: true,
    water_included: false,
    electricity_included: false,
    motorcycle_parking: true,
    car_parking: false,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000002",
    slug: "lahug-bedspace",
    title: "Clean Female Bedspace Near JY Square",
    description:
      "Affordable bunk-bed slot in a well-ventilated shared room two minutes from JY Square Mall. Equipped with individual lockers, shared bath, and high-speed Wi-Fi for students and BPO staff. Sample listing for demonstration purposes.",
    price: 3000,
    property_type: "bedspace",
    latitude: 10.333,
    longitude: 123.899,
    address: "Gorordo Ave, Lahug",
    city: "Cebu City",
    max_occupants: 4,
    bathroom_type: "shared",
    cooking_allowed: false,
    laundry_allowed: true,
    curfew_type: "fixed",
    wifi_available: true,
    aircon: false,
    water_included: true,
    electricity_included: true,
    motorcycle_parking: false,
    car_parking: false,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000003",
    slug: "banilad-apartment",
    title: "Spacious 2BR Apartment in Banilad",
    description:
      "Two-bedroom apartment with a full kitchen island and bright living area near Banilad Town Centre. Ideal for small families or professionals sharing a quiet residential block. Sample listing for demonstration purposes.",
    price: 18000,
    property_type: "apartment",
    latitude: 10.344,
    longitude: 123.913,
    address: "Gov. M. Cuenco Ave, Banilad",
    city: "Cebu City",
    max_occupants: 4,
    bathroom_type: "private",
    cooking_allowed: true,
    laundry_allowed: true,
    curfew_type: "none",
    wifi_available: true,
    aircon: true,
    water_included: false,
    electricity_included: false,
    motorcycle_parking: true,
    car_parking: true,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000004",
    slug: "talamban-boarding-house",
    title: "Student Boarding House Near USC TC",
    description:
      "Quiet boarding house along the Talamban corridor with easy jeepney access to USC Talamban Campus. Offers private and semi-private rooms with common study spaces and laundry area. Sample listing for demonstration purposes.",
    price: 4500,
    property_type: "boarding_house",
    latitude: 10.37,
    longitude: 123.918,
    address: "Nasipit Road, Talamban",
    city: "Cebu City",
    max_occupants: 2,
    bathroom_type: "shared",
    cooking_allowed: true,
    laundry_allowed: true,
    curfew_type: "conditional",
    wifi_available: true,
    aircon: false,
    water_included: true,
    electricity_included: false,
    motorcycle_parking: true,
    car_parking: false,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000005",
    slug: "mabolo-private-room",
    title: "Aircon Private Room in Mabolo",
    description:
      "Cozy private bedroom with window-type aircon, work desk, and fast Wi-Fi in a quiet Mabolo compound. Close to Ayala Center Cebu and SM City Cebu via major jeepney routes. Sample listing for demonstration purposes.",
    price: 6500,
    property_type: "private_room",
    latitude: 10.319,
    longitude: 123.915,
    address: "F. Cabahug St, Mabolo",
    city: "Cebu City",
    max_occupants: 2,
    bathroom_type: "shared",
    cooking_allowed: true,
    laundry_allowed: true,
    curfew_type: "none",
    wifi_available: true,
    aircon: true,
    water_included: true,
    electricity_included: false,
    motorcycle_parking: true,
    car_parking: false,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000006",
    slug: "guadalupe-house",
    title: "3BR Family House in Guadalupe",
    description:
      "Two-story three-bedroom residence with open-plan living and kitchen space in a gated Guadalupe neighborhood. Features covered parking, spacious bedrooms, and easy access to Fuente Osmena. Sample listing for demonstration purposes.",
    price: 30000,
    property_type: "house",
    latitude: 10.317,
    longitude: 123.884,
    address: "V. Rama Ave, Guadalupe",
    city: "Cebu City",
    max_occupants: 6,
    bathroom_type: "private",
    cooking_allowed: true,
    laundry_allowed: true,
    curfew_type: "none",
    wifi_available: true,
    aircon: true,
    water_included: false,
    electricity_included: false,
    motorcycle_parking: true,
    car_parking: true,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000007",
    slug: "capitol-site-studio",
    title: "Modern Studio Near Capitol Site",
    description:
      "Bright loft-style studio unit located minutes from Cebu Provincial Capitol and Escario commercial strip. Comes with private bath, air conditioning, and kitchenette ready for immediate move-in. Sample listing for demonstration purposes.",
    price: 9500,
    property_type: "studio",
    latitude: 10.3157,
    longitude: 123.891,
    address: "N. Escario St, Capitol Site",
    city: "Cebu City",
    max_occupants: 2,
    bathroom_type: "private",
    cooking_allowed: true,
    laundry_allowed: false,
    curfew_type: "none",
    wifi_available: true,
    aircon: true,
    water_included: false,
    electricity_included: false,
    motorcycle_parking: true,
    car_parking: false,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000008",
    slug: "sambag-shared-room",
    title: "Shared Dorm Room Near USC Main",
    description:
      "Clean four-bed shared room tailored for university students near USC Main and Colon Street. Includes shared lounge, dining area, water, and reliable Wi-Fi in a secure building. Sample listing for demonstration purposes.",
    price: 3500,
    property_type: "shared_room",
    latitude: 10.299,
    longitude: 123.895,
    address: "P. del Rosario St, Sambag II",
    city: "Cebu City",
    max_occupants: 4,
    bathroom_type: "shared",
    cooking_allowed: false,
    laundry_allowed: true,
    curfew_type: "fixed",
    wifi_available: true,
    aircon: false,
    water_included: true,
    electricity_included: true,
    motorcycle_parking: false,
    car_parking: false,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000009",
    slug: "subangdaku-apartment",
    title: "1BR Apartment in Subangdaku, Mandaue",
    description:
      "Well-kept one-bedroom apartment near Subangdaku flyover with quick access to both Mandaue and Cebu City. Includes dedicated living room, bedroom with aircon, and motorcycle parking. Sample listing for demonstration purposes.",
    price: 14000,
    property_type: "apartment",
    latitude: 10.336,
    longitude: 123.933,
    address: "M. Logarta Ave, Subangdaku",
    city: "Mandaue City",
    max_occupants: 3,
    bathroom_type: "private",
    cooking_allowed: true,
    laundry_allowed: true,
    curfew_type: "none",
    wifi_available: true,
    aircon: true,
    water_included: false,
    electricity_included: false,
    motorcycle_parking: true,
    car_parking: true,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000010",
    slug: "cebu-business-park-condo",
    title: "1BR Condo at Cebu Business Park",
    description:
      "High-floor one-bedroom condominium overlooking Cebu Business Park just steps from Ayala Center. Fully furnished with split-type aircon, fiber Wi-Fi, and 24-hour building security. Sample listing for demonstration purposes.",
    price: 25000,
    property_type: "condo",
    latitude: 10.318,
    longitude: 123.905,
    address: "Cardinal Rosales Ave, Cebu Business Park",
    city: "Cebu City",
    max_occupants: 2,
    bathroom_type: "private",
    cooking_allowed: true,
    laundry_allowed: true,
    curfew_type: "none",
    wifi_available: true,
    aircon: true,
    water_included: false,
    electricity_included: false,
    motorcycle_parking: false,
    car_parking: true,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000011",
    slug: "kasambagan-private-room",
    title: "Quiet Private Room in Kasambagan",
    description:
      "Furnished private room inside a peaceful residential home along Kasambagan's tree-lined streets. Guests enjoy shared dining access, laundry privileges, and fast internet. Sample listing for demonstration purposes.",
    price: 5500,
    property_type: "private_room",
    latitude: 10.333,
    longitude: 123.915,
    address: "Pres. Quirino St, Kasambagan",
    city: "Cebu City",
    max_occupants: 1,
    bathroom_type: "shared",
    cooking_allowed: true,
    laundry_allowed: true,
    curfew_type: "conditional",
    wifi_available: true,
    aircon: false,
    water_included: true,
    electricity_included: false,
    motorcycle_parking: true,
    car_parking: false,
  },
  {
    id: "5eed0000-0000-4000-8000-000000000012",
    slug: "labangon-bedspace",
    title: "Budget Bedspace in Labangon",
    description:
      "Budget-friendly bedspace with privacy-curtained wooden bunks and shared kitchen in Labangon. Conveniently located near Tres de Abril public transport and local eateries. Sample listing for demonstration purposes.",
    price: 2500,
    property_type: "bedspace",
    latitude: 10.295,
    longitude: 123.872,
    address: "Katipunan St, Labangon",
    city: "Cebu City",
    max_occupants: 6,
    bathroom_type: "shared",
    cooking_allowed: false,
    laundry_allowed: true,
    curfew_type: "fixed",
    wifi_available: false,
    aircon: false,
    water_included: true,
    electricity_included: true,
    motorcycle_parking: false,
    car_parking: false,
  },
];

function validateSeedData() {
  const ids = new Set();
  const slugs = new Set();
  for (const item of SEED_LISTINGS) {
    assert(!ids.has(item.id), `Duplicate seed listing id: ${item.id}`);
    assert(!slugs.has(item.slug), `Duplicate seed listing slug: ${item.slug}`);
    ids.add(item.id);
    slugs.add(item.slug);
    assert(
      item.latitude >= 10.2 && item.latitude <= 10.45 && item.longitude >= 123.8 && item.longitude <= 124.0,
      `Coordinates out of Cebu bbox for ${item.slug}: (${item.latitude}, ${item.longitude})`,
    );
  }
}

validateSeedData();

function contentTypeFor(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  throw new Error(`Unsupported image extension: ${filename}`);
}

async function findUserByEmail(supabase, email) {
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const match = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (match) return match;
    if (data.users.length < 1000) return null;
    page += 1;
  }
}

async function ensureLandlord(supabase) {
  let user = await findUserByEmail(supabase, LANDLORD_EMAIL);
  if (!user) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: LANDLORD_EMAIL,
      password: crypto.randomBytes(24).toString("base64url"),
      email_confirm: true,
      user_metadata: { role: "landlord", full_name: "AbangCebu Demo Landlord" },
    });
    if (error) throw error;
    user = data.user;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profileError) throw profileError;
  if (profile.role !== "landlord") {
    throw new Error(`Expected landlord role for ${LANDLORD_EMAIL}, got "${profile.role}"`);
  }
  return user.id;
}

async function uploadListingPhotos(supabase, slug) {
  const folder = new URL(`./${slug}/`, ASSETS_DIR);
  const entries = (await readdir(folder))
    .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .sort();
  if (entries.length === 0) {
    throw new Error(`No image files found in ${folder.pathname}`);
  }

  const urls = [];
  for (const file of entries) {
    const buffer = await readFile(new URL(`./${file}`, folder));
    const objectPath = `${PREFIX}/${slug}/${file}`;
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(objectPath, buffer, { upsert: true, contentType: contentTypeFor(file) });
    if (error) throw error;
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(objectPath);
    urls.push(data.publicUrl);
  }
  return urls;
}

async function seed(supabase) {
  const ownerId = await ensureLandlord(supabase);
  const now = new Date().toISOString();
  let photoCount = 0;
  const rows = [];

  for (const item of SEED_LISTINGS) {
    const imageUrls = await uploadListingPhotos(supabase, item.slug);
    photoCount += imageUrls.length;
    const fields = { ...item };
    delete fields.slug;
    rows.push({
      ...fields,
      owner_id: ownerId,
      status: "published",
      published_at: now,
      is_available: true,
      currency: "PHP",
      rental_period: "monthly",
      verification_status: "unverified",
      direct_landlord: null,
      image_urls: imageUrls,
    });
  }

  const { error } = await supabase.from("listings").upsert(rows, { onConflict: "id" });
  if (error) throw error;
  console.log(`Seeded ${rows.length} listings and uploaded ${photoCount} photos.`);
}

async function removeSeed(supabase) {
  const ids = SEED_LISTINGS.map((item) => item.id);
  const { error: deleteError } = await supabase.from("listings").delete().in("id", ids);
  if (deleteError) throw deleteError;

  let removedPhotos = 0;
  for (const item of SEED_LISTINGS) {
    const folder = `${PREFIX}/${item.slug}`;
    const { data: files, error: listError } = await supabase.storage.from(BUCKET).list(folder);
    if (listError) throw listError;
    if (files && files.length > 0) {
      const paths = files.map((f) => `${folder}/${f.name}`);
      const { error: removeError } = await supabase.storage.from(BUCKET).remove(paths);
      if (removeError) throw removeError;
      removedPhotos += paths.length;
    }
  }

  const landlord = await findUserByEmail(supabase, LANDLORD_EMAIL);
  if (landlord) {
    const { error: userError } = await supabase.auth.admin.deleteUser(landlord.id);
    if (userError) throw userError;
  }
  console.log(`Removed ${ids.length} seed listings and ${removedPhotos} photos.`);
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (process.argv.includes("--remove")) {
    await removeSeed(supabase);
  } else {
    await seed(supabase);
  }
}

main().catch((err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
