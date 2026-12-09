import { loginFailureKey } from "./login.model";

describe("loginFailureKey", () => {
  it("says the name or password is wrong when the server refuses them", () => {
    expect(loginFailureKey({ status: 401 })).toBe("dialog.login.invalid");
    expect(loginFailureKey({ status: 400 })).toBe("dialog.login.invalid");
  });

  it("says the sign-in failed when the server cannot be reached or fails", () => {
    expect(loginFailureKey({ status: 0 })).toBe("dialog.login.failed");
    expect(loginFailureKey({ status: 500 })).toBe("dialog.login.failed");
    expect(loginFailureKey(null)).toBe("dialog.login.failed");
  });
});
