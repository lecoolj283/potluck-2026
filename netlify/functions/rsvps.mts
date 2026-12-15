import { getStore } from "@netlify/blobs"
import type { Config, Context } from "@netlify/functions"

// Sign-ups for the 2026 Potluck.
// One blob per RSVP ("rsvp/<id>") plus an email index ("email/<sha256>") so concurrent
// sign-ups never overwrite each other and duplicate emails are rejected atomically.
// Guests see first names + dishes only; emails come back only with the host passcode.

const CATEGORIES = ["mains", "sides", "apps", "salads", "breads", "desserts"]
const TAGS = ["Vegetarian", "Vegan", "Gluten-Free", "Dairy-Free", "Contains Nuts"]

// Placeholder sign-ups so the board isn't empty at launch (Jordan, Maya and Chris & Sam were retired Dec 3).
// Marked sample: true and using reserved example.com emails (never a real person).
// They are seeded once; "Remove sample entries" in the Host Tracker deletes only these,
// and they never come back. Real sign-ups can never carry the sample flag.
// All samples are "Just for Fun" (stored id 'breads') so they never count toward
// the Best Appetizer, Best Entree or Best Dessert awards or the table's dish needs.
const SAMPLES = [
  { n: 4, name: "Elena Morales", unit: "422", email: "elena.m@example.com", partySize: 1, category: "breads", dish: "Hot Cocoa Bar Kit", tags: ["Vegetarian"] },
  { n: 5, name: "Devon Brooks", unit: "205", email: "devon.brooks@example.com", partySize: 2, category: "breads", dish: "Clementines & Mixed Nuts", tags: ["Vegan", "Gluten-Free", "Contains Nuts"] },
]

async function ensureSamplesSeeded() {
  const s = store()
  const { modified } = await s.set("meta/samples-seeded", new Date().toISOString(), { onlyIfNew: true })
  if (!modified) { await migrateSamplesToJustForFun(); return retireSamples() }
  const base = Date.UTC(2026, 10, 20)
  await Promise.all(SAMPLES.map(({ n, ...r }) =>
    s.setJSON(`rsvp/rsvp-sample-${n}`, { id: `rsvp-sample-${n}`, ...r, sample: true, createdAt: base + n * 3600000 })))
  await s.set("meta/samples-just-for-fun", new Date().toISOString())
}

// One-time update for samples seeded before they moved to "Just for Fun".
// Touches only the five rsvp-sample-N blobs that still exist and carry sample: true.
// Samples already removed in the Host Tracker are not brought back; real guests are never read or written.
async function migrateSamplesToJustForFun() {
  const s = store()
  if (await s.get("meta/samples-just-for-fun")) return
  await Promise.all(SAMPLES.map(async ({ n, category, dish, tags }) => {
    const key = `rsvp/rsvp-sample-${n}`
    const cur: any = await s.get(key, { type: "json" })
    if (!cur || cur.sample !== true || cur.id !== `rsvp-sample-${n}`) return
    await s.setJSON(key, { ...cur, category, dish, tags })
  }))
  await s.set("meta/samples-just-for-fun", new Date().toISOString())
}

// One-time removal of samples 1-3 (Jordan Taylor, Maya Patel, Chris & Sam), per Leland (Dec 3).
// Deletes only those three blobs, and only if they still carry sample: true. Real guests are never read or written.
async function retireSamples() {
  const s = store()
  if (await s.get("meta/samples-1-3-retired")) return
  await Promise.all([1, 2, 3].map(async (n) => {
    const key = `rsvp/rsvp-sample-${n}`
    const cur: any = await s.get(key, { type: "json" })
    if (cur && cur.sample === true && cur.id === `rsvp-sample-${n}`) await s.delete(key)
  }))
  await s.set("meta/samples-1-3-retired", new Date().toISOString())
}

const store = () => getStore({ name: "potluck-rsvps", consistency: "strong" })

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

function isHost(req: Request) {
  const key = Netlify.env.get("HOST_KEY")
  const given = req.headers.get("x-host-key") || ""
  return !!key && given.length > 0 && given === key
}

function clean(v: unknown, max: number) {
  return String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max)
}

function publicView(r: any) {
  return {
    id: r.id,
    name: String(r.name || "").split(/\s+/)[0],
    partySize: r.partySize,
    category: r.category,
    dish: r.dish,
    tags: r.tags || [],
    createdAt: r.createdAt,
  }
}

async function allRsvps() {
  const s = store()
  const { blobs } = await s.list({ prefix: "rsvp/" })
  const rows = await Promise.all(blobs.map((b) => s.get(b.key, { type: "json" })))
  return rows.filter(Boolean).sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0))
}

// Email the host about each new sign-up (optional).
// Needs two Netlify environment variables, never stored in this public repo:
//   RESEND_API_KEY  - an API key from resend.com
//   NOTIFY_EMAIL    - where to send it (the email the Resend account was created with)
// If either is missing, or the email service is down, the sign-up still succeeds.
const CATEGORY_LABELS: Record<string, string> = {
  mains: "Main Dishes", sides: "Side Dishes", apps: "Appetizers & Dips",
  salads: "Salads & Fresh Veggies", breads: "Just for Fun", desserts: "Desserts",
}
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string))

async function notifyHost(entry: any, siteUrl: string) {
  const apiKey = Netlify.env.get("RESEND_API_KEY")
  const to = Netlify.env.get("NOTIFY_EMAIL")
  if (!apiKey || !to) return
  try {
    const rows = (await allRsvps()).filter((r: any) => !r.sample)
    const guests = rows.reduce((n: number, r: any) => n + (Number(r.partySize) || 1), 0)
    const home = entry.residency === "guest"
      ? "Guest" + (entry.invitedBy ? ` (invited by ${entry.invitedBy})` : "")
      : entry.unit ? `Apt ${entry.unit}` : entry.residency === "resident" ? "Resident (no apt given)" : "Apt not given"
    const lines: [string, string][] = [
      ["Name", entry.name],
      ["Lives here?", home],
      ["Email", entry.email],
      ["People", String(entry.partySize)],
      ["Bringing", `${entry.dish} (${CATEGORY_LABELS[entry.category] || entry.category})`],
    ]
    if (entry.tags?.length) lines.push(["Dietary notes", entry.tags.join(", ")])
    const html = `<div style="font-family:Georgia,serif;color:#2e281f;max-width:520px">
<h2 style="color:#26401f;margin:0 0 4px">${esc(entry.name)} signed up!</h2>
<p style="margin:0 0 16px;color:#a83c24">2026 Potluck, Saturday Dec 12 at 5:00 PM</p>
<table style="border-collapse:collapse;font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px">
${lines.map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#6b5d4b;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`).join("\n")}
</table>
<p style="margin:18px 0 0;font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px">So far: <b>${guests} ${guests === 1 ? "person" : "people"}</b> from <b>${rows.length} ${rows.length === 1 ? "sign-up" : "sign-ups"}</b>.</p>
<p style="margin:8px 0 0;font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px"><a href="${esc(siteUrl)}" style="color:#a83c24">Open the Host Tracker</a></p>
</div>`
    const text = `${entry.name} signed up for the 2026 Potluck.\n\n` +
      lines.map(([k, v]) => `${k}: ${v}`).join("\n") +
      `\n\nSo far: ${guests} people from ${rows.length} sign-ups.\n${siteUrl}`
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        from: Netlify.env.get("NOTIFY_FROM") || "Potluck Sign-ups <onboarding@resend.dev>",
        to: [to],
        subject: `New potluck sign-up: ${entry.name} is bringing ${entry.dish} (${guests} ${guests === 1 ? "person" : "people"} coming)`,
        html,
        text,
      }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) console.error("sign-up email failed", res.status, await res.text().catch(() => ""))
  } catch (err) {
    console.error("sign-up email error", err)
  }
}

// One-time privacy clean-up after the party (Leland, Dec 14 2026).
// The site stays up as a portfolio piece, so the private details guests typed are erased for good:
// emails, last names, apartment numbers and "Who invited you?" answers, plus the email index blobs.
// Every sign-up itself (first name, dish, category, party size, dietary tags) stays, so the board looks the same.
// Before anything is erased, a full copy of the list is emailed to the host's own inbox (NOTIFY_EMAIL)
// as the backup; if that email fails, nothing is erased and the next visit tries again.
// Runs only on the live site, never on deploy previews (they share this store).
const LIVE_HOST = "potluck-2026.netlify.app"

async function erasePrivateInfo(req: Request) {
  if (new URL(req.url).hostname !== LIVE_HOST) return
  const s = store()
  if (await s.get("meta/private-erased")) return
  const claim = await s.set("meta/private-erase-started", new Date().toISOString(), { onlyIfNew: true })
  if (!claim.modified) return
  try {
    const rows: any[] = await allRsvps()
    if (!(await emailBackup(rows))) { await s.delete("meta/private-erase-started"); return }
    await Promise.all(rows.map((r) => s.setJSON("rsvp/" + r.id, {
      ...r, name: publicView(r).name, email: "", unit: "", invitedBy: "",
    })))
    const { blobs } = await s.list({ prefix: "email/" })
    await Promise.all(blobs.map((b) => s.delete(b.key)))
    await s.set("meta/private-erased", new Date().toISOString())
  } catch (err) {
    console.error("privacy clean-up error", err)
    await s.delete("meta/private-erase-started")
  }
}

async function emailBackup(rows: any[]) {
  const apiKey = Netlify.env.get("RESEND_API_KEY")
  const to = Netlify.env.get("NOTIFY_EMAIL")
  if (!apiKey || !to) return false
  const real = rows.filter((r) => !r.sample).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
  const home = (r: any) => r.residency === "guest" ? "Guest" : r.unit ? `Apt ${r.unit}` : "Resident"
  const cols: [string, (r: any) => string][] = [
    ["Name", (r) => r.name], ["Email", (r) => r.email], ["Lives here?", home],
    ["Invited by", (r) => r.invitedBy || ""], ["People", (r) => String(r.partySize)],
    ["Dish", (r) => `${r.dish} (${CATEGORY_LABELS[r.category] || r.category})`],
    ["Signed up", (r) => new Date(r.createdAt).toLocaleString("en-US", { timeZone: "America/New_York" })],
  ]
  const html = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#2e281f">
<h2 style="font-family:Georgia,serif;color:#26401f">2026 Potluck guest list backup (${real.length} sign-ups)</h2>
<p>Saved before the site erased guests' emails, last names and apartment numbers.</p>
<table style="border-collapse:collapse;font-size:14px">
<tr>${cols.map(([k]) => `<th style="text-align:left;padding:6px 10px;border-bottom:2px solid #26401f">${esc(k)}</th>`).join("")}</tr>
${real.map((r) => `<tr>${cols.map(([, f]) => `<td style="padding:6px 10px;border-bottom:1px solid #e2cfb2">${esc(f(r))}</td>`).join("")}</tr>`).join("\n")}
</table>
<pre style="font-size:11px;white-space:pre-wrap;color:#6b5d4b;margin-top:24px">BACKUP-JSON-START
${esc(JSON.stringify(real))}
BACKUP-JSON-END</pre></div>`
  const text = "2026 Potluck guest list backup\n\n" + real.map((r) => cols.map(([k, f]) => `${k}: ${f(r)}`).join("\n")).join("\n\n") +
    "\n\nBACKUP-JSON-START\n" + JSON.stringify(real) + "\nBACKUP-JSON-END"
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        from: Netlify.env.get("NOTIFY_FROM") || "Potluck Sign-ups <onboarding@resend.dev>",
        to: [to],
        subject: "Potluck guest list backup (before private info was erased)",
        html, text,
      }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) console.error("backup email failed", res.status, await res.text().catch(() => ""))
    return res.ok
  } catch (err) {
    console.error("backup email error", err)
    return false
  }
}

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } })

export default async (req: Request, context: Context) => {
  try {
    await ensureSamplesSeeded()
    await erasePrivateInfo(req)

    if (req.method === "GET") {
      const rows = await allRsvps()
      const host = new URL(req.url).searchParams.get("host") === "1"
      if (host) {
        if (!isHost(req)) return json({ error: "Wrong host passcode." }, 401)
        return json({ rsvps: rows })
      }
      return json({ rsvps: rows.map(publicView) })
    }

    if (req.method === "POST") {
      let body: any
      try { body = await req.json() } catch { return json({ error: "Invalid request." }, 400) }
      const name = clean(body.name, 80)
      const dish = clean(body.dish, 120)
      const residency = body.residency === "guest" ? "guest" : body.residency === "resident" ? "resident" : ""
      const unit = residency === "guest" ? "" : clean(body.unit, 20)
      const invitedBy = residency === "guest" ? clean(body.invitedBy, 80) : ""
      const email = clean(body.email, 160).toLowerCase()
      const category = CATEGORIES.includes(body.category) ? body.category : "mains"
      const tags = Array.isArray(body.tags) ? body.tags.filter((t: string) => TAGS.includes(t)) : []
      const partySize = Math.max(1, Math.min(10, parseInt(body.partySize, 10) || 1))
      if (!name || !dish) return json({ error: "Please enter both your name and the dish you plan to bring." }, 400)
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Please enter a valid email address." }, 400)

      const s = store()
      const id = "rsvp-" + Date.now().toString(36) + "-" + crypto.randomUUID().slice(0, 8)
      const emailKey = "email/" + (await sha256(email))
      const claim = await s.set(emailKey, id, { onlyIfNew: true })
      if (!claim.modified) {
        const existingId = await s.get(emailKey)
        const existing: any = existingId ? await s.get("rsvp/" + existingId, { type: "json" }) : null
        return json({ error: "duplicate", existing: existing ? { dish: existing.dish, category: existing.category, name: publicView(existing).name } : null }, 409)
      }
      const entry = { id, name, unit, residency, invitedBy, email, partySize, category, dish, tags, createdAt: Date.now() }
      await s.setJSON("rsvp/" + id, entry)
      await notifyHost(entry, new URL(req.url).origin)
      return json({ rsvp: publicView(entry) }, 201)
    }

    if (req.method === "DELETE") {
      if (!isHost(req)) return json({ error: "Wrong host passcode." }, 401)
      if (new URL(req.url).searchParams.get("samples") === "1") {
        const s = store()
        const samples = (await allRsvps()).filter((r: any) => r.sample === true)
        await Promise.all(samples.map((r: any) => s.delete("rsvp/" + r.id)))
        return json({ ok: true, removed: samples.length })
      }
      const id = clean(new URL(req.url).searchParams.get("id"), 80)
      if (!/^rsvp-[a-z0-9-]+$/.test(id)) return json({ error: "Invalid id." }, 400)
      const s = store()
      const entry: any = await s.get("rsvp/" + id, { type: "json" })
      if (entry) {
        await s.delete("rsvp/" + id)
        if (entry.email) await s.delete("email/" + (await sha256(entry.email)))
      }
      return json({ ok: true })
    }

    return json({ error: "Method not allowed." }, 405)
  } catch (err) {
    console.error("rsvps function error", err)
    return json({ error: "The sign-up list is temporarily unavailable. Please try again." }, 500)
  }
}

export const config: Config = { path: "/api/rsvps", method: ["GET", "POST", "DELETE"] }
