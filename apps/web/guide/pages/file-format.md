# The .viewport file

A design is one JSON file, so you can keep it in Git, read it with a script, or make one yourself. Pictures are inside it.

## The top level

```json title="my-design.viewport"
{
  "format": "viewport-document",
  "schemaVersion": 1,
  "id": "doc_1",
  "name": "My design",
  "createdAt": "2027-01-02T08:00:00.000Z",
  "updatedAt": "2027-01-02T08:00:00.000Z",
  "pageIds": ["n_page"],
  "nodes": {},
  "assets": {},
  "tokens": {}
}
```

| Field | What it holds |
| --- | --- |
| `format`, `schemaVersion` | Always `viewport-document` and `1` |
| `pageIds` | The pages, in order |
| `nodes` | Every layer, by id. Each one names its `parentId` and its `children` |
| `assets` | The pictures, as base64 |
| `tokens` | Colour tokens, in the format of the W3C Design Tokens Community Group |
| `purpose` | What kind of design it is: `drawing`, `post`, `slides`, `document` or `story`. Not there for a website |
| `darkColours` | The dark colours you changed yourself |

## Layers

A layer has one of these types: `page`, `frame`, `group`, `rectangle`, `ellipse`, `text`, `vector` or `image`.

- `x` and `y` are measured from the top left corner of the parent.
- Sizes are in pixels.
- Red, green, blue and alpha in a colour go from 0 to 1.

## Check a file

```sh
node packages/cli/dist/viewport.js validate my-design.viewport
```

The editor, the command line and the MCP server make the same check when they open a file, and refuse one that is broken.

:::tip
To see a real file, run `viewport new example.viewport --sample` and open it in a text editor. To change designs from a program, the [MCP tools](mcp-tools.md) are safer than writing JSON, because they check every step.
:::
