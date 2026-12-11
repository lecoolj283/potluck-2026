// Potluck trivia game logic, shared by the Netlify function (netlify/functions/trivia.mts)
// and the offline preview. Storage is a tiny key/value interface:
//   get(key) -> object|null, set(key, obj), setNew(key, obj) -> true if written (false if it existed),
//   list(prefix) -> [keys]
// Everything lives under a round number, so "Reset game" just starts a new round and never deletes.
// This game has its own store and never touches the potluck sign-up list.

const ID_RE = /^[a-z0-9-]{6,40}$/
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)

export function createGame(kv, QUESTIONS, now = () => Date.now()) {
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
      if (!nameCache.has(ck)) { const p = await kv.get(k); if (p) nameCache.set(ck, p) }
      const p = nameCache.get(ck)
      if (p) out.push(p)
    }))
    return out.sort((a, b) => a.at - b.at)
  }

  // Works out the right answer, the tally per choice and who scored. Runs once per question.
  async function tally(st, i) {
    const key = P(st) + "res/" + i
    const done = await kv.get(key)
    if (done) return done
    const q = QUESTIONS[i]
    const keys = await kv.list(P(st) + "a/" + i + "/")
    const answers = (await Promise.all(keys.map(async (k) => ({ id: k.slice(k.lastIndexOf("/") + 1), ...(await kv.get(k)) }))))
      .filter((a) => Number.isInteger(a.choice))
    const counts = q.choices.map(() => 0)
    for (const a of answers) if (a.choice >= 0 && a.choice < counts.length) counts[a.choice]++
    let correct = q.answer
    let haveCount = null
    if (q.type === "poll") {
      haveCount = answers.filter((a) => a.have === true).length
      correct = q.ranges.findIndex(([lo, hi]) => haveCount >= lo && haveCount <= hi)
    }
    const right = answers.filter((a) => a.choice === correct).map((a) => ({ id: a.id, ms: a.ms || 0 }))
    const res = { q: i, counts, correct, haveCount, answered: answers.length, right }
    const scores = (await kv.get(P(st) + "scores")) || {}
    const pts = q.points || 1
    for (const r of right) {
      const s = scores[r.id] || { pts: 0, ms: 0, right: 0 }
      s.pts += pts; s.ms += r.ms; s.right += 1
      scores[r.id] = s
    }
    await kv.set(P(st) + "scores", scores)
    await kv.set(key, res)
    return res
  }

  async function leaderboard(st) {
    const scores = (await kv.get(P(st) + "scores")) || {}
    const list = (await players(st)).map((p) => ({ id: p.id, name: p.name, ...(scores[p.id] || { pts: 0, ms: 0, right: 0 }) }))
    list.sort((a, b) => b.pts - a.pts || a.ms - b.ms)
    return list
  }

  return {
    QUESTIONS,

    async playerView(id) {
      const st = await getState()
      const out = { phase: st.phase, round: st.round, total: QUESTIONS.length, joined: false }
      if (!ID_RE.test(id || "")) return out
      const me = await kv.get(P(st) + "p/" + id)
      if (!me) return out
      out.joined = true
      out.name = me.name
      const scores = (await kv.get(P(st) + "scores")) || {}
      out.score = scores[id] ? scores[id].pts : 0
      if (st.phase === "question" || st.phase === "reveal") {
        out.q = st.q
        out.question = publicQuestion(st.q)
        const mine = await kv.get(P(st) + "a/" + st.q + "/" + id)
        out.mine = mine ? { choice: mine.choice, have: mine.have } : null
        if (st.phase === "reveal") {
          const res = await kv.get(P(st) + "res/" + st.q)
          if (res) out.reveal = { correct: res.correct, right: res.right.some((r) => r.id === id),
            points: QUESTIONS[st.q].points || 1, haveCount: res.haveCount }
        }
      }
      if (st.phase === "final") {
        const lb = await leaderboard(st)
        out.won = lb.length > 0 && lb[0].id === id && lb[0].pts > 0
      }
      return out
    },

    async hostView() {
      const st = await getState()
      const ps = await players(st)
      const out = { phase: st.phase, q: st.q, round: st.round, total: QUESTIONS.length,
        players: ps.map((p) => ({ id: p.id, name: p.name })) }
      if (st.phase === "question" || st.phase === "reveal") {
        out.question = publicQuestion(st.q)
        out.answered = (await kv.list(P(st) + "a/" + st.q + "/")).length
      }
      if (st.phase === "reveal") {
        const res = await kv.get(P(st) + "res/" + st.q)
        if (res) out.reveal = { counts: res.counts, correct: res.correct, haveCount: res.haveCount,
          answered: res.answered, rightCount: res.right.length, note: QUESTIONS[st.q].note || "" }
      }
      if (st.phase === "scores" || st.phase === "final") out.leaderboard = (await leaderboard(st)).slice(0, 10)
      return out
    },

    async join(id, name) {
      const st = await getState()
      name = clean(name, 24)
      if (!ID_RE.test(id || "")) return { error: "Bad player id" }
      if (!name) return { error: "Please enter your name" }
      const p = { id, name, at: now() }
      await kv.set(P(st) + "p/" + id, p)
      nameCache.set(st.round + ":" + id, p)
      return { ok: true }
    },

    async answer(id, qi, choice, have) {
      const st = await getState()
      if (st.phase !== "question" || st.q !== qi) return { error: "This question is closed" }
      if (!ID_RE.test(id || "") || !(await kv.get(P(st) + "p/" + id))) return { error: "Join the game first" }
      const q = QUESTIONS[qi]
      if (!Number.isInteger(choice) || choice < 0 || choice >= q.choices.length) return { error: "Pick an answer" }
      if (q.type === "poll" && typeof have !== "boolean") return { error: "Answer the first part too" }
      const rec = { choice, ms: Math.max(0, now() - st.openedAt) }
      if (q.type === "poll") rec.have = have
      const ok = await kv.setNew(P(st) + "a/" + qi + "/" + id, rec)
      return ok ? { ok: true } : { ok: true, locked: true }
    },

    async host(action) {
      const st = await getState()
      const last = QUESTIONS.length - 1
      const open = (i) => kv.set("state", { ...st, phase: "question", q: i, openedAt: now() })
      switch (action) {
        case "start": if (st.phase === "lobby") await open(0); break
        case "reveal": if (st.phase === "question") { await tally(st, st.q); await kv.set("state", { ...st, phase: "reveal" }) } break
        case "scores": if (st.phase === "reveal") await kv.set("state", { ...st, phase: "scores" }); break
        case "next":
          if (st.phase === "reveal" || st.phase === "scores") {
            if (st.q < last) await open(st.q + 1)
            else await kv.set("state", { ...st, phase: "final" })
          }
          break
        case "final": await kv.set("state", { ...st, phase: "final" }); break
        case "reset": await kv.set("state", fresh(st.round + 1)); break
        default: return { error: "Unknown action" }
      }
      return { ok: true }
    },
  }
}
