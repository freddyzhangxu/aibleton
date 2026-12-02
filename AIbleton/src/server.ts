import * as http from "node:http";
import * as fs from "node:fs";
import * as path from "node:path";
// The Live extension sandbox does NOT expose Node's usual globals — URL must
// be imported explicitly (a bare `new URL()` crashes the process with
// ReferenceError inside request handlers).
import { URL } from "node:url";
import { describeBinaryAttachment } from "./fileparsers.js";
import {
  resolveAudioConfig,
  type AudioProvider,
  type AudioRequestConfig,
  type CustomAudioTemplate,
} from "./audiogen.js";
import {
  AUDIO_EXT,
  listAudioFilesViaFind,
  mkdirOutsideSandbox,
  openExternal,
  readHomeFile,
  sampleRoots,
  writeHomeFile,
} from "./paths.js";
import { checkForUpdate, isNewer, startUpdateLoop, RELEASES_PAGE } from "./updatecheck.js";
import type { ExtensionContext } from "@ableton-extensions/sdk";
import { toSampleEntry, type SampleEntry } from "./samplemeta.js";
import { loadLocalConfig, PROVIDER_NAMES, type LocalConfig, type Provider } from "./config/local.js";
import {
  chatStoreDir,
  createSession,
  currentSession,
  deleteSession,
  failChat,
  listSessions,
  loadStore,
  saveStore,
  storeFilePath,
  switchSession,
} from "./chat/session.js";
import { answerConfirmation, getPendingConfirm } from "./chat/gates.js";
import { deleteAuthorizationFor } from "./chat/deleteauth.js";
import { audioGenerationAuthorized } from "./chat/audioauth.js";
import { explicitEditScopeFor } from "./selectionguard.js";
import { resolveConfig, simpleEditKind, withTaskEffort, type Attachment, type ChatRequest, type ResolvedConfig } from "./chat/config.js";
import { beginSpeedTurn, getSpeedStatus, speedCapability } from "./chat/speed.js";
import { resetTurnState } from "./agent/runtime.js";
import { clearRightClickFocus, clearSelectionContext, updateSetContext } from "./setcontext.js";
import { chatAnthropic } from "./chat/providers/anthropic.js";
import { chatOpenAI, ensureCodexAuth } from "./chat/providers/openai.js";
import { chatCustom } from "./chat/providers/custom.js";
import { chatGemini } from "./chat/providers/gemini.js";
import { toolHooks, toolState, type ArtistMemory } from "./state.js";
import { toBpm, toStrArr } from "./tools/helpers.js";
import { buildSystemPrompt, NO_AUTH_HINT } from "./prompts.js";
import { lastUserText, loadSkills, matchSkills, skillProblems } from "./skills.js";
import { selectSkillsForTurn } from "./chat/skill-selector.js";
import { testConnection, testAudioConnection, listModels } from "./chat/testconn.js";
import { modelPreferenceScope, normalizeModelPreferences, updateModelPreferences, type ModelPreferences } from "./chat/model-preferences.js";
import { errMessage, friendlyBoundaryError } from "./errors.js";
import { commonText, resolveTurnLanguage } from "./i18n/index.js";
import { monotonicNow } from "./chat/timing.js";

/** A selection is the default editing boundary. Clear requests to create a
 * song are whole-Set requests; vague edits such as "make it bigger" must not
 * escape the selection. */
function hasGlobalIntent(text: string): boolean {
  const explicitWholeSet = /(?:整首歌|整曲|全曲|全局|整个项目|整个工程|whole\s+(?:song|set)|entire\s+(?:song|set)|full\s+(?:song|set)|globally|across\s+the\s+(?:song|set))/i;
  const createSong = /(?:做|制作|创作|写|编曲|生成)\s*(?:(?:一首|一曲)\s*(?:[\p{L}\p{N}]+(?:[\s/-]+[\p{L}\p{N}]+){0,3}\s*)?(?:歌曲|歌|乐曲|曲子|音乐)?|(?:整首|完整的?)\s*(?:歌曲|歌|乐曲|曲子|音乐))|\b(?:make|create|compose|produce|write|generate)\s+(?!(?:the|my|this|that|current|existing)\b)(?:(?:me|a|an|some|new|whole|full|complete)\s+){0,4}(?:[\p{L}\p{N}'-]+\s+){0,3}(?:song|track|tune|composition|piece|music)\b/iu;
  return explicitWholeSet.test(text) || createSong.test(text);
}
function hasMasterIntent(text: string): boolean {
  return /(?:调(?:整)?\s*master|母带|总线|master(?:ing|\s+bus)?)/i.test(text);
}

// ---------- Local sample library search ----------

let sampleIndex: SampleEntry[] | null = null;

function buildSampleIndex(): SampleEntry[] {
  if (sampleIndex) return sampleIndex;
  const roots = sampleRoots();
  const out: string[] = [];
  for (const root of roots) {
    if (out.length >= 200000) break;
    // Direct recursive walk; if the sandbox denies the root itself, fall back
    // to /usr/bin/find for that root (same child-process escape as the fs
    // primitives in paths.ts).
    let denied = false;
    const stack = [root];
    const fromRoot: string[] = [];
    while (stack.length && out.length + fromRoot.length < 200000) {
      const dir = stack.pop()!;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ERR_ACCESS_DENIED" && dir === root) {
          denied = true;
          break;
        }
        continue;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) stack.push(full);
        else if (AUDIO_EXT.has(path.extname(e.name).toLowerCase())) fromRoot.push(full);
      }
    }
    out.push(...(denied ? listAudioFilesViaFind(root, 200000 - out.length) : fromRoot));
  }
  // Parse BPM/key from file & folder names once — search time is then pure matching.
  const t0 = monotonicNow();
  sampleIndex = out.map(toSampleEntry);
  console.log(
    `[ai-assistant] 采样索引: ${out.length} 个文件 (+${(monotonicNow() - t0).toFixed(1)}ms 元数据解析)，来源: ${roots.join(" | ")}`,
  );
  return sampleIndex;
}


import chatInterface from "../ui/interface.html";


/**
 * Manual provider config from the settings UI, persisted as providers.json in
 * the extension's storage directory. Resolution order per field:
 * per-request override > manual > CLI autodetect > env. CLI autodetect reads
 * ~/.claude / ~/.codex / ~/.gemini — inside the installed Extension Host that
 * only works through readHomeFile's child-process fallback, so a manual
 * config remains the reliable last resort there.
 */
let manualConfigs: Partial<Record<Provider, LocalConfig>> = {};
let manualConfigPath: string | null = null;
/** Last-used provider, persisted alongside manualConfigs — the in-Live
 * webview's localStorage doesn't survive reopening, so the UI asks the
 * server which provider to default to. */
let lastProvider: Provider = "claude";
/** Picker preferences are scoped to both provider and endpoint. */
let modelPreferences: Record<string, ModelPreferences> = {};
/** Models an explicit Test connection proved working, per provider:endpoint
 * scope — the quick check stops its "run Test connection" nudge for these. */
let verifiedModels: Record<string, string[]> = {};

/** Audio-generation settings from the settings UI, persisted in the same
 * providers.json (same localStorage-loss problem as lastProvider). */
type PersistedAudio = {
  selected?: AudioProvider;
  fields: Partial<Record<AudioProvider, { apiKey?: string; baseUrl?: string }>>;
  custom: CustomAudioTemplate;
  /** PR19: when ON, generate_audio calls inside an active refine loop skip
   * the per-call confirmation (the user pre-authorized bounded iteration).
   * Default OFF — every generation is confirmed one by one. */
  autoRefine?: boolean;
};
let audioSettings: PersistedAudio = { fields: {}, custom: {} };

let memoryPath: string | null = null;


function loadArtistMemory(context: Ctx): void {
  // Same directory resolution as loadManualConfigs (storage dir or fallback).
  const dir = chatStoreDir(context);
  memoryPath = path.join(dir, "memory.json");
  toolState.artistMemory = {};
  try {
    const raw = readHomeFile(memoryPath);
    if (!raw) return; // No memory yet — normal on first run.
    const d = JSON.parse(raw) as Record<string, unknown>;
    const p: ArtistMemory = {};
    if (typeof d.name === "string" && d.name.trim()) p.name = d.name.trim();
    p.genres = toStrArr(d.genres);
    p.keys = toStrArr(d.keys);
    p.sound = toStrArr(d.sound);
    p.artists = toStrArr(d.artists);
    p.bpmMin = toBpm(d.bpmMin);
    p.bpmMax = toBpm(d.bpmMax);
    if (p.bpmMin && p.bpmMax && p.bpmMin > p.bpmMax) {
      [p.bpmMin, p.bpmMax] = [p.bpmMax, p.bpmMin];
    }
    if (typeof d.notes === "string" && d.notes.trim()) p.notes = d.notes.trim();
    toolState.artistMemory = p;
    // Object.keys would also count keys assigned undefined — count real values.
    const n = Object.values(p).filter((v) => v !== undefined).length;
    if (n) console.log(`[ai-assistant] Artist memory 已加载（${n} 个字段）: ${p.name ?? p.genres?.join("/") ?? "…"}`);
  } catch {
    toolState.artistMemory = {};
  }
}

function saveArtistMemory(): void {
  if (!memoryPath) return;
  try {
    mkdirOutsideSandbox(path.dirname(memoryPath));
    writeHomeFile(memoryPath, JSON.stringify(toolState.artistMemory, null, 2));
  } catch {
    // In-memory copy still works for this run.
  }
}

const AUDIO_PROVIDERS_ALL: AudioProvider[] = ["stable-audio", "elevenlabs", "minimax", "custom"];

/**
 * Merge a chat request's audio overrides with the persisted settings:
 * per-request fields win, saved settings fill the gaps (and pick the
 * provider when the request says nothing).
 */
function mergeAudioRequest(audio: AudioRequestConfig | undefined): AudioRequestConfig | undefined {
  const sel = audio?.provider ?? audioSettings.selected;
  if (!sel || !AUDIO_PROVIDERS_ALL.includes(sel as AudioProvider)) return audio;
  const p = sel as AudioProvider;
  const f = audioSettings.fields[p] ?? {};
  if (p === "custom") {
    return {
      provider: "custom",
      apiKey: audio?.apiKey || f.apiKey || undefined,
      baseUrl: audio?.baseUrl || f.baseUrl || undefined,
      custom: { ...audioSettings.custom, ...(audio?.custom ?? {}) },
    };
  }
  return {
    provider: p,
    apiKey: audio?.apiKey || f.apiKey || undefined,
    baseUrl: audio?.baseUrl || f.baseUrl || undefined,
  };
}

function loadManualConfigs(context: Ctx): void {
  // Same directory as chats.json (storage dir, or the fallback it picked).
  const dir = chatStoreDir(context);
  manualConfigPath = path.join(dir, "providers.json");
  try {
    const raw = readHomeFile(manualConfigPath);
    if (!raw) throw new Error("unreadable");
    const data = JSON.parse(raw) as
      Partial<Record<Provider, LocalConfig>> & {
        lastProvider?: unknown;
        modelPicker?: Record<string, unknown>;
        verified?: Record<string, unknown>;
        audio?: Partial<PersistedAudio>;
        web?: { enabled?: unknown };
        move?: { host?: unknown; token?: unknown };
        update?: { latest?: unknown; url?: unknown; checkedAt?: unknown; dismissed?: unknown };
      };
    manualConfigs = {};
    modelPreferences = {};
    verifiedModels = {};
    if (data.modelPicker && typeof data.modelPicker === "object" && !Array.isArray(data.modelPicker)) {
      for (const [scope, prefs] of Object.entries(data.modelPicker)) {
        if (/^(claude|codex|gemini|custom|deepseek):/.test(scope)) modelPreferences[scope] = normalizeModelPreferences(prefs);
      }
    }
    if (data.verified && typeof data.verified === "object" && !Array.isArray(data.verified)) {
      for (const [scope, ids] of Object.entries(data.verified)) {
        if (!/^(claude|codex|gemini|custom|deepseek):/.test(scope) || !Array.isArray(ids)) continue;
        verifiedModels[scope] = [...new Set(ids
          .filter((id): id is string => typeof id === "string" && Boolean(id.trim()) && id.length <= 256)
          .map((id) => id.trim()))].slice(0, 100);
      }
    }
    for (const p of ["claude", "codex", "gemini", "custom", "deepseek"] as Provider[]) {
      const cfg = data[p];
      if (cfg && typeof cfg === "object") manualConfigs[p] = cfg;
    }
    if (data.lastProvider === "claude" || data.lastProvider === "codex" ||
        data.lastProvider === "gemini" || data.lastProvider === "custom" || data.lastProvider === "deepseek") {
      lastProvider = data.lastProvider;
    }
    const a = data.audio;
    if (a && typeof a === "object") {
      audioSettings = {
        selected: AUDIO_PROVIDERS_ALL.includes(a.selected as AudioProvider)
          ? (a.selected as AudioProvider)
          : undefined,
        fields: (a.fields ?? {}) as PersistedAudio["fields"],
        custom: (a.custom ?? {}) as CustomAudioTemplate,
        ...(a.autoRefine === true ? { autoRefine: true } : {}),
      };
    }
    toolState.webSettings.enabled = data.web?.enabled === true;
    const mv = data.move;
    if (mv && typeof mv === "object") {
      toolState.moveSettings = {
        host: typeof mv.host === "string" && mv.host ? mv.host : undefined,
        token: typeof mv.token === "string" && mv.token ? mv.token : undefined,
      };
    }
    const up = data.update;
    if (up && typeof up === "object") {
      toolState.updateInfo = {
        latest: typeof up.latest === "string" && up.latest ? up.latest : undefined,
        url: typeof up.url === "string" && up.url ? up.url : undefined,
        checkedAt: typeof up.checkedAt === "number" ? up.checkedAt : undefined,
        dismissed: typeof up.dismissed === "string" && up.dismissed ? up.dismissed : undefined,
      };
    }
  } catch {
    manualConfigs = {};
    modelPreferences = {};
    verifiedModels = {};
  }
  const configured = Object.keys(manualConfigs).join(", ");
  console.log(`[ai-assistant] Provider 手动配置: ${configured || "无"}`);
}

function saveManualConfigs(): void {
  if (!manualConfigPath) return;
  try {
    mkdirOutsideSandbox(path.dirname(manualConfigPath));
    writeHomeFile(manualConfigPath,
      JSON.stringify({ ...manualConfigs, lastProvider, modelPicker: modelPreferences, verified: verifiedModels, audio: audioSettings, web: toolState.webSettings, move: toolState.moveSettings, update: toolState.updateInfo }, null, 2));
  } catch {
    // In-memory copy still works for this run.
  }
}

type Ctx = ExtensionContext<"1.0.0">;

// Wire the late-bound hooks tools/* call back into server-owned state.
// Function declarations hoist, so this top-level assignment sees them all.
toolHooks.debugLog = debugLog;
toolHooks.getAudioAutoRefine = () => audioSettings.autoRefine === true;
toolHooks.getManualConfig = (provider) => manualConfigs[provider];
toolHooks.updateManualCodexToken = (accessToken, refreshToken) => {
  const manual = manualConfigs.codex;
  if (manual?.refreshToken) {
    manual.authToken = accessToken;
    if (refreshToken) manual.refreshToken = refreshToken;
    saveManualConfigs();
  }
};
toolHooks.saveArtistMemory = saveArtistMemory;
toolHooks.saveManualConfigs = saveManualConfigs;
toolHooks.invalidateSampleIndex = () => {
  sampleIndex = null;
};
toolHooks.buildSampleIndex = buildSampleIndex;


// ---------- Audio-generation providers (see audiogen.ts) ----------





// ---------- Claude API with tool-use loop ----------

/**
 * A file the user attached in the UI: text content (text), base64 image
 * (data), or a binary music file (kind + data) that gets parsed into a text
 * summary before reaching the model.
 */



// ---------- Chat sessions (server-side, persisted) ----------


/** Whether a chat task is currently running in the background. */
let busy = false;
let lastError: string | null = null;


// ---------- AIbletonBar (native sidebar) window commands ----------
// The modal dialog inside Live can't reach the companion app directly, so its
// "minimize" button queues a command here; AIbletonBar polls and applies it.
let panelCommand: { mode: "bar" | "show"; at: number } | null = null;

// Stamped by esbuild at bundle time (see build.ts); lets AIbletonBar notice
// when the extension has been rebuilt + reloaded and refresh its webview.
declare const __BUILD_ID__: string | undefined;
const BUILD_ID = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";

// Stamped by esbuild from package.json; injected into the served page so the
// settings view can show the real version (and users can confirm the reload).
declare const __APP_VERSION__: string | undefined;
const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

/** Append a line to ai-debug.log next to chats.json — for diagnosing background tasks. */
function debugLog(context: Ctx, line: string) {
  try {
    const file = path.join(path.dirname(storeFilePath(context)), "ai-debug.log");
    fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  } catch {
    // Best-effort logging.
  }
}




async function chat(context: Ctx, req: ChatRequest) {
  // A new user turn: any goal from the previous turn has already been judged
  // (or abandoned) — never let a stale goal gate an unrelated request.
  resetTurnState();
  // Refresh the current-Set identity for the system prompt — flags the turn
  // when the user has opened a different Set since the previous message.
  const setFp = updateSetContext(context);
  if (setFp) debugLog(context, `SET key=${setFp.key}${setFp.changed ? " CHANGED" : ""}`);
  const cfg = resolveConfig(req);
  beginSpeedTurn(cfg);
  const withSelectedSkills = async (): Promise<{ request: ChatRequest; config: ResolvedConfig }> => {
    const selected = await selectSkillsForTurn(context, cfg, lastUserText());
    const userText = lastUserText();
    const selectedReq: ChatRequest = {
      ...req,
      selectedSkillNames: selected.map((skill) => skill.name),
      simpleEdit: req.attachments?.length ? undefined : simpleEditKind(userText),
    };
    const builtPrompt = buildSystemPrompt(selectedReq.language, selectedReq.selectedSkillNames, selectedReq.simpleEdit);
    selectedReq.systemPrompt = builtPrompt.prompt;
    debugLog(context, `PROMPT chars=${JSON.stringify(builtPrompt.breakdown)}`);
    const taskConfig = withTaskEffort(cfg, selectedReq, userText);
    if (selectedReq.simpleEdit || taskConfig !== cfg) {
      debugLog(context, `TASK policy simpleEdit=${selectedReq.simpleEdit ?? "none"} effort=${taskConfig.reasoningEffort ?? taskConfig.effort ?? "provider-default"}`);
    }
    return { request: selectedReq, config: taskConfig };
  };
  // Custom endpoints may legitimately need no key (Ollama & co.) — they get
  // their own validation (baseUrl + model) inside chatCustom instead.
  if (cfg.provider === "custom") {
    if (!cfg.baseUrl || !cfg.model) return chatCustom(context, cfg, req);
    const selected = await withSelectedSkills();
    return chatCustom(context, selected.config, selected.request);
  }
  if (!cfg.authToken && !cfg.refreshToken) {
    const hint = NO_AUTH_HINT[req.language ?? ""] ?? NO_AUTH_HINT.en;
    throw new Error(hint.replace("{p}", PROVIDER_NAMES[cfg.provider]));
  }
  if (cfg.provider === "codex") {
    await ensureCodexAuth(cfg, req.language);
    const selected = await withSelectedSkills();
    return chatOpenAI(context, selected.config, selected.request);
  }
  const selected = await withSelectedSkills();
  if (cfg.provider === "gemini") return chatGemini(context, selected.config, selected.request);
  return chatAnthropic(context, selected.config, selected.request);
}

// ---------- HTTP server ----------

export function startServer(context: Ctx): Promise<{ url: string; port: number }> {
  // Set once listening; lets /api/open pop the dialog from outside Live
  // (e.g. a global hotkey triggering `curl http://localhost:17666/api/open`).
  let selfUrl = "";

  const server = http.createServer((req, res) => {
    const send = (status: number, body: string, type = "application/json") => {
      res.writeHead(status, { "content-type": `${type}; charset=utf-8` });
      res.end(body);
    };
    const readBody = (cb: (parsed: Record<string, unknown>) => void) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        try {
          cb(body ? (JSON.parse(body) as Record<string, unknown>) : {});
        } catch {
          const requestedLanguage = req.headers["x-aibleton-language"];
          const language = Array.isArray(requestedLanguage) ? requestedLanguage[0] : requestedLanguage;
          send(400, JSON.stringify({ error: commonText(language, "requestFailed") }));
        }
      });
    };

    if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
      // Direct browser navigation is a fresh, non-context-menu entry point.
      // Do not let it inherit a target from an earlier right-click dialog.
      clearRightClickFocus();
      clearSelectionContext();
      send(200, chatInterface.replaceAll("__APP_VERSION__", APP_VERSION), "text/html");
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/speed?")) {
      const query = new URL(req.url, "http://127.0.0.1").searchParams;
      const cfg = resolveConfig({
        provider: query.get("provider") ?? undefined,
        baseUrl: query.get("baseUrl") || undefined,
        model: query.get("model") || undefined,
      });
      send(200, JSON.stringify({ ...speedCapability(cfg), enabled: cfg.fastMode === true }));
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/health")) {
      const providerParam =
        new URL(req.url, "http://127.0.0.1").searchParams.get("provider") ?? undefined;
      const provider: Provider =
        providerParam === "codex" || providerParam === "gemini" || providerParam === "custom" || providerParam === "deepseek"
          ? providerParam
          : "claude";
      const cfg = resolveConfig({ provider });
      const manual = manualConfigs[provider];
      const source =
        manual && (manual.apiKey || manual.authToken || manual.refreshToken ||
                   (provider === "custom" && manual.baseUrl))
          ? "manual"
          : loadLocalConfig(provider)
            ? "cli"
            : "none";
      send(200, JSON.stringify({
        ok: true,
        provider: cfg.provider,
        // Custom endpoints may run keyless — "configured" means baseUrl + model.
        hasAuth: provider === "custom"
          ? Boolean(cfg.baseUrl && cfg.model)
          : Boolean(cfg.authToken),
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        source,
      }));
      return;
    }
    // Settings-page connection probe (see chat/testconn.ts). Quick mode
    // (?full absent) only makes free models-list calls — the UI fires it for
    // every provider badge when the AI settings view opens. full=1 is the
    // explicit "Test connection" button and may spend a 1-token generation
    // on endpoints that expose no model list.
    if (req.method === "GET" && req.url?.startsWith("/api/test-connection")) {
      const u = new URL(req.url, "http://127.0.0.1");
      // Audio probes never generate (billed per call) — free account-info /
      // validation-error checks only, so there's no quick/full split here.
      if (u.searchParams.get("kind") === "audio") {
        const ap = u.searchParams.get("provider");
        const provider = AUDIO_PROVIDERS_ALL.includes(ap as AudioProvider)
          ? (ap as AudioProvider)
          : "stable-audio";
        const cfg = resolveAudioConfig(mergeAudioRequest({ provider }));
        void testAudioConnection(cfg).then(
          (r) => send(200, JSON.stringify({ provider, ...r })),
          (err) =>
            send(200, JSON.stringify({ provider, status: "error", detail: errMessage(err).slice(0, 160) })),
        );
        return;
      }
      const providerParam = u.searchParams.get("provider") ?? undefined;
      const provider: Provider =
        providerParam === "codex" || providerParam === "gemini" || providerParam === "custom" || providerParam === "deepseek"
          ? providerParam
          : "claude";
      const full = u.searchParams.get("full") === "1";
      const scope = modelPreferenceScope(provider, resolveConfig({ provider }).baseUrl);
      void testConnection(provider, full, verifiedModels[scope]).then((r) => {
        // A clean explicit test (no caveat detail) proves this endpoint serves
        // the model — remember it so reopening stays a plain "Connected".
        // A 429 "rate limited (auth OK)" never reaches this: generation
        // wasn't actually proven.
        if (full && r.status === "connected" && r.model && !r.detail) {
          const ids = verifiedModels[scope] ?? [];
          if (!ids.includes(r.model)) {
            verifiedModels[scope] = [...ids, r.model];
            saveManualConfigs();
          }
        }
        send(200, JSON.stringify({ provider, ...r }));
      }, (err) =>
        send(200, JSON.stringify({ provider, status: "error", detail: errMessage(err).slice(0, 160) })),
      );
      return;
    }
    if (req.method === "POST" && req.url === "/api/model-preferences") {
      readBody((parsed) => {
        const provider = parsed.provider;
        if (provider !== "claude" && provider !== "codex" && provider !== "gemini" && provider !== "custom" && provider !== "deepseek") {
          send(400, JSON.stringify({ error: "unknown provider" }));
          return;
        }
        const scope = modelPreferenceScope(provider, resolveConfig({ provider }).baseUrl);
        if (parsed.scope !== scope) {
          send(409, JSON.stringify({ error: "provider endpoint changed" }));
          return;
        }
        if (typeof parsed.model !== "string" || !parsed.model.trim() || parsed.model.length > 256 ||
            ("favorite" in parsed && typeof parsed.favorite !== "boolean")) {
          send(400, JSON.stringify({ error: "invalid model preference" }));
          return;
        }
        modelPreferences[scope] = updateModelPreferences(modelPreferences[scope], parsed.model, parsed.favorite as boolean | undefined);
        saveManualConfigs();
        send(200, JSON.stringify({ preferences: modelPreferences[scope] }));
      });
      return;
    }
    // Toolbar model picker: the provider's model catalog (same free
    // models-list GETs as the connection probe — never a generation call).
    if (req.method === "GET" && req.url?.startsWith("/api/models")) {
      const providerParam =
        new URL(req.url, "http://127.0.0.1").searchParams.get("provider") ?? undefined;
      const provider: Provider =
        providerParam === "codex" || providerParam === "gemini" || providerParam === "custom" || providerParam === "deepseek"
          ? providerParam
          : "claude";
      const scope = modelPreferenceScope(provider, resolveConfig({ provider }).baseUrl);
      void listModels(provider).then(
        (r) => send(200, JSON.stringify({ provider, scope, ...r, ...normalizeModelPreferences(modelPreferences[scope]) })),
        (err) =>
          send(200, JSON.stringify({ provider, scope, models: [], ...normalizeModelPreferences(modelPreferences[scope]), detail: errMessage(err).slice(0, 160) })),
      );
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/provider-config")) {
      const providerParam =
        new URL(req.url, "http://127.0.0.1").searchParams.get("provider") ?? undefined;
      const provider: Provider =
        providerParam === "codex" || providerParam === "gemini" || providerParam === "custom" || providerParam === "deepseek"
          ? providerParam
          : "claude";
      const cli = loadLocalConfig(provider);
      send(200, JSON.stringify({
        provider,
        manual: manualConfigs[provider] ?? null,
        detected: cli
          ? {
              baseUrl: cli.baseUrl,
              model: cli.model,
              hasAuth: Boolean(cli.apiKey || cli.authToken || cli.refreshToken),
            }
          : null,
      }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/provider-config") {
      readBody((parsed) => {
        const provider: Provider =
          parsed.provider === "codex" || parsed.provider === "gemini" ||
          parsed.provider === "custom" || parsed.provider === "deepseek"
            ? parsed.provider
            : "claude";
        const fields = (parsed.config ?? {}) as Record<string, unknown>;
        const cur: LocalConfig = { ...(manualConfigs[provider] ?? {}) };
        for (const key of ["baseUrl", "authToken", "apiKey", "model", "accountId", "refreshToken", "reasoningEffort"] as const) {
          const v = fields[key];
          if (typeof v === "string" && v.trim()) (cur as Record<string, unknown>)[key] = v.trim();
          else if (key in fields) delete (cur as Record<string, unknown>)[key];
        }
        if (typeof fields.fastMode === "boolean") cur.fastMode = fields.fastMode;
        if (Object.keys(cur).length) manualConfigs[provider] = cur;
        else delete manualConfigs[provider];
        saveManualConfigs();
        send(200, JSON.stringify({ ok: true, manual: manualConfigs[provider] ?? null }));
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/last-provider") {
      send(200, JSON.stringify({ provider: lastProvider }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/last-provider") {
      readBody((parsed) => {
        const p = parsed.provider;
        if (p === "claude" || p === "codex" || p === "gemini" || p === "custom" || p === "deepseek") {
          if (p !== lastProvider) {
            lastProvider = p;
            saveManualConfigs();
          }
          send(200, JSON.stringify({ ok: true, provider: lastProvider }));
        } else {
          send(400, JSON.stringify({ error: "unknown provider" }));
        }
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/audio-config") {
      send(200, JSON.stringify(audioSettings));
      return;
    }
    if (req.method === "POST" && req.url === "/api/audio-config") {
      readBody((parsed) => {
        // Four merge-style variants (the UI sends whichever changed):
        //   { selected }                    — last picked audio provider
        //   { provider, config }            — that provider's key/baseUrl ("" deletes)
        //   { custom }                      — custom-template fields ("" deletes)
        //   { autoRefine }                  — unattended refine-loop generation
        let changed = false;
        if (typeof parsed.autoRefine === "boolean") {
          if (parsed.autoRefine) audioSettings.autoRefine = true;
          else delete audioSettings.autoRefine;
          changed = true;
        }
        if (AUDIO_PROVIDERS_ALL.includes(parsed.selected as AudioProvider)) {
          if (audioSettings.selected !== parsed.selected) {
            audioSettings.selected = parsed.selected as AudioProvider;
            changed = true;
          }
        }
        if (AUDIO_PROVIDERS_ALL.includes(parsed.provider as AudioProvider) &&
            parsed.config && typeof parsed.config === "object") {
          const p = parsed.provider as AudioProvider;
          const cur = { ...(audioSettings.fields[p] ?? {}) } as Record<string, unknown>;
          for (const key of ["apiKey", "baseUrl"] as const) {
            const fields = parsed.config as Record<string, unknown>;
            const v = fields[key];
            if (typeof v === "string" && v.trim()) cur[key] = v.trim();
            else if (key in fields) delete cur[key];
          }
          if (Object.keys(cur).length) audioSettings.fields[p] = cur;
          else delete audioSettings.fields[p];
          changed = true;
        }
        if (parsed.custom && typeof parsed.custom === "object") {
          const fields = parsed.custom as Record<string, unknown>;
          for (const key of ["authHeader", "bodyTemplate", "responseType", "audioPath",
            "format", "pollUrl", "pollTaskId", "pollStatusPath", "pollDoneValue",
            "pollAudioPath"] as const) {
            const v = fields[key];
            if (typeof v === "string" && v.trim())
              (audioSettings.custom as Record<string, unknown>)[key] = v.trim();
            else if (key in fields)
              delete (audioSettings.custom as Record<string, unknown>)[key];
          }
          changed = true;
        }
        if (changed) saveManualConfigs();
        send(200, JSON.stringify({ ok: true, audio: audioSettings }));
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/web-config") {
      send(200, JSON.stringify(toolState.webSettings));
      return;
    }
    if (req.method === "POST" && req.url === "/api/web-config") {
      readBody((parsed) => {
        toolState.webSettings.enabled = parsed.enabled === true;
        saveManualConfigs();
        send(200, JSON.stringify({ ok: true, web: toolState.webSettings }));
      });
      return;
    }
    // ---------- Update check (GitHub Releases, 24h cache) ----------
    const updatePayload = () => {
      const info = toolState.updateInfo;
      return {
        current: APP_VERSION,
        latest: info.latest ?? null,
        url: info.url ?? null,
        hasUpdate: Boolean(
          info.latest && info.latest !== info.dismissed && isNewer(info.latest, APP_VERSION),
        ),
        checkedAt: info.checkedAt ?? null,
      };
    };
    if (req.method === "GET" && req.url?.startsWith("/api/update")) {
      const refresh =
        new URL(req.url, "http://127.0.0.1").searchParams.get("refresh") === "1";
      const reply = () => send(200, JSON.stringify(updatePayload()));
      if (refresh) {
        // Manual "check now" from the settings UI: answer after the fetch.
        void checkForUpdate(true).then(reply, reply);
      } else {
        // Kick a background check if the cache is stale (no-op when fresh).
        void checkForUpdate(false);
        reply();
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/update/dismiss") {
      if (toolState.updateInfo.latest) {
        toolState.updateInfo.dismissed = toolState.updateInfo.latest;
        saveManualConfigs();
      }
      send(200, JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/link/open") {
      if (req.headers["content-type"]?.split(";")[0] !== "application/json") {
        send(415, JSON.stringify({ error: "JSON required" }));
        return;
      }
      readBody((parsed) => {
        if (typeof parsed.url !== "string" || parsed.url.length > 2048) {
          send(400, JSON.stringify({ error: "invalid URL" }));
          return;
        }
        let url: URL;
        try {
          url = new URL(parsed.url);
        } catch {
          send(400, JSON.stringify({ error: "invalid URL" }));
          return;
        }
        if (url.protocol !== "http:" && url.protocol !== "https:" && url.protocol !== "mailto:") {
          send(400, JSON.stringify({ error: "unsupported URL protocol" }));
          return;
        }
        try {
          openExternal(url.href);
          send(200, JSON.stringify({ ok: true }));
        } catch (err) {
          send(500, JSON.stringify({ error: errMessage(err) }));
        }
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/update/open") {
      // Only ever open the server-side release URL — never a client-supplied
      // one, so this endpoint can't be turned into an open-anything primitive.
      const url = toolState.updateInfo.url ?? RELEASES_PAGE;
      if (!/^https:\/\/github\.com\/freddyzhangxu\/aibleton\//.test(url)) {
        send(400, JSON.stringify({ error: "unexpected url" }));
        return;
      }
      try {
        openExternal(url);
        send(200, JSON.stringify({ ok: true }));
      } catch (err) {
        send(500, JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
      }
      return;
    }
    if (req.method === "GET" && req.url === "/api/memory") {
      send(200, JSON.stringify(toolState.artistMemory));
      return;
    }
    if (req.method === "POST" && req.url === "/api/memory") {
      readBody((parsed) => {
        // Settings-UI write: FULL replace of the editable fields (unlike the
        // update_memory tool's partial merge), with the same sanitizers.
        const p: ArtistMemory = {};
        if (typeof parsed.name === "string" && parsed.name.trim()) p.name = parsed.name.trim();
        p.genres = toStrArr(parsed.genres);
        p.keys = toStrArr(parsed.keys);
        p.sound = toStrArr(parsed.sound);
        p.artists = toStrArr(parsed.artists);
        p.bpmMin = toBpm(parsed.bpmMin);
        p.bpmMax = toBpm(parsed.bpmMax);
        if (p.bpmMin && p.bpmMax && p.bpmMin > p.bpmMax) {
          [p.bpmMin, p.bpmMax] = [p.bpmMax, p.bpmMin];
        }
        if (typeof parsed.notes === "string" && parsed.notes.trim()) p.notes = parsed.notes.trim();
        toolState.artistMemory = p;
        saveArtistMemory();
        send(200, JSON.stringify({ ok: true, memory: toolState.artistMemory }));
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/skills") {
      // Slash-picker listing: metadata only, bodies load server-side on match.
      // problems = folders whose SKILL.md exists but didn't load cleanly, so a
      // broken skill surfaces in the picker instead of vanishing silently.
      send(
        200,
        JSON.stringify({
          skills: loadSkills().map((s) => ({ name: s.name, description: s.description, triggers: s.triggers })),
          problems: skillProblems(),
        }),
      );
      return;
    }
    if (req.method === "GET" && req.url === "/api/open") {
      // A regular browser/hotkey open has no clicked Live object, so it must
      // not inherit a target from a previous context-menu invocation.
      clearRightClickFocus();
      clearSelectionContext();
      if (selfUrl) {
        void context.ui.showModalDialog(selfUrl, 560, 680).catch(() => {});
      }
      send(200, JSON.stringify({ ok: Boolean(selfUrl) }));
      return;
    }
    if (req.method === "GET" && req.url === "/api/history") {
      send(200, JSON.stringify({ messages: currentSession().messages }));
      return;
    }
    if (req.method === "GET" && req.url === "/api/sessions") {
      send(200, JSON.stringify({
        currentId: currentSession().id,
        sessions: listSessions().map((s) => ({
          id: s.id,
          title: s.title,
          updatedAt: s.updatedAt,
          messageCount: s.messages.length,
        })),
      }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/new") {
      const session = createSession();
      saveStore(context);
      send(200, JSON.stringify({ id: session.id }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/switch") {
      readBody((parsed) => {
        const target = switchSession(String(parsed.id));
        if (!target) {
          send(404, JSON.stringify({
            error: commonText(typeof parsed.language === "string" ? parsed.language : undefined, "sessionNotFound"),
          }));
          return;
        }
        saveStore(context);
        send(200, JSON.stringify({ messages: target.messages }));
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/delete") {
      readBody((parsed) => {
        deleteSession(String(parsed.id));
        saveStore(context);
        send(200, JSON.stringify({ messages: currentSession().messages }));
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/status") {
      send(200, JSON.stringify({
        busy,
        error: lastError,
        pending: getPendingConfirm(),
        phase: toolState.phase,
        activity: toolState.activity,
        progress: busy ? toolState.progress : null,
        speed: getSpeedStatus(),
      }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/confirm") {
      readBody((parsed) => {
        const answered = answerConfirmation(parsed.allow === true);
        send(answered ? 200 : 409, JSON.stringify({ ok: answered }));
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/stop") {
      // UI stop button: flag the running task, abort its in-flight request,
      // and release any tool call waiting on Allow/Deny so it can unwind.
      if (busy) {
        toolState.stopRequested = true;
        toolState.stopReason = "user";
        toolState.abortCtl?.abort();
        answerConfirmation(false);
        debugLog(context, "STOP requested");
        send(200, JSON.stringify({ ok: true }));
      } else {
        const requestedLanguage = req.headers["x-aibleton-language"];
        const language = Array.isArray(requestedLanguage) ? requestedLanguage[0] : requestedLanguage;
        send(409, JSON.stringify({ ok: false, error: commonText(language, "noRunningTask") }));
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/panel") {
      readBody((parsed) => {
        const mode = parsed.mode === "bar" || parsed.mode === "show" ? parsed.mode : null;
        panelCommand = mode ? { mode, at: Date.now() } : null;
        send(mode ? 200 : 400, JSON.stringify({ ok: Boolean(mode) }));
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/panel") {
      // Commands expire quickly — a stale "bar" from hours ago shouldn't
      // pop the mini bar the next time AIbletonBar launches.
      const fresh = panelCommand && Date.now() - panelCommand.at < 60_000 ? panelCommand : null;
      panelCommand = null;
      send(200, JSON.stringify({ mode: fresh?.mode ?? null, build: BUILD_ID }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/chat") {
      readBody((parsed) => {
        const text = String(parsed.text ?? "").trim();
        const attachments = (parsed.attachments as Attachment[] | undefined)?.slice(0, 10) ?? [];
        const languageContext = resolveTurnLanguage({
          text,
          panelLanguage: typeof parsed.language === "string" ? parsed.language : undefined,
        });
        if (!text && !attachments.length) {
          send(400, JSON.stringify({ error: commonText(languageContext.replyLanguage, "emptyMessage") }));
          return;
        }
        if (busy) {
          send(409, JSON.stringify({ error: commonText(languageContext.replyLanguage, "busy") }));
          return;
        }
        parsed.language = languageContext.replyLanguage;
        const session = currentSession();
        // Text attachments fold into the stored message (so history keeps their
        // content); images leave a marker — the base64 itself only rides this
        // turn's API request, never the history file.
        let content = text;
        for (const a of attachments) {
          if (typeof a?.text === "string") {
            content += `\n\n<attachment name=${JSON.stringify(a.name)}>\n${a.text.slice(0, 20000)}\n</attachment>`;
          } else if ((a?.kind === "midi" || a?.kind === "als") && typeof a.data === "string") {
            // Binary music files reach the model as a parsed text summary.
            content += `\n\n<attachment name=${JSON.stringify(a.name)}>\n${describeBinaryAttachment(a.name, a.kind, a.data)}\n</attachment>`;
          } else if (typeof a?.data === "string") {
            content += `\n<image name=${JSON.stringify(a.name)} />`;
          }
        }
        session.messages.push({ role: "user", content });
        if (session.title === "新对话") session.title = (text || attachments[0]?.name || "Attachment").slice(0, 24);
        session.updatedAt = Date.now();
        saveStore(context);
        // Remember the provider actually chatted with, so a reopened window
        // (whose localStorage may be empty) defaults to it.
        const chatProvider: Provider =
          parsed.provider === "codex" || parsed.provider === "gemini" ||
          parsed.provider === "custom" || parsed.provider === "deepseek"
            ? parsed.provider
            : "claude";
        if (chatProvider !== lastProvider) {
          lastProvider = chatProvider;
          saveManualConfigs();
        }
        busy = true;
        lastError = null;
        toolState.stopRequested = false;
        toolState.stopReason = null;
        toolState.abortCtl = new AbortController();
        toolState.activeAudioConfig = resolveAudioConfig(
          mergeAudioRequest(parsed.audio as AudioRequestConfig | undefined));
        const previousMessage = session.messages.at(-2);
        toolState.activeAudioGenerationAuthorized = audioGenerationAuthorized(
          text, previousMessage?.role === "assistant" ? previousMessage.content : undefined,
        );
        toolState.activeLanguage = languageContext.replyLanguage;
        toolState.activeLanguageContext = languageContext;
        toolState.activeDeleteAuthorization = deleteAuthorizationFor(text);
        toolState.activeYolo = parsed.yolo !== false;
        toolState.activeGlobalIntent = hasGlobalIntent(text);
        toolState.activeExplicitEditScope = explicitEditScopeFor(context, text);
        toolState.activeMasterIntent = hasMasterIntent(text);
        toolState.phase = "thinking";
        toolState.activity = null;
        toolState.activeActions = [];
        // Respond immediately: the task runs in the background on the extension
        // side, so closing the dialog (which kills this connection) does NOT
        // stop it. Clients poll /api/status and then read /api/history.
        send(202, JSON.stringify({ ok: true }));
        const taskStartedAt = monotonicNow();
        debugLog(
          context,
          `TASK start: "${text.slice(0, 60)}" · reply=${languageContext.replyLanguage}` +
            ` source=${languageContext.source} confidence=${languageContext.confidence.toFixed(2)}`,
        );
        const matched = matchSkills(text);
        if (matched.length) {
          debugLog(context, `SKILLS matched: ${matched.map((s) => s.name).join(", ")}`);
        }
        void (async () => {
          try {
            await chat(context, parsed);
            debugLog(context, `TASK done elapsedMs=${(monotonicNow() - taskStartedAt).toFixed(1)}`);
          } catch (err) {
            const rawError = err instanceof Error ? err.stack ?? err.message : String(err);
            lastError = friendlyBoundaryError(err, languageContext.replyLanguage);
            debugLog(context, `TASK error elapsedMs=${(monotonicNow() - taskStartedAt).toFixed(1)}: ${rawError}`);
            failChat(context, session, toolState.activeActions ?? [], lastError);
          } finally {
            busy = false;
            toolState.abortCtl = null;
            toolState.stopReason = null;
            toolState.activeLanguage = undefined;
            toolState.activeLanguageContext = null;
            toolState.activeAudioGenerationAuthorized = false;
            toolState.activeDeleteAuthorization = undefined;
            toolState.activeYolo = false;
            toolState.activeCreatedDeviceHandles.clear();
            toolState.activeCreatedTrackHandles.clear();
            toolState.activeGlobalIntent = false;
            toolState.activeExplicitEditScope = { trackIndices: [], arrangementRanges: [] };
            toolState.phase = null;
            toolState.activity = null;
            toolState.progress = { completedTools: 0, plan: undefined };
            toolState.activeActions = null;
            // Never leave a confirmation dangling past its task's lifetime.
            answerConfirmation(false);
          }
        })();
      });
      return;
    }
    send(404, JSON.stringify({ error: "not found" }));
  });

  // Fixed port keeps the URL stable so the same assistant can also be opened
  // in a regular browser alongside Live; fall back to a random port if taken.
  const PREFERRED_PORT = 17666;
  return new Promise((resolve, reject) => {
    const tryListen = (port: number) => {
      server.once("error", (err) => {
        if (port !== 0) tryListen(0);
        else reject(err);
      });
      server.listen(port, "127.0.0.1", () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          selfUrl = `http://localhost:${addr.port}/`;
          resolve({ url: selfUrl, port: addr.port });
        } else {
          reject(new Error(commonText("en", "serverStartFailed")));
        }
      });
    };
    loadStore(context);
    loadManualConfigs(context);
    loadArtistMemory(context);
    startUpdateLoop();
    tryListen(PREFERRED_PORT);
  });
}
