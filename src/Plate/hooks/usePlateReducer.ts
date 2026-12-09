import { useCallback, useMemo, useRef, useState } from "react";

import type {
  AnnotationMetadata,
  PlateLayer,
  PlateSelection,
  PlateSize,
  PlateViewMode,
  WellAnnotation,
} from "../schemas";
import { remapWells } from "../utils";
import {
  defaultGenerateId,
  type GenerateId,
  generateValidId,
  parseRuntimePlateState,
} from "../validation";

export interface PlateState<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
> {
  plateSize: PlateSize;
  /** Visual top-to-bottom order. Always contains at least one layer. */
  layers: PlateLayer<WellMetaT>[];
  activeLayerId: string;
  activeWellAnnotationId: string | null;
  selection: PlateSelection | null;
  excludedWells: number[];
  viewMode: PlateViewMode;
}

export type LayerMove = "up" | "down" | number;

export type PlateAction<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
> =
  | {
      type: "ADD_LAYER";
      name?: string;
      annotations?: WellAnnotation<WellMetaT>[];
    }
  | { type: "RENAME_LAYER"; layerId: string; name: string }
  | { type: "DELETE_LAYER"; layerId: string }
  | { type: "MOVE_LAYER"; layerId: string; direction: LayerMove }
  | { type: "SET_ACTIVE_LAYER"; layerId: string }
  | {
      type: "SET_LAYER_ANNOTATIONS";
      layerId: string;
      annotations: WellAnnotation<WellMetaT>[];
    }
  | { type: "SET_ACTIVE_WELL_ANNOTATION"; annotationId: string | null }
  | { type: "SET_PLATE_SIZE"; size: PlateSize }
  | {
      type: "SET_SELECTION_WITH_EXCLUDED";
      selection: PlateSelection | null;
      excludedWells: number[];
    }
  | { type: "SET_SELECTION"; selection: PlateSelection | null }
  | { type: "SET_EXCLUDED_WELLS"; wells: number[] }
  | { type: "SET_VIEW_MODE"; mode: PlateViewMode }
  | { type: "REPLACE_PLATE_STATE"; state: PlateState<WellMetaT> };

export interface PlateActions<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
> {
  addLayer: (name?: string) => void;
  addLayerWithAnnotations: (
    annotations: WellAnnotation<WellMetaT>[],
    name?: string,
  ) => void;
  renameLayer: (layerId: string, name: string) => void;
  deleteLayer: (layerId: string) => void;
  moveLayer: (layerId: string, direction: LayerMove) => void;
  setActiveLayer: (layerId: string) => void;
  setLayerAnnotations: (
    layerId: string,
    annotations: WellAnnotation<WellMetaT>[],
  ) => void;
  setActiveWellAnnotation: (annotationId: string | null) => void;
  /** Resize the plate, keeping wells at the same row and column. */
  setPlateSize: (size: PlateSize) => void;
  setSelection: (selection: PlateSelection | null) => void;
  setSelectionWithExcluded: (args: {
    selection: PlateSelection | null;
    excludedWells: number[];
  }) => void;
  setExcludedWells: (wells: number[]) => void;
  setViewMode: (mode: PlateViewMode) => void;
  /** Replace the whole state. The new state is validated first. */
  replacePlateState: (newState: PlateState<WellMetaT>) => void;
}

export interface PlateHistory {
  canUndo: boolean;
  canRedo: boolean;
  /** Restore the previous plate data. Selection and view are kept. */
  undo: () => void;
  redo: () => void;
  /** Forget all undo and redo steps, e.g. after loading a new plate. */
  reset: () => void;
}

export interface UsePlateParams<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
> {
  initialPlateSize?: PlateSize;
  initialLayers?: PlateLayer<WellMetaT>[];
  initialSelection?: PlateSelection;
  initialExcludedWells?: number[];
  initialViewMode?: PlateViewMode;
  initialActiveLayerId?: string;
  /**
   * Controlled mode: when set, the hook renders this state and reports every
   * change through `onStateChange` instead of keeping its own copy.
   */
  state?: PlateState<WellMetaT>;
  onStateChange?: (
    next: PlateState<WellMetaT>,
    action: PlateAction<WellMetaT> | { type: "UNDO" } | { type: "REDO" },
  ) => void;
  /** Called instead of throwing when an action cannot be applied. */
  onError?: (error: PlateActionError) => void;
  /**
   * Undo/redo for plate data (size, exclusions, layers and annotations).
   * Selection, active IDs and view mode are not recorded. Defaults to 100
   * steps; pass `false` to turn history off.
   */
  history?: boolean | { limit?: number };
  generateId?: GenerateId;
}

export class PlateActionError extends Error {
  readonly action: PlateAction<Record<string, unknown>>;
  constructor(message: string, action: PlateAction<Record<string, unknown>>) {
    super(message);
    this.name = "PlateActionError";
    this.action = action;
  }
}

function nextDefaultLayerName(layers: Array<{ name: string }>): string {
  const names = new Set(layers.map((layer) => layer.name));
  let index = 1;
  while (names.has(`Layer ${index}`)) index += 1;
  return `Layer ${index}`;
}

function sameWells(left: number[], right: number[]): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  const set = new Set(left);
  return right.every((well) => set.has(well));
}

function selectionWithout(
  selection: PlateSelection | null,
  excluded: Set<number>,
): PlateSelection | null {
  if (!selection) return null;
  const wells = selection.wells.filter((well) => !excluded.has(well));
  return wells.length ? { ...selection, wells } : null;
}

/**
 * Explain why an action cannot be applied to a state, or return null when it
 * can. `transitionPlateState` returns the state unchanged for these actions.
 */
export function getPlateActionError<WellMetaT extends Record<string, unknown>>(
  state: PlateState<WellMetaT>,
  action: PlateAction<WellMetaT>,
): string | null {
  const layerIndex =
    "layerId" in action
      ? state.layers.findIndex((layer) => layer.id === action.layerId)
      : -1;
  if ("layerId" in action && layerIndex < 0)
    return `Unknown layer ID ${action.layerId}`;
  switch (action.type) {
    case "RENAME_LAYER":
      return action.name.trim() ? null : "Layer name cannot be blank";
    case "ADD_LAYER":
      return action.name !== undefined && !action.name.trim()
        ? "Layer name cannot be blank"
        : null;
    case "DELETE_LAYER":
      return state.layers.length === 1 ? "Cannot delete the final layer" : null;
    case "MOVE_LAYER": {
      const target =
        typeof action.direction === "number"
          ? action.direction
          : layerIndex + (action.direction === "up" ? -1 : 1);
      return Number.isInteger(target) &&
        target >= 0 &&
        target < state.layers.length
        ? null
        : `Invalid layer target index ${target}`;
    }
    case "SET_ACTIVE_WELL_ANNOTATION":
      return action.annotationId &&
        !state.layers
          .find((layer) => layer.id === state.activeLayerId)
          ?.annotations.some(
            (annotation) => annotation.id === action.annotationId,
          )
        ? "Active annotation does not belong to the active layer"
        : null;
    case "SET_LAYER_ANNOTATIONS": {
      const outside = action.annotations
        .flatMap((annotation) => annotation.wells)
        .find((well) => well < 0 || well >= state.plateSize);
      return outside === undefined
        ? null
        : `Annotation well ${outside} is outside the plate`;
    }
    default:
      return null;
  }
}

/**
 * Pure state transition. Invalid actions (see `getPlateActionError`) return
 * the current state unchanged rather than throwing. Only `REPLACE_PLATE_STATE`
 * validates its input, because it is the one action that accepts a whole
 * state from outside.
 */
export function transitionPlateState<WellMetaT extends Record<string, unknown>>(
  state: PlateState<WellMetaT>,
  action: PlateAction<WellMetaT>,
  generateId: GenerateId = defaultGenerateId,
): PlateState<WellMetaT> {
  if (getPlateActionError(state, action)) return state;
  switch (action.type) {
    case "ADD_LAYER": {
      const id = generateValidId(generateId);
      const name = action.name?.trim() || nextDefaultLayerName(state.layers);
      return {
        ...state,
        layers: [
          { id, name, annotations: action.annotations ?? [] },
          ...state.layers,
        ],
        activeLayerId: id,
        activeWellAnnotationId: null,
      };
    }
    case "RENAME_LAYER": {
      const name = action.name.trim();
      return {
        ...state,
        layers: state.layers.map((layer) =>
          layer.id === action.layerId && layer.name !== name
            ? { ...layer, name }
            : layer,
        ),
      };
    }
    case "DELETE_LAYER": {
      const index = state.layers.findIndex(
        (layer) => layer.id === action.layerId,
      );
      const layers = state.layers.filter(
        (layer) => layer.id !== action.layerId,
      );
      const deletingActive = state.activeLayerId === action.layerId;
      return {
        ...state,
        layers,
        activeLayerId: deletingActive
          ? layers[Math.min(index, layers.length - 1)].id
          : state.activeLayerId,
        activeWellAnnotationId: deletingActive
          ? null
          : state.activeWellAnnotationId,
      };
    }
    case "MOVE_LAYER": {
      const index = state.layers.findIndex(
        (layer) => layer.id === action.layerId,
      );
      const target =
        typeof action.direction === "number"
          ? action.direction
          : index + (action.direction === "up" ? -1 : 1);
      if (target === index) return state;
      const layers = [...state.layers];
      const [layer] = layers.splice(index, 1);
      layers.splice(target, 0, layer);
      return { ...state, layers };
    }
    case "SET_ACTIVE_LAYER":
      return action.layerId === state.activeLayerId
        ? state
        : {
            ...state,
            activeLayerId: action.layerId,
            activeWellAnnotationId: null,
          };
    case "SET_LAYER_ANNOTATIONS": {
      const layers = state.layers.map((layer) =>
        layer.id === action.layerId
          ? { ...layer, annotations: action.annotations }
          : layer,
      );
      const activeStillExists =
        action.layerId !== state.activeLayerId ||
        !state.activeWellAnnotationId ||
        action.annotations.some(
          (annotation) => annotation.id === state.activeWellAnnotationId,
        );
      return {
        ...state,
        layers,
        activeWellAnnotationId: activeStillExists
          ? state.activeWellAnnotationId
          : null,
      };
    }
    case "SET_ACTIVE_WELL_ANNOTATION":
      return action.annotationId === state.activeWellAnnotationId
        ? state
        : { ...state, activeWellAnnotationId: action.annotationId };
    case "SET_PLATE_SIZE": {
      if (action.size === state.plateSize) return state;
      const from = state.plateSize;
      const to = action.size;
      return {
        ...state,
        plateSize: to,
        layers: state.layers.map((layer) => ({
          ...layer,
          annotations: layer.annotations.map((annotation) => ({
            ...annotation,
            wells: remapWells(annotation.wells, from, to),
          })),
        })),
        excludedWells: remapWells(state.excludedWells, from, to),
        selection: state.selection
          ? normalizeSelection(
              { wells: remapWells(state.selection.wells, from, to) },
              to,
            )
          : null,
      };
    }
    case "SET_SELECTION_WITH_EXCLUDED": {
      const excluded = new Set(action.excludedWells);
      return {
        ...state,
        selection: selectionWithout(
          normalizeSelection(action.selection, state.plateSize),
          excluded,
        ),
        excludedWells: sameWells(state.excludedWells, action.excludedWells)
          ? state.excludedWells
          : [...excluded].filter((well) => well >= 0 && well < state.plateSize),
      };
    }
    case "SET_SELECTION":
      return {
        ...state,
        selection: selectionWithout(
          normalizeSelection(action.selection, state.plateSize),
          new Set(state.excludedWells),
        ),
      };
    case "SET_EXCLUDED_WELLS": {
      if (sameWells(state.excludedWells, action.wells)) return state;
      const excluded = new Set(action.wells);
      return {
        ...state,
        excludedWells: [...excluded].filter(
          (well) => well >= 0 && well < state.plateSize,
        ),
        selection: selectionWithout(state.selection, excluded),
      };
    }
    case "SET_VIEW_MODE":
      return action.mode === state.viewMode
        ? state
        : { ...state, viewMode: action.mode };
    case "REPLACE_PLATE_STATE":
      return parseRuntimePlateState<WellMetaT>(action.state);
  }
}

function normalizeSelection(
  selection: PlateSelection | null,
  plateSize: PlateSize,
): PlateSelection | null {
  if (!selection) return null;
  const wells = [...new Set(selection.wells)].filter(
    (well) => Number.isInteger(well) && well >= 0 && well < plateSize,
  );
  return wells.length ? { ...selection, wells } : null;
}

export function createInitialPlateState<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(params: UsePlateParams<WellMetaT>): PlateState<WellMetaT> {
  const generateId = params.generateId ?? defaultGenerateId;
  const layers =
    params.initialLayers === undefined
      ? [{ id: generateValidId(generateId), name: "Layer 1", annotations: [] }]
      : params.initialLayers;
  const activeLayerId = params.initialActiveLayerId ?? layers[0]?.id;
  return parseRuntimePlateState<WellMetaT>({
    plateSize: params.initialPlateSize ?? 96,
    layers,
    activeLayerId,
    activeWellAnnotationId: null,
    selection: params.initialSelection ?? null,
    excludedWells: params.initialExcludedWells ?? [],
    viewMode: params.initialViewMode ?? "flat",
  });
}

type DurableSnapshot<WellMetaT extends Record<string, unknown>> = Pick<
  PlateState<WellMetaT>,
  "plateSize" | "excludedWells" | "layers"
>;

const durableOf = <WellMetaT extends Record<string, unknown>>(
  state: PlateState<WellMetaT>,
): DurableSnapshot<WellMetaT> => ({
  plateSize: state.plateSize,
  excludedWells: state.excludedWells,
  layers: state.layers,
});

const durableChanged = <WellMetaT extends Record<string, unknown>>(
  before: PlateState<WellMetaT>,
  after: PlateState<WellMetaT>,
): boolean =>
  before.plateSize !== after.plateSize ||
  before.layers !== after.layers ||
  !sameWells(before.excludedWells, after.excludedWells);

/** Apply a snapshot while keeping transient state that still makes sense. */
function restoreSnapshot<WellMetaT extends Record<string, unknown>>(
  current: PlateState<WellMetaT>,
  snapshot: DurableSnapshot<WellMetaT>,
): PlateState<WellMetaT> {
  const activeLayer =
    snapshot.layers.find((layer) => layer.id === current.activeLayerId) ??
    snapshot.layers[0];
  const excluded = new Set(snapshot.excludedWells);
  return {
    ...current,
    ...snapshot,
    activeLayerId: activeLayer.id,
    activeWellAnnotationId: activeLayer.annotations.some(
      (annotation) => annotation.id === current.activeWellAnnotationId,
    )
      ? current.activeWellAnnotationId
      : null,
    selection: selectionWithout(
      normalizeSelection(current.selection, snapshot.plateSize),
      excluded,
    ),
  };
}

export interface UsePlateResult<
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
> {
  plateState: PlateState<WellMetaT>;
  plateActions: PlateActions<WellMetaT>;
  history: PlateHistory;
}

/**
 * State engine shared by `Plate` and `PlateControls`. Uncontrolled by default;
 * pass `state` and `onStateChange` to keep the state in your own store.
 * `plateActions` is stable across renders.
 */
export const usePlateReducer = <
  WellMetaT extends Record<string, unknown> = AnnotationMetadata,
>(
  params: UsePlateParams<WellMetaT> = {},
): UsePlateResult<WellMetaT> => {
  const isControlled = params.state !== undefined;
  const [internalState, setInternalState] = useState<PlateState<WellMetaT>>(
    () => params.state ?? createInitialPlateState(params),
  );
  const state = isControlled
    ? (params.state as PlateState<WellMetaT>)
    : internalState;

  // Refs let the stable callbacks below see the latest props and state, and
  // let several actions dispatched in one event build on each other. Each
  // render resyncs to the rendered state, so a controlled parent that rejects
  // a change is respected.
  const stateRef = useRef(state);
  stateRef.current = state;
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const idFactory = useRef(params.generateId ?? defaultGenerateId);

  const limit =
    params.history === false
      ? 0
      : typeof params.history === "object"
        ? (params.history.limit ?? 100)
        : 100;
  const limitRef = useRef(limit);
  limitRef.current = limit;
  const historyRef = useRef<{
    past: DurableSnapshot<WellMetaT>[];
    future: DurableSnapshot<WellMetaT>[];
  }>({ past: [], future: [] });
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const syncHistoryCounts = useCallback(() => {
    const { past, future } = historyRef.current;
    setHistoryCounts((counts) =>
      counts.past === past.length && counts.future === future.length
        ? counts
        : { past: past.length, future: future.length },
    );
  }, []);

  const commit = useCallback(
    (
      next: PlateState<WellMetaT>,
      action: Parameters<
        NonNullable<UsePlateParams<WellMetaT>["onStateChange"]>
      >[1],
    ) => {
      stateRef.current = next;
      if (paramsRef.current.state === undefined) setInternalState(next);
      paramsRef.current.onStateChange?.(next, action);
    },
    [],
  );

  const dispatch = useCallback(
    (action: PlateAction<WellMetaT>) => {
      const current = stateRef.current;
      let next: PlateState<WellMetaT>;
      try {
        const message = getPlateActionError(current, action);
        if (message)
          throw new PlateActionError(
            message,
            action as PlateAction<Record<string, unknown>>,
          );
        next = transitionPlateState(current, action, idFactory.current);
      } catch (caught) {
        const error =
          caught instanceof PlateActionError
            ? caught
            : new PlateActionError(
                caught instanceof Error ? caught.message : String(caught),
                action as PlateAction<Record<string, unknown>>,
              );
        if (paramsRef.current.onError) paramsRef.current.onError(error);
        else console.error(error);
        return;
      }
      if (next === current) return;
      if (limitRef.current > 0 && durableChanged(current, next)) {
        const history = historyRef.current;
        history.past = [...history.past, durableOf(current)].slice(
          -limitRef.current,
        );
        history.future = [];
        syncHistoryCounts();
      }
      commit(next, action);
    },
    [commit, syncHistoryCounts],
  );

  const undo = useCallback(() => {
    const history = historyRef.current;
    const previous = history.past[history.past.length - 1];
    if (!previous) return;
    const current = stateRef.current;
    history.past = history.past.slice(0, -1);
    history.future = [durableOf(current), ...history.future];
    syncHistoryCounts();
    commit(restoreSnapshot(current, previous), { type: "UNDO" });
  }, [commit, syncHistoryCounts]);

  const redo = useCallback(() => {
    const history = historyRef.current;
    const [next, ...remaining] = history.future;
    if (!next) return;
    const current = stateRef.current;
    history.past = [...history.past, durableOf(current)];
    history.future = remaining;
    syncHistoryCounts();
    commit(restoreSnapshot(current, next), { type: "REDO" });
  }, [commit, syncHistoryCounts]);

  const reset = useCallback(() => {
    historyRef.current = { past: [], future: [] };
    syncHistoryCounts();
  }, [syncHistoryCounts]);

  const plateActions = useMemo<PlateActions<WellMetaT>>(
    () => ({
      addLayer: (name) => dispatch({ type: "ADD_LAYER", name }),
      addLayerWithAnnotations: (annotations, name) =>
        dispatch({ type: "ADD_LAYER", annotations, name }),
      renameLayer: (layerId, name) =>
        dispatch({ type: "RENAME_LAYER", layerId, name }),
      deleteLayer: (layerId) => dispatch({ type: "DELETE_LAYER", layerId }),
      moveLayer: (layerId, direction) =>
        dispatch({ type: "MOVE_LAYER", layerId, direction }),
      setActiveLayer: (layerId) =>
        dispatch({ type: "SET_ACTIVE_LAYER", layerId }),
      setLayerAnnotations: (layerId, annotations) =>
        dispatch({ type: "SET_LAYER_ANNOTATIONS", layerId, annotations }),
      setActiveWellAnnotation: (annotationId) =>
        dispatch({ type: "SET_ACTIVE_WELL_ANNOTATION", annotationId }),
      setPlateSize: (size) => dispatch({ type: "SET_PLATE_SIZE", size }),
      setSelection: (selection) =>
        dispatch({ type: "SET_SELECTION", selection }),
      setSelectionWithExcluded: ({ selection, excludedWells }) =>
        dispatch({
          type: "SET_SELECTION_WITH_EXCLUDED",
          selection,
          excludedWells,
        }),
      setExcludedWells: (wells) =>
        dispatch({ type: "SET_EXCLUDED_WELLS", wells }),
      setViewMode: (mode) => dispatch({ type: "SET_VIEW_MODE", mode }),
      replacePlateState: (newState) =>
        dispatch({ type: "REPLACE_PLATE_STATE", state: newState }),
    }),
    [dispatch],
  );

  const history = useMemo<PlateHistory>(
    () => ({
      canUndo: historyCounts.past > 0,
      canRedo: historyCounts.future > 0,
      undo,
      redo,
      reset,
    }),
    [historyCounts, undo, redo, reset],
  );

  return { plateState: state, plateActions, history };
};
