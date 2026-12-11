import { createHash, timingSafeEqual } from "node:crypto";

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

export function requireSavedAccess(request: Request): Response | undefined {
  const password = process.env.MSME_SAVED_PASSWORD;
  if (!password || password.length < 20) {
    return new Response('Saved data is awaiting owner setup. <a href="/live">Open Live API</a>.', {
      status: 503, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
    });
  }
  const authorization = request.headers.get("authorization") ?? "";
  if (/^Basic [A-Za-z0-9+/=]{1,2048}$/i.test(authorization)) {
    const actual = Buffer.from(authorization.slice(6), "base64");
    const hash = (value: string | Buffer) => createHash("sha256").update(value).digest();
    if (timingSafeEqual(hash(actual), hash("owner:" + password))) return;
  }
  return new Response('Sign in as owner to open Saved data. <a href="/live">Open Live API</a>.', {
    status: 401,
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "WWW-Authenticate": 'Basic realm="MSME Saved Data", charset="UTF-8"' },
  });
}
