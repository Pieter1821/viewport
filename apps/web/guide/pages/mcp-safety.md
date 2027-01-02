# Safety and limits

The server runs on your computer with your permission. These are the lines it keeps to, and the ones you should keep in mind.

## What it protects

- **Read-only by default.** Tools that change things exist only when you start it with `--write`.
- **One folder.** New designs, pictures and web pages stay in the folder given with `--dir`. A file name with a folder in it is refused. The exception is a design you name with `--doc`: with `--write`, it can be changed wherever it is.
- **Your own pages.** `publish_site` replaces only pages that Viewport made. If one of them is yours, it stops before it writes anything.
- **Whole changes.** Each change is checked first and then saved in one step. If a layer is wrong, nothing is added.
- **Your paths.** Answers hold file names, not the folders they are in.
- **This computer only.** With `--http` it listens on your own computer, until you [put it online yourself](mcp-cloud.md).

## What to keep in mind

- There is no undo for an agent's changes in the file. Keep a copy, or use Git in the folder.
- What the agent reads goes to the company that runs it. That includes the words and screenshots of your design.
- A design from someone else can hold text that tries to instruct your agent. Read what it plans to do before you agree.
- You are responsible for the right to use pictures. The agent has to say where each one came from, and that is kept with the picture.

## Limits

| What | Limit |
| --- | --- |
| Layers in one `add_layers` | 500 |
| Picture added with `add_picture` | 8 MB, PNG or JPEG |
| Screenshot | 2048 px on its longest side |
| Text in one answer | 60,000 characters |
| Findings in one `check_quality` | 60 |
| One request over HTTP | 4 MB |

Screenshots are drawn from the design, not by a browser. Animations, moving backgrounds and 3D models do not show in them. Fonts that are not on your computer are replaced. Open the published page to see those.
