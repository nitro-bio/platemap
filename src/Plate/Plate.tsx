import {
  type CSSProperties,
  type KeyboardEvent,
  memo,
  type PointerEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
  type WheelEvent,
} from "react";

import { cn } from "../utils";
import type { PlateActions, PlateState } from "./hooks/usePlateReducer";
import {
  type AnnotationColor,
  annotationColorToCSS,
  annotationTextColor,
  type PlateLayer,
  type PlateSize,
  type WellAnnotation,
} from "./schemas";
import { getRowLabel, indexToExcelCell, plateSizeToRowsCols } from "./utils";

/** Most annotation colors drawn in one well before a "+N" badge. */
const MAX_WELL_SEGMENTS = 4;

export interface PlateProps<WellMetaT extends Record<string, unknown>> {
  plateState: PlateState<WellMetaT>;
  plateActions: PlateActions<WellMetaT>;
  className?: string;
  ariaLabel?: string;
  /**
   * Make plain clicks and drags add to the selection, as Shift, Ctrl or Cmd
   * do. Useful for touch devices without modifier keys.
   */
  additiveSelection?: boolean;
}

/**
 * Interactive plate. Flat view edits the active layer; layers view shows the
 * whole stack read-only.
 *
 * Keyboard: arrow keys move, Shift+arrow extends a rectangle, Space toggles a
 * well, Enter selects only it (or a whole row/column on a header), Ctrl/Cmd+A
 * selects all and Escape clears.
 */
export const Plate = <WellMetaT extends Record<string, unknown>>({
  plateState,
  plateActions,
  className,
  ariaLabel = `${plateState.plateSize}-well plate`,
  additiveSelection = false,
}: PlateProps<WellMetaT>) => {
  const activeLayer =
    plateState.layers.find((layer) => layer.id === plateState.activeLayerId) ??
    plateState.layers[0];
  const { setSelection } = plateActions;
  const onSelectionChange = useCallback(
    (wells: number[]) => setSelection(wells.length ? { wells } : null),
    [setSelection],
  );
  if (plateState.viewMode === "flat") {
    return (
      <PlateGrid
        plateSize={plateState.plateSize}
        annotations={activeLayer.annotations}
        selection={plateState.selection?.wells}
        excludedWells={plateState.excludedWells}
        onSelectionChange={onSelectionChange}
        additiveSelection={additiveSelection}
        ariaLabel={ariaLabel}
        className={className}
      />
    );
  }
  return (
    <LayersStack
      plateState={plateState}
      plateActions={plateActions}
      className={className}
    />
  );
};

export interface PlateViewProps<WellMetaT extends Record<string, unknown>> {
  plateSize: PlateSize;
  /** A layer, or a plain list of annotations. */
  layer?: PlateLayer<WellMetaT>;
  annotations?: WellAnnotation<WellMetaT>[];
  excludedWells?: number[];
  selection?: number[];
  className?: string;
  ariaLabel?: string;
  showHeaders?: boolean;
}

/**
 * Read-only plate, e.g. for previews and archived records. It is still a
 * keyboard-navigable grid so every well can be reached and announced.
 */
export const PlateView = <WellMetaT extends Record<string, unknown>>({
  plateSize,
  layer,
  annotations,
  excludedWells,
  selection,
  className,
  ariaLabel,
  showHeaders = true,
}: PlateViewProps<WellMetaT>) => (
  <PlateGrid
    plateSize={plateSize}
    annotations={annotations ?? layer?.annotations ?? []}
    excludedWells={excludedWells}
    selection={selection}
    showHeaders={showHeaders}
    ariaLabel={
      ariaLabel ??
      (layer
        ? `${layer.name}, ${plateSize}-well plate`
        : `${plateSize}-well plate`)
    }
    className={className}
  />
);

const LayersStack = <WellMetaT extends Record<string, unknown>>({
  plateState,
  plateActions,
  className,
}: {
  plateState: PlateState<WellMetaT>;
  plateActions: PlateActions<WellMetaT>;
  className?: string;
}) => {
  const { layers } = plateState;
  const activeIndex = Math.max(
    0,
    layers.findIndex((layer) => layer.id === plateState.activeLayerId),
  );
  const lastCarouselScrollAt = useRef(0);
  const activateRelativeLayer = (offset: number): void => {
    if (layers.length < 2) return;
    const nextIndex = (activeIndex + offset + layers.length) % layers.length;
    plateActions.setActiveLayer(layers[nextIndex].id);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    activateRelativeLayer(event.key === "ArrowRight" ? 1 : -1);
  };
  const handleWheel = (event: WheelEvent<HTMLElement>): void => {
    if (
      Math.abs(event.deltaX) <= Math.abs(event.deltaY) ||
      Math.abs(event.deltaX) < 16
    ) {
      return;
    }
    const now = Date.now();
    if (now - lastCarouselScrollAt.current < 250) return;
    lastCarouselScrollAt.current = now;
    activateRelativeLayer(event.deltaX > 0 ? 1 : -1);
  };
  return (
    <section
      aria-label="Layer stack"
      aria-roledescription="carousel"
      className={cn("platemap platemap-layers-stack", className)}
      onKeyDown={handleKeyDown}
      onWheel={handleWheel}
      style={{ "--platemap-layer-count": layers.length } as CSSProperties}
    >
      {layers.map((layer, index) => {
        const carouselIndex =
          (index - activeIndex + layers.length) % layers.length;
        const cascadeSpan = Math.max(1, layers.length - 1);
        const cascadePosition = carouselIndex * Math.min(1, 3.5 / cascadeSpan);
        const isActive = layer.id === plateState.activeLayerId;
        return (
          <div
            key={layer.id}
            className="platemap-layers-plane"
            data-active={isActive || undefined}
            style={
              {
                "--platemap-layer-distance": carouselIndex,
                "--platemap-layer-position": cascadePosition,
                "--platemap-layer-z": layers.length - carouselIndex,
              } as CSSProperties
            }
            onClick={() => plateActions.setActiveLayer(layer.id)}
          >
            <button
              type="button"
              className="platemap-plane-label"
              aria-current={isActive ? "true" : undefined}
              aria-label={`View layer ${layer.name}`}
              onClick={(event) => {
                event.stopPropagation();
                plateActions.setActiveLayer(layer.id);
              }}
            >
              {layer.name}
            </button>
            <PlateGrid
              plateSize={plateState.plateSize}
              annotations={layer.annotations}
              selection={plateState.selection?.wells}
              excludedWells={plateState.excludedWells}
              showHeaders={false}
              decorative
              ariaLabel={`${layer.name}, ${plateState.plateSize}-well plate`}
            />
          </div>
        );
      })}
    </section>
  );
};

const EMPTY: number[] = [];

interface Cell {
  row: number;
  col: number;
}

interface PlateGridProps<WellMetaT extends Record<string, unknown>> {
  plateSize: PlateSize;
  annotations: WellAnnotation<WellMetaT>[];
  selection?: number[];
  excludedWells?: number[];
  /** Omit for a read-only plate. */
  onSelectionChange?: (wells: number[]) => void;
  additiveSelection?: boolean;
  showHeaders?: boolean;
  /** Hidden from assistive technology and not focusable. */
  decorative?: boolean;
  ariaLabel: string;
  className?: string;
}

const PlateGrid = <WellMetaT extends Record<string, unknown>>({
  plateSize,
  annotations,
  selection = EMPTY,
  excludedWells = EMPTY,
  onSelectionChange,
  additiveSelection = false,
  showHeaders = true,
  decorative = false,
  ariaLabel,
  className,
}: PlateGridProps<WellMetaT>) => {
  const interactive = Boolean(onSelectionChange) && !decorative;
  const rootRef = useRef<HTMLDivElement>(null);
  const { rows, cols } = plateSizeToRowsCols(plateSize);
  const excluded = useMemo(() => new Set(excludedWells), [excludedWells]);
  const selected = useMemo(() => new Set(selection), [selection]);
  const annotationsByWell = useMemo(() => {
    const result = new Map<number, WellAnnotation<WellMetaT>[]>();
    for (const annotation of annotations) {
      for (const well of annotation.wells) {
        const list = result.get(well);
        if (list) list.push(annotation);
        else result.set(well, [annotation]);
      }
    }
    return result;
  }, [annotations]);

  const minRow = showHeaders ? -1 : 0;
  const minCol = showHeaders ? -1 : 0;
  const [focus, setFocus] = useState<Cell>({ row: 0, col: 0 });
  const focusRow = Math.min(Math.max(focus.row, minRow), rows - 1);
  const focusCol = Math.min(Math.max(focus.col, minCol), cols - 1);
  const anchor = useRef<Cell>({ row: 0, col: 0 });
  const [preview, setPreview] = useState<Set<number> | null>(null);
  const drag = useRef<{
    start: Cell;
    current: Cell;
    moved: boolean;
    additive: boolean;
    pointerId: number;
  } | null>(null);

  /** Wells covered by the rectangle between two cells (headers span all). */
  const wellsBetween = useCallback(
    (from: Cell, to: Cell): number[] => {
      const rowRange =
        from.row < 0 || to.row < 0
          ? [0, rows - 1]
          : [Math.min(from.row, to.row), Math.max(from.row, to.row)];
      const colRange =
        from.col < 0 || to.col < 0
          ? [0, cols - 1]
          : [Math.min(from.col, to.col), Math.max(from.col, to.col)];
      const wells: number[] = [];
      for (let row = rowRange[0]; row <= rowRange[1]; row += 1) {
        for (let col = colRange[0]; col <= colRange[1]; col += 1) {
          const well = row * cols + col;
          if (!excluded.has(well)) wells.push(well);
        }
      }
      return wells;
    },
    [rows, cols, excluded],
  );

  const select = useCallback(
    (wells: number[], mode: "replace" | "toggle" | "only") => {
      if (!onSelectionChange) return;
      if (mode === "replace") return onSelectionChange(wells);
      if (mode === "only") {
        // Selecting exactly what is already selected clears it.
        const same =
          wells.length === selected.size &&
          wells.every((well) => selected.has(well));
        return onSelectionChange(same ? [] : wells);
      }
      const next = new Set(selected);
      const removing =
        wells.length > 0 && wells.every((well) => next.has(well));
      for (const well of wells) {
        if (removing) next.delete(well);
        else next.add(well);
      }
      onSelectionChange([...next]);
    },
    [onSelectionChange, selected],
  );

  const focusCell = useCallback((cell: Cell) => {
    setFocus(cell);
    rootRef.current
      ?.querySelector<HTMLElement>(
        `[data-row="${cell.row}"][data-col="${cell.col}"]`,
      )
      ?.focus();
  }, []);

  const cellFromTarget = (target: EventTarget | null): Cell | null => {
    if (!(target instanceof Element)) return null;
    const element = target.closest<HTMLElement>("[data-row][data-col]");
    if (!element || !rootRef.current?.contains(element)) return null;
    return {
      row: Number(element.dataset.row),
      col: Number(element.dataset.col),
    };
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = { row: focusRow, col: focusCol };
    const isWell = current.row >= 0 && current.col >= 0;
    const modifier = event.ctrlKey || event.metaKey;
    let next: Cell | null = null;
    switch (event.key) {
      case "ArrowUp":
        next = { ...current, row: Math.max(minRow, current.row - 1) };
        break;
      case "ArrowDown":
        next = { ...current, row: Math.min(rows - 1, current.row + 1) };
        break;
      case "ArrowLeft":
        next = { ...current, col: Math.max(minCol, current.col - 1) };
        break;
      case "ArrowRight":
        next = { ...current, col: Math.min(cols - 1, current.col + 1) };
        break;
      case "Home":
        next = modifier
          ? { row: Math.max(0, minRow), col: Math.max(0, minCol) }
          : { ...current, col: current.row < 0 ? 0 : minCol };
        break;
      case "End":
        next = modifier
          ? { row: rows - 1, col: cols - 1 }
          : { ...current, col: cols - 1 };
        break;
      case "a":
      case "A":
        if (!modifier || !interactive) return;
        event.preventDefault();
        select(
          wellsBetween({ row: -1, col: -1 }, { row: -1, col: -1 }),
          "replace",
        );
        return;
      case "Escape":
        if (!interactive || selected.size === 0) return;
        event.preventDefault();
        select([], "replace");
        return;
      case " ":
      case "Enter": {
        if (!interactive) return;
        event.preventDefault();
        const wells = wellsBetween(current, current);
        const additive =
          event.key === " " || event.shiftKey || modifier || additiveSelection;
        select(wells, additive ? "toggle" : "only");
        anchor.current = current;
        return;
      }
      default:
        return;
    }
    event.preventDefault();
    if (!next) return;
    focusCell(next);
    if (
      event.shiftKey &&
      interactive &&
      isWell &&
      next.row >= 0 &&
      next.col >= 0
    ) {
      select(wellsBetween(anchor.current, next), "replace");
    } else if (!event.shiftKey) {
      anchor.current = next;
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!interactive || event.button !== 0) return;
    const cell = cellFromTarget(event.target);
    if (!cell) return;
    event.preventDefault();
    focusCell(cell);
    rootRef.current?.setPointerCapture?.(event.pointerId);
    drag.current = {
      start: cell,
      current: cell,
      moved: false,
      additive:
        event.shiftKey || event.metaKey || event.ctrlKey || additiveSelection,
      pointerId: event.pointerId,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    // Hit-test the element under the pointer; this stays correct under CSS
    // transforms and zoom, unlike geometry computed from bounding boxes.
    const cell = cellFromTarget(
      document.elementFromPoint?.(event.clientX, event.clientY) ?? null,
    );
    if (
      !cell ||
      (cell.row === state.current.row && cell.col === state.current.col)
    )
      return;
    state.current = cell;
    state.moved =
      state.moved ||
      cell.row !== state.start.row ||
      cell.col !== state.start.col;
    if (state.moved) setPreview(new Set(wellsBetween(state.start, cell)));
  };

  const finishPointer = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    setPreview(null);
    if (rootRef.current?.hasPointerCapture?.(event.pointerId))
      rootRef.current.releasePointerCapture(event.pointerId);
    if (event.type === "pointercancel") return;
    const wells = wellsBetween(state.start, state.current);
    if (state.moved) {
      select(wells, state.additive ? "toggle" : "replace");
    } else {
      select(wells, state.additive ? "toggle" : "only");
    }
    anchor.current = state.current;
  };

  const tabIndexFor = (row: number, col: number) =>
    decorative ? undefined : row === focusRow && col === focusCol ? 0 : -1;

  const columnSelected = (col: number) => {
    const wells = wellsBetween({ row: -1, col }, { row: -1, col });
    return wells.length > 0 && wells.every((well) => selected.has(well));
  };
  const rowSelected = (row: number) => {
    const wells = wellsBetween({ row, col: -1 }, { row, col: -1 });
    return wells.length > 0 && wells.every((well) => selected.has(well));
  };

  return (
    <div
      ref={rootRef}
      role={decorative ? undefined : "grid"}
      aria-label={decorative ? undefined : ariaLabel}
      aria-multiselectable={interactive || undefined}
      aria-readonly={!interactive && !decorative ? true : undefined}
      aria-rowcount={decorative ? undefined : rows + (showHeaders ? 1 : 0)}
      aria-colcount={decorative ? undefined : cols + (showHeaders ? 1 : 0)}
      aria-hidden={decorative || undefined}
      className={cn("platemap platemap-plate", className)}
      data-plate-size={plateSize}
      data-headers={showHeaders || undefined}
      data-interactive={interactive || undefined}
      style={{ "--platemap-cols": cols } as CSSProperties}
      onKeyDown={decorative ? undefined : handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
    >
      {showHeaders && (
        <div role="row" className="platemap-row">
          <div
            role="columnheader"
            className="platemap-corner"
            data-row={-1}
            data-col={-1}
            tabIndex={tabIndexFor(-1, -1)}
            aria-label={interactive ? "Select all wells" : "Plate"}
          />
          {Array.from({ length: cols }, (_, col) => (
            <div
              key={col}
              role="columnheader"
              className="platemap-header platemap-col-header"
              data-row={-1}
              data-col={col}
              data-selected={columnSelected(col) || undefined}
              tabIndex={tabIndexFor(-1, col)}
              aria-label={
                interactive ? `Column ${col + 1}, select column` : undefined
              }
            >
              {col + 1}
            </div>
          ))}
        </div>
      )}
      {Array.from({ length: rows }, (_, row) => {
        const rowLabel = getRowLabel(row);
        return (
          <div key={row} role="row" className="platemap-row">
            {showHeaders && (
              <div
                role="rowheader"
                className="platemap-header platemap-row-header"
                data-row={row}
                data-col={-1}
                data-selected={rowSelected(row) || undefined}
                tabIndex={tabIndexFor(row, -1)}
                aria-label={
                  interactive ? `Row ${rowLabel}, select row` : undefined
                }
              >
                {rowLabel}
              </div>
            )}
            {Array.from({ length: cols }, (_, col) => {
              const well = row * cols + col;
              return (
                <Well
                  key={well}
                  well={well}
                  row={row}
                  col={col}
                  plateSize={plateSize}
                  selected={selected.has(well)}
                  excluded={excluded.has(well)}
                  previewed={preview?.has(well) ?? false}
                  tabIndex={tabIndexFor(row, col)}
                  interactive={interactive}
                  decorative={decorative}
                  annotations={
                    annotationsByWell.get(well) as
                      | WellAnnotation<Record<string, unknown>>[]
                      | undefined
                  }
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

interface WellProps {
  well: number;
  row: number;
  col: number;
  plateSize: PlateSize;
  selected: boolean;
  excluded: boolean;
  previewed: boolean;
  tabIndex: number | undefined;
  interactive: boolean;
  decorative: boolean;
  annotations: WellAnnotation<Record<string, unknown>>[] | undefined;
}

const wellBackground = (
  colors: AnnotationColor[],
  overflow: boolean,
): string | undefined => {
  if (colors.length === 0) return undefined;
  if (colors.length === 1 && !overflow) return annotationColorToCSS(colors[0]);
  const fills = colors.map(annotationColorToCSS);
  if (overflow) fills.push("var(--platemap-overflow-background)");
  const step = 100 / fills.length;
  const stops = fills.map(
    (fill, index) => `${fill} ${index * step}% ${(index + 1) * step}%`,
  );
  return `linear-gradient(90deg, ${stops.join(", ")})`;
};

const Well = memo(function Well({
  well,
  row,
  col,
  plateSize,
  selected,
  excluded,
  previewed,
  tabIndex,
  interactive,
  decorative,
  annotations,
}: WellProps) {
  const label = indexToExcelCell(well, plateSize);
  const shown = excluded ? [] : (annotations ?? []);
  // Up to four colors; from five on, three colors and a "+N" segment.
  const hasOverflow = shown.length > MAX_WELL_SEGMENTS;
  const visible = hasOverflow ? shown.slice(0, MAX_WELL_SEGMENTS - 1) : shown;
  const overflow = shown.length - visible.length;
  const background = wellBackground(
    visible.map((annotation) => annotation.color),
    hasOverflow,
  );
  const textColor = visible.length
    ? annotationTextColor(visible[0].color)
    : undefined;
  const accessibleLabel = decorative
    ? undefined
    : [
        label,
        excluded ? "excluded" : null,
        annotations?.length
          ? annotations.map((annotation) => annotation.label).join(", ")
          : null,
      ]
        .filter(Boolean)
        .join(", ");
  return (
    <div
      role={decorative ? undefined : "gridcell"}
      className="platemap-cell"
      data-row={row}
      data-col={col}
      data-well={well}
      tabIndex={tabIndex}
      aria-label={accessibleLabel}
      aria-selected={interactive ? selected : undefined}
      aria-disabled={interactive && excluded ? true : undefined}
      data-selected={selected || undefined}
      data-excluded={excluded || undefined}
      data-preview={previewed || undefined}
    >
      <span
        className="platemap-well"
        style={
          background
            ? ({
                "--platemap-well-fill": background,
                "--platemap-well-text": textColor,
              } as CSSProperties)
            : undefined
        }
        data-annotated={background ? true : undefined}
      >
        <span className="platemap-well-label" aria-hidden="true">
          {label}
        </span>
        {hasOverflow && (
          <span className="platemap-well-overflow" aria-hidden="true">
            +{overflow}
          </span>
        )}
      </span>
    </div>
  );
});
