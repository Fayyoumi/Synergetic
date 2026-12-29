// Builds content/maps.json from Natural Earth (public domain) data.
//   curl -L -o /tmp/admin1.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
//   # The Arab world uses Natural Earth's Palestine point of view (Golan in Syria, Western Sahara in
//   # Morocco, Somaliland in Somalia); Israel's shape is merged into Palestine here (the owner's decision).
//   for e in shp shx dbf; do curl -L -o /tmp/pse.$e https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/10m_cultural/ne_10m_admin_0_countries_pse.$e; done
//   ogr2ogr -f GeoJSON /tmp/countries_pse.geojson /tmp/pse.shp   # or any shapefile → GeoJSON converter
//   node scripts/make-maps.mjs /tmp/admin1.geojson /tmp/countries_pse.geojson
// Maps are saved as drafts: a human checks them and approves them in /admin.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const SOURCE = "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/";
const SOURCE_ARAB = "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/";
const WIDTH = 600;
const TOLERANCE = 1.2; // px, Douglas–Peucker
const SMALL = 46; // px: regions smaller than this get a round tap target

// Our own names (as in content/lists.json), keyed by ISO 3166-2.
const JORDAN = {
  "JO-AM": ["عمّان", "Amman"],
  "JO-IR": ["إربد", "Irbid"],
  "JO-AZ": ["الزرقاء", "Zarqa"],
  "JO-BA": ["البلقاء", "Balqa"],
  "JO-MD": ["مادبا", "Madaba"],
  "JO-KA": ["الكرك", "Karak"],
  "JO-AT": ["الطفيلة", "Tafilah"],
  "JO-MN": ["معان", "Ma'an"],
  "JO-AQ": ["العقبة", "Aqaba"],
  "JO-MA": ["المفرق", "Mafraq"],
  "JO-JA": ["جرش", "Jerash"],
  "JO-AJ": ["عجلون", "Ajloun"],
};

/** Closed rings: simplify the two halves split at the middle point, so the ends never coincide. */
function simplifyRing(ring, tol) {
  const mid = Math.floor(ring.length / 2);
  return [...simplify(ring.slice(0, mid + 1), tol).slice(0, -1), ...simplify(ring.slice(mid), tol)];
}

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b];
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / len;
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Natural Earth ADM0_A3 → our region (ISO 3166-1), Arabic and English names (as in messages countries.*).
const ARAB = {
  JOR: ["JO", "الأردن", "Jordan"],
  PSX: ["PS", "فلسطين", "Palestine"],
  ISR: ["PS", "فلسطين", "Palestine"],
  SAU: ["SA", "السعودية", "Saudi Arabia"],
  ARE: ["AE", "الإمارات", "UAE"],
  KWT: ["KW", "الكويت", "Kuwait"],
  QAT: ["QA", "قطر", "Qatar"],
  BHR: ["BH", "البحرين", "Bahrain"],
  OMN: ["OM", "عُمان", "Oman"],
  YEM: ["YE", "اليمن", "Yemen"],
  IRQ: ["IQ", "العراق", "Iraq"],
  SYR: ["SY", "سوريا", "Syria"],
  LBN: ["LB", "لبنان", "Lebanon"],
  EGY: ["EG", "مصر", "Egypt"],
  SDN: ["SD", "السودان", "Sudan"],
  LBY: ["LY", "ليبيا", "Libya"],
  TUN: ["TN", "تونس", "Tunisia"],
  DZA: ["DZ", "الجزائر", "Algeria"],
  MAR: ["MA", "المغرب", "Morocco"],
  MRT: ["MR", "موريتانيا", "Mauritania"],
  SOM: ["SO", "الصومال", "Somalia"],
  DJI: ["DJ", "جيبوتي", "Djibouti"],
  COM: ["KM", "جزر القمر", "Comoros"],
};

const outerRings = (g) => (g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]));
const r1 = (n) => Math.round(n * 10) / 10;

/** Projects groups of rings (one group per region) to an SVG of the given width. */
function build(groups, width, tolerance) {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const g of groups) for (const r of g.rings) for (const [lon, lat] of r) {
    minX = Math.min(minX, lon); maxX = Math.max(maxX, lon); minY = Math.min(minY, lat); maxY = Math.max(maxY, lat);
  }
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const scale = width / ((maxX - minX) * k);
  const height = Math.round((maxY - minY) * scale);
  const proj = ([lon, lat]) => [(lon - minX) * k * scale, (maxY - lat) * scale];
  const regions = groups.map((g) => {
    let area = 0, cx = 0, cy = 0, bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    const parts = g.rings
      .map((ring) => simplifyRing(ring.map(proj), tolerance))
      .filter((pts, _, all) => {
        // Drop specks (tiny islands) unless they are all the region has.
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        return all.length === 1 || Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) >= 2 || pts.length >= 4;
      });
    const d = parts
      .map((pts) => {
        for (let i = 0; i < pts.length - 1; i++) {
          const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
          const c = x0 * y1 - x1 * y0;
          area += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
        }
        for (const [x, y] of pts) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
        return "M" + pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L") + "Z";
      })
      .join("");
    // Centre: area-weighted when the shape is solid; the bounding-box middle for scattered islands.
    const solid = Math.abs(area) > 1;
    return {
      id: g.id, name: g.name, name_en: g.name_en, path: d,
      cx: r1(solid ? cx / (3 * area) : (bx0 + bx1) / 2), cy: r1(solid ? cy / (3 * area) : (by0 + by1) / 2),
      small: Math.max(bx1 - bx0, by1 - by0) < SMALL,
    };
  });
  return { width, height, regions: regions.sort((a, b) => a.id.localeCompare(b.id)) };
}

const [admin1File, countriesFile] = process.argv.slice(2);
if (!admin1File || !countriesFile) throw new Error("usage: node scripts/make-maps.mjs admin1.geojson countries_pse.geojson");

const jordan = JSON.parse(readFileSync(admin1File, "utf8")).features.filter((f) => f.properties.adm0_a3 === "JOR");
/** Round tap targets for small regions: in a row in the map's empty top-left corner. */
function cornerTaps(map, r) {
  map.regions
    .filter((g) => g.small)
    .sort((a, b) => a.cx - b.cx)
    .forEach((g, n) => Object.assign(g, { tx: r + 8 + n * (r * 2 + 16), ty: r - 4 }));
  return { ...map, tap_r: r };
}

/** Hand-placed tap targets for the Arab world: in the empty sea and land beside each small country. */
const ARAB_TAPS = {
  PS: [280, -58], LB: [384, -58], JO: [488, -58], KW: [592, -58],
  BH: [690, 40], QA: [690, 146], AE: [690, 252],
  DJ: [380, 275], KM: [570, 392],
};
function placedTaps(map, taps, r) {
  for (const g of map.regions) {
    if (!g.small) continue;
    if (!taps[g.id]) throw new Error(`no tap target placed for small region ${g.id}`);
    [g.tx, g.ty] = taps[g.id];
  }
  return { ...map, tap_r: r };
}

const jo = build(
  jordan.map((f) => {
    const [name, name_en] = JORDAN[f.properties.iso_3166_2];
    return { id: f.properties.iso_3166_2, name, name_en, rings: outerRings(f.geometry) };
  }),
  WIDTH,
  TOLERANCE,
);
const joMap = cornerTaps(jo, 40);

const byRegion = new Map();
for (const f of JSON.parse(readFileSync(countriesFile, "utf8")).features) {
  const m = ARAB[f.properties.ADM0_A3];
  if (!m) continue;
  const [id, name, name_en] = m;
  if (!byRegion.has(id)) byRegion.set(id, { id, name, name_en, rings: [] });
  byRegion.get(id).rings.push(...outerRings(f.geometry));
}
if (byRegion.size !== 22) throw new Error(`expected 22 Arab League countries, got ${byRegion.size}`);
const arab = placedTaps(build([...byRegion.values()], WIDTH, 0.6), ARAB_TAPS, 48);

const maps = [
  { id: "map-0001", lang: "ar", title: "محافظات الأردن", title_en: "Jordan's governorates", ...joMap, source_url: SOURCE, status: "draft" },
  { id: "map-0002", lang: "ar", title: "الدول العربية", title_en: "The Arab countries", ...arab, source_url: SOURCE_ARAB, status: "draft" },
];
const out = path.join(import.meta.dirname, "../content/maps.json");
writeFileSync(out, JSON.stringify(maps, null, 2) + "\n");
for (const m of maps) console.log(`${m.id}: ${m.regions.length} regions, ${m.width}x${m.height}, ${Buffer.byteLength(JSON.stringify(m))} bytes, small: ${m.regions.filter((r) => r.small).map((r) => r.id).join(" ")}`);
