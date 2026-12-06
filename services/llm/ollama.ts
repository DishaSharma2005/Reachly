import { z } from "zod";

export interface OllamaGenerateOptions {
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
const DEFAULT_OLLAMA_MODEL = "llama3.2";
const DEFAULT_OLLAMA_TIMEOUT_MS = 6_000;

const ollamaGenerateResponseSchema = z.object({
  response: z.string(),
});

/**
 * Queries a local open-source Ollama instance (zero API keys) for structured JSON.
 * Returns `null` if Ollama is not running, times out, or returns invalid output,
 * allowing callers to seamlessly fall back to deterministic extraction.
 */
export async function generateStructuredWithOllama<T>(
  prompt: string,
  schema: z.ZodType<T>,
  options: OllamaGenerateOptions = {}
): Promise<T | null> {
  const baseUrl = (
    options.baseUrl ??
    process.env.OLLAMA_BASE_URL ??
    DEFAULT_OLLAMA_BASE_URL
  )
    .trim()
    .replace(/\/+$/, "");
  const model = (
    options.model ??
    process.env.OLLAMA_MODEL ??
    DEFAULT_OLLAMA_MODEL
  ).trim();

  if (!baseUrl || !model) {
    return null;
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_OLLAMA_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(`${baseUrl}/api/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        format: "json",
        options: {
          temperature: 0.1,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const raw = await response.json();
    const outer = ollamaGenerateResponseSchema.safeParse(raw);
    if (!outer.success) {
      return null;
    }

    const innerJson: unknown = JSON.parse(outer.data.response);
    const parsed = schema.safeParse(innerJson);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
