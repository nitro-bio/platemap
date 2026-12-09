import { afterEach, describe, expect, test, vi } from "vitest";

import { layerToCSV, parseLayerCSV } from "./csv";
import {
  annotationTextColor,
  normalizeAnnotationColor,
  type WellAnnotation,
} from "./schemas";
import {
  defaultGenerateId,
  parsePlateDocument,
  parsePlateState,
  plateDocumentToJSON,
} from "./validation";

let counter = 0;
const nextId = () => `id-${++counter}`;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("annotation colors", () => {
  test("accepts any hex case and preset names, normalizing both", () => {
    expect(normalizeAnnotationColor("#ff00aa")).toBe("#FF00AA");
    expect(normalizeAnnotationColor(" Blue ")).toBe("blue");
    expect(normalizeAnnotationColor("#fff")).toBeNull();
    expect(normalizeAnnotationColor("teal")).toBeNull();
  });

  test("picks readable text for presets and custom colors", () => {
    expect(annotationTextColor("#000000")).toBe("#FFFFFF");
    expect(annotationTextColor("yellow")).toBe("#000000");
  });
});

describe("plate documents", () => {
  const document = {
    schemaVersion: 2,
    plateSize: 24,
    excludedWells: [5],
    layers: [
      {
        id: "layer-1",
        name: "Layer 1",
        annotations: [
          { id: "a", label: "Control", wells: [0, 1], color: "#00ff00" },
        ],
      },
    ],
  };

  test("accepts any non-empty IDs and normalizes colors", () => {
    const parsed = parsePlateDocument(document);
    expect(parsed.layers[0].annotations[0].color).toBe("#00FF00");
    expect(JSON.parse(plateDocumentToJSON(parsed)).schemaVersion).toBe(2);
  });

  test("upgrades version 1 documents", () => {
    const state = parsePlateState({
      schemaVersion: 1,
      plateSize: 24,
      excludedWells: [],
      layers: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          name: "Layer 1",
          annotations: [
            {
              id: "00000000-0000-4000-8000-000000000002",
              label: "Control",
              wells: [0],
              annotationStyle: { id: "BLUE_STYLE", color: "blue" },
              className: "ignored",
            },
          ],
        },
      ],
    });
    expect(state.layers[0].annotations[0]).toEqual({
      id: "00000000-0000-4000-8000-000000000002",
      label: "Control",
      wells: [0],
      color: "blue",
    });
  });

  test("migrates 1.x flat state with fresh IDs", () => {
    const state = parsePlateState(
      {
        plateSize: 24,
        wellAnnotations: [
          {
            id: "old",
            label: "A",
            wells: [2],
            annotationStyle: { id: "RED_STYLE", color: "red" },
          },
        ],
        excludedWells: [3],
        selection: { wells: [1] },
      },
      { generateId: nextId },
    );
    expect(state.layers).toHaveLength(1);
    expect(state.layers[0].annotations[0].color).toBe("red");
    expect(state.layers[0].annotations[0].id).not.toBe("old");
    expect(state.selection?.wells).toEqual([1]);
  });

  test("rejects duplicate IDs and out-of-range wells", () => {
    expect(() =>
      parsePlateDocument({
        ...document,
        layers: [{ ...document.layers[0], id: "a" }],
      }),
    ).toThrow("Duplicate ID a");
    expect(() =>
      parsePlateDocument({
        ...document,
        layers: [
          {
            ...document.layers[0],
            annotations: [{ id: "a", label: "X", wells: [24], color: "red" }],
          },
        ],
      }),
    ).toThrow("outside the plate");
  });
});

describe("ID generation", () => {
  test("falls back when crypto.randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => bytes.fill(7),
    });
    expect(defaultGenerateId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe("tidy CSV", () => {
  test("groups explicit keys and infers canonical numbers and booleans", () => {
    const annotations = parseLayerCSV(
      [
        "Well,Annotation,Annotation Key,Color,Dose,Active,Lot",
        "A1,Drug,k1,orange,5,true,007",
        "A2,Drug,k1,orange,5,true,007",
        "A2,Drug,k1,orange,5,true,007",
      ].join("\n"),
      { plateSize: 96, generateId: nextId },
    );
    expect(annotations).toHaveLength(1);
    expect(annotations[0].wells).toEqual([0, 1]);
    expect(annotations[0].metadata).toEqual({
      Dose: 5,
      Active: true,
      Lot: "007",
    });
  });

  test("keeps strings that only look like numbers or booleans", () => {
    const [annotation] = parseLayerCSV(
      "Well,Annotation,A,B,C,D\nA1,X,1.50,TRUE,1e3, 5",
      { plateSize: 24, generateId: nextId },
    );
    expect(annotation.metadata).toEqual({
      A: "1.50",
      B: "TRUE",
      C: "1e3",
      D: " 5",
    });
  });

  test("reports conflicting keys and invalid colors", () => {
    expect(() =>
      parseLayerCSV("Well,Annotation,Annotation Key\nA1,X,k\nA2,Y,k", {
        plateSize: 24,
        generateId: nextId,
      }),
    ).toThrow("conflicts");
    expect(() =>
      parseLayerCSV("Well,Annotation,Color\nA1,X,teal", {
        plateSize: 24,
        generateId: nextId,
      }),
    ).toThrow("Color teal is invalid");
  });

  test("round-trips colors, empty annotations and reserved metadata names", () => {
    const annotations: WellAnnotation[] = [
      {
        id: "a",
        label: 'Control, "primary"',
        wells: [0, 7],
        color: "#ff8800",
        metadata: { Well: "plate-2", Lot: "007", Dose: 5, Active: false },
      },
      { id: "b", label: "Planned", wells: [], color: "gray" },
    ];
    const csv = layerToCSV(annotations, 24);
    expect(csv.split("\n")[0]).toBe(
      "Well,Annotation,Annotation Key,Color,Metadata: Well,Lot,Dose,Active",
    );
    const parsed = parseLayerCSV(csv, { plateSize: 24, generateId: nextId });
    expect(parsed.map(({ id: _, ...rest }) => rest)).toEqual([
      {
        label: 'Control, "primary"',
        wells: [0, 7],
        color: "#FF8800",
        metadata: { Well: "plate-2", Lot: "007", Dose: 5, Active: false },
      },
      { label: "Planned", wells: [], color: "gray", metadata: {} },
    ]);
  });
});
