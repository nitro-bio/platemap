# Nitro Platemap

Accessible React components for building interactive laboratory plate maps. Nitro Platemap supports standard plates from 24 to 1,536 wells, layered well annotations, keyboard and drag selection, undo/redo, CSV/JSON import and export, and themeable styling that doesn't leak into your app.

Built for [Nitro Bio's PlatePlanner](https://plateplanner.nitro.bio/), and available as a standalone React package.

![Nitro Platemap annotation editor with selected and annotated wells](docs/screenshots/flat-view.jpg)

## Features

- Model a plate as an ordered stack of independently editable layers
- Select wells, rows, columns or rectangles by click, drag or keyboard
- An ARIA grid with a single tab stop, arrow-key navigation and screen reader labels for every well
- Built-in undo/redo of plate data, and an optional controlled mode for your own store
- A read-only `PlateView` for previews and archived records
- Up to four annotation colors per well, then a `+N` overflow segment
- Tidy CSV and versioned JSON import and export
- A plain, scoped stylesheet with `--platemap-*` tokens and dark mode; no Tailwind required
- React 18 and 19

## Install

```sh
pnpm add @nitro-bio/platemap
```

## Quick start

```tsx
import { Plate, PlateControls, usePlateReducer } from "@nitro-bio/platemap";
import "@nitro-bio/platemap/styles.css";

export function PlateEditor() {
  const { plateState, plateActions, history } = usePlateReducer({
    initialPlateSize: 96,
  });

  return (
    <>
      <button disabled={!history.canUndo} onClick={history.undo}>
        Undo
      </button>
      <Plate plateState={plateState} plateActions={plateActions} />
      <PlateControls plateState={plateState} plateActions={plateActions} />
    </>
  );
}
```

`usePlateReducer` is the state engine shared by `Plate` and `PlateControls`. Layers are stored in visual top-to-bottom order, and there is always at least one layer. Selection and excluded wells are shared by all layers. `plateActions` keeps the same identity across renders.

## Selecting wells

| Input | Effect |
| --- | --- |
| Click a well | Select only that well; click it again to clear |
| Drag | Select the rectangle between two wells |
| Click a row or column header, or the corner | Select that row, column or the whole plate |
| Shift, Ctrl or Cmd with any of the above | Add to or remove from the selection |
| Arrow keys, Home, End | Move focus (Ctrl/Cmd+Home/End go to the plate corners) |
| Shift+arrow | Extend a rectangle from the last focused well |
| Space / Enter | Toggle the focused well / select only it (or the header's row or column) |
| Ctrl/Cmd+A, Escape | Select all wells, clear the selection |

Excluded wells are never selected. Set `additiveSelection` on `Plate` to make plain clicks add to the selection, which helps on touch screens.

## Controlled mode

Pass `state` and `onStateChange` to keep the plate in your own store. Your app can also reject a change by not applying it.

```tsx
const [plate, setPlate] = useState(() =>
  createInitialPlateState({ initialPlateSize: 384 }),
);
const { plateState, plateActions, history } = usePlateReducer({
  state: plate,
  onStateChange: (next, action) => {
    setPlate(next);
    if (action.type !== "SET_SELECTION") save(next);
  },
  onError: (error) => toast(error.message),
});
```

Invalid actions, such as deleting the final layer, leave the state unchanged. They're reported through `onError` (or `console.error` when you don't pass one) instead of throwing.

## Undo and redo

`history.undo()` and `history.redo()` restore plate data: size, exclusions, layers and annotations. Selection, the active layer and the view mode are not recorded. History keeps 100 steps by default. Pass `history: { limit }` to change that, `history: false` to turn it off, and call `history.reset()` after you load a different plate.

## Resizing plates

`plateActions.setPlateSize(size)` keeps every well at the same row and column, so B1 stays B1. Wells that don't exist on a smaller plate are dropped. To warn before data is lost, call `remapWell(well, fromSize, toSize)`: it returns `null` for those wells.

## Annotations

```ts
interface WellAnnotation<Metadata = AnnotationMetadata> {
  id: string; // any unique, non-empty string
  label: string;
  wells: number[]; // zero-based, row-major
  color: AnnotationColor; // "blue", "red", ... or "#RRGGBB"
  metadata?: Metadata; // flat string | number | boolean | null values
}
```

The demo includes a complete [annotation editor example](src/demo/WellAnnotationEditor.tsx). It reads `plateState.selection` and the active layer, then saves changes with `plateActions.setLayerAnnotations`.

Color helpers:

- `ANNOTATION_COLORS`
- `normalizeAnnotationColor` (accepts `"Blue"` or `"#ff0000"`)
- `annotationColorToCSS`
- `annotationColorToHex`
- `annotationTextColor`

## Read-only plates

```tsx
<PlateView plateSize={96} layer={layer} excludedWells={[95]} />
```

`PlateView` is a keyboard-navigable grid marked read-only.

## Layers view

Flat view shows and edits the active layer. Layers view shows the whole stack read-only. Use a plane's label button, the arrow keys or a horizontal scroll to move through it.

![Nitro Platemap layers view with two layers](docs/screenshots/layers-view.jpg)

`PlateControls` handles layers and files:

- Creating, renaming, reordering and deleting layers, with confirmation before deleting.
- Switching views.
- File import and export. Set `showExportControls={false}` to provide exports elsewhere.

## Styling

Import `@nitro-bio/platemap/styles.css` once (`@nitro-bio/platemap/dist/nitro-platemap.css` also works). The stylesheet is plain CSS:

- It doesn't reset global styles.
- It only styles elements inside `.platemap` roots.
- It works with or without Tailwind.

To theme it, override `--platemap-*` tokens on `.platemap` or any ancestor:

```css
.my-app .platemap {
  --platemap-focus-ring: #7c3aed;
  --platemap-selection-ring: #4c1d95;
  --platemap-color-blue: #2563eb;
}
```

Dark mode applies under a `.dark` class or `[data-theme="dark"]` on any ancestor. See [`src/platemap.css`](src/platemap.css) for every token.

## Data formats

JSON documents use `schemaVersion: 2` and contain `plateSize`, `excludedWells` and `layers`. Transient state (selection, active IDs and view mode) is not saved.

`parsePlateState` accepts:

- version 2 documents
- version 1 documents
- 1.x flat state

Tidy CSV import:

- Requires `Well` and `Annotation` columns.
- `Annotation Key` and `Color` are optional, and other columns become metadata.
- An empty `Well` declares an annotation with no wells.
- Text becomes a number or boolean only when written canonically (`5`, `true`), so `007` stays a string.

## Migrating from 2.x

- **Colors:**
  - Replace `annotationStyle: BLUE_STYLE` with `color: "blue"`, and `annotationStyle.color` with `color`.
  - `ANNOTATION_STYLES` is now `ANNOTATION_COLORS`.
  - Custom hex colors no longer need a matching style ID.
- **Styles:**
  - Import `@nitro-bio/platemap/styles.css`.
  - Remove any Tailwind `@source` line that pointed at the platemap bundle.
  - Rename overridden `--color-plate-*`, `--color-well-*` or `--color-control-*` variables to their `--platemap-*` equivalents.
- **Selection:**
  - Remove `buildUpSelection`, `selectionTolerance` and `selectionDragContainer`.
  - Shift, Ctrl and Cmd now add to the selection; use `additiveSelection` to always add.
  - Remove your own Escape handler, and your Shift-key tracking for selection; the grid handles both.
- **Tests and queries:** wells are `gridcell`s named like `A1, Control`, with `aria-selected`. They are no longer buttons.
- **Undo:** delete hand-rolled undo stacks and use `history`.
- **Errors:** actions no longer throw. Use `onError` if you relied on exceptions.
- **Removed:**
  - `PlateSelection.className`
  - `csvCellToIndex` (use `excelCellToIndex`)
  - `wellAnnotationsToList`
  - `wellAnnotationsToCSV`
- **Resizing:** `setPlateSize` now remaps by row and column. Previously it kept the raw index, which silently moved wells.

## Development

```sh
pnpm install
pnpm dev           # demo at http://localhost:3000
pnpm test          # unit tests
pnpm test:packed   # build the npm tarball and test it in React 18 and 19 apps
pnpm changeset     # describe a change for the next release
```

## Documentation

- [API documentation](https://docs.nitro.bio/Platemap)
- [Layer specification](docs/plate-map-layers-spec.md)
- [PlatePlanner](https://plateplanner.nitro.bio/): build and share plate maps

## License

[MIT](LICENSE). Versions 3.0.0 and later are MIT licensed. Earlier releases (1.0.0–2.0.3) keep the license they shipped with.
