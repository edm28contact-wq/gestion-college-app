const TABLE = "kitchen_tablet_settings";
const TARGET_C = 65;
const PAIR_MS = 10 * 60_000;
const SESSION_MS = 180 * 24 * 60 * 60_000;
const hex = (bytes: Uint8Array) => Array.from(bytes, x => x.toString(16).padStart(2, "0")).join("");
const hash = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
const randomHex = (length: number) => hex(crypto.getRandomValues(new Uint8Array(length)));
const iso = (time = Date.now()) => new Date(time).toISOString();
const read = (result: any) => { if (result.error) throw result.error; return result.data; };

export async function handleTablet(c: any, req: Request, action: string, deps: {
  answer: (data: unknown, status?: number) => Response;
  user: (c: any, req: Request) => Promise<any>;
  goveeLive: (c: any) => Promise<any>;
}) {
  const { answer, user, goveeLive } = deps;
  const bad = () => answer({ error: "Action tablette non autorisée" }, 403);
  const fields = "alarm_enabled,pair_expires_at,session_expires_at";
  const publicSettings = (row: any) => ({
    alarm_enabled: row.alarm_enabled === true,
    paired: Date.parse(row.session_expires_at || "") > Date.now(),
    session_expires_at: row.session_expires_at,
    pair_expires_at: row.pair_expires_at,
    target_c: TARGET_C
  });

  if (action === "tablet-admin") {
    const u = await user(c, req);
    if (u?.scope !== "admin") return bad();
    if (req.method === "GET") return answer(publicSettings(read(await c.from(TABLE).select(fields).eq("id", 1).single())));
    if (req.method !== "POST") return bad();
    const x = await req.json().catch(() => null);
    if (x?.operation === "alarm" && typeof x.enabled === "boolean") {
      const row = read(await c.from(TABLE).update({ alarm_enabled: x.enabled }).eq("id", 1).select(fields).single());
      return answer(publicSettings(row));
    }
    if (x?.operation === "pair") {
      const code = randomHex(6).toUpperCase();
      const row = read(await c.from(TABLE).update({ pair_hash: await hash(code), pair_expires_at: iso(Date.now() + PAIR_MS) }).eq("id", 1).select(fields).single());
      return answer({ ...publicSettings(row), code });
    }
    if (x?.operation === "revoke") {
      const row = read(await c.from(TABLE).update({ pair_hash: null, pair_expires_at: null, session_hash: null, session_expires_at: null }).eq("id", 1).select(fields).single());
      return answer(publicSettings(row));
    }
    return answer({ error: "Paramètre tablette invalide" }, 400);
  }

  if (action === "tablet-pair" && req.method === "POST") {
    const x = await req.json().catch(() => null);
    const code = typeof x?.code === "string" ? x.code.trim().replace(/[-\s]/g, "").toUpperCase() : "";
    if (!/^[A-F0-9]{12}$/.test(code)) return answer({ error: "Code de jumelage invalide ou expiré" }, 401);
    const token = randomHex(32);
    // One-use code: the conditional update prevents replay and concurrent consumption.
    const row = read(await c.from(TABLE).update({
      pair_hash: null, pair_expires_at: null, session_hash: await hash(token),
      session_expires_at: iso(Date.now() + SESSION_MS)
    }).eq("id", 1).eq("pair_hash", await hash(code)).gt("pair_expires_at", iso()).select(fields).maybeSingle());
    if (!row) return answer({ error: "Code de jumelage invalide ou expiré" }, 401);
    return answer({ token, ...publicSettings(row) });
  }

  if (!["tablet-state", "tablet-govee", "tablet-history"].includes(action) || req.method !== "GET") return bad();
  const token = req.headers.get("x-admin-session") || "";
  if (!/^[a-f0-9]{64}$/.test(token)) return answer({ error: "Tablette non associée" }, 401);
  const settings = read(await c.from(TABLE).select(fields).eq("id", 1).eq("session_hash", await hash(token)).gt("session_expires_at", iso()).maybeSingle());
  if (!settings) return answer({ error: "Jumelage expiré ou révoqué" }, 401);

  if (action === "tablet-history") {
    const params = new URL(req.url).searchParams;
    const period = params.get("period") || "";
    const offsetText = params.get("offset") || "0";
    const limits: Record<string, number> = { day: 365, week: 52, month: 12 };
    if (!["day", "week", "month"].includes(period) ||
        !/^(0|[1-9][0-9]{0,2})$/.test(offsetText) ||
        Number(offsetText) > limits[period]) {
      return answer({ error: "Période historique invalide" }, 400);
    }
    const result = await c.rpc("kitchen_tablet_history", { p_period: period, p_offset: Number(offsetText) });
    return answer(read(result));
  }

  if (action === "tablet-govee") {
    const result = await goveeLive(c);
    // Never return the Govee key or historical/manual values to the tablet.
    return answer({ now: result.now, rooms: result.rooms.map((r: any) => ({
      id: r.id, label: r.label, min_c: r.min_c, max_c: r.max_c,
      sensor: r.sensor ? {
        status: r.sensor.status, temperature_c: r.sensor.temperature_c,
        checked_at: r.sensor.checked_at, fresh: r.sensor.fresh
      } : null
    })) });
  }

  // Read the one existing MEATER server collector; do not make a second Cloud call.
  const [config, probes, events] = await Promise.all([
    c.from("kitchen_meater_settings").select("vault_secret_id,last_ok_at,last_error").eq("id", 1).single(),
    c.from("kitchen_meater_probes").select("slot,label,present,internal_c,ambient_c,measured_at").not("slot", "is", null).order("slot"),
    c.from("kitchen_meater_paths").select("id,slot,finished_at,reached_c").eq("status", "target").gte("reached_c", TARGET_C).gte("finished_at", iso(Date.now() - 120_000)).order("finished_at", { ascending: true }).limit(50)
  ]);
  const cfg = read(config);
  const list = read(probes);
  const reached = read(events);
  return answer({
    now: iso(), alarm_enabled: settings.alarm_enabled === true, target_c: TARGET_C,
    configured: !!cfg.vault_secret_id, last_ok_at: cfg.last_ok_at, cloud_error: !!cfg.last_error,
    probes: list, events: reached
  });
}
