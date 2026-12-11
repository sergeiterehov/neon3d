# Neon3D

Browser CAD for designing **3D-printable LED neon sign bases**: reference image → work area in
millimetres → strip and cut-pitch parameters → path → 3D model of the base and the separate
frame → **STEP/STL** export.

![Neon3D in 3D: the strip glow follows the path colours](docs/glow.png)

![Neon3D interface in 2D](docs/demo.png)

Everything is designed in the XY plane (front view, +Z towards the viewer); 3D is only there for
inspection. The app starts in **2D** — drawing and editing (path, base and channel outlines,
wire holes, cut marks); **3D** shows the solid model. The UI follows a CAD layout, ships with
Russian/English localization, light/dark themes, and trackpad-friendly navigation.

## Features

- **Reference:** PNG/JPG/WebP, drag & drop, aspect-preserving fit and centring; clicking the
  preview replaces the picture and the trash appears on it on hover. The image scale field
  carries a one-click “fit the work area to the image ratio” button next to it, and its opacity
  sits with the other display settings.
- **Work area:** dimensions in mm with the aspect lock as a toggle button beside them, the grid
  and the remaining options (grid step, “scale the model”, “scale the reference”) behind the gear
  icon in the section header, plus Photoshop-style guides, axes and dimension labels. “Scale the
  model” makes paths, cuts and rulers follow the area when it is resized; strip, base and frame
  parameters stay untouched.
- **Rulers:** measuring segments drawn over the 2D view with their length on the label; drag the
  ruler or either end, listed in the tree under **Rulers**. “Calibrate size” takes the real
  length of a ruler and scales the work area, paths, cuts and the other rulers to match it.
- **Strip:** width (4 mm by default), height (12 mm), cut pitch, wire-hole diameter, and the width
  tolerance of the channel; wire holes are off, at the start or at both ends of every path. The
  magnet tolerance lives in the work-area settings popover.
- **Tape routing:** two ways to lay the LED tape. *Centre* (default) runs it along the drawn path,
  so the cut pitch and its magnet apply. *Outline* first builds an outline of the set size around
  the path and runs the tape along its contour: an open path becomes one loop with round caps, a
  closed one becomes two nested loops, and the plate wraps the actual tape instead of the paths.
  The mode is project-wide and every path can override it (“Routing: project default / centre /
  outline” in the Path tab), so both styles mix in one drawing. With outline routing there is no
  pitch: cut marks, the magnet and the “length is not a multiple” check are off, and the tape is
  counted per run.
- **Outline crossings:** outlines merge or cover each other by object-list order. Touching outlines
  of the same colour become one continuous run; when the colours differ, the higher path keeps a
  continuous tape and the lower one is interrupted on both sides of it (with a wire hole at each
  new end), so no tube has to cross another.
- **Base:** rounded rectangle over the work area (corner radius is the only size), or a stroke band
  along the tape. “Fill closed paths” also fills every region the bands enclose — including loops
  that neighbouring open paths close together. The LED channel is always the strip plus its width
  tolerance on both sides. Base and back wall each have their own colour for the 3D view; the wall
  follows the base colour until it is overridden. Besides “Fill closed paths” there is “Fill the tape contour”, which
  fills the band between the two sides of a double (outline) tape — a closed letter keeps its
  counter hollow instead of turning into a solid block.
- **Path:** paste an SVG `d` or a whole `<svg>` (groups/transforms included), scale/fit, plus a
  visual editor (pen, select, nodes, Bézier handles, snapping).
- **Nodes:** every node is a *corner* (sharp, straight segments), a *fillet* (a tangent arc of a
  configurable radius is generated between the two neighbouring segments while the editor keeps
  a single point) or a *curve* (tangent Bézier handles). Switching kinds never leaves stray
  handles behind; “Split” at a node turns one curve into two (a closed loop becomes one open
  curve that starts and ends at that node).
- **Arcs:** the “Arc” tool takes three clicks — centre → start → end. The arc is stored
  parametrically (centre and ends), approximated with cubic segments and stays circular: drag
  the centre to move the whole arc, drag the start to change the radius, drag the end to change
  the sweep. `Esc` cancels an unfinished arc.
- **Joining paths:** select two or more open paths and press “Join” (`J`) — they are stitched by
  their nearest ends into one path. Coincident ends are welded, otherwise the nearest ends are
  connected with a straight segment; parametric arcs survive.
- **2D/3D modes:** the app opens in 2D; 2D shows the path, base outline, channel outline, holes
  and cut marks. The 3D model is built when you switch to 3D (and before export), not on every
  move in 2D.
- **Transparency and layers:** separate sliders for the 3D model and the 2D geometry, plus
  toggles for the base/channel outlines and every layer, and a “Rulers” switch for the measuring
  lines. “Cut marks” hides the whole print-cut overlay — red cut lines and the orange pitch
  marks — and switches itself back on when the cut tool is selected.
- **Selection and groups:** click to select, `Shift` to add/remove, `⌘/Ctrl + A` for everything,
  a CAD-style box on empty space — left to right keeps only paths fully inside, right to left
  keeps everything it touches; empty click or `Esc` to clear; nested groups (groups inside groups), duplicate, delete, drag to move, arrow keys and
  `Shift` axis constraint. In the tree, rows can be dragged: drop on the edge of another row to
  reorder it, drop on the middle of a group (or on the “Path” root) to move the item into that
  group or back to the top level. Groups can be nested this way, but never into their own
  descendants, and the other tree sections (holes, cuts, rulers, parts) are not drop targets. Selection is shared by the tree, the viewport and the inspector; strip
  parameters are shown only for selected paths.
- **Palette and path colour:** path colours come from a palette configured in the “Strip” tab;
  paths store a reference to a palette entry rather than a colour value, so editing an entry
  recolours every path that uses it. Deleting an entry asks which remaining entry replaces it
  (all users of the deleted colour are repainted), and the last entry cannot be deleted; palette
  edits are saved with the project. The colour is visible while the path is not selected and
  drives the 3D glow. Construction paths have no colour.
- **Clones:** “Clone” creates a linked copy of a path. The clone follows the source geometry and
  colour (including later edits) plus an offset, but it can only be moved — its nodes, channel
  and holes are not editable; the colour is inherited from the source but can be overridden. Its
  inspector shows the name and colour only, and the selection stroke is violet rather than teal.
  **Detach link** turns a clone into a standalone path that keeps the colour it showed. Its
  context menu also duplicates the source into a free path (landing next to the clone), clones the
  source once more, and splits the clone into tape runs — that split detaches the clone first, so
  the source keeps its own tape. Deleting the source deletes the remaining clones.
- **Strip crossings:** always split — no toggle. Where tapes meet, the one higher in the object
  list stays continuous and the lower one ends right at its edge, as if running underneath, and
  resumes on the other side; a fragment trapped between the two sides of a closed upper loop is
  dropped instead of becoming an isolated segment, while a tape that starts or ends inside a loop
  keeps its piece and still reaches its own end. Every fresh end gets a wire hole, so a strip may
  become several segments. This applies to centre and outline routing alike, and the pitch cut
  marks are drawn along the tape runs, never on bare path sections. A wire hole always stays clear
  of the other tapes: at a cut end (and at a free end that happens to sit under another tape) it
  is moved inwards along its own tape until the hole fits under it, instead of poking through the
  crossing tape. The straight end cap is shaved back until both of its band corners clear
  the crossing band, so an oblique crossing never shows a corner digging into the upper tape.
- **Strip glow (3D):** on by default; the band is lit in its path colour and a bloom pass
  spreads the light over the base, so it reads as a neon tube instead of a flat translucent
  rectangle. Switch it off and the tape is drawn unlit and matte; hiding the tape hides the glow
  with it.
- **Fillet handle:** a fillet node shows a handle on its arc — drag it to change the radius, the
  same value the node panel edits numerically.
- **Cameras:** 2D and 3D keep their own pose. 3D opens in a slight three-quarter view from the
  upper right and remembers where it was left, 2D always faces the drawing plane.
- **Construction path:** a path that gets no channel and no holes but still shapes the base
  (stroke/contour) — handy for tying separate elements together. Its **Modifier** picks how the
  line acts on the voids it passes over: **Base** widens the plate with a band the width of the
  base, **Fill** pours base into the voids the line crosses (never into the space outside the
  plate), and **Keep empty** leaves those voids empty after the closed-contour and tape-contour
  fill switches, so a window stays a window. A short line inside a letter counter is enough —
  the whole counter is affected. The panel shows what the chosen mode does right under the switch.
- **Split into tape runs:** when crossings cut a path's tape into several segments, the context
  menu turns it into one path per segment — the path itself is removed, the new paths keep its
  colour and group, and the tape is routed along their centre. A clone is detached and split on
  its own, so its source is left alone. The item is disabled while the path lays a single segment.
- **Build progress:** the model builds in the worker and reports its percentage by stage
  (base outline, back-wall groove, channel, holes, back wall) while partial meshes are shown.
- **Print cutting:** vertical cuts in XY (pieces stay flat and print face-up), automatic layout
  for a 240×240 mm bed (configurable) plus manual lines; a glued butt seam or a dovetail lock,
  and a back-wall joint that keeps the wall in one piece across the seam; bed/hole checks,
  exploded 3D view and a per-piece ZIP export. Pieces that do not fit the bed are flagged in red
  in 3D and in the tree, with the overshoot in millimetres.
- **Cut pitch:** length, section count, Δ remainder, cut marks, a flattened “strip unwrap”,
  snapping while dragging and one-click fitting.
- **Wire holes:** start/end for open strips, the seam for closed ones, per-path modes, or none at
  all.
- **Profile:** LED channel, through holes, a glue groove for the back wall and a **separate back wall
  part** with a tongue and a cavity for wiring/driver. Live profile diagram in the panel.
- **Export:** STEP/STL (all cut pieces in one file, solid bodies, per-piece ZIP) and a JSON
  project.
- **Empty project:** the viewport shows a start card with import, pen and sample buttons in one
  row; the card can be closed.
- **Project:** autosave to localStorage, open/save `.neon3d.json`, undo/redo, keyboard shortcuts.
  Undo and redo keep the current selection while the restored document still holds it, so undoing
  a node edit leaves that node selected.

## Quick start

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The first run downloads the OCCT WASM bundle (~7.3 MB gzip) — the
status bar shows the progress. Once loaded, the model is rebuilt in a background worker.

```bash
npm run build     # tsc + production build
npm run preview   # preview the production build
npm test          # unit tests (Vitest)
npm run lint      # ESLint
```

## How the model is built

### Two printed parts

1. **Base** — a plate/band with the LED channel and wire holes. The back side carries a shallow
   **groove** along the outline (a tongue-and-groove joint for gluing).
2. **Back wall** — the side walls of the rear part, a separate part. Its front edge is a tongue that
   fits the groove of the base. The wall forms a cavity for wiring and the power supply.

This split lets the base print with a minimum of supports (channel up, flat back on the bed)
while the back wall prints as a flat ring.

### Profile

All profile dimensions are in millimetres:

| Parameter | Default | Meaning |
|---|---:|---|
| Base thickness | 6 | Plate under the channel |
| Channel depth | 4.5 | Depth of the LED channel; the width is always strip + 2 × tolerance |
| Hole diameter | 4 | Through hole for the wire |
| Edge lip | 2 | Material from the outer edge to the groove |
| Lap depth | 1.5 | Depth of the groove/tongue |
| Glue gap | 0.15 | Clearance inside the groove |
| Back wall thickness / height | 4 / 20 | Wall and cavity for the driver |

### Geometry (short)

- 2D contours are built in **Clipper** (offsets, strokes, booleans) and then extruded in
  **OCCT/Replicad**.
- The base area depends on the method:
  - *rectangle* — a rounded plate the size of the work area;
  - *stroke* — a band of the given width along every subpath; with the fill flag the holes of the
    whole band network are filled, so a loop closed by several paths becomes a solid plate; the
    tape fill adds the outline band itself (`TapeRuns.fill`).
- The channel is subtracted along the path to `channelDepth`; at the base edge it forms an open
  notch.
- The back groove is a ring between two inner offsets, subtracted to `lapDepth`.
- The frame is the ring `offset(edgeLip+glueGap)` minus `offset(edgeLip+glueGap+frameThickness)`
  with a height of `frameDepth + lapDepth`; its front part is the tongue.
- Holes are Ø `holeDiameter` cylinders from the channel bottom through the base.

## Cut pitch tool

For every subpath the app computes:

- the path length `L` (along the smoothed curve);
- the number of sections `n = round(L / p)` and the target length `n·p`;
- the remainder `Δ = L − n·p` and the waste;
- cut marks every `p` mm, the seam (for closed paths) and the bend positions.

**Pitch magnet** is off by default. When enabled in the viewport toolbar, releasing a dragged node
searches for a shift along the “best” direction (the bisector of the adjacent segments or the
segment direction) that makes the length a multiple of the pitch, as long as the shift stays within
the tolerance (2 mm by default). Grid snapping is also off by default. Both settings are saved with
the project. When fitting is impossible the Δ is shown and two buttons are available:

- **Scale** — uniformly scale the subpath;
- **End** — fit the last node of an open path.

The “strip unwrap” view shows the cut marks, bends and seam on a straight line — handy for
checking where a cut lands relative to the corners. A warning appears when a cut mark is closer
than 5 mm to a bend.

## Cutting the model for printing

The tool exists to print large bases on a small bed. The model is cut by **vertical planes only**
(normal in XY): layers stay in XY planes, every piece prints face-up exactly like the solid
model.

- **Bed:** X/Y/Z are set in the “Print cut” tab (240×240×240 by default); the whole bed is
  usable. “Cut for printer” builds the minimal grid of cuts; lines can be added with the “Cut”
  tool (`C`) and removed from the list.
- **Cut trimming:** a drawn or automatic cut is extended at both ends to the **work area** border
  or to the nearest other cut — whichever is closer (outwards first, inwards when the line
  already sticks out). The trimmed segment is what the 2D view and the layout use. In 2D the
  selected cut can be dragged as a whole (by its middle) or by either endpoint — on release the
  trimming runs again, so the ends land on the area border or on a neighbouring cut. Selecting a
  cut in the viewport opens its own “Cut” tab next to the scissors icon.
- **Pieces:** the base is cut by the cut planes; a piece is the intersection of the finished body
  with the 2D cell prism, so the channel, holes and profile are preserved. The back wall is cut
  by the same planes too, unless the back-wall joint is on — then it becomes separate arcs cut
  beside the seams. 2D shows the cut lines and the placed locks; 3D shows the pieces with
  explode.
- **No slivers:** a piece whose material is thinner than “Smallest piece” (6 mm by default) is merged
  into its smallest solid neighbour, so a cut that grazes the plate cannot leave an unprintable
  strip. A cut whose seams were all merged away separates nothing: it keeps its line in the viewport
  but is marked as inactive.
- **Bed fit:** every piece is measured against the bed (X/Y/Z). A piece that is too big glows red
  in 3D and its row in the “Parts” tree gets a red icon and a red `+<mm>` overshoot; the parts
  row shows the number of such pieces as `!N`.
- **Joint:** one project-wide choice — “None” (a plain glued butt seam) or a dovetail. The
  dovetail has a width, a depth and a flank angle for the whole project; each seam keeps its own
  tab direction and size override. The tab and the socket are cut into the outline of each piece
  before the pieces are booleaned out of the body: the tab half keeps the tab, the other half gets
  it cut away, and both outlines step back by half the cut gap — one clean cut, no fused-on tab
  and no knife edge at its root. The key automatically shifts to the nearest spot where it fits
  (without touching the channel, frame or holes); if there is no such spot a warning appears.
- **Back-wall joint (on by default):** instead of cutting the wall on the base seam, the wall is
  cut once per crossing with the seam, `cut offset` millimetres away from it along the wall
  contour (25 mm by default). The offset always runs in one direction; the side is picked
  automatically so the larger part is the one trimmed. The wall therefore spans the seam and holds
  the two base pieces together, and it is produced as separate arcs (F1…Fn) rather than as part of
  the base pieces. Each cut can override the offset; while its field is empty the project value is
  shown as a placeholder. The switch is disabled while the back wall itself is off.
- **Cut gap:** “Cut gap” (0.2 mm by default) is the glue gap of every seam: each piece steps back
  half of it from the cut plane, so the two pieces never butt together and the seam has room for
  glue. The same value opens the dovetail socket, so the gap is the only play of the lock and a
  zero gap leaves it tight; the tab root reaches back across the gap to stay on its half.
- **Per seam:** a cut that crosses several runs of the plate produces one seam per run, and every
  seam keeps its own lock (tab direction, width, depth, offset). The offset is a fraction of the
  seam itself, so 50% is always its middle; it is dragged in the 2D viewport. Pick the seam with
  the numbers in the inspector or by clicking its point in the viewport; “To all seams” copies the
  current one onto the whole cut.
- **Shrinking lock:** when the requested tab does not fit a seam, it is reduced step by step
  (down to 6×2.5 mm, then the other tab side) until it fits instead of leaving the seam empty; the
  inspector says “Lock reduced to W×D mm”.
- **Seam points:** every seam shows a point in the viewport even when no lock could be placed
  (green — tab, amber — nothing), so a failed seam can be dragged and fixed instead of silently
  disappearing. Fitting is always automatic: the lock is placed, shifted and shrunk on its own,
  so there is no “Auto” button. The seam's width and depth are overrides — an empty field shows
  the project value as a placeholder, and clearing it hands the value back to the project.
- **Checks:** every piece must fit the bed; a cut must not cross a hole.
- **Export:** with cutting enabled, “Export → All pieces (single STEP/STL)” writes every piece
  and wall arc into one file; “Pieces (ZIP)” writes each piece as a separate STEP/STL. The model
  comes from the last successful worker build.

## Controls

| Action | Key |
|---|---|
| Undo / redo | `⌘/Ctrl + Z` / `⌘/Ctrl + Shift + Z` |
| 2D / 3D mode | `2` / `3` |
| Select / pen / arc / cut | `V` / `P` / `A` / `C` |
| Delete node or selection | `Delete` / `Backspace` |
| Finish drawing / clear selection | `Esc` |
| Finish drawing | `Enter` |
| Duplicate selection | `⌘/Ctrl + D` |
| Group / ungroup | `⌘/Ctrl + G` / `⌘/Ctrl + Shift + G` |
| Join open paths | `J` |
| Nudge selection | arrow keys (`Shift` for bigger steps) |
| Fit view | `F` |
| Save project | `⌘/Ctrl + S` |

**Trackpad:** two fingers pan, pinch zooms to the cursor, a click selects/draws. Right button (or
a two-finger press) orbits in 3D and pans in 2D; the middle button pans. A plain wheel zooms.
There is no separate pan tool. Clear the selection with an empty click or `Esc`.

With the pen tool a click places a corner point, a drag creates a smooth node and a click on the
first point closes the contour. Clicking away from the last node starts a new path. A double
click on a segment inserts a node. Arc tool: click the centre, the start and the end (`Esc`
cancels). The orange centre and the arc endpoints can be dragged. In select mode a path or group
can be dragged, with `Shift` constraining the move to an axis.

## Export

- **All pieces (single STEP/STL)** — with cutting enabled (the default): one file where every base
  and frame piece sits in its original position. STEP contains separate named bodies, STL is a
  single binary mesh; mesh quality is selectable (draft/normal/precise).
- **Whole base/frame (no cuts)** — solid bodies, as before cutting.
- **STEP without cuts** — the assembly (base + frame as separate bodies) or separate pieces; STL
  exports the base and frame separately.
- **Pieces (ZIP)** — every cut piece as its own STEP/STL file.
- **JSON project** — all parameters, paths, cuts and the reference (data URL); open it back via
  the “File” menu.

Units are millimetres. Export runs in the worker from the last successful build.

## Printing and gluing

- The base prints **back side down**: channel up, no supports. The back groove is a bridge about
  4 mm wide and needs no support either.
- The frame prints as a flat ring (tongue/face on the bed); the tongue is then glued into the
  base groove (CA/epoxy). The 0.15 mm clearance can be tuned to your printer.
- The back wall cavity holds wiring and the power supply; check its inner volume in the “Model”
  panel.
- **Split bases:** pieces meet at vertical seams. Glue the seam and clamp it; with the back-wall
  joint the wall part spans the seam and holds both halves, without a loose plate to print or
  lose. The seam in the channel is closed by the strip, so channel alignment matters.
- There is no joint test coupon export yet — it is worth checking the first cut on a small
  fragment or a test print.

## Architecture

- **Vite + React 19 + TypeScript**.
- **Mantine 9 + Tabler Icons** for UI and themes; **i18next** for RU/EN.
- **Three.js + @react-three/fiber + drei** for the viewport and the path editor.
- **Replicad 1.2 (OCCT)** in a Web Worker for solids and STEP/STL.
- **Clipper** for 2D offsets/strokes/booleans, **svgpath** for SVG parsing.
- **zustand + immer** for state (document, selection, groups, clipboard), a custom undo/redo
  history and autosave.

```
src/
  path/       path model, SVG parser, arcs, groups, length, cut pitch, holes
  geometry/   2D Clipper (shared base area), outline tape runs, OCCT worker, checks, assembly
  viewport/   Three.js scene, camera, path editor, cut marks/holes
  components/ panels, inspector, dialogs
  store/      project, UI, model
  i18n/       RU/EN
  tests/      unit tests
```

### Build pipeline

1. The whole document (without the reference data URL) goes to the worker; the document revision
   is the job key.
2. The worker builds the `BuildRequest` itself: resolved tape runs (crossings already cut by
   object order), holes, base area, channel, groove/frame ring, the cut plan (cells, fastenings,
   keys, frame cuts) and the checks.
3. The plan result (`baseFaces`, channel, holes, cut plan, checks) lives in a separate store and
   feeds the 2D overlays and inspectors — no heavy geometry on the main thread. It also carries
   the tape preview of every run (`runs`, so the 2D view only triangulates it) and the per-path
   tape statistics (`pathStats`) the panels show, so the planner never runs in the UI thread.
4. The 3D build runs in stages: start (the old model is removed) → base outline → base with
   channel and holes → frame and pieces. Intermediate meshes appear in the scene immediately.
5. The “plan” and “build” queues keep only the latest revision: stale jobs are dropped, so
   drawing does not pile up recomputations. Before export the document is rebuilt if the model is
   out of date.
6. Pointer drags apply the last position once per animation frame (and exactly on release) and
   raise the `dragging` flag: the plan keeps following the drag, while the 3D rebuild waits for
   the end of the gesture. Lines use the local `FatLine` (same API as drei's `Line`) because drei
   disposes the material whenever the points change, which recompiles the shader on every frame.

### Interface

- The left panel is a single object tree (Mantine Tree) with the groups **Path** (groups and named
  paths), **Wire holes** (number + path name), **Print cut** (cuts with their angle) and
  **Pieces** (puzzle icon, count as secondary text — a dash until the model is built; the group is
  collapsed only on first show and then keeps the user's state). Clicking a piece highlights it in
  3D and leaves the path selection alone. A click selects one object, `⌘/Ctrl/Shift`+click adds to
  the selection. All actions live in the right-click context menu: duplicate, clone, split into
  tape runs, reverse, close, construction/strip, fit to area, group, delete; the cut root also
  offers auto layout and adding a cut. Top-level group icons keep the default colour. Path icons: a link for clones, a
  hammer for construction paths, a polygon/spline otherwise; the icon colour shows the state —
  the source colour for a clone, grey for construction, the light colour otherwise. Clone labels
  are violet, construction labels use the icon colour, normal labels are standard. Hole icons use
  the hole marker colour, cut icons use the cut line colour. There is a single, native row
  highlight. SVG import lives in the “File” menu.
- The joint settings of one cut are a plain subsection of its tab, without a card.
- The right panel is a set of icon tabs: **Work area** (reference as a subsection), **LED strip**
  (palette, size, cut pitch and tolerance, voltage and power, then the **Tape usage** subsection),
  **Model** (base, then the **Tape routing**, **Back wall** and **Profile** subsections),
  **Print cut** (the project switch, bed and joint), **Checks** with a count badge (orange for
  warnings, red for errors) and the contextual **Cut** (scissors, when a cut is selected) and
  **Path** tabs.
  Every tab uses the same subsection heading: a small dimmed label followed by a hairline rule,
  without a card and without side padding.
- The **Path** tab keeps its heading with the colour swatch at its right; the body starts with a
  labelled name field, then the tape routing tab (project default / along path / around path) and
  the outline size when the outline routing is in play. With several paths selected only what applies to all of them stays:
  the colour and the routing, where a value the selection disagrees on is left blank and a number
  shows its range as a placeholder. Selecting a node adds the **Point** subsection — delete and
  split icons in its heading, X/Y, then corner / curve / fillet; a fillet has its radius, a curve
  has its handle angle and tension plus a button that aims the handles through the neighbours.
  The strip length of the selection (or of the whole drawing) is shown in the status bar.
- Display settings (body/frame modes, transparency, explode, edges, layers, reference opacity,
  2D geometry opacity, statistics and the “Build” button) live in the window behind the
  **Display** button in the viewport. They are stored in the project, so a reopened file keeps the
  layers and transparency it was saved with; changing them never enters the undo history.
- Number fields apply on Enter or blur; sliders that change the document apply on release (a
  light marker is drawn while dragging). Explanatory texts live in tooltips; options are
  checkboxes; switches with four or more items become dropdowns. Inputs, cards and panels are
  separated by background rather than borders (an outline appears only on keyboard focus).

## Build and deployment

`npm run dev` for local development, `npm run build` for a production build in `dist`, `npm test`
and `npm run lint` for checks. Pushing to `main` runs GitHub Actions
(`.github/workflows/deploy.yml`): lint, tests, a build with the `/neon3d/` base path and a
GitHub Pages deployment (<https://sergeiterehov.github.io/neon3d/>).

## v1 limitations

- One solid profile variant.
- No automatic vectorisation of the reference — the path is drawn or pasted by hand.
- Arcs are stored as parametric centre + cubic Béziers; editing inner arc nodes or cutting an arc
  segment removes the parametric behaviour (a plain curve remains).
- Joining adds a straight segment between distant ends; coincident ends are welded.
- Groups are organisational: they do not change geometry and are not separate bodies.
- No driver mounts or cable glands inside the cavity.
- Cuts are straight only; pieces are joined with a glued butt seam or a dovetail lock, plus the
  back-wall joint. Through tenons, screws, plates and detachable latches are future work.
- The seam is not sealed; add sealant along it if needed.
- Millimetres only; a single material; no slicer integration.
- OCCT WASM is large: the first run downloads it, and complex paths take a few seconds to rebuild
  (in the worker, so the UI stays responsive).

## Roadmap

- More profiles (front lip, fillets, different channels).
- Reference auto-tracing and outline extraction.
- Driver placement, mounting bosses, cable channels.
- Through tenons/dovetails and detachable latch plates.
- A joint test coupon and strength-driven fastening placement.
- 3MF/print-project export and bed nesting.
