import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenProjectClient } from "../../src/api/openproject.js";

const fetchMock = vi.fn();
const origin = "https://op.example";
const loginPage = '<input name="authenticity_token" value="login-csrf">';
const otpPage = `<form id="submit_otp" action="/two_factor_authentication/confirm" method="post">
<input value="otp&amp;csrf" name="authenticity_token" type="hidden">
<input type="hidden" name="back_url" value="/my/page">
<input name="otp"></form>`;
const page = (html: string, session = "") => new Response(html, {
  headers: session ? { "set-cookie": `_open_project_session=${session}; Path=/; HttpOnly` } : {},
});
const redirect = (location: string, session = "") => new Response(null, {
  status: 302,
  headers: { location, ...(session ? { "set-cookie": `_open_project_session=${session}; Path=/` } : {}) },
});
const me = () => Response.json({ id: 1, login: "user" });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("login", () => {
  it("keeps password-only login and follows relative redirects with rotated cookies", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage, "initial"))
      .mockResolvedValueOnce(redirect("/my/page", "signed-in"))
      .mockResolvedValueOnce(page("Home"))
      .mockResolvedValueOnce(me());
    const otp = vi.fn();
    await expect(OpenProjectClient.login(origin, "user", "pwd", otp)).resolves.toBe("signed-in");
    expect(otp).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[2][0]).toBe(`${origin}/my/page`);
    expect(fetchMock.mock.calls[2][1].headers.Cookie).toBe("_open_project_session=signed-in");
  });

  it("submits OTP with the challenge CSRF token and verifies the final session", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage, "initial"))
      .mockResolvedValueOnce(redirect("/two_factor_authentication/request", "challenge"))
      .mockResolvedValueOnce(page(otpPage, "otp-session"))
      .mockResolvedValueOnce(redirect("/my/page", "verified"))
      .mockResolvedValueOnce(page("Home"))
      .mockResolvedValueOnce(me());
    const otp = vi.fn().mockResolvedValue("012345");
    await expect(OpenProjectClient.login(origin, "user", "pwd", otp)).resolves.toBe("verified");
    expect(otp).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[3];
    expect(url).toBe(`${origin}/two_factor_authentication/confirm`);
    expect(options.headers.Cookie).toBe("_open_project_session=otp-session");
    expect(Object.fromEntries(new URLSearchParams(options.body))).toEqual({
      authenticity_token: "otp&csrf", back_url: "/my/page", otp: "012345",
    });
    expect(fetchMock.mock.calls[5][1].headers.Cookie).toBe("_open_project_session=verified");
  });

  it("instructs first-time users to finish enrollment on the web without asking for OTP", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage, "initial"))
      .mockResolvedValueOnce(redirect("/two_factor_authentication/device_registration/new"));
    const otp = vi.fn();
    await expect(OpenProjectClient.login(origin, "user", "pwd", otp)).rejects.toThrow(/Complete.*2FA.*browser.*config setup/i);
    expect(otp).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports invalid OTP without resubmitting credentials or saving a session", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage, "initial"))
      .mockResolvedValueOnce(redirect("/two_factor_authentication/request"))
      .mockResolvedValueOnce(page(otpPage))
      .mockResolvedValueOnce(redirect("/login"))
      .mockResolvedValueOnce(page(loginPage))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(OpenProjectClient.login(origin, "user", "pwd", async () => "123456")).rejects.toThrow(/OTP.*invalid|OTP.*expired/i);
  });

  it("requires an OTP callback when challenged", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage))
      .mockResolvedValueOnce(page(otpPage));
    await expect(OpenProjectClient.login(origin, "user", "pwd")).rejects.toThrow(/OTP.*required/i);
  });

  it("rejects cross-origin redirects before forwarding cookies", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage, "secret-session"))
      .mockResolvedValueOnce(redirect("https://other.example/login"));
    await expect(OpenProjectClient.login(origin, "user", "pwd")).rejects.toThrow(/origin/i);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not accept a redirected verification page as an authenticated session", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage))
      .mockResolvedValueOnce(page("Home", "candidate"))
      .mockResolvedValueOnce(redirect("/login"));
    await expect(OpenProjectClient.login(origin, "user", "pwd")).rejects.toThrow(/Login failed/);
  });
  it("rejects malformed OTP locally without sending it", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage)).mockResolvedValueOnce(page(otpPage));
    await expect(OpenProjectClient.login(origin, "user", "pwd", async () => "abc")).rejects.toThrow(/6 digits/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects an OTP form pointing to another origin before prompting", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage))
      .mockResolvedValueOnce(page(otpPage.replace('action="/', 'action="https://other.example/')));
    const otp = vi.fn();
    await expect(OpenProjectClient.login(origin, "user", "pwd", otp)).rejects.toThrow(/origin/);
    expect(otp).not.toHaveBeenCalled();
  });

  it("bounds redirect loops", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage))
      .mockImplementation(async () => redirect("/login"));
    await expect(OpenProjectClient.login(origin, "user", "pwd")).rejects.toThrow(/Too many login redirects/);
    expect(fetchMock).toHaveBeenCalledTimes(12);
  });

  it("reports bad credentials without prompting for OTP", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage)).mockResolvedValueOnce(page(loginPage))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const otp = vi.fn();
    await expect(OpenProjectClient.login(origin, "user", "pwd", otp)).rejects.toThrow(/username and password/);
    expect(otp).not.toHaveBeenCalled();
  });

  it("rejects a repeated OTP challenge even when the server responds with HTTP 200", async () => {
    fetchMock.mockResolvedValueOnce(page(loginPage)).mockResolvedValueOnce(page(otpPage))
      .mockResolvedValueOnce(page(otpPage));
    await expect(OpenProjectClient.login(origin, "user", "pwd", async () => "123456")).rejects.toThrow(/OTP is invalid or expired/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

});
