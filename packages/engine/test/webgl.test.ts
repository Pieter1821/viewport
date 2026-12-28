import { describe, expect, it } from "vitest";
import { applyOps, buildOps, buildTemplate, forSharing, INSERTABLES, publishFiles, SAMPLE_MODEL, sampleModel, sampleOps, validateDocument } from "../src";

const withPart = (key: string) => {
  const doc = buildTemplate("blank");
  const spec = INSERTABLES.find((i) => i.key === key)!.spec();
  const frame = doc.nodes[doc.pageIds[0]!]!.children[0]!;
  applyOps(doc, [...sampleOps(doc, spec.props.scene), ...buildOps(spec, frame).ops]);
  return doc;
};

describe("WebGL layers", () => {
  it("makes a sample model that is a real .glb file", () => {
    const bytes = Buffer.from(sampleModel(), "base64");
    expect(bytes.subarray(0, 4).toString()).toBe("glTF");
    expect(bytes.readUInt32LE(8)).toBe(bytes.length);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    expect(json.meshes[0].primitives[0].attributes).toEqual({ POSITION: 0, NORMAL: 1, COLOR_0: 2 });
  });

  it("publishes the code and the model only for a page that uses them", () => {
    const plain = publishFiles(buildTemplate("website"))[0]!.html;
    expect(plain).not.toContain("webgl2");
    const doc = withPart("model");
    expect(validateDocument(doc)).toEqual([]);
    const html = publishFiles(doc)[0]!.html;
    expect(html).toContain('<canvas class="vp-scene"');
    expect(html).toContain("webgl2");
    expect(html).toContain(doc.assets[SAMPLE_MODEL]!.data.slice(0, 200));
    expect(publishFiles(withPart("backdrop"))[0]!.html).toContain("webgl2");
  });

  it("keeps the model in a shared copy", () => {
    expect(Object.keys(forSharing(withPart("model")).assets)).toEqual([SAMPLE_MODEL]);
  });

  it("refuses settings it does not know", () => {
    const doc = withPart("backdrop");
    const node = Object.values(doc.nodes).find((n) => n.scene)!;
    node.scene = { kind: "backdrop", preset: "lava" as never, colors: ["red", "#000000"] };
    expect(validateDocument(doc).map((i) => i.path.split(".scene.")[1])).toEqual(["preset", "colors"]);
  });
});
