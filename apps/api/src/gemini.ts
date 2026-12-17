import type { Config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { resilientClient } from "./resilient.ts";

type Interaction = { steps?: { type: string; content?: { type: string; text?: string }[] }[] };
export type Part =
  { type: "text"; text: string } | { type: "image" | "audio"; data: string; mime_type: string };
/** Returns JSON text that follows the schema. The caller still has to check the values. */
export type Gemini = (input: Part[], schema: object) => Promise<string>;

export function geminiClient(config: NonNullable<Config["gemini"]>): Gemini {
  const call = resilientClient({
    name: "Gemini",
    timeoutMs: 12_000,
    attempts: 3,
    backoffMs: 400,
    breakAfter: 5,
    breakMs: 30_000,
  });
  return async (input, schema) => {
    const response = await call(`${config.url}/v1beta/interactions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": config.apiKey,
        "api-revision": "2026-05-20",
      },
      body: JSON.stringify({
        model: config.model,
        // Nothing is kept on the provider's side after the answer.
        store: false,
        input,
        response_format: { type: "text", mime_type: "application/json", schema },
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new ApiError(503, "provider_unavailable", `Gemini refused with ${response.status}`);
    }
    const { steps = [] } = (await response.json()) as Interaction;
    return steps
      .filter((step) => step.type === "model_output")
      .flatMap((step) => step.content ?? [])
      .map((part) => part.text ?? "")
      .join("");
  };
}
