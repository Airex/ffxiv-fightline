import { renderPng } from "./pngImage";

jest.mock("html-to-image", () => ({
  toBlob: jest.fn(),
}));

const htmlToImage = jest.requireMock("html-to-image") as { toBlob: jest.Mock };

describe("renderPng", () => {
  beforeEach(() => htmlToImage.toBlob.mockReset());

  it("draws the element on the background given, at the pixel ratio given, every node of it", async () => {
    const png = new Blob(["x"], { type: "image/png" });
    htmlToImage.toBlob.mockResolvedValue(png);
    const e = document.createElement("div");

    await expect(renderPng(e, { background: "#121212", pixelRatio: 2 })).resolves.toBe(png);

    const [node, options] = htmlToImage.toBlob.mock.calls[0];
    expect(node).toBe(e);
    expect(options).toEqual({ backgroundColor: "#121212", pixelRatio: 2 });
  });

  it("leaves out what the filter says, at the screen's pixel ratio up to 2 without one given", async () => {
    htmlToImage.toBlob.mockResolvedValue(new Blob(["x"]));
    const filter = () => true;
    await renderPng(document.createElement("div"), { background: "#fff", filter });
    const [, options] = htmlToImage.toBlob.mock.calls[0];
    expect(options.filter).toBe(filter);
    expect(options.pixelRatio).toBe(Math.min(2, window.devicePixelRatio || 1));
  });

  it("fails when the library makes nothing", async () => {
    htmlToImage.toBlob.mockResolvedValue(null);
    await expect(renderPng(document.createElement("div"), { background: "#fff" })).rejects.toThrow();
  });
});
