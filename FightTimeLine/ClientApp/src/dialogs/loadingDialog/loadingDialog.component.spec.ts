import { LoadingDialogComponent } from "./loadingDialog.component";

describe("LoadingDialogComponent", () => {
  it("shows the text it is given", () => {
    expect(new LoadingDialogComponent("system.importing").text).toBe("system.importing");
  });

  it("says it is loading without a text", () => {
    expect(new LoadingDialogComponent(null).text).toBe("system.loading");
  });
});
