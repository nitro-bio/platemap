import {
  ANNOTATION_COLORS,
  type AnnotationMetadata,
  normalizeAnnotationColor,
  type PlateLayer,
  type PlateSize,
  type WellAnnotation,
} from "./schemas";
import { excelCellToIndex, indexToExcelCell } from "./utils";
import {
  defaultGenerateId,
  type GenerateId,
  generateValidId,
} from "./validation";

const REQUIRED_HEADERS = ["Well", "Annotation"] as const;
const RESERVED_HEADERS = new Set([
  ...REQUIRED_HEADERS,
  "Annotation Key",
  "Color",
]);
/**
 * Metadata columns whose names would collide with a reserved header (or
 * already start with this prefix) are written as `Metadata: <key>`.
 */
const METADATA_PREFIX = "Metadata: ";

const metadataKeyToHeader = (key: string): string =>
  RESERVED_HEADERS.has(key) || key.startsWith(METADATA_PREFIX)
    ? `${METADATA_PREFIX}${key}`
    : key;

const headerToMetadataKey = (header: string): string =>
  header.startsWith(METADATA_PREFIX)
    ? header.slice(METADATA_PREFIX.length)
    : header;

function parseCSVRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];
    if (quoted) {
      if (character === '"' && csv[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"') {
      if (cell.length > 0)
        throw new Error(`CSV row ${rows.length + 1} has an unexpected quote`);
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && csv[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted value");
  row.push(cell);
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

/**
 * Convert a cell to a number or boolean only when the text is exactly how that
 * value is written back out, so values like "007", "1.50" or "TRUE" stay
 * strings and survive an export/import round trip unchanged.
 */
function inferMetadataValue(value: string): string | number | boolean {
  if (value === "true") return true;
  if (value === "false") return false;
  if (value.trim() === value && value !== "") {
    const number = Number(value);
    if (Number.isFinite(number) && String(number) === value) return number;
  }
  return value;
}

function stableMetadata(metadata: AnnotationMetadata): string {
  return JSON.stringify(
    Object.entries(metadata).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
}

export function parseLayerCSV<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(
  csv: string,
  options: { plateSize: PlateSize; generateId?: GenerateId },
): WellAnnotation<WellMetaT>[] {
  const rows = parseCSVRows(csv);
  if (rows.length === 0) throw new Error("CSV is empty");
  const headers = rows[0].map((header) => header.trim());
  if (new Set(headers).size !== headers.length)
    throw new Error("CSV contains duplicate columns");
  for (const required of REQUIRED_HEADERS) {
    if (!headers.includes(required))
      throw new Error(`CSV is missing required column ${required}`);
  }
  const headerIndex = new Map(headers.map((header, index) => [header, index]));
  const metadataHeaders = headers.filter(
    (header) => !RESERVED_HEADERS.has(header),
  );
  const generateId = options.generateId ?? defaultGenerateId;
  type Group = {
    id: string;
    label: string;
    color: WellAnnotation["color"] | null;
    metadata: AnnotationMetadata;
    wells: Set<number>;
    firstRow: number;
  };
  const groups = new Map<string, Group>();

  rows.slice(1).forEach((values, rowOffset) => {
    const rowNumber = rowOffset + 2;
    if (values.length > headers.length)
      throw new Error(`CSV row ${rowNumber} has too many columns`);
    const get = (header: string) => values[headerIndex.get(header) ?? -1] ?? "";
    const wellText = get("Well").trim();
    const label = get("Annotation").trim();
    if (!label) throw new Error(`CSV row ${rowNumber}, Annotation is required`);
    // An empty Well declares an annotation that has no wells yet.
    let well: number | null = null;
    if (wellText) {
      try {
        well = excelCellToIndex(wellText, options.plateSize);
      } catch {
        throw new Error(
          `CSV row ${rowNumber}, Well contains invalid coordinate ${wellText}`,
        );
      }
      if (well === null)
        throw new Error(
          `CSV row ${rowNumber}, Well ${wellText} is outside the plate`,
        );
    }
    const colorText = get("Color").trim();
    const color = colorText ? normalizeAnnotationColor(colorText) : null;
    if (colorText && !color) {
      throw new Error(`CSV row ${rowNumber}, Color ${colorText} is invalid`);
    }
    const metadata: AnnotationMetadata = {};
    for (const header of metadataHeaders) {
      const value = get(header);
      if (value !== "")
        metadata[headerToMetadataKey(header)] = inferMetadataValue(value);
    }
    const explicitKey = get("Annotation Key").trim();
    const groupKey = explicitKey
      ? `key:${explicitKey}`
      : `implicit:${label}\u0000${color ?? ""}\u0000${stableMetadata(metadata)}`;
    const existing = groups.get(groupKey);
    if (existing) {
      if (
        existing.label !== label ||
        existing.color !== color ||
        stableMetadata(existing.metadata) !== stableMetadata(metadata)
      ) {
        throw new Error(
          `CSV row ${rowNumber} conflicts with Annotation Key ${explicitKey}`,
        );
      }
      if (well !== null) existing.wells.add(well);
    } else {
      groups.set(groupKey, {
        id: generateValidId(generateId),
        label,
        color,
        metadata,
        wells: new Set(well === null ? [] : [well]),
        firstRow: rowNumber,
      });
    }
  });

  let omittedColorIndex = 0;
  return [...groups.values()]
    .sort((left, right) => left.firstRow - right.firstRow)
    .map((group) => ({
      id: group.id,
      label: group.label,
      wells: [...group.wells],
      color:
        group.color ??
        ANNOTATION_COLORS[omittedColorIndex++ % ANNOTATION_COLORS.length],
      metadata: group.metadata,
    })) as WellAnnotation<WellMetaT>[];
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function layerToCSV<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(
  layer: PlateLayer<WellMetaT> | WellAnnotation<WellMetaT>[],
  plateSize: PlateSize,
): string {
  const annotations = Array.isArray(layer) ? layer : layer.annotations;
  const metadataKeys = [
    ...new Set(
      annotations.flatMap((annotation) =>
        Object.keys(annotation.metadata ?? {}),
      ),
    ),
  ];
  const rows: unknown[][] = [
    [
      "Well",
      "Annotation",
      "Annotation Key",
      "Color",
      ...metadataKeys.map(metadataKeyToHeader),
    ],
  ];
  for (const annotation of annotations) {
    const row = (well: string) => [
      well,
      annotation.label,
      annotation.id,
      annotation.color,
      ...metadataKeys.map((key) => annotation.metadata?.[key] ?? ""),
    ];
    if (annotation.wells.length === 0) rows.push(row(""));
    for (const well of annotation.wells) {
      rows.push(row(indexToExcelCell(well, plateSize)));
    }
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}
