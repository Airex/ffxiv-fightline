import { NzMessageService } from "ng-zorro-antd/message";
import { TranslateService } from "@ngx-translate/core";
import { ScreenNotificationsService } from "./ScreenNotificationsService";

function setUp() {
  const message = { warning: jest.fn(), error: jest.fn(), success: jest.fn(), info: jest.fn() };
  // the text with its values, so that what reaches the message can be read
  const translate = { instant: jest.fn((key: string, values?: { jobs?: string }) => `${key}: ${values?.jobs ?? ""}`) };
  const service = new ScreenNotificationsService(
    message as unknown as NzMessageService,
    translate as unknown as TranslateService
  );
  return { service, message };
}

describe("ScreenNotificationsService.showUnknownJobs", () => {
  // the message is put in the page as HTML, and the names come from a plan that can be anybody's
  it("names the jobs as text, not as HTML, for 10 seconds", () => {
    const { service, message } = setUp();

    service.showUnknownJobs(["<b>X</b>", "QQQ"]);

    expect(message.warning).toHaveBeenCalledTimes(1);
    const [text, options] = message.warning.mock.calls[0];
    expect(text).toContain("&lt;b&gt;X&lt;&#x2F;b&gt;, QQQ");
    expect(text).not.toContain("<b>");
    expect(options).toEqual({ nzDuration: 10000 });
  });

  it("shows nothing for no jobs", () => {
    const { service, message } = setUp();

    service.showUnknownJobs([]);

    expect(message.warning).not.toHaveBeenCalled();
  });
});
