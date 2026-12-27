import { del, get, put } from "@vercel/blob";
import { shareHandler, type ShareStore } from "../packages/engine/src/sharing";

/** Client links are kept in a private store: nothing in it has a public address. */
const store: ShareStore = {
  async read(path) {
    const file = await get(path, { access: "private", useCache: false });
    if (file?.statusCode !== 200) return null;
    // A compressed download marks the version as weak (W/"..."), which a write does not match.
    return { text: await new Response(file.stream).text(), etag: file.blob.etag.replace(/^W\//, "") };
  },
  async write(path, text, ifMatch) {
    try {
      await put(path, text, { access: "private", contentType: "application/json", ...(ifMatch ? { allowOverwrite: true, ifMatch } : {}) });
      return true;
    } catch (error) {
      if (/precondition|already exists/i.test(String(error))) return false;
      throw error;
    }
  },
  async remove(paths) {
    await del(paths);
  },
};

const handle = shareHandler(store);

export default { fetch: (request: Request) => handle(request) };
