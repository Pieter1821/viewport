# Link service

`/api/share` keeps the pages that **Publish** uploads. The editor uses it for you. Links do not need an account. Read this if you host Viewport yourself or want to publish from a program.

## Requests

| Request | What it does | What comes back |
| --- | --- | --- |
| `POST /api/share` | Make a link | `id` and `key` |
| `GET /api/share?id=<id>` | Read the design | `document`: the design, as text |
| `PUT /api/share?id=<id>` | Replace the design. The link stays the same | |
| `DELETE /api/share?id=<id>` | Delete the link | |

`POST` and `PUT` take a [design](file-format.md) as JSON and need `Content-Type: application/json`. `PUT` and `DELETE` need the key:

```txt
Authorization: Bearer <key>
```

The page for people is at `/r/<id>`.

:::warning
The key is shown once. Without it nobody can change or delete the link, and links do not expire.
:::

## Answers that are not OK

| Code | What it means |
| --- | --- |
| 400 | What you sent is not a valid design |
| 403 | The key is wrong |
| 404 | There is no such link, or the id is not valid |
| 405 | That kind of request is not offered |
| 409 | Somebody else changed the link at the same moment. Try again |
| 413 | The design is larger than 4 MB |
| 415 | `Content-Type` is not `application/json` |
| 429 | More than 30 changes in an hour from one address |
| 500 | The store could not be reached |

## Host it yourself

`server/share.ts` is a Vercel function that keeps the designs in a private Blob store. While you develop, `pnpm dev` keeps them in memory.
