import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import "../platemap.css";
import "./demo.css";
import {
  PLATE_SIZES,
  Plate,
  PlateControls,
  type PlateLayer,
  type PlateSize,
  usePlateReducer,
} from "../index";
import { WellAnnotationEditor } from "./WellAnnotationEditor";

const DEMO_LAYERS: PlateLayer[] = [
  {
    id: "treatment",
    name: "Treatment",
    annotations: [
      {
        id: "vehicle",
        label: "Vehicle control",
        wells: [0, 12, 24, 36, 48, 60, 72, 84],
        color: "green",
      },
      {
        id: "compound-a",
        label: "Compound A",
        wells: [1, 2, 13, 14, 25, 26],
        color: "blue",
      },
      {
        id: "compound-b",
        label: "Compound B",
        wells: [4, 5, 16, 17, 28, 29],
        color: "orange",
      },
    ],
  },
  {
    id: "samples",
    name: "Sample groups",
    annotations: [
      {
        id: "cohort-1",
        label: "Cohort 1",
        wells: [1, 4, 13, 16, 25, 28],
        color: "purple",
      },
    ],
  },
];

const App = () => {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  const { plateState, plateActions, history } = usePlateReducer({
    initialPlateSize: 96,
    initialLayers: DEMO_LAYERS,
    initialSelection: { wells: [1, 2, 13, 14, 25, 26] },
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z")
        return;
      event.preventDefault();
      if (event.shiftKey) history.redo();
      else history.undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [history]);
  return (
    <main className="demo">
      <header className="demo-header">
        <span className="demo-eyebrow">Interactive example</span>
        <h1>Build a layered plate map</h1>
        <p>
          Select wells, describe an experimental group, and compose multiple
          annotation layers without losing the plate context.
        </p>
      </header>
      <div className="demo-toolbar">
        <button
          type="button"
          disabled={!history.canUndo}
          onClick={history.undo}
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!history.canRedo}
          onClick={history.redo}
        >
          Redo
        </button>
        <label>
          Plate size{" "}
          <select
            value={plateState.plateSize}
            onChange={(event) =>
              plateActions.setPlateSize(Number(event.target.value) as PlateSize)
            }
          >
            {PLATE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          aria-pressed={dark}
          onClick={() => setDark(!dark)}
        >
          Dark mode
        </button>
        <span className="demo-hint">
          Drag to select · Shift/⌘ to add · arrows, Space and Esc on the plate
        </span>
      </div>
      <Plate plateState={plateState} plateActions={plateActions} />
      {plateState.viewMode === "flat" && (
        <WellAnnotationEditor
          plateState={plateState}
          plateActions={plateActions}
        />
      )}
      <PlateControls plateState={plateState} plateActions={plateActions} />
    </main>
  );
};

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Failed to find the root element");
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
