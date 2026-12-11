// Potluck trivia game logic, shared by the Netlify function (netlify/functions/trivia.mts)
// and the in-browser preview. Storage is a tiny key/value interface:
//   get(key) -> object|null, set(key, obj), setNew(key, obj) -> true if written (false if it existed),
//   list(prefix) -> [keys]
// Everything lives under a round number, so "Reset game" just starts a new round and never deletes.
// This game has its own store and never touches the potluck sign-up list.
//
// Built to be safe when things go wrong on the night:
// - A reveal closes the question first, waits a beat for answers still in the air, then counts.
// - A question's result is written once (first writer wins) and scores are always rebuilt from the
//   stored results, so a double tap, two host screens or a retried reveal can never double-count.

const ID_RE = /^[a-z0-9-]{6,40}$/
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function createGame(kv, QUESTIONS, opts = {}) {
  const now = opts.now || (() => Date.now())
  const settleMs = opts.settleMs ?? 400
  const fresh = (round = 1) => ({ phase: "lobby", q: 0, openedAt: 0, round })
  const getState = async () => (await kv.get("state")) || fresh()
  const P = (st) => `r${st.round}/`
  const nameCache = new Map()

  function publicQuestion(i) {
    const q = QUESTIONS[i]
    if (!q) return null
    return { n: i + 1, total: QUESTIONS.length, text: q.text, choices: q.choices, type: q.type || "choice",
      prompt: q.prompt || "", points: q.points || 1 }
  }

  async function players(st) {
    const keys = await kv.list(P(st) + "p/")
    const out = []
    await Promise.all(keys.map(async (k) => {
      const id = k.slice(k.lastIndexOf("/") + 1)
      const ck = st.round + ":" + id
      let p = nameCache.get(ck)
      if (!p || p.fresh < now() - 15000) {
        p = await kv.get(k)
        if (p) nameCache.set(ck, { ...p, fresh: now() })
      }
      if (p && !p.removed) out.push({ id: p.id, name: p.name, at: p.at })
    }))
    out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
    // Two people with the same name: the later one shows as "Chris 2" so the big screen stays clear.
    const seen = new Map()
    for (const p of out) {
      const k = p.name.toLowerCase(), n = (seen.get(k) || 0) + 1
      seen.set(k, n)
      if (n > 1) p.name = `${p.name} ${n}`
    }
    return out
  }

  // Works out the right answer, the tally per choice and who got it. Written once per question.
  async function tally(st, i) {
    const key = P(st) + "res/" + i
    let res = await kv.get(key)
    if (!res) {
      const q = QUESTIONS[i]
      const live = new Set((await players(st)).map((p) => p.id))
      const keys = await kv.list(P(st) + "a/" + i + "/")
      const answers = (await Promise.all(keys.map(async (k) => ({ ...(await kv.get(k)), id: k.slice(k.lastIndexOf("/") + 1) }))))
        .filter((a) => Number.isInteger(a.choice) && live.has(a.id))
      const counts = q.choices.map(() => 0)
      for (const a of answers) if (a.choice >= 0 && a.choice < counts.length) counts[a.choice]++
      let correct = q.answer
      let haveCount = null
      if (q.type === "poll") {
        haveCount = answers.filter((a) => a.have === true).length
        correct = q.ranges.findIndex(([lo, hi]) => haveCount >= lo && haveCount <= hi)
      }
      const right = answers.filter((a) => a.choice === correct).map((a) => ({ id: a.id, ms: a.ms || 0 }))
      res = { q: i, counts, correct, haveCount, answered: answers.length, right }
      if (!(await kv.setNew(key, res))) res = (await kv.get(key)) || res
    }
    await rebuildScores(st, i)
    return res
  }

  // Scores are always recomputed from the stored results, never added to in place.
  async function rebuildScores(st, upTo) {
    const all = await Promise.all(QUESTIONS.slice(0, upTo + 1).map((_, q) => kv.get(P(st) + "res/" + q)))
    const scores = {}
    all.forEach((r, q) => {
      if (!r) return
      const pts = QUESTIONS[q].points || 1
      for (const x of r.right) {
        const s = scores[x.id] || (scores[x.id] = { pts: 0, ms: 0, right: 0 })
        s.pts += pts; s.ms += x.ms; s.right += 1
      }
    })
    await kv.set(P(st) + "scores", scores)
  }

  async function leaderboard(st) {
    const [scores, ps] = await Promise.all([kv.get(P(st) + "scores"), players(st)])
    const list = ps.map((p) => ({ id: p.id, name: p.name, ...((scores || {})[p.id] || { pts: 0, ms: 0, right: 0 }) }))
    list.sort((a, b) => b.pts - a.pts || a.ms - b.ms)
    return list
  }

  return {
    QUESTIONS,

    async playerView(id) {
      const st = await getState()
      const out = { phase: st.phase, round: st.round, total: QUESTIONS.length, joined: false }
      if (!ID_RE.test(id || "")) return out
      const inQ = st.phase === "question" || st.phase === "reveal"
      const [me, scores, mine, res] = await Promise.all([
        kv.get(P(st) + "p/" + id),
        kv.get(P(st) + "scores"),
        inQ ? kv.get(P(st) + "a/" + st.q + "/" + id) : null,
        st.phase === "reveal" ? kv.get(P(st) + "res/" + st.q) : null,
      ])
      if (!me || me.removed) return out
      out.joined = true
      out.name = me.name
      out.score = scores && scores[id] ? scores[id].pts : 0
      if (inQ) {
        out.q = st.q
        out.question = publicQuestion(st.q)
        out.mine = mine ? { choice: mine.choice, have: mine.have } : null
        if (res) out.reveal = { correct: res.correct, right: res.right.some((r) => r.id === id),
          points: QUESTIONS[st.q].points || 1, haveCount: res.haveCount }
      }
      if (st.phase === "final") {
        const lb = await leaderboard(st)
        out.won = lb.length > 0 && lb[0].id === id && lb[0].pts > 0
      }
      return out
    },

    async hostView() {
      const st = await getState()
      const inQ = st.phase === "question" || st.phase === "reveal"
      const [ps, answered, res] = await Promise.all([
        players(st),
        inQ ? kv.list(P(st) + "a/" + st.q + "/") : [],
        st.phase === "reveal" ? kv.get(P(st) + "res/" + st.q) : null,
      ])
      const out = { phase: st.phase, q: st.q, round: st.round, total: QUESTIONS.length,
        players: ps.map((p) => ({ id: p.id, name: p.name })) }
      if (inQ) {
        out.question = publicQuestion(st.q)
        const live = new Set(ps.map((p) => p.id))
        out.answered = answered.filter((k) => live.has(k.slice(k.lastIndexOf("/") + 1))).length
      }
      if (res) out.reveal = { counts: res.counts, correct: res.correct, haveCount: res.haveCount,
        answered: res.answered, rightCount: res.right.length, note: QUESTIONS[st.q].note || "" }
      if (st.phase === "scores" || st.phase === "final") out.leaderboard = (await leaderboard(st)).slice(0, 10)
      return out
    },

    // Every question with its answer, for the big screen's "run without phones" backup. Host only.
    pack() {
      return { questions: QUESTIONS.map((q, i) => ({ ...publicQuestion(i), answer: q.type === "poll" ? -1 : q.answer, note: q.note || "" })) }
    },

    async join(id, name) {
      const st = await getState()
      name = clean(name, 24)
      if (!ID_RE.test(id || "")) return { error: "Bad player id" }
      if (!name) return { error: "Please enter your name" }
      const prev = await kv.get(P(st) + "p/" + id)
      const p = { id, name, at: prev && !prev.removed ? prev.at : now() }
      await kv.set(P(st) + "p/" + id, p)
      nameCache.set(st.round + ":" + id, { ...p, fresh: now() })
      return { ok: true }
    },

    async answer(id, qi, choice, have) {
      const st = await getState()
      if (st.phase !== "question" || st.q !== qi) return { error: "This question is closed" }
      if (!ID_RE.test(id || "")) return { error: "Join the game first" }
      const me = await kv.get(P(st) + "p/" + id)
      if (!me || me.removed) return { error: "Join the game first" }
      const q = QUESTIONS[qi]
      if (!Number.isInteger(choice) || choice < 0 || choice >= q.choices.length) return { error: "Pick an answer" }
      if (q.type === "poll" && typeof have !== "boolean") return { error: "Answer the first part too" }
      const rec = { choice, ms: Math.max(0, now() - st.openedAt) }
      if (q.type === "poll") rec.have = have
      const ok = await kv.setNew(P(st) + "a/" + qi + "/" + id, rec)
      return ok ? { ok: true } : { ok: true, locked: true }
    },

    async host(action, arg) {
      const st = await getState()
      const last = QUESTIONS.length - 1
      const open = (i) => kv.set("state", { ...st, phase: "question", q: i, openedAt: now() })
      switch (action) {
        case "start": if (st.phase === "lobby") await open(0); break
        case "reveal":
          if (st.phase === "question") {
            await kv.set("state", { ...st, phase: "reveal" }) // close the question first
            if (settleMs) await sleep(settleMs)               // let answers already in the air land
            await tally(st, st.q)
          } else if (st.phase === "reveal") await tally(st, st.q) // finish a reveal that was cut off
          break
        case "scores": if (st.phase === "reveal") { await tally(st, st.q); await kv.set("state", { ...st, phase: "scores" }) } break
        case "next":
          if (st.phase === "reveal" || st.phase === "scores") {
            await tally(st, st.q)
            if (st.q < last) await open(st.q + 1)
            else await kv.set("state", { ...st, phase: "final" })
          }
          break
        case "remove": {
          if (!ID_RE.test(arg || "")) return { error: "Bad player id" }
          const p = await kv.get(P(st) + "p/" + arg)
          if (p) { await kv.set(P(st) + "p/" + arg, { ...p, removed: true }); nameCache.delete(st.round + ":" + arg) }
          break
        }
        case "reset": await kv.set("state", fresh(st.round + 1)); break
        default: return { error: "Unknown action" }
      }
      return { ok: true }
    },
  }
}
