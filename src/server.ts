import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { loadConfig, Config } from "./config";
import { GatewayLlm } from "./gateway";
import { GeminiLlm } from "./gemini";
import { MockLlm } from "./mock";
import { LlmClient } from "./llm";
import { RateLimiter } from "./guards";
import { DashboardEvent, RelaySession } from "./session";
import { isValidTwilioSignature } from "./signature";
import { buildTwiml } from "./twiml";
import { parseInboundMessage } from "./types";

/**
 * RoamReady server: one Node process serving
 *   POST /twiml          TwiML webhook for the Twilio number
 *   WS   /relay          Twilio Conversation Relay WebSocket
 *   GET  /               live dashboard (static page, same origin)
 *   WS   /dashboard-ws   dashboard event stream (sessions + transcript)
 *   GET  /health         liveness probe
 *
 * Dashboard choice (Phase 1): a static page served by this same server
 * instead of a separate Next.js app — one deploy unit, same-origin
 * WebSocket sync, no extra build/hosting cost. It can be ported to
 * Next.js later without changing the event protocol.
 */

const PUBLIC_DIR = join(__dirname, "..", "..", "public");
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

export function createLlm(config: Config): LlmClient {
  if (config.llmProvider === "gateway") {
    return new GatewayLlm({
      proxyUrl: config.llmProxyUrl,
      proxySecret: config.llmProxySecret,
      model: config.llmModel,
    });
  }
  if (config.llmProvider === "gemini") {
    return new GeminiLlm(config.geminiApiKey, config.geminiModel);
  }
  console.warn("[roamready] LLM_PROVIDER=mock — deterministic knowledge agent, no LLM calls.");
  return new MockLlm();
}

export function startServer(config: Config = loadConfig()) {
  const llm = createLlm(config);
  const rateLimiter = new RateLimiter(config.rateLimitCallsPerHour);
  const dashboardClients = new Set<WebSocket>();
  const recentEvents: DashboardEvent[] = [];

  const broadcast = (event: DashboardEvent) => {
    recentEvents.push(event);
    if (recentEvents.length > 300) recentEvents.shift();
    const payload = JSON.stringify(event);
    for (const client of dashboardClients) {
      if (client.readyState === WebSocket.OPEN) client.send(payload);
    }
  };

  const signatureOk = (
    req: IncomingMessage,
    signedUrl: string,
    params: Record<string, string> = {},
  ): boolean => {
    if (config.skipSignatureValidation) {
      console.warn("[roamready] SKIP_SIGNATURE_VALIDATION=true — local dev only!");
      return true;
    }
    const signature = req.headers["x-twilio-signature"];
    return isValidTwilioSignature(
      config.twilioAuthToken,
      Array.isArray(signature) ? signature[0] : signature,
      signedUrl,
      params,
    );
  };

  const httpServer = createServer((req, res) => {
    void handleHttp(req, res).catch((err) => {
      console.error("[roamready] HTTP error", err);
      if (!res.headersSent) res.writeHead(500).end("Internal error");
    });
  });

  async function handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, service: "roamready", mode: llm.name, llm: llm.name }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/twiml") {
      const body = await readBody(req);
      const params = Object.fromEntries(new URLSearchParams(body));
      const signedUrl = config.publicBaseUrl
        ? config.publicBaseUrl + url.pathname + url.search
        : `https://${req.headers.host ?? "localhost"}${url.pathname}${url.search}`;
      if (!signatureOk(req, signedUrl, params)) {
        console.warn("[roamready] Rejected /twiml with invalid Twilio signature");
        res.writeHead(403, { "Content-Type": "text/plain" });
        res.end("Invalid Twilio signature");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/xml; charset=utf-8" });
      res.end(buildTwiml(config));
      return;
    }

    if (req.method === "GET") {
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      const safe = normalize(file).replace(/^(\.\.[/\\])+/, "");
      try {
        const content = await readFile(join(PUBLIC_DIR, safe));
        res.writeHead(200, {
          "Content-Type": MIME[extname(safe)] ?? "application/octet-stream",
        });
        res.end(content);
        return;
      } catch {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }
    }

    res.writeHead(405, { "Content-Type": "text/plain" });
    res.end("Method not allowed");
  }

  const relayWss = new WebSocketServer({ noServer: true });
  const dashboardWss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/relay") {
      // Twilio signs the wss:// URL it connects to (no POST params).
      if (!signatureOk(req, config.publicWsUrl)) {
        console.warn("[roamready] Rejected /relay upgrade with invalid Twilio signature");
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        socket.destroy();
        return;
      }
      relayWss.handleUpgrade(req, socket, head, (ws) => relayWss.emit("connection", ws, req));
    } else if (url.pathname === "/dashboard-ws") {
      dashboardWss.handleUpgrade(req, socket, head, (ws) =>
        dashboardWss.emit("connection", ws, req),
      );
    } else {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
    }
  });

  relayWss.on("connection", (ws: WebSocket) => {
    const session = new RelaySession({
      llm,
      rateLimiter,
      maxCallDurationSeconds: config.maxCallDurationSeconds,
      maxTokensPerCall: config.maxTokensPerCall,
      send: (msg) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      },
      onDashboardEvent: broadcast,
      log: (m) => console.log(`[roamready] ${m}`),
    });
    ws.on("message", (data) => {
      const msg = parseInboundMessage(data.toString());
      if (!msg) {
        console.warn("[roamready] Ignoring malformed Conversation Relay message");
        return;
      }
      void session.handleMessage(msg);
    });
    ws.on("close", () => session.onClose());
    ws.on("error", (err) => console.error("[roamready] Relay socket error", err));
  });

  dashboardWss.on("connection", (ws: WebSocket) => {
    dashboardClients.add(ws);
    for (const event of recentEvents) ws.send(JSON.stringify(event));
    ws.on("close", () => dashboardClients.delete(ws));
    ws.on("error", () => dashboardClients.delete(ws));
  });

  httpServer.listen(config.port, () => {
    console.log(`[roamready] Listening on http://localhost:${config.port}`);
    console.log(`[roamready] Dashboard: http://localhost:${config.port}/`);
    console.log(`[roamready] TwiML webhook: POST /twiml -> ${config.publicWsUrl}`);
    console.log(`[roamready] LLM provider: ${llm.name}`);
    if (config.skipSignatureValidation) {
      console.warn("[roamready] WARNING: signature validation skipped (local dev only).");
    }
  });

  return { httpServer, relayWss, dashboardWss };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}

if (require.main === module) {
  startServer();
}
