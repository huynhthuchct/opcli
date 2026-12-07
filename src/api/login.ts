export type PromptOtp = () => Promise<string>;

function decodeAttribute(value: string): string {
  const entities: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (entity, key: string) => {
    if (key.startsWith("#")) {
      const code = key[1].toLowerCase() === "x" ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return entities[key.toLowerCase()] || entity;
  });
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    result[match[1].toLowerCase()] = decodeAttribute(match[2] ?? match[3] ?? match[4]);
  }
  return result;
}

function inputs(html: string): Record<string, string>[] {
  return [...html.matchAll(/<input\b[^>]*>/gi)].map(([tag]) => attributes(tag));
}

/** Password login followed by an optional, interactive OpenProject OTP challenge. */
export async function loginWithOtp(
  url: string, username: string, password: string, promptOtp?: PromptOtp,
): Promise<string> {
  const baseUrl = url.replace(/\/$/, "");
  const origin = new URL(baseUrl).origin;
  const loginUrl = `${baseUrl}/login`;
  let session = "";
  let redirects = 0;
  let otpSubmitted = false;
  const enrollmentMessage = `Complete first-time 2FA setup in your browser at ${loginUrl}, then run 'opcli config setup' again.`;

  function resolveUrl(target: string, currentUrl: string): string {
    const resolved = new URL(target, currentUrl);
    if (resolved.origin !== origin) {
      throw new Error("Login redirected to another origin. Use the OpenProject login page in your browser.");
    }
    if (/\/two_factor_authentication\/device_registration(?:\/|$)|\/(?:my|users\/\d+)\/two_factor_devices(?:\/|$)/.test(resolved.pathname)) {
      throw new Error(enrollmentMessage);
    }
    return resolved.href;
  }

  async function request(target: string, options: RequestInit = {}): Promise<{ html: string; url: string }> {
    let currentUrl = target;
    let currentOptions = options;
    while (true) {
      const res = await fetch(currentUrl, {
        ...currentOptions,
        redirect: "manual",
        headers: { ...currentOptions.headers, Cookie: `_open_project_session=${session}` },
      });
      const cookie = res.headers.get("set-cookie") || "";
      const updatedSession = cookie.match(/(?:^|[,;]\s*)_open_project_session=([^;\s,]*)/);
      if (updatedSession) session = updatedSession[1];
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) throw new Error("Login redirect is missing its destination.");
        if (++redirects > 10) throw new Error("Too many login redirects. Complete login in your browser and retry.");
        currentUrl = resolveUrl(location, currentUrl);
        // Never replay a password or OTP POST after a redirect.
        currentOptions = {};
        continue;
      }
      if (!res.ok) {
        throw new Error(otpSubmitted
          ? "OTP verification failed. The code may be invalid or expired. Run 'opcli config setup' again with a fresh code."
          : `Login failed (HTTP ${res.status}). Check your username and password.`);
      }
      return { html: await res.text(), url: currentUrl };
    }
  }

  function post(body: URLSearchParams): RequestInit {
    return {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    };
  }

  const loginPage = await request(loginUrl);
  const csrf = inputs(loginPage.html).find((field) => field.name === "authenticity_token")?.value;
  if (!csrf) throw new Error("Could not retrieve CSRF token from login page.");
  let result = await request(loginUrl, post(new URLSearchParams({ authenticity_token: csrf, username, password })));

  // Inspect only the OTP form, since a page may also contain resend/device forms.
  const otpForm = [...result.html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)]
    .find((form) => inputs(form[2]).some((field) => field.name === "otp"));
  if (otpForm) {
    const formAttributes = attributes(otpForm[1]);
    const action = resolveUrl(formAttributes.action || "", result.url);
    if (!/\/two_factor_authentication\/confirm\/?$/.test(new URL(action).pathname)
      || formAttributes.method?.toLowerCase() !== "post") {
      throw new Error("Unsupported OTP form. Complete 2FA setup in your browser, then run 'opcli config setup' again.");
    }
    const fields = inputs(otpForm[2]);
    const body = new URLSearchParams();
    for (const field of fields) {
      if (field.type?.toLowerCase() === "hidden" && field.name) body.set(field.name, field.value || "");
    }
    if (!body.get("authenticity_token")) throw new Error("Could not retrieve CSRF token from OTP form.");
    if (!promptOtp) throw new Error("OTP is required. Run 'opcli config setup' interactively.");
    const otp = (await promptOtp()).trim();
    if (!/^\d{6}$/.test(otp)) throw new Error("OTP must contain exactly 6 digits. Run 'opcli config setup' again.");
    body.set("otp", otp);
    otpSubmitted = true;
    result = await request(action, post(body));
    if (inputs(result.html).some((field) => field.name === "otp")
      || /\/two_factor_authentication\//.test(new URL(result.url).pathname)) {
      throw new Error("OTP is invalid or expired, or login was not completed. Run 'opcli config setup' again with a fresh code.");
    }
  } else if (/\/two_factor_authentication\//.test(new URL(result.url).pathname)) {
    throw new Error("This 2FA challenge is not supported by the CLI. Complete 2FA setup with an authenticator app in your browser, then run 'opcli config setup' again.");
  }

  const verification = await fetch(`${baseUrl}/api/v3/users/me`, {
    redirect: "manual",
    headers: { Cookie: `_open_project_session=${session}` },
  });
  const user = verification.ok ? await verification.json().catch(() => null) : null;
  if (!session || !user?.id || user.id === 0) {
    throw new Error(otpSubmitted
      ? "OTP is invalid or expired, or login was not completed. Run 'opcli config setup' again with a fresh code."
      : "Login failed. Check your username and password; complete any required 2FA setup in your browser.");
  }
  return session;
}
