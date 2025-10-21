export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const limit = clamp(parseInt(url.searchParams.get("limit") || "20", 10), 1, 50);
  const cursor = url.searchParams.get("cursor") || undefined;

  const res = await env.MESSAGES.list({ prefix: "msg:", limit, cursor });
  const items = [];

  for (const k of res.keys) {
    const raw = await env.MESSAGES.get(k.name);
    if (!raw) continue;
    try {
      const obj = JSON.parse(raw);
      items.push({
        text: obj.text,
        author: obj.author || "anonymous",
        ts: obj.ts || 0,
        key: k.name,
      });
    } catch {
      /* skip broken */
    }
  }

  return json({ items, cursor: res.cursor });
}

export async function onRequestPost({ request, env }) {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return json({ error: "Content-Type must be application/json" }, 415);
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.text !== "string") {
    return json({ error: "Invalid payload" }, 400);
  }

  const text = body.text.trim();
  const author = (body.author || "anonymous").trim().slice(0, 32);
  const honeypot = body.website || ""; // bot用の罠
  if (honeypot) return json({ ok: true }, 200);
  if (text.length === 0) return json({ error: "Empty text" }, 400);
  if (text.length > 500) return json({ error: "Too long (<=500 chars)" }, 400);

  const now = Date.now();
  const key = `msg:${String(9_999_999_999_999 - now)}:${cryptoRandom(6)}`;
  const item = { text, author, ts: now };

  await env.MESSAGES.put(key, JSON.stringify(item), {
    expirationTtl: 60 * 60 * 24 * 30, // 30日で自動削除
  });

  return json({ ok: true, key });
}

function json(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function cryptoRandom(len = 6) {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return Array.from(b, n => (n % 36).toString(36)).join("");
}
