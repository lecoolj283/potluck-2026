// Award voting logic, shared by the Netlify function (netlify/functions/votes.mts)
// and the local test server. Storage comes in through `kv`, so this file never
// touches the sign-up list directly: `readSignups` is a read-only callback.
//
// The night runs in three phases, moved along by the host:
//   checkin -> everyone scans the QR and enters their name and dish
//   voting  -> everyone picks one dish per award
//   reveal  -> the host steps through the results (step 0..LAST_STEP)
//
// Keys in the "potluck-votes" store:
//   state                -> { phase, step, round, missing, updatedAt }
//   in/<round>/<phone>   -> { eid, name, dish, award, rsvpId, host, at }   one check-in per phone
//   vote/<round>/<phone> -> { picks: { apps, mains, desserts }, at }       one ballot per phone
//
// "Reset everything" starts a new round. Old rounds stay in the store but are never read again.

export const AWARDS = [
  { key: "apps", title: "Best Appetizer", short: "Appetizer" },
  { key: "mains", title: "Best Entree", short: "Entree" },
  { key: "desserts", title: "Best Dessert", short: "Dessert" },
]
const AWARD_KEYS = AWARDS.map((a) => a.key)
const ENTRY_AWARDS = [...AWARD_KEYS, "other", "none"] // other = side/salad/etc (not in voting), none = no dish
export const PHASES = ["checkin", "voting", "reveal"]

// Reveal steps. The fake winner at step 2 is the host's joke.
// 0 results are in · 1 appetizer intro · 2 joke · 3 appetizer winner · 4 entree intro · 5 entree winner
// 6 dessert intro · 7 dessert winner · 8 thank you
export const LAST_STEP = 8
const WINNER_STEP = { apps: 3, mains: 5, desserts: 7 }
const JOKE_WINNER = "Leland Jenkins"

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
const firstName = (name) => clean(name, 80).split(" ")[0] || ""
const VOTER_RE = /^[a-z0-9-]{12,64}$/
const EID_RE = /^e-[a-z0-9]{6,20}$/
const rand = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0")
const signupAward = (cat) => (AWARD_KEYS.includes(cat) ? cat : "other")

export function createVoting(kv, readSignups) {
  // Short-lived cache so 40 phones polling don't each re-read every blob.
  const cache = new Map()
  async function cached(key, ttl, fn) {
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < ttl) return hit.value
    const value = await fn()
    cache.set(key, { at: Date.now(), value })
    return value
  }
  const bust = () => cache.clear()

  async function state() {
    const s = (await kv.get("state")) || {}
    const phase = PHASES.includes(s.phase) ? s.phase : "checkin"
    const step = phase === "reveal" ? Math.max(0, Math.min(LAST_STEP, parseInt(s.step, 10) || 0)) : 0
    return { phase, step, round: s.round || "r1", missing: phase === "voting" && s.missing === true }
  }

  const loadAll = (prefix) => cached(prefix, 1500, async () => {
    const keys = await kv.list(prefix)
    const rows = await Promise.all(keys.map(async (k) => [k.slice(prefix.length), await kv.get(k)]))
    return rows.filter(([, v]) => v)
  })
  const entriesOf = async (round) => (await loadAll(`in/${round}/`)).map(([phone, e]) => ({ ...e, phone }))
    .sort((a, b) => (a.at || 0) - (b.at || 0))
  const votesOf = async (round) => (await loadAll(`vote/${round}/`)).map(([phone, v]) => ({ ...v, phone }))
  const signups = () => cached("signups", 20000, async () =>
    (await readSignups()).filter((r) => r && r.sample !== true && r.id)
      .map((r) => ({ id: r.id, name: firstName(r.name), dish: clean(r.dish, 120), award: signupAward(r.category) })))

  const pub = ({ eid, name, dish, award }) => ({ eid, name, dish, award })
  const ballotFrom = (entries) => Object.fromEntries(AWARD_KEYS.map((k) => [k,
    entries.filter((e) => e.award === k && e.dish).map(({ eid, name, dish }) => ({ eid, name, dish }))
      .sort((a, b) => a.dish.localeCompare(b.dish, "en", { sensitivity: "base" }))]))

  function tally(entries, votes) {
    const byId = Object.fromEntries(entries.map((e) => [e.eid, e]))
    const out = {}
    for (const k of AWARD_KEYS) {
      const counts = {}
      let total = 0
      for (const v of votes) {
        const id = v.picks?.[k]
        if (id && byId[id] && byId[id].award === k) { counts[id] = (counts[id] || 0) + 1; total++ }
      }
      const rows = entries.filter((e) => e.award === k && e.dish)
        .map((e) => ({ eid: e.eid, name: e.name, dish: e.dish, votes: counts[e.eid] || 0 }))
        .sort((a, b) => b.votes - a.votes || a.dish.localeCompare(b.dish))
      const top = rows.length && rows[0].votes > 0 ? rows[0].votes : 0
      const winners = top ? rows.filter((r) => r.votes === top) : []
      out[k] = { total, rows, winners, tie: winners.length > 1 }
    }
    return out
  }

  // Only what has been revealed so far, so a phone can never peek ahead.
  function revealData(step, entries, votes) {
    const t = tally(entries, votes)
    const winners = {}
    for (const k of AWARD_KEYS) if (step >= WINNER_STEP[k]) winners[k] = t[k].winners.map(({ name, dish }) => ({ name, dish }))
    return { step, last: LAST_STEP, joke: step >= 2 ? JOKE_WINNER : null, winners, ballots: votes.length }
  }

  const unclaimed = async (entries) => {
    const taken = new Set(entries.map((e) => e.rsvpId).filter(Boolean))
    return (await signups()).filter((s) => !taken.has(s.id))
  }

  return {
    async guestView(voter) {
      const st = await state()
      const ok = VOTER_RE.test(voter || "")
      const [entries, me, mine] = await Promise.all([
        entriesOf(st.round),
        ok ? kv.get(`in/${st.round}/${voter}`) : null,
        ok && st.phase === "voting" ? kv.get(`vote/${st.round}/${voter}`) : null,
      ])
      const list = entries.filter((e) => e.eid !== me?.eid).map(pub)
      if (me) list.push(pub(me))
      const out = { ...st, awards: AWARDS, me: me ? pub(me) : null, entries: list }
      if (!me && st.phase !== "reveal") out.signups = await unclaimed(entries)
      if (st.phase === "voting") { out.ballot = ballotFrom(list); out.mine = mine ? mine.picks : null }
      if (st.phase === "reveal") out.reveal = revealData(st.step, entries, await votesOf(st.round))
      return out
    },

    async checkin(voter, body) {
      if (!VOTER_RE.test(voter || "")) return { error: "Please reload the page and try again." }
      const st = await state()
      if (st.phase === "reveal") return { error: "Voting has finished.", refresh: true }
      const name = clean(body?.name, 40)
      const award = ENTRY_AWARDS.includes(body?.award) ? body.award : null
      const dish = award === "none" ? "" : clean(body?.dish, 80)
      if (!name) return { error: "Please enter your name." }
      if (!award) return { error: "Please pick a category." }
      if (award !== "none" && !dish) return { error: "Please type the dish you brought." }
      const key = `in/${st.round}/${voter}`
      const prev = await kv.get(key)
      const rsvpId = /^rsvp-[a-z0-9-]{1,80}$/.test(body?.rsvpId || "") ? body.rsvpId : ""
      const entry = { eid: prev?.eid || "e-" + rand(), name, dish, award, rsvpId, host: false, at: prev?.at || Date.now() }
      await kv.set(key, entry)
      bust()
      return { ok: true, me: pub(entry) }
    },

    async vote(voter, picks) {
      if (!VOTER_RE.test(voter || "")) return { error: "Please reload the page and try again." }
      const st = await state()
      if (st.phase !== "voting") return { error: st.phase === "checkin" ? "Voting hasn't started yet." : "Voting is closed.", refresh: true }
      if (!(await kv.get(`in/${st.round}/${voter}`))) return { error: "Please enter your name first.", refresh: true }
      bust()
      const ballot = ballotFrom(await entriesOf(st.round))
      const chosen = {}
      let any = false
      for (const k of AWARD_KEYS) {
        const id = picks?.[k]
        if (!id) { chosen[k] = null; continue }
        if (!ballot[k].some((d) => d.eid === id)) return { error: "That dish isn't on the ballot anymore. Please pick again.", refresh: true }
        chosen[k] = id; any = true
      }
      if (!any) return { error: "Pick at least one dish." }
      await kv.set(`vote/${st.round}/${voter}`, { picks: chosen, at: Date.now() })
      bust()
      return { ok: true, mine: chosen }
    },

    async hostView() {
      bust()
      const st = await state()
      const [entries, votes] = await Promise.all([entriesOf(st.round), votesOf(st.round)])
      const voted = new Set(votes.map((v) => v.phone))
      const people = entries.filter((e) => !e.host)
      return {
        ...st, last: LAST_STEP, awards: AWARDS,
        entries: entries.map((e) => ({ ...pub(e), host: !!e.host, voted: voted.has(e.phone) })),
        notHere: await unclaimed(entries),
        checkedIn: people.length,
        votedCount: people.filter((e) => voted.has(e.phone)).length,
        notVoted: people.filter((e) => !voted.has(e.phone)).map((e) => e.name),
        results: tally(entries, votes),
        reveal: revealData(LAST_STEP, entries, votes),
      }
    },

    async host(body) {
      const st = await state()
      bust()
      const findEntry = async (eid) => EID_RE.test(eid || "") ? (await entriesOf(st.round)).find((e) => e.eid === eid) : null
      const done = () => { bust(); return { ok: true } }
      switch (body?.action) {
        case "goto": {
          if (!PHASES.includes(body.phase)) return { error: "Unknown step." }
          const step = body.phase === "reveal" ? Math.max(0, Math.min(LAST_STEP, parseInt(body.step, 10) || 0)) : 0
          await kv.set("state", { phase: body.phase, step, round: st.round, updatedAt: Date.now() })
          return done()
        }
        case "missing": { // show (or hide) the names of people who haven't voted on the big screen
          if (st.phase !== "voting") return done()
          await kv.set("state", { phase: st.phase, step: 0, round: st.round, missing: body.on === true, updatedAt: Date.now() })
          return done()
        }
        case "reset": {
          const n = (parseInt(String(st.round).slice(1), 10) || 1) + 1
          await kv.set("state", { phase: "checkin", step: 0, round: "r" + n, updatedAt: Date.now() })
          return done()
        }
        case "add": { // the host checks someone in by hand (no phone)
          const name = clean(body.name, 40)
          const award = ENTRY_AWARDS.includes(body.award) && body.award !== "none" ? body.award : null
          const dish = clean(body.dish, 80)
          if (!dish) return { error: "Type the dish name." }
          if (!award) return { error: "Pick a category." }
          const id = "host-" + Date.now().toString(36) + "-" + rand()
          await kv.set(`in/${st.round}/${id}`, { eid: "e-" + rand(), name, dish, award, rsvpId: "", host: true, at: Date.now() })
          return done()
        }
        case "checkinSignup": {
          const s = (await signups()).find((x) => x.id === body.rsvpId)
          if (!s) return { error: "That sign-up wasn't found." }
          if ((await entriesOf(st.round)).some((e) => e.rsvpId === s.id)) return done()
          const id = "host-" + Date.now().toString(36) + "-" + rand()
          await kv.set(`in/${st.round}/${id}`, { eid: "e-" + rand(), name: s.name, dish: s.dish, award: s.award, rsvpId: s.id, host: true, at: Date.now() })
          return done()
        }
        case "category": {
          const e = await findEntry(body.eid)
          if (!e) return { error: "That entry wasn't found." }
          if (!ENTRY_AWARDS.includes(body.award) || (body.award !== "none" && !e.dish)) return { error: "That category doesn't fit this entry." }
          const { phone, ...rest } = e
          await kv.set(`in/${st.round}/${phone}`, { ...rest, award: body.award })
          return done()
        }
        case "remove": {
          const e = await findEntry(body.eid)
          if (!e) return done()
          await kv.del(`in/${st.round}/${e.phone}`)
          await kv.del(`vote/${st.round}/${e.phone}`)
          return done()
        }
        default:
          return { error: "Unknown action." }
      }
    },
  }
}
