// Builds content/maps.json from Natural Earth (public domain) GeoJSON.
//   curl -L -o /tmp/admin1.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
//   node scripts/make-maps.mjs /tmp/admin1.geojson
// Maps are saved as drafts: a human checks them and approves them in /admin.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const SOURCE = "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/";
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

const file = process.argv[2];
if (!file) throw new Error("usage: node scripts/make-maps.mjs admin1.geojson");
const features = JSON.parse(readFileSync(file, "utf8")).features.filter((f) => f.properties.adm0_a3 === "JOR");
const rings = (g) => (g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]));
let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
for (const f of features) for (const r of rings(f.geometry)) for (const [lon, lat] of r) {
  minX = Math.min(minX, lon); maxX = Math.max(maxX, lon); minY = Math.min(minY, lat); maxY = Math.max(maxY, lat);
}
const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
const scale = WIDTH / ((maxX - minX) * k);
const height = Math.round((maxY - minY) * scale);
const proj = ([lon, lat]) => [(lon - minX) * k * scale, (maxY - lat) * scale];
const r1 = (n) => Math.round(n * 10) / 10;

const regions = features
  .map((f) => {
    const code = f.properties.iso_3166_2;
    const [ar, en] = JORDAN[code];
    let area = 0, cx = 0, cy = 0, bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    const d = rings(f.geometry)
      .map((ring) => {
        const pts = simplifyRing(ring.map(proj), TOLERANCE);
        for (let i = 0; i < pts.length - 1; i++) {
          const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
          const c = x0 * y1 - x1 * y0;
          area += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
        }
        for (const [x, y] of pts) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
        return "M" + pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L") + "Z";
      })
      .join("");
    return { id: code, name: ar, name_en: en, path: d, cx: r1(cx / (3 * area)), cy: r1(cy / (3 * area)), small: Math.max(bx1 - bx0, by1 - by0) < SMALL };
  })
  .sort((a, b) => a.id.localeCompare(b.id));

const map = { id: "map-0001", lang: "ar", title: "محافظات الأردن", title_en: "Jordan's governorates", width: WIDTH, height, regions, source_url: SOURCE, status: "draft" };
const out = path.join(import.meta.dirname, "../content/maps.json");
writeFileSync(out, JSON.stringify([map], null, 2) + "\n");
console.log(`wrote ${out}: ${regions.length} regions, ${WIDTH}x${height}, ${Buffer.byteLength(JSON.stringify(map))} bytes`);
