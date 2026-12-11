// Award voting logic, shared by the Netlify function (netlify/functions/votes.mts)
// and the local test server. Storage comes in through `kv`, so this file never
// touches the sign-up list directly: `readSignups` is a read-only callback.
//
// Keys in the "potluck-votes" store:
//   state                -> { status, round, updatedAt }
//   vote/<round>/<voter> -> { picks: { apps, mains, desserts }, at }   one per phone
//   cat/<dishId>         -> "apps" | "mains" | "desserts" | "none"     host override
//   extra/<dishId>       -> { id, dish, by, category, createdAt }      dish added by the host
//
// "Clear all votes" starts a new round. Old votes stay in the store but are never counted again.

export const AWARDS = [
  { key: "apps", title: "Best Appetizer" },
  { key: "mains", title: "Best Entree" },
  { key: "desserts", title: "Best Dessert" },
]
const AWARD_KEYS = AWARDS.map((a) => a.key)
export const STATUSES = ["waiting", "open", "closed", "results"]

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
const firstName = (name) => clean(name, 80).split(" ")[0] || ""
const VOTER_RE = /^[a-z0-9-]{12,64}$/
const DISH_RE = /^(rsvp|extra)-[a-z0-9-]{1,80}$/

export function createVoting(kv, readSignups) {
  async function state() {
    const s = (await kv.get("state")) || {}
    return { status: STATUSES.includes(s.status) ? s.status : "waiting", round: s.round || "r1", updatedAt: s.updatedAt || 0 }
  }

  // Every dish that could be on the ballot, with its award (or "none").
  async function allDishes() {
    const [signups, extraKeys, catKeys] = await Promise.all([readSignups(), kv.list("extra/"), kv.list("cat/")])
    const [extras, cats] = await Promise.all([
      Promise.all(extraKeys.map((k) => kv.get(k))),
      Promise.all(catKeys.map(async (k) => [k.slice(4), await kv.get(k)])),
    ])
    const override = Object.fromEntries(cats)
    const dishes = []
    for (const r of signups) {
      if (!r || r.sample === true || !r.id || !clean(r.dish, 120)) continue
      const base = AWARD_KEYS.includes(r.category) ? r.category : "none"
      dishes.push({ id: r.id, dish: clean(r.dish, 120), by: firstName(r.name), signupCategory: r.category || "", award: override[r.id] || base, extra: false })
    }
    for (const e of extras) {
      if (!e || !e.id) continue
      dishes.push({ id: e.id, dish: e.dish, by: e.by || "", signupCategory: "", award: override[e.id] || e.category || "none", extra: true })
    }
    dishes.sort((a, b) => a.dish.localeCompare(b.dish, "en", { sensitivity: "base" }))
    return dishes
  }

  function ballotFrom(dishes) {
    const ballot = {}
    for (const k of AWARD_KEYS) ballot[k] = dishes.filter((d) => d.award === k).map(({ id, dish, by }) => ({ id, dish, by }))
    return ballot
  }

  async function votes(round) {
    const keys = await kv.list(`vote/${round}/`)
    return (await Promise.all(keys.map((k) => kv.get(k)))).filter(Boolean)
  }

  function tally(dishes, rows) {
    const byId = Object.fromEntries(dishes.map((d) => [d.id, d]))
    const out = {}
    for (const k of AWARD_KEYS) {
      const counts = {}
      let total = 0
      for (const v of rows) {
        const id = v.picks?.[k]
        if (id && byId[id] && byId[id].award === k) { counts[id] = (counts[id] || 0) + 1; total++ }
      }
      const rowsOut = dishes.filter((d) => d.award === k)
        .map((d) => ({ id: d.id, dish: d.dish, by: d.by, votes: counts[d.id] || 0 }))
        .sort((a, b) => b.votes - a.votes || a.dish.localeCompare(b.dish))
      const top = rowsOut.length && rowsOut[0].votes > 0 ? rowsOut[0].votes : 0
      const winners = top ? rowsOut.filter((r) => r.votes === top) : []
      out[k] = { total, rows: rowsOut, winners, tie: winners.length > 1 }
    }
    return out
  }

  const winnersOnly = (t) => Object.fromEntries(AWARD_KEYS.map((k) => [k, t[k].winners.map(({ dish, by, votes }) => ({ dish, by, votes }))]))

  return {
    // Guest phone: status, ballot, and this phone's own votes.
    async guestView(voter) {
      const st = await state()
      const dishes = await allDishes()
      const mine = VOTER_RE.test(voter || "") ? await kv.get(`vote/${st.round}/${voter}`) : null
      const out = { status: st.status, round: st.round, awards: AWARDS, ballot: ballotFrom(dishes), mine: mine ? mine.picks : null }
      if (st.status === "results") out.winners = winnersOnly(tally(dishes, await votes(st.round)))
      return out
    },

    async vote(voter, picks) {
      if (!VOTER_RE.test(voter || "")) return { error: "Please reload the page and try again." }
      const st = await state()
      if (st.status !== "open") return { error: st.status === "waiting" ? "Voting hasn't opened yet." : "Voting is closed.", status: st.status }
      const ballot = ballotFrom(await allDishes())
      const chosen = {}
      let any = false
      for (const k of AWARD_KEYS) {
        const id = picks?.[k]
        if (!id) { chosen[k] = null; continue }
        if (!ballot[k].some((d) => d.id === id)) return { error: "That dish isn't on the ballot anymore. Please pick again.", refresh: true }
        chosen[k] = id; any = true
      }
      if (!any) return { error: "Pick at least one dish." }
      await kv.set(`vote/${st.round}/${voter}`, { picks: chosen, at: Date.now() })
      return { ok: true, mine: chosen, status: st.status }
    },

    // Host screen: everything, including live tallies.
    async hostView() {
      const st = await state()
      const dishes = await allDishes()
      const rows = await votes(st.round)
      return { ...st, awards: AWARDS, voters: rows.length, dishes, results: tally(dishes, rows) }
    },

    async host(body) {
      const st = await state()
      switch (body?.action) {
        case "status": {
          if (!STATUSES.includes(body.status)) return { error: "Unknown status." }
          await kv.set("state", { ...st, status: body.status, updatedAt: Date.now() })
          return { ok: true }
        }
        case "reset": {
          const n = (parseInt(String(st.round).slice(1), 10) || 1) + 1
          await kv.set("state", { status: "waiting", round: "r" + n, updatedAt: Date.now() })
          return { ok: true }
        }
        case "category": {
          const id = clean(body.id, 120)
          if (!DISH_RE.test(id)) return { error: "Unknown dish." }
          const award = [...AWARD_KEYS, "none"].includes(body.award) ? body.award : null
          if (!award) return { error: "Unknown award." }
          await kv.set(`cat/${id}`, award)
          return { ok: true }
        }
        case "add": {
          const dish = clean(body.dish, 120)
          const award = AWARD_KEYS.includes(body.award) ? body.award : null
          if (!dish) return { error: "Type the dish name." }
          if (!award) return { error: "Pick which award it's in." }
          const id = "extra-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)
          await kv.set(`extra/${id}`, { id, dish, by: firstName(body.by), category: award, createdAt: Date.now() })
          return { ok: true, id }
        }
        case "remove": {
          const id = clean(body.id, 120)
          if (!/^extra-[a-z0-9-]+$/.test(id)) return { error: "Only dishes added here can be removed." }
          await kv.del(`extra/${id}`)
          return { ok: true }
        }
        default:
          return { error: "Unknown action." }
      }
    },
  }
}
