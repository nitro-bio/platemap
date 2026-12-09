# @nitro-bio/platemap

## 3.0.0

### Major Changes

- 6331c8f: Platemap is now MIT licensed and developed in its own repository. Versions 1.0.0 to 2.0.3 keep the license they shipped with.

  Breaking changes (see the migration guide in the README):

  - `WellAnnotation.annotationStyle` is replaced by `color`. The `*_STYLE` constants and `ANNOTATION_STYLES` are replaced by `ANNOTATION_COLORS`.
  - JSON documents use `schemaVersion: 2`. Version 1 documents and 1.x state still import.
  - The stylesheet no longer includes Tailwind. It is scoped to `.platemap`, uses `--platemap-*` tokens, and is also exported as `@nitro-bio/platemap/styles.css`. Consumers no longer need Tailwind or an `@source` line.
  - `Plate` drops the `buildUpSelection`, `selectionTolerance` and `selectionDragContainer` props. Shift, Ctrl or Cmd now add to the selection; `additiveSelection` turns that on for every click.
  - Wells are `gridcell`s in an ARIA grid with one tab stop, instead of buttons.
  - Invalid actions no longer throw: they are ignored and reported through `onError`.
  - IDs can be any non-empty string.
  - `setPlateSize` keeps wells at the same row and column instead of the same index.
  - `PlateSelection.className`, `csvCellToIndex`, `wellAnnotationsToList` and `wellAnnotationsToCSV` are removed.

  New:

  - Controlled mode (`state`, `onStateChange`).
  - Built-in undo and redo (`history`).
  - Keyboard selection.
  - A read-only `PlateView`.
  - `remapWell` and `remapWells`.
  - Color helpers.
  - Multi-annotation wells with a `+N` badge.
  - Dark-mode tokens.

  Fixed:

  - React 18 support: React is no longer bundled.
  - Shift+click toggling twice.
  - Lowercase hex colors.
  - Range labels that crossed rows.
  - CSV round-trip data loss.
  - Repeat file imports.
  - Downloads that could be cancelled.
  - `crypto.randomUUID` failing on plain-http pages.
