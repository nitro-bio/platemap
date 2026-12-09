import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { usePlateReducer } from "./hooks/usePlateReducer";
import { Plate, PlateView } from "./Plate";
import { PlateControls } from "./PlateControls";
import type { PlateLayer } from "./schemas";

afterEach(cleanup);

const layers: PlateLayer[] = [
  {
    id: "layer-1",
    name: "Layer 1",
    annotations: [{ id: "a", label: "Control", wells: [0], color: "orange" }],
  },
  {
    id: "layer-2",
    name: "Layer 2",
    annotations: [{ id: "b", label: "Treatment", wells: [0], color: "blue" }],
  },
];

function Harness({
  showExportControls,
  showLayers = false,
  additiveSelection,
}: {
  showExportControls?: boolean;
  showLayers?: boolean;
  additiveSelection?: boolean;
}) {
  const reducer = usePlateReducer({
    initialPlateSize: 24,
    initialLayers: layers,
    initialExcludedWells: [1],
    initialViewMode: showLayers ? "layers" : "flat",
  });
  return (
    <>
      <Plate {...reducer} additiveSelection={additiveSelection} />
      <PlateControls {...reducer} showExportControls={showExportControls} />
    </>
  );
}

const cell = (name: string) => screen.getByRole("gridcell", { name });
const selectedLabels = () =>
  screen
    .getAllByRole("gridcell")
    .filter((element) => element.getAttribute("aria-selected") === "true")
    .map((element) => element.getAttribute("aria-label")?.split(",")[0]);
const click = (element: Element, init: PointerEventInit = {}) => {
  fireEvent.pointerDown(element, { button: 0, pointerId: 1, ...init });
  fireEvent.pointerUp(element, { button: 0, pointerId: 1, ...init });
};

describe("Plate grid", () => {
  test("is an ARIA grid with one tab stop", () => {
    render(<Harness />);
    const grid = screen.getByRole("grid", { name: "24-well plate" });
    expect(grid.getAttribute("aria-multiselectable")).toBe("true");
    expect(within(grid).getAllByRole("gridcell")).toHaveLength(24);
    expect(within(grid).getAllByRole("columnheader")).toHaveLength(7);
    expect(within(grid).getAllByRole("rowheader")).toHaveLength(4);
    expect(grid.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    expect(cell("A1, Control").getAttribute("tabindex")).toBe("0");
    expect(cell("A2, excluded").getAttribute("aria-disabled")).toBe("true");
    // Selection is conveyed once, through aria-selected.
    expect(cell("A1, Control").getAttribute("aria-selected")).toBe("false");
  });

  test("shows only the active layer in flat view", () => {
    render(<Harness />);
    expect(
      screen.queryByRole("gridcell", { name: "A1, Treatment" }),
    ).toBeNull();
  });

  test("click selects one well; clicking it again clears", () => {
    render(<Harness />);
    click(cell("A3"));
    expect(selectedLabels()).toEqual(["A3"]);
    click(cell("A4"));
    expect(selectedLabels()).toEqual(["A4"]);
    click(cell("A4"));
    expect(selectedLabels()).toEqual([]);
  });

  test("Shift, Ctrl or Cmd click toggles exactly once", () => {
    render(<Harness />);
    click(cell("A3"));
    click(cell("A4"), { shiftKey: true });
    expect(selectedLabels()).toEqual(["A3", "A4"]);
    click(cell("A3"), { metaKey: true });
    expect(selectedLabels()).toEqual(["A4"]);
    click(cell("B1"), { ctrlKey: true });
    expect(selectedLabels()).toEqual(["A4", "B1"]);
  });

  test("additiveSelection makes plain clicks toggle", () => {
    render(<Harness additiveSelection />);
    click(cell("A3"));
    click(cell("A4"));
    expect(selectedLabels()).toEqual(["A3", "A4"]);
  });

  test("excluded wells are never selected", () => {
    render(<Harness />);
    click(cell("A2, excluded"));
    expect(selectedLabels()).toEqual([]);
    click(screen.getByRole("rowheader", { name: "Row A, select row" }));
    expect(selectedLabels()).toEqual(["A1", "A3", "A4", "A5", "A6"]);
  });

  test("headers select columns, and the corner selects everything", () => {
    render(<Harness />);
    click(
      screen.getByRole("columnheader", { name: "Column 1, select column" }),
    );
    expect(selectedLabels()).toEqual(["A1", "B1", "C1", "D1"]);
    click(screen.getByRole("columnheader", { name: "Select all wells" }));
    expect(selectedLabels()).toHaveLength(23);
  });

  test("keyboard moves focus, extends with Shift and selects with Space", () => {
    render(<Harness />);
    const grid = screen.getByRole("grid");
    const start = cell("A1, Control");
    start.focus();
    fireEvent.keyDown(start, { key: "ArrowRight" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "A2, excluded",
    );
    expect(grid.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
    fireEvent.keyDown(document.activeElement as Element, {
      key: "ArrowDown",
      shiftKey: true,
    });
    fireEvent.keyDown(document.activeElement as Element, {
      key: "ArrowRight",
      shiftKey: true,
    });
    expect(selectedLabels()).toEqual(["A1", "B1", "B2"]);
    fireEvent.keyDown(document.activeElement as Element, { key: "End" });
    fireEvent.keyDown(document.activeElement as Element, { key: " " });
    expect(selectedLabels()).toEqual(["A1", "B1", "B2", "B6"]);
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(selectedLabels()).toEqual([]);
    fireEvent.keyDown(document.activeElement as Element, {
      key: "a",
      ctrlKey: true,
    });
    expect(selectedLabels()).toHaveLength(23);
    fireEvent.keyDown(document.activeElement as Element, { key: "Enter" });
    expect(selectedLabels()).toEqual(["B6"]);
  });

  test("draws up to four colors, then three colors and a +N segment", () => {
    const annotations = Array.from({ length: 6 }, (_, index) => ({
      id: `a${index}`,
      label: `Group ${index}`,
      wells: [0],
      color: index === 0 ? ("#102030" as const) : ("blue" as const),
    }));
    const { container } = render(
      <PlateView plateSize={24} annotations={annotations} />,
    );
    const well = container.querySelector<HTMLElement>(
      '[data-well="0"] .platemap-well',
    );
    expect(well?.style.getPropertyValue("--platemap-well-fill")).toContain(
      "linear-gradient",
    );
    expect(well?.style.getPropertyValue("--platemap-well-text")).toBe(
      "#FFFFFF",
    );
    expect(well?.textContent).toBe("A1+3");
    expect(well?.style.getPropertyValue("--platemap-well-fill")).toContain(
      "var(--platemap-overflow-background) 75% 100%",
    );
    expect(
      screen.getByRole("gridcell", {
        name: "A1, Group 0, Group 1, Group 2, Group 3, Group 4, Group 5",
      }),
    ).toBeTruthy();
  });

  test("PlateView is a read-only grid", () => {
    render(<PlateView plateSize={24} layer={layers[0]} />);
    const grid = screen.getByRole("grid", { name: "Layer 1, 24-well plate" });
    expect(grid.getAttribute("aria-readonly")).toBe("true");
    expect(cell("A1, Control").getAttribute("aria-selected")).toBeNull();
  });
});

describe("Layers view", () => {
  test("uses label buttons, hides plane grids and cycles layers", () => {
    render(<Harness showLayers />);
    const stack = screen.getByRole("region", { name: "Layer stack" });
    // Planes are decorative; no interactive grid is nested in a button.
    expect(within(stack).queryAllByRole("grid")).toHaveLength(0);
    expect(stack.querySelector("button .platemap-plate")).toBeNull();
    const status = () =>
      screen.getByRole("status", { name: "Active layer" }).textContent;
    fireEvent.click(screen.getByRole("button", { name: "View layer Layer 2" }));
    expect(status()).toBe("Layer 2 · 2 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Next layer" }));
    expect(status()).toBe("Layer 1 · 1 of 2");
    fireEvent.keyDown(stack, { key: "ArrowLeft" });
    expect(status()).toBe("Layer 2 · 2 of 2");
    fireEvent.wheel(stack, { deltaX: 80, deltaY: 0 });
    expect(status()).toBe("Layer 1 · 1 of 2");
  });

  test("renders eight 1,536-well planes", () => {
    const dense: PlateLayer[] = Array.from({ length: 8 }, (_, index) => ({
      id: `dense-${index}`,
      name: `Dense ${index + 1}`,
      annotations: [],
    }));
    function DenseHarness() {
      const reducer = usePlateReducer({
        initialPlateSize: 1536,
        initialLayers: dense,
        initialViewMode: "layers",
      });
      return <Plate {...reducer} />;
    }
    const { container } = render(<DenseHarness />);
    expect(container.querySelectorAll('[data-well="1535"]')).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "View layer Dense 8" }));
    expect(
      screen
        .getByRole("button", { name: "View layer Dense 8" })
        .getAttribute("aria-current"),
    ).toBe("true");
  }, 20_000);
});

describe("PlateControls", () => {
  test("can hide exports without removing imports", () => {
    const { rerender } = render(<Harness />);
    expect(
      screen.getByRole("button", { name: "Export plate JSON" }),
    ).toBeTruthy();
    rerender(<Harness showExportControls={false} />);
    expect(screen.getByRole("button", { name: "Import CSV" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Import JSON" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Export plate JSON" }),
    ).toBeNull();
  });

  test("resets file inputs so the same file can be imported twice", () => {
    const { container } = render(<Harness />);
    const input = container.querySelector<HTMLInputElement>(
      'input[accept^=".csv"]',
    );
    if (!input) throw new Error("missing CSV input");
    const file = new File(["Well,Annotation\nA3,Imported"], "imported.csv", {
      type: "text/csv",
    });
    fireEvent.change(input, { target: { files: [file] } });
    expect(input.value).toBe("");
  });

  test("defers revoking export URLs until the download has started", () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = () => "blob:test";
    URL.revokeObjectURL = revoke;
    try {
      render(<Harness />);
      fireEvent.click(
        screen.getByRole("button", { name: "Export plate JSON" }),
      );
      expect(revoke).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(revoke).toHaveBeenCalledWith("blob:test");
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      vi.useRealTimers();
    }
  });
});
