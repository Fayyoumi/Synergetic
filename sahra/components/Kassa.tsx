import { useId } from "react";

export const kassaExpressions = [
  "neutral",
  "cheeky",
  "shocked",
  "laughing",
  "sad",
] as const;
export type KassaExpression = (typeof kassaExpressions)[number];

type Face = {
  browLeft: string;
  browRight: string;
  pupils: { left: [number, number]; right: [number, number]; r: number };
  mouth:
    | { kind: "fill"; d: string }
    | { kind: "stroke"; d: string }
    | { kind: "oval"; cx: number; cy: number; rx: number; ry: number };
};

const INK = "#2B1B17";

// "cheeky" is the original artwork; the others vary brows, pupils and mouth only.
const faces: Record<KassaExpression, Face> = {
  cheeky: {
    browLeft: "M74 106 Q84 98 96 104",
    browRight: "M105 108 Q115 105 126 110",
    pupils: { left: [88, 126], right: [116, 126], r: 4 },
    mouth: { kind: "fill", d: "M86 152 Q100 172 114 152 Z" },
  },
  neutral: {
    browLeft: "M76 105 Q86 100 96 104",
    browRight: "M104 104 Q114 100 124 105",
    pupils: { left: [86, 125], right: [114, 125], r: 4 },
    mouth: { kind: "stroke", d: "M89 157 Q100 162 111 157" },
  },
  shocked: {
    browLeft: "M74 100 Q85 89 96 97",
    browRight: "M104 97 Q115 89 126 100",
    pupils: { left: [86, 124], right: [114, 124], r: 3 },
    mouth: { kind: "oval", cx: 100, cy: 159, rx: 7, ry: 9 },
  },
  laughing: {
    browLeft: "M74 103 Q84 95 96 101",
    browRight: "M104 101 Q116 95 126 103",
    pupils: { left: [86, 121], right: [114, 121], r: 4 },
    mouth: { kind: "fill", d: "M82 150 Q100 182 118 150 Z" },
  },
  sad: {
    browLeft: "M76 108 Q86 102 96 99",
    browRight: "M104 99 Q114 102 124 108",
    pupils: { left: [86, 128], right: [114, 128], r: 4 },
    mouth: { kind: "stroke", d: "M88 162 Q100 151 112 162" },
  },
};

const GLASS =
  "M60 60 C55 100 75 120 70 150 C66 180 72 205 100 205 C128 205 134 180 130 150 C125 120 145 100 140 60 Z";

type Props = {
  mood?: KassaExpression;
  /** Rendered height in px; width follows the 200:240 artwork ratio. */
  size?: number;
  /** Accessible name from translations. Omit when Kassa is purely decorative. */
  label?: string;
  className?: string;
  /** Idle animation: a gentle bob, rising steam and blinking (off with reduced motion). */
  animated?: boolean;
  /** A shop outfit (cosmetic): "outfit_shemagh" or "outfit_cap". Not drawn in share images. */
  outfit?: string | null;
};

const TOMATO = "#E8412C";

/** Outfits sit on Kassa's rim (y = 60) and replace the steam. */
function Outfit({ id, patternId }: { id: string; patternId: string }) {
  if (id === "outfit_cap") {
    return (
      <g data-outfit="outfit_cap">
        <path d="M68 50 L68 64 Q100 76 132 64 L132 50 Z" fill={INK} />
        <path d="M100 26 L166 46 L100 66 L34 46 Z" fill={INK} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <path d="M100 46 L152 52 L152 76" fill="none" stroke="#FFC93C" strokeWidth="4" strokeLinecap="round" />
        <rect x="146" y="74" width="12" height="14" rx="3" fill="#FFC93C" stroke={INK} strokeWidth="3" />
      </g>
    );
  }
  if (id === "outfit_shemagh") {
    return (
      <g data-outfit="outfit_shemagh">
        <defs>
          <pattern id={patternId} width="12" height="12" patternUnits="userSpaceOnUse">
            <rect width="12" height="12" fill="#FFFFFF" />
            <path d="M0 6h12M6 0v12" stroke={TOMATO} strokeWidth="3" />
          </pattern>
        </defs>
        <path
          d="M48 74 Q46 28 100 24 Q154 28 152 74 L158 112 Q150 116 142 106 L138 76 Q100 64 62 76 L58 106 Q50 116 42 112 Z"
          fill={`url(#${patternId})`}
          stroke={INK}
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <ellipse cx="100" cy="44" rx="44" ry="9" fill="none" stroke={INK} strokeWidth="7" />
      </g>
    );
  }
  return null;
}

export function Kassa({ mood = "cheeky", size = 120, label, className, animated = true, outfit }: Props) {
  // useId keeps the clipPath id unique when several Kassas share a page.
  const uid = useId().replace(/:/g, "");
  const clipId = `kassa-glass-${uid}`;
  const wearing = outfit === "outfit_cap" || outfit === "outfit_shemagh" ? outfit : null;
  const face = faces[mood];
  const decorative = !label;

  return (
    <svg
      viewBox="0 0 200 240"
      width={(size * 200) / 240}
      height={size}
      className={`${animated ? "kassa-anim" : ""} ${className ?? ""}`}
      data-mood={mood}
      data-outfit={wearing ?? undefined}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": label })}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={GLASS} />
        </clipPath>
      </defs>
      {!wearing && (
        <g className="kassa-steam" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round">
          <path d="M85 44 C75 34 95 24 85 12" />
          <path d="M100 44 C90 31 110 21 100 6" />
          <path d="M115 44 C105 34 125 24 115 12" />
        </g>
      )}
      <ellipse cx="100" cy="214" rx="72" ry="14" fill="#12A6A0" stroke={INK} strokeWidth="5" />
      <g className="kassa-body">
      <path d={GLASS} fill="#FFFDF7" />
      <rect x="40" y="92" width="120" height="120" fill="#D9541E" clipPath={`url(#${clipId})`} />
      <path d={GLASS} fill="none" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      <ellipse cx="100" cy="60" rx="40" ry="8" fill="#FFFDF7" stroke={INK} strokeWidth="5" />
      <path d="M72 76 C69 92 73 104 71 116" stroke="#FFFFFF" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g className="kassa-eyes">
        <circle cx="86" cy="124" r="10" fill="#FFFFFF" stroke={INK} strokeWidth="4" />
        <circle cx="114" cy="124" r="10" fill="#FFFFFF" stroke={INK} strokeWidth="4" />
        <circle cx={face.pupils.left[0]} cy={face.pupils.left[1]} r={face.pupils.r} fill={INK} />
        <circle cx={face.pupils.right[0]} cy={face.pupils.right[1]} r={face.pupils.r} fill={INK} />
      </g>
      <path d={face.browLeft} stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d={face.browRight} stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
      {/* Moustache: the same in every expression. */}
      <path d="M84 142 Q92 135 100 141 Q108 135 116 142 Q108 147 100 144 Q92 147 84 142 Z" fill={INK} />
      {face.mouth.kind === "fill" && <path d={face.mouth.d} fill={INK} />}
      {face.mouth.kind === "stroke" && (
        <path d={face.mouth.d} stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
      )}
      {face.mouth.kind === "oval" && (
        <ellipse cx={face.mouth.cx} cy={face.mouth.cy} rx={face.mouth.rx} ry={face.mouth.ry} fill={INK} />
      )}
      {wearing && <Outfit id={wearing} patternId={`kassa-cloth-${uid}`} />}
      </g>
    </svg>
  );
}

/**
 * The same artwork as a standalone SVG string (for drawing Kassa onto a canvas,
 * e.g. in share images). Keep in sync with the component above.
 */
export function kassaSvgString(mood: KassaExpression = "cheeky"): string {
  const face = faces[mood];
  const mouth =
    face.mouth.kind === "fill"
      ? `<path d="${face.mouth.d}" fill="${INK}"/>`
      : face.mouth.kind === "stroke"
        ? `<path d="${face.mouth.d}" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>`
        : `<ellipse cx="${face.mouth.cx}" cy="${face.mouth.cy}" rx="${face.mouth.rx}" ry="${face.mouth.ry}" fill="${INK}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240" width="400" height="480">
<defs><clipPath id="g"><path d="${GLASS}"/></clipPath></defs>
<g fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"><path d="M85 44 C75 34 95 24 85 12"/><path d="M100 44 C90 31 110 21 100 6"/><path d="M115 44 C105 34 125 24 115 12"/></g>
<ellipse cx="100" cy="214" rx="72" ry="14" fill="#12A6A0" stroke="${INK}" stroke-width="5"/>
<path d="${GLASS}" fill="#FFFDF7"/>
<rect x="40" y="92" width="120" height="120" fill="#D9541E" clip-path="url(#g)"/>
<path d="${GLASS}" fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
<ellipse cx="100" cy="60" rx="40" ry="8" fill="#FFFDF7" stroke="${INK}" stroke-width="5"/>
<path d="M72 76 C69 92 73 104 71 116" stroke="#FFFFFF" stroke-width="4" fill="none" stroke-linecap="round"/>
<circle cx="86" cy="124" r="10" fill="#FFFFFF" stroke="${INK}" stroke-width="4"/><circle cx="114" cy="124" r="10" fill="#FFFFFF" stroke="${INK}" stroke-width="4"/>
<circle cx="${face.pupils.left[0]}" cy="${face.pupils.left[1]}" r="${face.pupils.r}" fill="${INK}"/><circle cx="${face.pupils.right[0]}" cy="${face.pupils.right[1]}" r="${face.pupils.r}" fill="${INK}"/>
<path d="${face.browLeft}" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="${face.browRight}" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M84 142 Q92 135 100 141 Q108 135 116 142 Q108 147 100 144 Q92 147 84 142 Z" fill="${INK}"/>
${mouth}
</svg>`;
}
