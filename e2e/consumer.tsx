// Built against the packed tarball: imports resolve to the published files.
import {
  Plate,
  PlateControls,
  type PlateLayer,
  usePlateReducer,
} from "@nitro-bio/platemap";
import "@nitro-bio/platemap/styles.css";
import { version } from "react";
import { createRoot } from "react-dom/client";

const layers: PlateLayer[] = [
  {
    id: "layer-1",
    name: "Layer 1",
    annotations: [{ id: "a", label: "Control", wells: [0], color: "blue" }],
  },
];

const App = () => {
  const { plateState, plateActions, history } = usePlateReducer({
    initialPlateSize: 96,
    initialLayers: layers,
  });
  return (
    <main>
      <output id="react-version">{version}</output>
      <output id="selection">
        {[...(plateState.selection?.wells ?? [])]
          .sort((a, b) => a - b)
          .join(",")}
      </output>
      <button
        type="button"
        id="undo"
        disabled={!history.canUndo}
        onClick={history.undo}
      >
        Undo
      </button>
      <button
        type="button"
        id="exclude"
        onClick={() => plateActions.setExcludedWells([95])}
      >
        Exclude H12
      </button>
      <button
        type="button"
        id="theme"
        onClick={() => document.documentElement.classList.toggle("dark")}
      >
        Toggle dark
      </button>
      <div style={{ width: 720 }}>
        <Plate plateState={plateState} plateActions={plateActions} />
      </div>
      <PlateControls plateState={plateState} plateActions={plateActions} />
    </main>
  );
};

const root = document.getElementById("root");
if (!root) throw new Error("missing root");
createRoot(root).render(<App />);
