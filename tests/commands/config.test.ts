import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saveConfig: vi.fn(), credentials: vi.fn(), otp: vi.fn(), confirm: vi.fn(), fetch: vi.fn(),
}));
vi.mock("../../src/config/store.js", () => ({ loadConfig: vi.fn(), saveConfig: mocks.saveConfig }));
vi.mock("../../src/utils/prompts.js", () => ({ promptCredentials: mocks.credentials, promptOtp: mocks.otp }));
vi.mock("@inquirer/prompts", () => ({ confirm: mocks.confirm, input: vi.fn() }));
import { configCommand } from "../../src/commands/config.js";

const login = () => new Response('<input name="authenticity_token" value="csrf">', {
  headers: { "set-cookie": "_open_project_session=initial; Path=/" },
});
const challenge = () => new Response(`<form method="post" action="/two_factor_authentication/confirm">
<input type="hidden" name="authenticity_token" value="otp-csrf"><input name="otp"></form>`);
const user = () => Response.json({ id: 7, firstName: "Test", lastName: "User", login: "user" });
const run = () => configCommand.parseAsync(["setup"], { from: "user" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetch.mockReset();
  mocks.credentials.mockResolvedValue({ username: "user", password: "pwd" });
  mocks.otp.mockResolvedValue("012345");
  mocks.confirm.mockResolvedValue(false);
  vi.stubGlobal("fetch", mocks.fetch);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(process, "exit").mockImplementation(() => { throw new Error("exit"); });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("config setup with 2FA", () => {
  it("asks for OTP and saves only the fully verified session, without OTP", async () => {
    mocks.fetch.mockResolvedValueOnce(login())
      .mockResolvedValueOnce(challenge())
      .mockResolvedValueOnce(new Response(null, {
        status: 302, headers: { location: "/my/page", "set-cookie": "_open_project_session=verified; Path=/" },
      }))
      .mockResolvedValueOnce(new Response("Home"))
      .mockResolvedValueOnce(user()).mockResolvedValueOnce(user());
    await run();
    expect(mocks.otp).toHaveBeenCalledOnce();
    expect(mocks.saveConfig).toHaveBeenCalledExactlyOnceWith({
      url: "https://devtak.cbidigital.com", username: "user", password: "pwd", session: "verified", autoLogin: false,
    });
  });

  it("preserves existing config when first-time registration is required", async () => {
    mocks.fetch.mockResolvedValueOnce(login()).mockResolvedValueOnce(new Response(null, {
      status: 302, headers: { location: "/two_factor_authentication/device_registration/new" },
    }));
    await expect(run()).rejects.toThrow("exit");
    expect(mocks.otp).not.toHaveBeenCalled();
    expect(mocks.saveConfig).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Complete first-time 2FA setup in your browser"));
  });

  it("does not save config when OTP is rejected", async () => {
    mocks.fetch.mockResolvedValueOnce(login()).mockResolvedValueOnce(challenge())
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(run()).rejects.toThrow("exit");
    expect(mocks.saveConfig).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("OTP verification failed"));
  });

  it("does not save config or submit OTP when the prompt is cancelled", async () => {
    mocks.fetch.mockResolvedValueOnce(login()).mockResolvedValueOnce(challenge());
    mocks.otp.mockRejectedValueOnce(new Error("Prompt cancelled"));
    await expect(run()).rejects.toThrow("exit");
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.saveConfig).not.toHaveBeenCalled();
  });
});
