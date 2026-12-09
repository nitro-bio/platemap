export type PlateSelection = {
  wells: number[];
  className?: string;
};

export type PresetAnnotationColor =
  | "blue"
  | "cyan"
  | "gray"
  | "green"
  | "orange"
  | "purple"
  | "red"
  | "yellow";
export type CustomAnnotationColor = `#${string}`;
export type AnnotationColor = PresetAnnotationColor | CustomAnnotationColor;

export const CUSTOM_ANNOTATION_COLOR_PATTERN = /^#[0-9A-F]{6}$/;

export function isCustomAnnotationColor(
  color: string,
): color is CustomAnnotationColor {
  return CUSTOM_ANNOTATION_COLOR_PATTERN.test(color);
}

export function annotationColorToCSS(color: AnnotationColor): string {
  return isCustomAnnotationColor(color) ? color : `var(--color-${color}-400)`;
}

export function annotationTextColor(
  color: AnnotationColor,
): "#000000" | "#FFFFFF" {
  if (!isCustomAnnotationColor(color)) return "#000000";
  const channels = [1, 3, 5].map(
    (offset) => Number.parseInt(color.slice(offset, offset + 2), 16) / 255,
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

/** Semantic styling contract. Visual classes are owned by the component CSS. */
export interface AnnotationStyle {
  id: string;
  color: AnnotationColor;
}

export const BLUE_STYLE: AnnotationStyle = { id: "BLUE_STYLE", color: "blue" };
export const CYAN_STYLE: AnnotationStyle = { id: "CYAN_STYLE", color: "cyan" };
export const GRAY_STYLE: AnnotationStyle = { id: "GRAY_STYLE", color: "gray" };
export const GREEN_STYLE: AnnotationStyle = {
  id: "GREEN_STYLE",
  color: "green",
};
export const ORANGE_STYLE: AnnotationStyle = {
  id: "ORANGE_STYLE",
  color: "orange",
};
export const PURPLE_STYLE: AnnotationStyle = {
  id: "PURPLE_STYLE",
  color: "purple",
};
export const RED_STYLE: AnnotationStyle = { id: "RED_STYLE", color: "red" };
export const YELLOW_STYLE: AnnotationStyle = {
  id: "YELLOW_STYLE",
  color: "yellow",
};

export const ANNOTATION_STYLES = [
  GRAY_STYLE,
  ORANGE_STYLE,
  YELLOW_STYLE,
  PURPLE_STYLE,
  CYAN_STYLE,
  GREEN_STYLE,
  BLUE_STYLE,
  RED_STYLE,
] as const;

export type AnnotationMetadataValue = string | number | boolean | null;
export type AnnotationMetadata = Record<string, AnnotationMetadataValue>;

export interface WellAnnotation<
  T extends Record<string, unknown> = AnnotationMetadata,
> {
  id: string;
  wells: number[];
  label: string;
  annotationStyle: AnnotationStyle;
  className?: string;
  metadata?: T;
}

export type WellAnnotationCSVRow = {
  Well: string;
  Annotations: string;
  [key: string]: string | number | boolean | null;
};

export type PlateSize = 24 | 48 | 96 | 384 | 1536;

export type PlateViewMode = "flat" | "layers";

export interface PlateLayer<
  T extends Record<string, unknown> = AnnotationMetadata,
> {
  id: string;
  name: string;
  annotations: WellAnnotation<T>[];
}
