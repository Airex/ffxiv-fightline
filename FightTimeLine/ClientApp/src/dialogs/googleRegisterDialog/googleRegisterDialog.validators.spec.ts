import { UntypedFormControl } from "@angular/forms";
import { firstValueFrom, Observable, of, throwError } from "rxjs";
import { reservedUsernameValidator, usernameAvailableValidator } from "./googleRegisterDialog.component";

describe("reservedUsernameValidator", () => {
  it("refuses the name of fights saved without an account", () => {
    expect(reservedUsernameValidator(new UntypedFormControl("anonymous"))).toEqual({ reserved: true });
    expect(reservedUsernameValidator(new UntypedFormControl(" Anonymous "))).toEqual({ reserved: true });
  });

  it("takes other names", () => {
    expect(reservedUsernameValidator(new UntypedFormControl("Alice"))).toBeNull();
    expect(reservedUsernameValidator(new UntypedFormControl("anonymous2"))).toBeNull();
  });
});

describe("usernameAvailableValidator", () => {
  const check = (isTaken: (name: string) => Observable<unknown>, value: string) =>
    firstValueFrom(usernameAvailableValidator(isTaken)(new UntypedFormControl(value)) as Observable<unknown>);

  it("marks a name in use", async () => {
    expect(await check(() => of(true), "Alice")).toEqual({ taken: true });
  });

  it("takes a free name", async () => {
    expect(await check(() => of(false), "Alice")).toBeNull();
  });

  it("asks about the name without the spaces around it", async () => {
    const asked: string[] = [];

    await check((name) => { asked.push(name); return of(false); }, "  Alice ");

    expect(asked).toEqual(["Alice"]);
  });

  it("does not ask about an empty name", async () => {
    const asked: string[] = [];

    expect(await check((name) => { asked.push(name); return of(true); }, "   ")).toBeNull();
    expect(asked).toEqual([]);
  });

  it("leaves a name it cannot check to the server", async () => {
    expect(await check(() => throwError(() => new Error("offline")), "Alice")).toBeNull();
  });
});
