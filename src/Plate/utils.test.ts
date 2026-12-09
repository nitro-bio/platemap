import { describe, expect, test } from "vitest";
import type { PlateSize, WellAnnotation } from "./schemas";
import {
  columnsToWells,
  excelCellToIndex,
  getEdgeWells,
  getExcelLabelForWells,
  getRowLabel,
  indexToExcelCell,
  plateSizeToRowsCols,
  randomizeWellAnnotations,
  rangeToWells,
  remapWell,
  remapWells,
  rowsToWells,
} from "./utils";

const plateSizes: PlateSize[] = [24, 48, 96, 384, 1536];

describe("plate coordinates", () => {
  test.each(plateSizes)(
    "round trips every coordinate for %i wells",
    (plateSize) => {
      for (let index = 0; index < plateSize; index += 1) {
        expect(
          excelCellToIndex(indexToExcelCell(index, plateSize), plateSize),
        ).toBe(index);
      }
    },
  );

  test("accepts lowercase and multi-letter rows but rejects partial input", () => {
    expect(excelCellToIndex(" af48 ", 1536)).toBe(1535);
    expect(excelCellToIndex("AA1", 1536)).toBe(1248);
    expect(() => excelCellToIndex("A1 trailing", 96)).toThrow(
      "Invalid cell reference",
    );
    expect(excelCellToIndex("A13", 96)).toBeNull();
  });

  test("labels rows beyond Z", () => {
    expect(getRowLabel(25)).toBe("Z");
    expect(getRowLabel(26)).toBe("AA");
    expect(getRowLabel(31)).toBe("AF");
  });
});

describe("row, column, and edge helpers", () => {
  test.each(plateSizes)(
    "keeps all generated wells in range for %i",
    (plateSize) => {
      const { rows, cols } = plateSizeToRowsCols(plateSize);
      expect(
        rowsToWells({ plateSize, rows: [0, rows - 1, rows] }),
      ).toHaveLength(cols * 2);
      expect(
        columnsToWells({ plateSize, columns: [0, cols - 1, cols] }),
      ).toHaveLength(rows * 2);
      expect(
        getEdgeWells(plateSize).every((well) => well >= 0 && well < plateSize),
      ).toBe(true);
    },
  );

  test("validates rows against row count rather than column count", () => {
    expect(rowsToWells({ plateSize: 96, rows: [8] })).toEqual([]);
  });

  test("builds an inclusive rectangular range in either direction", () => {
    expect(rangeToWells({ plateSize: 96, start: 0, end: 13 })).toEqual([
      0, 1, 12, 13,
    ]);
    expect(rangeToWells({ plateSize: 96, start: 13, end: 0 })).toEqual([
      0, 1, 12, 13,
    ]);
    expect(() => rangeToWells({ plateSize: 96, start: 0, end: 96 })).toThrow(
      "outside the plate",
    );
  });
});

describe("annotation randomization", () => {
  test("uses one deterministic mapping for shared wells", () => {
    const annotations: WellAnnotation[] = [
      { id: "1", wells: [1, 2, 3], label: "A", color: "orange" },
      { id: "2", wells: [2, 3, 4], label: "B", color: "blue" },
    ];
    const result = randomizeWellAnnotations({
      plateSize: 96,
      excludedWells: [0],
      wellAnnotations: annotations,
      random: () => 0.25,
    });
    const mapping = new Map(
      result[0].wells.map((well, index) => [annotations[0].wells[index], well]),
    );
    expect(result[1].wells[0]).toBe(mapping.get(2));
    expect(result[1].wells[1]).toBe(mapping.get(3));
    expect(
      new Set(result.flatMap((annotation) => annotation.wells)).has(0),
    ).toBe(false);
  });

  test("rejects invalid source wells", () => {
    expect(() =>
      randomizeWellAnnotations({
        plateSize: 24,
        excludedWells: [],
        wellAnnotations: [
          { id: "1", wells: [24], label: "bad", color: "blue" },
        ],
      }),
    ).toThrow("outside the plate");
  });
});

describe("well labels", () => {
  test("never joins a run across the end of a row", () => {
    // 96-well plate: index 10, 11 are A11, A12; 12, 13 are B1, B2.
    expect(getExcelLabelForWells([10, 11, 12, 13], 96)).toBe("A11:A12, B1:B2");
    expect(getExcelLabelForWells([0, 1, 2, 5], 96)).toBe("A1:A3, A6");
    expect(getExcelLabelForWells([], 96)).toBe("");
  });
});

describe("plate resizing", () => {
  test("keeps each well at its row and column", () => {
    // B1 is index 12 on a 96-well plate and index 24 on a 384-well plate.
    expect(remapWell(12, 96, 384)).toBe(24);
    expect(remapWell(24, 384, 96)).toBe(12);
    expect(indexToExcelCell(remapWell(95, 96, 384) as number, 384)).toBe("H12");
  });

  test("drops wells that do not exist on the smaller plate", () => {
    // A12 (index 11) has no column 12 on a 24-well (4x6) plate.
    expect(remapWell(11, 96, 24)).toBeNull();
    expect(remapWells([0, 11, 13], 96, 24)).toEqual([0, 7]);
  });
});
