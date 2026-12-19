// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-instagram-token
/**
 * Renovação automática do token do Instagram (login do Instagram, token IGAA…).
 *
 * O token de longa duração vale 60 dias e a Meta só o renova se alguém pedir antes de vencer. Aqui a própria
 * função do feed pede a renovação, em segundo plano, quando a última tem mais de 7 dias, e guarda o token novo
 * no Workers KV (binding INSTAGRAM_TOKENS). O segredo INSTAGRAM_ACCESS_TOKEN é a semente: se for trocado no
 * painel, o guardado é descartado. Sem o binding, o feed usa só o segredo e não renova nada.
 */
export type TokenStore = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
};

type Saved = { seed: string; token: string; renewedAt: number; triedAt: number; expiresAt: number };

export const TOKEN_KEY = "instagram-token";
const DAY = 86_400_000;
export const RENEW_AFTER_MS = 7 * DAY;
export const RETRY_AFTER_MS = DAY / 4;
const LOGIN_TOKEN = /^IG[A-Za-z0-9_-]{20,4000}$/;

async function fingerprint(secret: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function parse(raw: string | null, seed: string): Saved | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<Saved> | null;
    if (!s || s.seed !== seed || typeof s.token !== "string" || !s.token) return null;
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    return { seed, token: s.token, renewedAt: n(s.renewedAt), triedAt: n(s.triedAt), expiresAt: n(s.expiresAt) };
  } catch { return null; }
}

/** Token em uso e, quando está na hora, a tarefa de renovação (para rodar em `waitUntil`). */
export async function resolveToken(secret: string, store: TokenStore | undefined, now = Date.now()): Promise<{ token: string; renew?: () => Promise<void> }> {
  if (!store || !LOGIN_TOKEN.test(secret)) return { token: secret };
  let saved: Saved | null;
  let seed: string;
  try {
    seed = await fingerprint(secret);
    saved = parse(await store.get(TOKEN_KEY), seed);
  } catch { return { token: secret }; } // KV fora do ar não derruba o feed
  const current: Saved = saved ?? { seed, token: secret, renewedAt: 0, triedAt: 0, expiresAt: 0 };
  if (now - current.renewedAt < RENEW_AFTER_MS || now - current.triedAt < RETRY_AFTER_MS) return { token: current.token };
  return { token: current.token, renew: () => renewToken(current, store, now) };
}

async function renewToken(current: Saved, store: TokenStore, now: number) {
  try {
    // Marca a tentativa antes de chamar: visitas simultâneas e falhas não repetem o pedido por 6 horas.
    await store.put(TOKEN_KEY, JSON.stringify({ ...current, triedAt: now }));
    const url = new URL("https://graph.instagram.com/refresh_access_token");
    url.searchParams.set("grant_type", "ig_refresh_token");
    url.searchParams.set("access_token", current.token);
    const r = await fetch(url, { headers: { accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(8000) });
    const body = (await r.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown; error?: { code?: unknown } } | null;
    const token = body?.access_token;
    if (!r.ok || typeof token !== "string" || !LOGIN_TOKEN.test(token)) {
      console.error("instagram_token_renewal_failed", r.status, Number(body?.error?.code) || 0);
      return;
    }
    const life = typeof body?.expires_in === "number" && body.expires_in > 0 ? body.expires_in * 1000 : 60 * DAY;
    await store.put(TOKEN_KEY, JSON.stringify({ seed: current.seed, token, renewedAt: now, triedAt: now, expiresAt: now + life } satisfies Saved));
  } catch {
    console.error("instagram_token_renewal_failed", 0, 0); // sem detalhes: a URL do pedido contém o token
  }
}
