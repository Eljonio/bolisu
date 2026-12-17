import { createHash, randomBytes } from "node:crypto";
import type { Config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { resilientClient } from "./resilient.ts";

const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const MAX_NAME = 80;

/** Secrets of one sign-in attempt. They stay in the person's own cookie until Google sends them back. */
export type Attempt = { state: string; nonce: string; verifier: string };
export type GoogleAccount = { subject: string; name: string };

const secret = () => randomBytes(32).toString("base64url");
export const newAttempt = (): Attempt => ({ state: secret(), nonce: secret(), verifier: secret() });

const refused = (why: string) => new ApiError(401, "signin_failed", `Google sign-in: ${why}`);

/**
 * Checks who the token is about and for. The signature is not checked again: the token comes
 * straight from Google's token endpoint over TLS (OpenID Connect Core, 3.1.3.7).
 */
export function readIdToken(token: string, clientId: string, nonce: string): GoogleAccount {
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
  } catch {
    throw refused("unreadable token");
  }
  if (!ISSUERS.includes(String(claims.iss))) throw refused("wrong issuer");
  if (claims.aud !== clientId) throw refused("token for another application");
  if (claims.nonce !== nonce) throw refused("token from another attempt");
  if (!(Number(claims.exp) * 1000 > Date.now())) throw refused("expired token");
  if (typeof claims.sub !== "string" || !claims.sub) throw refused("no account id");
  const name = String(claims.given_name ?? claims.name ?? "").trim();
  return { subject: claims.sub, name: name.slice(0, MAX_NAME) || "Без имени" };
}

export class GoogleSignIn {
  readonly #config: NonNullable<Config["google"]>;
  readonly #redirectUri: string;
  readonly #call = resilientClient({
    name: "Google",
    timeoutMs: 5_000,
    attempts: 2,
    backoffMs: 300,
    breakAfter: 5,
    breakMs: 30_000,
  });

  constructor(config: NonNullable<Config["google"]>, publicUrl: string) {
    this.#config = config;
    this.#redirectUri = new URL("/v1/auth/google/callback", publicUrl).href;
  }

  startUrl({ state, nonce, verifier }: Attempt): string {
    const query = new URLSearchParams({
      client_id: this.#config.clientId,
      redirect_uri: this.#redirectUri,
      response_type: "code",
      scope: "openid profile",
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    return `${this.#config.authUrl}?${query}`;
  }

  async account(code: string, { nonce, verifier }: Attempt): Promise<GoogleAccount> {
    const response = await this.#call(this.#config.tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.#config.clientId,
        client_secret: this.#config.clientSecret,
        redirect_uri: this.#redirectUri,
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
      }).toString(),
    });
    const body = (await response.json().catch(() => ({}))) as { id_token?: string };
    if (!response.ok || !body.id_token) throw refused(`code refused with ${response.status}`);
    return readIdToken(body.id_token, this.#config.clientId, nonce);
  }
}
