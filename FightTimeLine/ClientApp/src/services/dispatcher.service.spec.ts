import { DispatcherPayloads, DispatcherService } from "./dispatcher.service";

describe("DispatcherService", () => {
  it("does not emit or throw after destroy", () => {
    const dispatcher = new DispatcherService<DispatcherPayloads>();
    const received: string[] = [];
    let completed = false;

    dispatcher.on("removeJob").subscribe({
      next: (value) => {
        received.push(value);
      },
      complete: () => {
        completed = true;
      },
    });

    dispatcher.dispatch("removeJob", "job-1");
    dispatcher.destroy();

    expect(() => dispatcher.dispatch("removeJob", "job-2")).not.toThrow();
    expect(completed).toBe(true);
    expect(received).toEqual(["job-1"]);
  });

  it("can be subscribed to again after destroy", () => {
    const dispatcher = new DispatcherService<DispatcherPayloads>();
    const received: string[] = [];

    dispatcher.on("removeJob").subscribe();
    dispatcher.destroy();

    dispatcher.on("removeJob").subscribe((value) => {
      received.push(value);
    });

    dispatcher.dispatch("removeJob", "job-3");

    expect(received).toEqual(["job-3"]);
  });
});
