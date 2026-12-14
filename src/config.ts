/**
 * Runtime configuration from environment variables.
 * Secrets (TWILIO_AUTH_TOKEN, GEMINI_API_KEY, LLM_PROXY_SECRET) come from
 * env only — never
 * hardcode them, never commit a real .env. See .env.example.
 */
export interface Config {
  port: number;
  publicBaseUrl: string;
  publicWsUrl: string;
  twilioAuthToken: string;
  skipSignatureValidation: boolean;
  relayLanguage: string;
  relayTtsProvider: string;
  relayVoice: string;
  relayTranscriptionProvider: string;
  welcomeGreeting: string;
  llmProvider: "gateway" | "gemini" | "mock";
  geminiApiKey: string;
  geminiModel: string;
  /** Full Vercel-proxy endpoint URL for the gateway provider. */
  llmProxyUrl: string;
  llmProxySecret: string;
  llmModel: string;
  maxCallDurationSeconds: number;
  rateLimitCallsPerHour: number;
  maxTokensPerCall: number;
}

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): Config {
  const publicBaseUrl = (env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
  const publicWsUrl =
    env.PUBLIC_WS_URL ??
    (publicBaseUrl
      ? publicBaseUrl.replace(/^http/, "ws") + "/relay"
      : "wss://your-public-host.example.com/relay");
  const geminiApiKey = env.GEMINI_API_KEY ?? "";
  const llmProxyUrl = env.LLM_PROXY_URL ?? "";
  const llmProxySecret = env.LLM_PROXY_SECRET ?? "";
  const gatewayReady = Boolean(llmProxyUrl && llmProxySecret);
  const providerRaw = (env.LLM_PROVIDER ?? "").toLowerCase();
  // Explicit provider wins, but "gateway" without URL+secret falls back
  // to mock so a half-configured deploy never breaks the call flow.
  const llmProvider: "gateway" | "gemini" | "mock" =
    providerRaw === "mock"
      ? "mock"
      : providerRaw === "gateway"
        ? gatewayReady
          ? "gateway"
          : "mock"
        : providerRaw === "gemini"
          ? "gemini"
          : gatewayReady
            ? "gateway"
            : geminiApiKey
              ? "gemini"
              : "mock";
  return {
    port: intFromEnv("PORT", 8080),
    publicBaseUrl,
    publicWsUrl,
    twilioAuthToken: env.TWILIO_AUTH_TOKEN ?? "",
    // Secure by default: only an explicit "true" disables validation,
    // and that is for local development only.
    skipSignatureValidation: env.SKIP_SIGNATURE_VALIDATION === "true",
    relayLanguage: env.RELAY_LANGUAGE ?? "en-US",
    relayTtsProvider: env.RELAY_TTS_PROVIDER ?? "ElevenLabs",
    relayVoice: env.RELAY_VOICE ?? "",
    relayTranscriptionProvider: env.RELAY_TRANSCRIPTION_PROVIDER ?? "Deepgram",
    welcomeGreeting:
      env.WELCOME_GREETING ??
      "Hello, thanks for calling. How can I help you today?",
    llmProvider,
    geminiApiKey,
    geminiModel: env.GEMINI_MODEL ?? "gemini-2.5-flash",
    llmProxyUrl,
    llmProxySecret,
    llmModel: env.LLM_MODEL ?? "google/gemini-2.5-flash-lite",
    maxCallDurationSeconds: intFromEnv("MAX_CALL_DURATION_SECONDS", 240),
    rateLimitCallsPerHour: intFromEnv("RATE_LIMIT_CALLS_PER_HOUR", 5),
    maxTokensPerCall: intFromEnv("MAX_TOKENS_PER_CALL", 4000),
  };
}
