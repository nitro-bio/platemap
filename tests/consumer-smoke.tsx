import {
  type AnnotationMetadata,
  Plate,
  PlateControls,
  type PlateState,
  PlateView,
  rangeToWells,
  transitionPlateState,
  usePlateReducer,
} from "@nitro-bio/platemap";
import "@nitro-bio/platemap/styles.css";
import { useState } from "react";

type Metadata = AnnotationMetadata & { concentration: number };

const state: PlateState<Metadata> = {
  plateSize: 24,
  layers: [
    {
      id: "layer-1",
      name: "Layer 1",
      annotations: [
        {
          id: "control",
          label: "Control",
          wells: rangeToWells({ plateSize: 24, start: 0, end: 1 }),
          color: "blue",
          metadata: { concentration: 5 },
        },
      ],
    },
  ],
  activeLayerId: "layer-1",
  activeWellAnnotationId: null,
  excludedWells: [],
  selection: null,
  viewMode: "flat",
};

transitionPlateState(state, { type: "SET_EXCLUDED_WELLS", wells: [23] });

export const Uncontrolled = () => {
  const { plateState, plateActions, history } = usePlateReducer<Metadata>({
    initialPlateSize: state.plateSize,
    initialLayers: state.layers,
  });
  return (
    <>
      <button type="button" disabled={!history.canUndo} onClick={history.undo}>
        Undo
      </button>
      <Plate plateState={plateState} plateActions={plateActions} />
      <PlateControls plateState={plateState} plateActions={plateActions} />
    </>
  );
};

export const Controlled = () => {
  const [plate, setPlate] = useState(state);
  const reducer = usePlateReducer<Metadata>({
    state: plate,
    onStateChange: setPlate,
    onError: (error) => console.warn(error.message, error.action.type),
  });
  return <Plate {...reducer} />;
};

export const ReadOnly = () => (
  <PlateView plateSize={24} layer={state.layers[0]} />
);
