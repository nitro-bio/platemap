import { z } from "zod";

import type { PlateState } from "./hooks/usePlateReducer";
import {
  ANNOTATION_COLORS,
  type AnnotationMetadata,
  normalizeAnnotationColor,
  PLATE_SIZES,
  type PlateLayer,
  type PlateSize,
} from "./schemas";

export type GenerateId = () => string;

/** Durable plate document. Transient UI state is intentionally omitted. */
export interface PlateDocument<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
> {
  schemaVersion: 2;
  plateSize: PlateSize;
  excludedWells: number[];
  layers: PlateLayer<WellMetaT>[];
}

const plateSizeSchema = z.union(
  PLATE_SIZES.map((size) => z.literal(size)) as [
    z.ZodLiteral<24>,
    z.ZodLiteral<48>,
    z.ZodLiteral<96>,
    z.ZodLiteral<384>,
    z.ZodLiteral<1536>,
  ],
);
const metadataValueSchema = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
const metadataSchema = z.record(z.string(), metadataValueSchema);
const idSchema = z.string().trim().min(1, "IDs cannot be blank");
const uniqueWells = (message: string) =>
  z
    .array(z.number().int())
    .refine((items) => new Set(items).size === items.length, { message });

const colorSchema = z.string().transform((value, context) => {
  const color = normalizeAnnotationColor(value);
  if (!color) {
    context.addIssue({
      code: "custom",
      message: `Invalid annotation color ${value}; use ${ANNOTATION_COLORS.join(", ")} or #RRGGBB`,
    });
    return z.NEVER;
  }
  return color;
});

const annotationSchema = z.object({
  id: idSchema,
  wells: uniqueWells("Annotation wells must be unique"),
  label: z.string().trim().min(1),
  color: colorSchema,
  metadata: metadataSchema.optional(),
});

const layerSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1, "Layer name cannot be blank"),
  annotations: z.array(annotationSchema),
});

const durableShape = {
  plateSize: plateSizeSchema,
  excludedWells: uniqueWells("Excluded wells must be unique"),
  layers: z
    .array(layerSchema)
    .min(1, "A plate must contain at least one layer"),
};

type DurableInput = {
  plateSize: PlateSize;
  excludedWells: number[];
  layers: Array<{
    id: string;
    annotations: Array<{ id: string; wells: number[] }>;
  }>;
};

function validateDurableState(
  value: DurableInput,
  context: z.RefinementCtx,
): void {
  const ids = new Set<string>();
  const checkId = (id: string, path: (string | number)[]) => {
    if (ids.has(id)) {
      context.addIssue({ code: "custom", path, message: `Duplicate ID ${id}` });
    }
    ids.add(id);
  };
  for (const well of value.excludedWells) {
    if (well < 0 || well >= value.plateSize) {
      context.addIssue({
        code: "custom",
        path: ["excludedWells"],
        message: `Excluded well ${well} is outside the plate`,
      });
    }
  }
  value.layers.forEach((layer, layerIndex) => {
    checkId(layer.id, ["layers", layerIndex, "id"]);
    layer.annotations.forEach((annotation, annotationIndex) => {
      const path = ["layers", layerIndex, "annotations", annotationIndex];
      checkId(annotation.id, [...path, "id"]);
      for (const well of annotation.wells) {
        if (well < 0 || well >= value.plateSize) {
          context.addIssue({
            code: "custom",
            path: [...path, "wells"],
            message: `Annotation well ${well} is outside the plate`,
          });
        }
      }
    });
  });
}

export const plateDocumentSchema = z
  .object({ schemaVersion: z.literal(2), ...durableShape })
  .superRefine(validateDurableState);

/** Version 1 documents stored `annotationStyle: { id, color }`. */
const plateDocumentV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    plateSize: plateSizeSchema,
    excludedWells: durableShape.excludedWells,
    layers: z
      .array(
        layerSchema.extend({
          annotations: z.array(
            annotationSchema
              .omit({ color: true })
              .extend({
                annotationStyle: z.object({ color: colorSchema }),
                className: z.string().optional(),
              })
              .transform(({ annotationStyle, className: _, ...rest }) => ({
                ...rest,
                color: annotationStyle.color,
              })),
          ),
        }),
      )
      .min(1, "A plate must contain at least one layer"),
  })
  .superRefine(validateDurableState)
  .transform((value) => ({ ...value, schemaVersion: 2 as const }));

const selectionSchema = z.object({
  wells: uniqueWells("Selected wells must be unique"),
});

const runtimeStateSchema = z
  .object({
    ...durableShape,
    activeLayerId: idSchema,
    activeWellAnnotationId: idSchema.nullable(),
    selection: selectionSchema.nullable(),
    viewMode: z.enum(["flat", "layers"]),
  })
  .superRefine((value, context) => {
    validateDurableState(value, context);
    const activeLayer = value.layers.find(
      (layer) => layer.id === value.activeLayerId,
    );
    if (!activeLayer) {
      context.addIssue({
        code: "custom",
        path: ["activeLayerId"],
        message: "Active layer does not exist",
      });
    }
    if (
      value.activeWellAnnotationId &&
      !activeLayer?.annotations.some(
        (annotation) => annotation.id === value.activeWellAnnotationId,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["activeWellAnnotationId"],
        message: "Active annotation does not belong to the active layer",
      });
    }
    for (const well of value.selection?.wells ?? []) {
      if (well < 0 || well >= value.plateSize) {
        context.addIssue({
          code: "custom",
          path: ["selection", "wells"],
          message: `Selected well ${well} is outside the plate`,
        });
      }
    }
  });

/** Pre-layer (1.x) state: a single flat list of annotations. */
const legacyStateSchema = z
  .object({
    plateSize: plateSizeSchema,
    wellAnnotations: z.array(
      z.object({
        id: z.string(),
        wells: uniqueWells("Annotation wells must be unique"),
        label: z.string().trim().min(1),
        annotationStyle: z.object({ color: colorSchema }),
        metadata: metadataSchema.optional(),
      }),
    ),
    selection: selectionSchema.nullable().optional(),
    excludedWells: uniqueWells("Excluded wells must be unique"),
  })
  .superRefine((value, context) => {
    const allWells = [
      ...value.excludedWells,
      ...(value.selection?.wells ?? []),
      ...value.wellAnnotations.flatMap((annotation) => annotation.wells),
    ];
    if (allWells.some((well) => well < 0 || well >= value.plateSize)) {
      context.addIssue({
        code: "custom",
        message: "Legacy state contains a well outside the plate",
      });
    }
  });

/**
 * Random UUID. Falls back to `getRandomValues` where `randomUUID` is missing,
 * such as pages served over plain http on a LAN address.
 */
export function defaultGenerateId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === "function") {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10).join(""),
  ].join("-");
}

export function generateValidId(generateId: GenerateId): string {
  const id = generateId();
  if (typeof id !== "string" || !id.trim()) {
    throw new Error(`ID factory returned an invalid ID: ${String(id)}`);
  }
  return id;
}

/** Parse a version 2 document, upgrading version 1 documents. */
export function parsePlateDocument<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(input: unknown): PlateDocument<WellMetaT> {
  const versioned =
    input !== null &&
    typeof input === "object" &&
    "schemaVersion" in input &&
    input.schemaVersion === 1
      ? plateDocumentV1Schema.parse(input)
      : plateDocumentSchema.parse(input);
  return versioned as PlateDocument<WellMetaT>;
}

/** Validate a complete runtime state. Throws a ZodError when invalid. */
export function parseRuntimePlateState<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(input: unknown): PlateState<WellMetaT> {
  return runtimeStateSchema.parse(input) as PlateState<WellMetaT>;
}

export function plateStateToDocument<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(state: PlateState<WellMetaT>): PlateDocument<WellMetaT> {
  return {
    schemaVersion: 2,
    plateSize: state.plateSize,
    excludedWells: state.excludedWells,
    layers: state.layers,
  };
}

export function plateDocumentToJSON<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(
  document: PlateDocument<WellMetaT> | PlateState<WellMetaT>,
  space = 2,
): string {
  const durable =
    "schemaVersion" in document
      ? parsePlateDocument(document)
      : parsePlateDocument(plateStateToDocument(document));
  return JSON.stringify(durable, null, space);
}

export function documentToPlateState<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(document: unknown): PlateState<WellMetaT> {
  const parsed = parsePlateDocument<WellMetaT>(document);
  return parseRuntimePlateState<WellMetaT>({
    plateSize: parsed.plateSize,
    excludedWells: parsed.excludedWells,
    layers: parsed.layers,
    activeLayerId: parsed.layers[0].id,
    activeWellAnnotationId: null,
    selection: null,
    viewMode: "flat",
  });
}

export function migrateLegacyPlateState<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(
  input: unknown,
  options: { generateId?: GenerateId } = {},
): PlateState<WellMetaT> {
  const legacy = legacyStateSchema.parse(input);
  const generateId = options.generateId ?? defaultGenerateId;
  const layerId = generateValidId(generateId);
  const annotations = legacy.wellAnnotations.map((annotation) => ({
    id: generateValidId(generateId),
    wells: annotation.wells,
    label: annotation.label,
    color: annotation.annotationStyle.color,
    ...(annotation.metadata ? { metadata: annotation.metadata } : {}),
  }));
  return parseRuntimePlateState<WellMetaT>({
    plateSize: legacy.plateSize,
    layers: [{ id: layerId, name: "Layer 1", annotations }],
    activeLayerId: layerId,
    activeWellAnnotationId: null,
    selection: legacy.selection ?? null,
    excludedWells: legacy.excludedWells,
    viewMode: "flat",
  });
}

/** Parse any supported document (v2, v1 or legacy 1.x state). */
export function parsePlateState<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(
  input: unknown,
  options: { generateId?: GenerateId } = {},
): PlateState<WellMetaT> {
  if (input !== null && typeof input === "object" && "schemaVersion" in input) {
    return documentToPlateState<WellMetaT>(input);
  }
  return migrateLegacyPlateState<WellMetaT>(input, options);
}
