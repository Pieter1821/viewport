# MCP tools

Every tool the server offers. An agent picks them by itself, so you rarely need their names. They help when you want to be exact: "use `get_screenshot` with dark on".

Settings marked * are required. `documentId` is the id or file name of a design, or `live` for the one open in the editor. It can be left out when there is only one.

## Look at a design

Always available.

| Tool | What it does | Settings |
| --- | --- | --- |
| `get_viewport_status` | Version, mode and the number of designs | None |
| `list_documents` | The designs it can read | None |
| `get_document_summary` | Pages, screens, and how many layers, tokens and pictures. The one to call first | `documentId` |
| `get_document_tree` | An outline of a page or layer, with ids, names, positions and sizes | `documentId`, `nodeId` (the first page), `depth` (2, up to 12), `limit` (150, up to 1000), `includeHidden` (false) |
| `search_nodes` | Finds layers by name or by their words | `documentId`, `query`\*, `type`, `limit` (30, up to 200) |
| `get_screenshot` | A PNG picture of a layer, usually a screen | `documentId`, `nodeId`\*, `device` (`desktop`, `tablet` or `phone`), `dark` (false), `maxSize` (1024, 64 to 2048), `scale` (1, 0.1 to 4) |

## Read the details

Always available.

| Tool | What it does | Settings |
| --- | --- | --- |
| `get_node` | Everything stored about one layer | `documentId`, `nodeId`\* |
| `get_node_css` | What a developer needs for one layer: box, spacing, auto layout, colours, type, tokens, your note, and CSS | `documentId`, `nodeId`\* |
| `inspect_subtree` | The same, for a layer and those inside it | `documentId`, `nodeId`\*, `depth` (3, up to 6), `limit` (40, up to 200) |
| `measure_distance` | The gap between two layers in pixels. -1 means that they overlap in that direction | `documentId`, `fromNodeId`\*, `toNodeId`\* |
| `get_design_tokens` | The design tokens | `documentId`, `format` (`list`, `css` or `dtcg`) |
| `export_svg` | SVG for a layer, for icons and drawings | `documentId`, `nodeId`\* |
| `generate_design_md` | A `DESIGN.md` that describes the design system | `documentId` |

## Draw

Available in the [editor](mcp.md#quick-start), and with [`--write`](mcp-options.md#read-only-or-read-and-write).

| Tool | What it does | Settings |
| --- | --- | --- |
| `open_editor` | Opens Viewport in the browser and waits for you to press **Allow** | `open` (true), `wait` (45 seconds, up to 50) |
| `list_brushes` | The brushes with their usual sizes, and what cannot be drawn | None |
| `draw_strokes` | Draws up to 500 strokes in one step, each a layer | `documentId`, `parentId`\*, `layer` (made when it is not there), `mirror` (1, 2, 4, 6, 8 or 12), `strokes`\* |
| `draw_shapes` | Adds exact shapes from SVG path data | `documentId`, `parentId`\*, `layer`, `shapes`\* |
| `erase_strokes` | Rubs out drawn shapes along lines | `documentId`, `parentId`\*, `strokes`\* |
| `list_recipes` | Whole pictures ready to be drawn, and how to write your own | None |
| `draw_recipe` | Draws one of them, always the same way, in named layers | `documentId`, `recipe`\* |
| `control_drawing` | Shows how far a recipe is in the editor, or changes it | `action` (`status`, `pause`, `resume`, `finish`, `stop` or `remove`) |
| `list_changes` | What was changed since the server started | `documentId` |
| `undo_change` | Takes back the latest changes | `documentId`, `steps` (1, up to 50) |
| `save_checkpoint` | Remembers this moment | `documentId`, `name`\* |
| `restore_checkpoint` | Goes back to it | `documentId`, `name`\* |

Each entry in `strokes` has `points`\* (`[x, y]` or `[x, y, pressure]`), and for drawing also `color`\*, `brush`, `size`, `opacity`, `name` and `straight`.

## Make and change a design

Available in the [editor](mcp.md#quick-start), and with [`--write`](mcp-options.md#read-only-or-read-and-write). `create_document`, `add_picture` and `publish_site` need the folder given with `--dir`.

| Tool | What it does | Settings |
| --- | --- | --- |
| `create_document` | Starts a design | `file`\*, `name`, `template` (`blank`, `website`, `social`, `presentation`, `document` or `experience`) |
| `list_components` | The [ready-made parts](parts.md#every-part), their variants and the styles | None |
| `add_layers` | Adds a whole screen or section as a tree of layers and parts. If one is wrong, nothing is added | `documentId`, `parentId` (the page), `index`, `layers`\* |
| `add_layer` | Adds one screen or layer | `documentId`, `parentId` (the page), `type`\* (`frame`, `text`, `rectangle` or `ellipse`), `index`, `props` |
| `add_component` | Adds a ready-made part | `documentId`, `parentId`\*, `component`\*, `variant`, `style` (`clean`), `index` |
| `update_layer` | Changes one layer | `documentId`, `nodeId`\*, `props`\* |
| `delete_layer` | Removes a layer and everything in it | `documentId`, `nodeId`\* |
| `add_picture` | Places a PNG or JPEG from the folder | `documentId`, `parentId`\*, `file`\*, `source`\* (where it came from), `width`\*, `height`, `index` |
| `check_quality` | Finds low contrast, text under 12 px, placeholder words, empty picture slots, and things that do not fit a phone | `documentId` |
| `publish_site` | Writes the web pages into the folder | `documentId`, `file`\* (the front page) |

`index` is the place among the layers beside it, counted from 0. Leave it out to add at the end.

### One entry in layers

Each entry in `layers` is either a layer of your own or a ready-made part.

| Setting | What it is |
| --- | --- |
| `type` | `frame`, `text`, `rectangle` or `ellipse` |
| `props` | How it looks. See below |
| `children` | The layers inside a frame, in order |
| `component` | Instead of `type`: the key of a ready-made part |
| `variant`, `style` | For a ready-made part: its choices and its visual style |

### Props

What `props` can hold in `add_layer`, `add_layers` and `update_layer`. Sizes are in pixels and colours look like `#B5401F`.

| Setting | What it is |
| --- | --- |
| `name` | The name of the layer |
| `text` | The words of a text layer |
| `x`, `y`, `width`, `height` | Position inside its parent, and size |
| `widthSizing`, `heightSizing` | `fixed`, `hug` (as big as its contents) or `fill` (as big as its parent allows) |
| `fill` | The background colour, or the colour of the words |
| `radius`, `opacity`, `visible` | Corner radius, 0 to 1, and true or false |
| `fontSize`, `fontWeight`, `letterSpacing`, `lineHeight`, `textAlign` | How words are set |
| `direction` | Auto layout: `vertical`, `horizontal` or `none` |
| `gap`, `padding` | Space between the layers, and around them |
| `justify` | `start`, `center`, `end` or `space-between` |
| `alignItems` | `start`, `center` or `end` |
| `linkTo` | The id of the screen a click leads to, or `back` |
| `enter` | How it arrives: `fade`, `rise`, `drop`, `pop`, `left`, `right` or `spin` |
| `loop` | How it keeps moving: `float`, `pulse`, `wiggle` or `turn` |
| `delay` | How long it waits before it moves, in milliseconds, up to 5000 |
