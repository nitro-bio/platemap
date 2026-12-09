import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";

import type { PlateLayer } from "../schemas";
import {
  createInitialPlateState,
  PlateActionError,
  type PlateState,
  transitionPlateState,
  usePlateReducer,
} from "./usePlateReducer";

const idFactory = () => {
  let index = 0;
  return () => `generated-${++index}`;
};

const layers: PlateLayer[] = [
  {
    id: "layer-1",
    name: "Layer 1",
    annotations: [
      { id: "a", label: "Control", wells: [12, 95], color: "blue" },
    ],
  },
];

describe("transitionPlateState", () => {
  const initial = createInitialPlateState({
    initialPlateSize: 96,
    initialLayers: layers,
    initialExcludedWells: [11],
    initialSelection: { wells: [12, 13] },
  });

  test("resizing keeps wells at the same row and column", () => {
    const larger = transitionPlateState(initial, {
      type: "SET_PLATE_SIZE",
      size: 384,
    });
    // B1 (96: 12) -> B1 (384: 24); H12 (96: 95) -> H12 (384: 179).
    expect(larger.layers[0].annotations[0].wells).toEqual([24, 179]);
    expect(larger.excludedWells).toEqual([11]);
    expect(larger.selection?.wells).toEqual([24, 25]);

    const smaller = transitionPlateState(larger, {
      type: "SET_PLATE_SIZE",
      size: 24,
    });
    // H12 and A12 do not exist on a 4x6 plate.
    expect(smaller.layers[0].annotations[0].wells).toEqual([6]);
    expect(smaller.excludedWells).toEqual([]);
  });

  test("invalid actions leave the state unchanged instead of throwing", () => {
    expect(
      transitionPlateState(initial, {
        type: "DELETE_LAYER",
        layerId: "layer-1",
      }),
    ).toBe(initial);
    expect(
      transitionPlateState(initial, {
        type: "SET_ACTIVE_LAYER",
        layerId: "nope",
      }),
    ).toBe(initial);
    expect(
      transitionPlateState(initial, {
        type: "MOVE_LAYER",
        layerId: "layer-1",
        direction: "down",
      }),
    ).toBe(initial);
  });

  test("selection never contains excluded or out-of-range wells", () => {
    const next = transitionPlateState(initial, {
      type: "SET_SELECTION",
      selection: { wells: [11, 12, 12, 400] },
    });
    expect(next.selection?.wells).toEqual([12]);
  });
});

describe("usePlateReducer", () => {
  test("creates, renames, moves and deletes layers with stable actions", () => {
    const { result } = renderHook(() =>
      usePlateReducer({ initialPlateSize: 96, generateId: idFactory() }),
    );
    const actions = result.current.plateActions;
    act(() => actions.addLayer());
    expect(result.current.plateState.layers.map((layer) => layer.name)).toEqual(
      ["Layer 2", "Layer 1"],
    );
    const active = result.current.plateState.activeLayerId;
    act(() => actions.renameLayer(active, "Treatment"));
    act(() => actions.moveLayer(active, "down"));
    expect(result.current.plateState.layers[1].name).toBe("Treatment");
    act(() => actions.deleteLayer(active));
    expect(result.current.plateState.layers).toHaveLength(1);
    expect(result.current.plateActions).toBe(actions);
  });

  test("reports invalid actions through onError", () => {
    const onError = vi.fn();
    const { result } = renderHook(() =>
      usePlateReducer({
        initialPlateSize: 24,
        initialLayers: layers.map((layer) => ({ ...layer, annotations: [] })),
        onError,
      }),
    );
    act(() => result.current.plateActions.deleteLayer("layer-1"));
    expect(onError).toHaveBeenCalledWith(expect.any(PlateActionError));
    expect(onError.mock.calls[0][0].message).toBe(
      "Cannot delete the final layer",
    );
    expect(result.current.plateState.layers).toHaveLength(1);
  });

  test("lets several actions in one event build on each other", () => {
    const { result } = renderHook(() =>
      usePlateReducer({ initialPlateSize: 96, generateId: idFactory() }),
    );
    act(() => {
      result.current.plateActions.addLayer("A");
      result.current.plateActions.addLayer("B");
    });
    expect(result.current.plateState.layers.map((layer) => layer.name)).toEqual(
      ["B", "A", "Layer 1"],
    );
  });

  test("undoes and redoes plate data but not selection or view", () => {
    const { result } = renderHook(() =>
      usePlateReducer({ initialPlateSize: 96, initialLayers: layers }),
    );
    expect(result.current.history.canUndo).toBe(false);
    act(() => result.current.plateActions.setSelection({ wells: [1] }));
    act(() => result.current.plateActions.setViewMode("layers"));
    expect(result.current.history.canUndo).toBe(false);

    act(() => result.current.plateActions.setLayerAnnotations("layer-1", []));
    act(() => result.current.plateActions.setExcludedWells([5]));
    expect(result.current.history.canUndo).toBe(true);

    act(() => result.current.history.undo());
    expect(result.current.plateState.excludedWells).toEqual([]);
    expect(result.current.plateState.layers[0].annotations).toEqual([]);
    act(() => result.current.history.undo());
    expect(result.current.plateState.layers[0].annotations).toHaveLength(1);
    expect(result.current.plateState.viewMode).toBe("layers");
    expect(result.current.plateState.selection?.wells).toEqual([1]);
    expect(result.current.history.canUndo).toBe(false);

    act(() => result.current.history.redo());
    expect(result.current.plateState.layers[0].annotations).toEqual([]);
    expect(result.current.history.canRedo).toBe(true);

    act(() => result.current.plateActions.setPlateSize(384));
    expect(result.current.history.canRedo).toBe(false);
  });

  test("honors the history limit and can be turned off", () => {
    const { result } = renderHook(() =>
      usePlateReducer({ initialPlateSize: 96, history: { limit: 1 } }),
    );
    act(() => result.current.plateActions.setExcludedWells([1]));
    act(() => result.current.plateActions.setExcludedWells([2]));
    act(() => result.current.history.undo());
    act(() => result.current.history.undo());
    expect(result.current.plateState.excludedWells).toEqual([1]);

    const off = renderHook(() =>
      usePlateReducer({ initialPlateSize: 96, history: false }),
    );
    act(() => off.result.current.plateActions.setExcludedWells([1]));
    expect(off.result.current.history.canUndo).toBe(false);
  });

  test("works as a controlled component", () => {
    const onChange = vi.fn();
    const { result } = renderHook(() => {
      const [state, setState] = useState<PlateState>(() =>
        createInitialPlateState({
          initialPlateSize: 24,
          initialLayers: layers.map((layer) => ({ ...layer, annotations: [] })),
        }),
      );
      return usePlateReducer({
        state,
        onStateChange: (next, action) => {
          onChange(action.type);
          setState(next);
        },
      });
    });
    act(() => result.current.plateActions.setExcludedWells([3]));
    expect(result.current.plateState.excludedWells).toEqual([3]);
    act(() => result.current.history.undo());
    expect(result.current.plateState.excludedWells).toEqual([]);
    expect(onChange.mock.calls.map(([type]) => type)).toEqual([
      "SET_EXCLUDED_WELLS",
      "UNDO",
    ]);
  });

  test("a controlled parent can reject a change", () => {
    const initial = createInitialPlateState({ initialPlateSize: 24 });
    const { result } = renderHook(() =>
      usePlateReducer({ state: initial, onStateChange: () => {} }),
    );
    act(() => result.current.plateActions.setExcludedWells([3]));
    expect(result.current.plateState.excludedWells).toEqual([]);
  });

  test("validates replaced states", () => {
    const onError = vi.fn();
    const { result } = renderHook(() =>
      usePlateReducer({ initialPlateSize: 24, onError }),
    );
    act(() =>
      result.current.plateActions.replacePlateState({
        ...result.current.plateState,
        excludedWells: [99],
      }),
    );
    expect(onError).toHaveBeenCalled();
    expect(result.current.plateState.excludedWells).toEqual([]);
  });
});
