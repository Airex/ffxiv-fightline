import { ITableOptionSettings } from "./ExportModels";
import { Utils } from "./Utils";

describe("Utils.sanitizeDescription", () => {
  it("keeps line breaks and coloured spans", () => {
    const html =
      'Reduces damage taken by 20%.<br/><span style="color:#00cc22;">Duration:</span> 20s';

    const result = Utils.sanitizeDescription(html);

    expect(result).toContain("<br");
    expect(result).toContain("<span");
    expect(result).toContain("color:#00cc22");
    expect(result).toContain("Duration:");
  });

  it("removes scripts together with their content", () => {
    const result = Utils.sanitizeDescription("before<script>alert(1)</script>after");

    expect(result).toBe("beforeafter");
  });

  it("removes tags and attributes that can run code or load content", () => {
    const result = Utils.sanitizeDescription(
      '<img src=x onerror="alert(1)"><span onclick="alert(1)" style="color:red">text</span><a href="javascript:alert(1)">link</a><iframe src="//example.com"></iframe>'
    );

    expect(result).not.toMatch(/<img|<a |<iframe|onerror|onclick|javascript:/i);
    expect(result).toContain("text");
    expect(result).toContain("link");
  });

  it("keeps only the colour from a style", () => {
    const result = Utils.sanitizeDescription(
      '<span style="color:red;position:fixed;background:url(//example.com/x)">text</span>'
    );

    expect(result).toContain("color:red");
    expect(result).not.toMatch(/position|background|url\(/i);
  });
});

describe("Utils.serializeOptions", () => {
  const options = [
    { name: "hr", defaultValue: [-3, 3] },
    { name: "cf", defaultValue: ["time", "attack"] },
  ] as unknown as ITableOptionSettings;

  it("does not reorder the values it is given", () => {
    const values = { hr: [2, 10], cf: ["time", "attack"] };

    Utils.serializeOptions(values, options);

    // the default sort compares as text and would turn [2, 10] into [10, 2]
    expect(values.hr).toEqual([2, 10]);
    expect(options[0].defaultValue).toEqual([-3, 3]);
  });

  it("writes only the values that differ from the defaults, whatever their order", () => {
    expect(Utils.serializeOptions({ hr: [3, -3], cf: ["attack", "time"] }, options)).toBe("");
    expect(Utils.serializeOptions({ hr: [2, 10], cf: ["time", "attack"] }, options)).toBe(
      "hr=2%2C10"
    );
  });
});
