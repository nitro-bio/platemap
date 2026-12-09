export type PlateSelection = {
  wells: number[];
};

export const ANNOTATION_COLORS = [
  "gray",
  "orange",
  "yellow",
  "purple",
  "cyan",
  "green",
  "blue",
  "red",
] as const;

export type PresetAnnotationColor = (typeof ANNOTATION_COLORS)[number];
/** Six-digit hex color such as `#1A2B3C`. Parsing normalizes to uppercase. */
export type CustomAnnotationColor = `#${string}`;
export type AnnotationColor = PresetAnnotationColor | CustomAnnotationColor;

export const CUSTOM_ANNOTATION_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

/** Fallbacks used when the platemap stylesheet's tokens are not in scope. */
const PRESET_HEX: Record<PresetAnnotationColor, string> = {
  gray: "#9CA3AF",
  orange: "#FB923C",
  yellow: "#FACC15",
  purple: "#C084FC",
  cyan: "#22D3EE",
  green: "#4ADE80",
  blue: "#60A5FA",
  red: "#F87171",
};

export function isPresetAnnotationColor(
  color: string,
): color is PresetAnnotationColor {
  return (ANNOTATION_COLORS as readonly string[]).includes(color);
}

export function isCustomAnnotationColor(
  color: string,
): color is CustomAnnotationColor {
  return CUSTOM_ANNOTATION_COLOR_PATTERN.test(color);
}

export function isAnnotationColor(color: string): color is AnnotationColor {
  return isPresetAnnotationColor(color) || isCustomAnnotationColor(color);
}

/**
 * Normalize user input (`"Blue"`, `"#ff0000"`) to a canonical color, or
 * return null when it is not a valid annotation color.
 */
export function normalizeAnnotationColor(
  color: string,
): AnnotationColor | null {
  const trimmed = color.trim();
  if (isCustomAnnotationColor(trimmed))
    return trimmed.toUpperCase() as CustomAnnotationColor;
  const lower = trimmed.toLowerCase();
  return isPresetAnnotationColor(lower) ? lower : null;
}

/** Hex value for a color, using the default palette for presets. */
export function annotationColorToHex(color: AnnotationColor): string {
  return isPresetAnnotationColor(color)
    ? PRESET_HEX[color]
    : color.toUpperCase();
}

/**
 * CSS value for a color. Presets resolve through `--platemap-color-*` tokens,
 * so themes can restyle them, with the default palette as fallback.
 */
export function annotationColorToCSS(color: AnnotationColor): string {
  return isPresetAnnotationColor(color)
    ? `var(--platemap-color-${color}, ${PRESET_HEX[color]})`
    : color.toUpperCase();
}

/** Black or white, whichever reads better on the color. */
export function annotationTextColor(
  color: AnnotationColor,
): "#000000" | "#FFFFFF" {
  const hex = annotationColorToHex(color);
  const channels = [1, 3, 5].map(
    (offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
  );
  const luminance = channels
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    )
    .reduce(
      (sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index],
      0,
    );
  return luminance > 0.179 ? "#000000" : "#FFFFFF";
}

export type AnnotationMetadataValue = string | number | boolean | null;
export type AnnotationMetadata = Record<string, AnnotationMetadataValue>;

export interface WellAnnotation<
  T extends Record<string, unknown> = AnnotationMetadata,
> {
  id: string;
  wells: number[];
  label: string;
  color: AnnotationColor;
  metadata?: T;
}

export type WellAnnotationCSVRow = {
  Well: string;
  Annotations: string;
  [key: string]: string | number | boolean | null;
};

export const PLATE_SIZES = [24, 48, 96, 384, 1536] as const;
export type PlateSize = (typeof PLATE_SIZES)[number];

export type PlateViewMode = "flat" | "layers";

export interface PlateLayer<
  T extends Record<string, unknown> = AnnotationMetadata,
> {
  id: string;
  name: string;
  annotations: WellAnnotation<T>[];
}
