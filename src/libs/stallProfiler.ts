import fs from "fs/promises";
import path from "path";
import { Session } from "inspector";
import { newProtocol, recordLog } from "./systemLog";
import { rawLogger } from "../utils/logger";

// Diagnóstico de travamento da API: quando o processo fica preso (o timer
// abaixo atrasa mais que STALL_MS), grava por PROFILE_MS um perfil de CPU e
// registra nos logs do sistema as funções que mais gastaram tempo. O perfil
// completo fica em diagnostics/, fora de public/ (que é servido sem login);
// abre no Chrome DevTools → Performance.
// Só observa: não muda nada no comportamento da API.

const TICK_MS = 500;
export const STALL_MS = 2000;
const PROFILE_MS = Number(process.env.STALL_PROFILE_MS) || 120 * 1000;
const COOLDOWN_MS = 30 * 60 * 1000;
const MAX_PROFILES_PER_DAY = 4;
const TOP = 20;

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number };
  children?: number[];
}

export interface CpuProfile {
  nodes: ProfileNode[];
  samples?: number[];
  timeDeltas?: number[];
  startTime: number;
  endTime: number;
}

export interface HotFunction {
  name: string;
  where: string;
  selfMs: number;
  percent: number;
}

const shortUrl = (url: string): string => {
  if (!url) return "";
  const clean = url.replace(/^file:\/\//, "");
  const nm = clean.lastIndexOf("node_modules/");
  if (nm >= 0) return clean.slice(nm);
  const dist = clean.search(/\/(dist|src)\//);
  return dist >= 0 ? clean.slice(dist + 1) : clean;
};

/** Self time per function (summed over every place it ran), heaviest first. */
export const hotFunctions = (profile: CpuProfile, top = TOP): HotFunction[] => {
  const samples = profile.samples || [];
  const deltas = profile.timeDeltas || [];
  const byNode = new Map<number, number>();
  // timeDeltas[i] is the time before sample i; the time spent in sample i is
  // the next delta (the last one is unknown and counts as zero).
  for (let i = 0; i < samples.length; i += 1) {
    const us = deltas[i + 1] || 0;
    byNode.set(samples[i], (byNode.get(samples[i]) || 0) + us);
  }
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const byFunction = new Map<string, HotFunction>();
  let total = 0;
  byNode.forEach((us, id) => {
    total += us;
    const node = nodes.get(id);
    if (!node) return;
    const { functionName, url, lineNumber } = node.callFrame;
    const name = functionName || "(anônima)";
    const where = url ? `${shortUrl(url)}:${lineNumber + 1}` : "";
    const key = `${name}@${where}`;
    const entry = byFunction.get(key) || { name, where, selfMs: 0, percent: 0 };
    entry.selfMs += us / 1000;
    byFunction.set(key, entry);
  });
  return [...byFunction.values()]
    .map(f => ({ ...f, selfMs: Math.round(f.selfMs), percent: total ? Math.round((1000 * f.selfMs * 1000) / total) / 10 : 0 }))
    .sort((a, b) => b.selfMs - a.selfMs)
    .slice(0, top);
};

const mb = (bytes: number): number => Math.round(bytes / 1048576);

const post = <T>(session: Session, method: string, params?: object): Promise<T> =>
  new Promise((resolve, reject) => {
    session.post(method, params || {}, (err, result) => (err ? reject(err) : resolve(result as T)));
  });

const record = (level: "warn" | "error", message: string, detail?: string, context?: Record<string, unknown>) => {
  try {
    recordLog({ level, source: "job", code: "API_STALL", protocol: newProtocol(), message, detail, context });
  } catch {
    // diagnóstico nunca derruba nada
  }
};

let started = false;

export const startStallProfiler = (): void => {
  if (started || process.env.NODE_ENV === "test" || process.env.STALL_PROFILER === "off") return;
  started = true;

  let last = Date.now();
  let profiling = false;
  let lastProfileAt = 0;
  let day = new Date().toDateString();
  let today = 0;

  const profile = async (lagMs: number) => {
    profiling = true;
    lastProfileAt = Date.now();
    today += 1;
    const session = new Session();
    try {
      session.connect();
      await post(session, "Profiler.enable");
      await post(session, "Profiler.start");
      await new Promise(resolve => setTimeout(resolve, PROFILE_MS));
      const { profile: cpu } = await post<{ profile: CpuProfile }>(session, "Profiler.stop");

      const hot = hotFunctions(cpu);
      const busyMs = Math.round((cpu.endTime - cpu.startTime) / 1000);
      const file = `stall-${new Date().toISOString().replace(/[:.]/g, "-")}.cpuprofile`;
      const dir = path.resolve(__dirname, "..", "..", "diagnostics");
      let saved = "";
      try {
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, file), JSON.stringify(cpu));
        saved = `diagnostics/${file}`;
      } catch (err) {
        saved = `não gravado: ${(err as Error).message}`;
      }
      const lines = hot.map(f => `${String(f.selfMs).padStart(7)} ms  ${String(f.percent).padStart(5)}%  ${f.name}  ${f.where}`);
      const top = hot[0] ? `${hot[0].name} ${hot[0].where} (${hot[0].percent}%)` : "sem amostras";
      record(
        "warn",
        `Perfil de CPU da API durante travamento (${Math.round(busyMs / 1000)} s): mais pesado ${top}`,
        `Arquivo: ${saved}\n\nTempo próprio por função:\n${lines.join("\n")}`,
        { lagMs, file: saved, hot: hot.slice(0, 10), heapMb: mb(process.memoryUsage().heapUsed), rssMb: mb(process.memoryUsage().rss) }
      );
    } catch (err) {
      record("warn", `Perfil de CPU da API falhou: ${(err as Error).message}`);
    } finally {
      try {
        await post(session, "Profiler.disable");
      } catch {
        // sessão já encerrada
      }
      session.disconnect();
      profiling = false;
    }
  };

  const timer = setInterval(() => {
    const now = Date.now();
    const lagMs = now - last - TICK_MS;
    last = now;
    if (lagMs < STALL_MS) return;

    const mem = process.memoryUsage();
    rawLogger.warn(`API travada por ${lagMs} ms (heap ${mb(mem.heapUsed)} MB, rss ${mb(mem.rss)} MB)`);

    const d = new Date().toDateString();
    if (d !== day) {
      day = d;
      today = 0;
    }
    if (profiling || now - lastProfileAt < COOLDOWN_MS || today >= MAX_PROFILES_PER_DAY) return;
    record("warn", `API travada por ${Math.round(lagMs / 1000)} s; gravando perfil de CPU por ${PROFILE_MS / 1000} s`, undefined, {
      lagMs,
      heapMb: mb(mem.heapUsed),
      rssMb: mb(mem.rss)
    });
    profile(lagMs).catch(() => undefined);
  }, TICK_MS);
  timer.unref();
};
