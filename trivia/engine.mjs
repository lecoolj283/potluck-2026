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
//
// A question marked tiebreak: true is the surprise ending, worth no points. After the last regular question
// the game stops in a "tiebreak" phase. Pressing the button opens the question with its "tease" line first;
// the second line and the answer clock start teaseMs later. What it does depends on the scores then:
// - no tie: the winner is announced first, then "Bonus question?" is just for them (typed, any answer counts).
//   After it, "next" goes straight to the final screen.
// - first place is tied: "Tiebreaker?" is just for the tied players, as multiple choice (tieChoices);
//   tied players who get it right stay in, the rest drop out.
// If more than one player is still level after the last question, the game stops in a "draw" phase and the
// host's "draw" action picks the winner at random (the big screen plays a rolling animation).
// A question marked shout: true lets the host type in what someone in the room shouted (host action "custom").
// The big screen then reveals that as "the answer" for laughs, with the real answer in the corner.
// Scoring never changes: phones are always scored on the real answer.

const SCENES = ["fire", "trivia", "trivia2", "awards"]
// Which trivia game the phones and the big screen are on: read from the shared scene record.
export const activeTrivia = async (shared) => (((await shared.get("scene")) || {}).trivia === "trivia2" ? 2 : 1)
const ID_RE = /^[a-z0-9-]{6,40}$/
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function createGame(kv, QUESTIONS, opts = {}) {
  const now = opts.now || (() => Date.now())
  const settleMs = opts.settleMs ?? 400
  const random = opts.random || Math.random
  // Two games (Trivia and Trivia 2) share one "scene" record, kept in the first game's storage.
  const shared = opts.shared || kv
  const GAME = opts.game || 1
  // opts.pick (Trivia 2): the host chooses how many questions to play and they are drawn at random.
  // The state then carries order (every question, shuffled), pos (where we are in it) and limit (how many
  // this game plays). "more" at the end raises the limit and carries on with the same scores.
  const PICK = !!opts.pick
  const DEFAULT_COUNT = Math.min(opts.defaultCount || 15, QUESTIONS.length)
  const howMany = (n, max) => Math.max(1, Math.min(max, Math.floor(Number(n)) || Math.min(DEFAULT_COUNT, max)))
  const shuffled = () => { const a = QUESTIONS.map((_, i) => i); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
  const totalOf = (st) => (PICK ? (st && st.limit) || DEFAULT_COUNT : MAIN)
  const MAIN = QUESTIONS.filter((q) => !q.tiebreak).length // "Question 3 of 15" never counts the tiebreaker
  const teaseMs = (q) => (q && q.tease ? opts.teaseMs ?? q.teaseMs ?? 5000 : 0)
  const fresh = (round = 1) => ({ phase: "lobby", q: 0, openedAt: 0, round })
  const getState = async () => (await kv.get("state")) || fresh()
  const P = (st) => `r${st.round}/`
  const nameCache = new Map()

  // mode is "tie" or "bonus" for the tiebreak question, set when the game reaches it.
  // The ending question is worth no points: with no tie the winner is already decided, and a
  // tiebreaker only decides who stays in.
  const pointsFor = (i, st) => (QUESTIONS[i].tiebreak ? 0 : QUESTIONS[i].points || 1)
  // A tiebreaker plays the ending question as multiple choice (tieChoices) instead of typed.
  const eff = (i, st) => {
    const q = QUESTIONS[i]
    if (q && q.tiebreak && st && st.mode === "tie" && q.tieChoices) return { ...q, type: "choice", choices: q.tieChoices, answer: q.tieAnswer }
    return q
  }
  // Only these players may answer the ending question (the winner, or the tied players).
  const allowed = (st, i, id) => !(QUESTIONS[i] && QUESTIONS[i].tiebreak && st.only && st.only.length) || st.only.includes(id)
  async function namesOf(st, ids) {
    const ps = await Promise.all((ids || []).map((id) => kv.get(P(st) + "p/" + id)))
    return ps.filter(Boolean).map((p) => p.name)
  }
  function publicQuestion(i, st) {
    const q = eff(i, st)
    if (!q) return null
    const out = { n: PICK && st && st.order ? st.pos + 1 : i + 1, total: totalOf(st), text: q.text, choices: q.choices || [], type: q.type || "choice",
      prompt: q.prompt || "", points: pointsFor(i, st) }
    if (q.tiebreak) { out.tiebreak = true; out.mode = (st && st.mode) || "bonus" }
    if (q.tease) { out.tease = q.tease; out.teaseMs = teaseMs(q) }
    if (q.photos) out.photos = q.photos
    if (q.art) out.art = q.art
    if (q.shout) out.shout = true
    return out
  }
  const customKey = (st) => P(st) + "custom/" + st.q
  const getCustom = async (st) => ((await kv.get(customKey(st))) || {}).text || ""
  // While a tease line is showing, how long until the real question appears (0 once it has).
  const teaseLeft = (st) => (st.phase === "question" ? Math.max(0, st.openedAt - now()) : 0)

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
      const q = eff(i, st)
      const live = new Set((await players(st)).map((p) => p.id))
      const keys = await kv.list(P(st) + "a/" + i + "/")
      const answers = (await Promise.all(keys.map(async (k) => ({ ...(await kv.get(k)), id: k.slice(k.lastIndexOf("/") + 1) }))))
        .filter((a) => Number.isInteger(a.choice) && live.has(a.id) && allowed(st, i, a.id))
      const counts = (q.choices || [0]).map(() => 0)
      for (const a of answers) if (a.choice >= 0 && a.choice < counts.length) counts[a.choice]++
      let correct = q.answer
      let haveCount = null
      if (q.type === "poll") {
        haveCount = answers.filter((a) => a.have === true).length
        correct = q.ranges.findIndex(([lo, hi]) => haveCount >= lo && haveCount <= hi)
      }
      // type "text": everyone types an answer, and every answer sent in counts as right.
      if (q.type === "text") correct = 0
      const right = answers.filter((a) => a.choice === correct).map((a) => ({ id: a.id, ms: a.ms || 0 }))
      res = { q: i, counts, correct, haveCount, answered: answers.length, right }
      if (q.type === "text") { res.texts = answers.map((a) => a.text || "").filter(Boolean).slice(0, 60); res.answer = q.answerText || "" }
      if (!(await kv.setNew(key, res))) res = (await kv.get(key)) || res
    }
    await rebuildScores(st, i)
    return res
  }

  // Scores are always recomputed from the stored results, never added to in place.
  async function rebuildScores(st, upTo) {
    // The questions played so far: in order for the first game, the drawn ones for Trivia 2.
    const played = PICK && st.order ? st.order.slice(0, st.pos + 1) : QUESTIONS.slice(0, upTo + 1).map((_, q) => q)
    const all = await Promise.all(played.map((q) => kv.get(P(st) + "res/" + q)))
    const scores = {}
    all.forEach((r, k) => {
      const q = played[k]
      if (!r) return
      const tie = QUESTIONS[q].tiebreak && st.mode === "tie"
      const pts = pointsFor(q, st)
      for (const x of r.right) {
        const s = scores[x.id] || (scores[x.id] = { pts: 0, ms: 0, right: 0 })
        if (tie) { s.tb = x.ms; continue } // a tiebreaker adds no points, it only records how fast they got it right
        s.pts += pts; s.ms += x.ms; s.right += 1
      }
    })
    await kv.set(P(st) + "scores", scores)
  }

  async function leaderboard(st, known) {
    const [scores, ps] = await Promise.all([kv.get(P(st) + "scores"), known || players(st)])
    const list = ps.map((p) => ({ id: p.id, name: p.name, ...((scores || {})[p.id] || { pts: 0, ms: 0, right: 0 }) }))
    // Most points first. Players level on points are listed by who got the tiebreaker right, then by speed,
    // but that order never picks the winner: see finalists().
    const tb = (p) => (p.tb == null ? Number.MAX_SAFE_INTEGER : p.tb)
    list.sort((a, b) => b.pts - a.pts || tb(a) - tb(b) || a.ms - b.ms)
    if (st.winner) { const i = list.findIndex((p) => p.id === st.winner); if (i > 0) list.unshift(list.splice(i, 1)[0]) }
    return list
  }
  // Who is still level for first place. After a tiebreaker, tied players who got it right stay in
  // (if none of them did, they all stay in). Nobody wins with zero points.
  function finalists(st, lb) {
    if (!lb.length || lb[0].pts <= 0) return []
    let f = lb.filter((p) => p.pts === lb[0].pts)
    if (st.mode === "tie" && f.some((p) => p.tb != null)) f = f.filter((p) => p.tb != null)
    return f
  }

  return {
    QUESTIONS,

    async playerView(id) {
      const st = await getState()
      const out = { phase: st.phase, round: st.round, total: totalOf(st), joined: false, game: GAME }
      if (!ID_RE.test(id || "")) return out
      const inQ = st.phase === "question" || st.phase === "reveal"
      const shoutReveal = st.phase === "reveal" && QUESTIONS[st.q] && QUESTIONS[st.q].shout
      const [me, scores, mine, res, custom] = await Promise.all([
        kv.get(P(st) + "p/" + id),
        kv.get(P(st) + "scores"),
        inQ ? kv.get(P(st) + "a/" + st.q + "/" + id) : null,
        st.phase === "reveal" ? kv.get(P(st) + "res/" + st.q) : null,
        shoutReveal ? getCustom(st) : "",
      ])
      if (!me || me.removed) return out
      out.joined = true
      out.name = me.name
      out.score = scores && scores[id] ? scores[id].pts : 0
      if (inQ) {
        out.q = st.q
        out.question = publicQuestion(st.q, st)
        if (teaseLeft(st)) out.teaseLeft = teaseLeft(st)
        out.mine = mine ? { choice: mine.choice, have: mine.have, text: mine.text } : null
        if (res) out.reveal = { correct: res.correct, right: res.right.some((r) => r.id === id),
          points: pointsFor(st.q, st), haveCount: res.haveCount }
        if (res && res.answer) out.reveal.answer = res.answer
        if (res && custom) out.reveal.custom = custom
        if (QUESTIONS[st.q].tiebreak) { out.forMe = allowed(st, st.q, id); out.forNames = out.question.forNames = await namesOf(st, st.only) }
      }
      if (st.phase === "tiebreak") {
        out.mode = st.mode || "bonus"
        out.forMe = !(st.only && st.only.length) || st.only.includes(id)
        out.forNames = await namesOf(st, st.only)
        if (out.mode === "bonus" && st.winner) out.won = st.winner === id
      }
      if (st.phase === "draw") out.inDraw = (st.finalists || []).includes(id)
      if (st.phase === "final") {
        out.drawn = !!st.drawn
        if (st.winner !== undefined) out.won = st.winner === id
        else { const lb = await leaderboard(st); out.won = lb.length > 0 && lb[0].id === id && lb[0].pts > 0 }
      }
      return out
    },

    async hostView() {
      const st = await getState()
      const inQ = st.phase === "question" || st.phase === "reveal"
      const [ps, answered, res, custom] = await Promise.all([
        players(st),
        inQ ? kv.list(P(st) + "a/" + st.q + "/") : [],
        st.phase === "reveal" ? kv.get(P(st) + "res/" + st.q) : null,
        inQ && QUESTIONS[st.q].shout ? getCustom(st) : "",
      ])
      const out = { phase: st.phase, q: st.q, round: st.round, total: totalOf(st),
        players: ps.map((p) => ({ id: p.id, name: p.name })) }
      // Trivia 2: how many questions there are to draw from, where we are, and how many are left to keep going.
      if (PICK) { out.pick = { pool: QUESTIONS.length, def: DEFAULT_COUNT, left: QUESTIONS.length - (st.limit || 0) }; out.n = (st.pos || 0) + 1 }
      out.scene = ((await shared.get("scene")) || {}).scene || "trivia"
      out.game = GAME
      if (inQ) {
        out.question = publicQuestion(st.q, st)
        if (QUESTIONS[st.q].tiebreak) out.question.forNames = await namesOf(st, st.only)
        if (teaseLeft(st)) out.teaseLeft = teaseLeft(st)
        const live = new Set(ps.map((p) => p.id))
        out.answered = answered.filter((k) => live.has(k.slice(k.lastIndexOf("/") + 1))).length
        if (QUESTIONS[st.q].shout) out.custom = custom
      }
      if (res) out.reveal = { counts: res.counts, correct: res.correct, haveCount: res.haveCount,
        answered: res.answered, rightCount: res.right.length, note: QUESTIONS[st.q].note || "", texts: res.texts, answer: res.answer }
      const lb = st.phase === "lobby" ? [] : await leaderboard(st, ps)
      if (st.phase === "scores" || st.phase === "final") out.leaderboard = lb.slice(0, 10)
      // The running standings for the side of the big screen: the top 12 (the last two fade out) and how many play.
      if (inQ) out.standings = lb.slice(0, 12).map((p) => ({ id: p.id, name: p.name, pts: p.pts }))
      if (st.phase === "tiebreak") {
        out.mode = st.mode || "bonus"
        if (lb.length) out.tied = { pts: lb[0].pts, names: lb.filter((p) => p.pts === lb[0].pts).map((p) => p.name) }
        out.forNames = await namesOf(st, st.only)
      }
      const nameOf = (id) => (lb.find((p) => p.id === id) || {}).name
      if (st.phase === "draw") out.draw = { pts: lb.length ? lb[0].pts : 0, names: (st.finalists || []).map(nameOf).filter(Boolean) }
      if (st.phase === "final" && st.drawn) out.draw = { names: (st.finalists || []).map(nameOf).filter(Boolean), winner: nameOf(st.winner) }
      if (st.phase === "final" || (st.phase === "tiebreak" && st.mode === "bonus")) out.winner = st.winner ? nameOf(st.winner) || null : null
      return out
    },

    // Every question with its answer, for the big screen's "run without phones" backup. Host only.
    pack() {
      return { questions: QUESTIONS.map((q, i) => ({ ...publicQuestion(i), answer: q.type === "poll" ? -1 : q.type === "text" ? 0 : q.answer, answerText: q.answerText || "", note: q.note || "" })) }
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

    async answer(id, qi, choice, have, text) {
      const st = await getState()
      if (st.phase !== "question" || st.q !== qi) return { error: "This question is closed" }
      if (!ID_RE.test(id || "")) return { error: "Join the game first" }
      const me = await kv.get(P(st) + "p/" + id)
      if (!me || me.removed) return { error: "Join the game first" }
      if (!allowed(st, qi, id)) return { error: "This one is just for " + (await namesOf(st, st.only)).join(" and ") + "." }
      const q = eff(qi, st)
      if (q.type === "text") {
        text = clean(text, 30)
        if (!text) return { error: "Type an answer first" }
        const ok = await kv.setNew(P(st) + "a/" + qi + "/" + id, { choice: 0, text, ms: Math.max(0, now() - st.openedAt) })
        return ok ? { ok: true } : { ok: true, locked: true }
      }
      if (!Number.isInteger(choice) || choice < 0 || choice >= q.choices.length) return { error: "Pick an answer" }
      if (q.type === "poll" && typeof have !== "boolean") return { error: "Answer the first part too" }
      const rec = { choice, ms: Math.max(0, now() - st.openedAt) }
      if (q.type === "poll") rec.have = have
      const ok = await kv.setNew(P(st) + "a/" + qi + "/" + id, rec)
      return ok ? { ok: true } : { ok: true, locked: true }
    },

    async host(action, arg) {
      const st = await getState()
      const nextQ = QUESTIONS[st.q + 1]
      // The answer clock starts when the real question shows, after any tease line.
      const open = (i) => kv.set("state", { ...st, phase: "question", q: i, openedAt: now() + teaseMs(QUESTIONS[i]) })
      switch (action) {
        case "start":
          if (st.phase === "lobby" && PICK) {
            const order = shuffled()
            await kv.set("state", { ...st, phase: "question", order, pos: 0, limit: howMany(arg, order.length), q: order[0], openedAt: now() })
          }
          else if (st.phase === "lobby") await open(0)
          break
        // Trivia 2 only: after the final results, play some more of the questions that were not drawn yet.
        case "more":
          if (PICK && st.phase === "final" && st.order && st.limit < st.order.length) {
            const { winner, drawn, finalists: _f, ...rest } = st
            const pos = st.pos + 1
            await kv.set("state", { ...rest, phase: "question", pos, q: st.order[pos], limit: st.limit + howMany(arg, st.order.length - st.limit), openedAt: now() })
          }
          break
        case "reveal":
          if (st.phase === "question" && now() < st.openedAt) return { error: "Wait for the question to show" } // still on the tease line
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
            if (PICK && st.order) {
              if (st.pos + 1 < st.limit) await kv.set("state", { ...st, phase: "question", pos: st.pos + 1, q: st.order[st.pos + 1], openedAt: now() })
              else {
                const f = finalists(st, await leaderboard(st)).map((p) => p.id)
                if (f.length > 1) await kv.set("state", { ...st, phase: "draw", finalists: f })
                else await kv.set("state", { ...st, phase: "final", winner: f[0] || null })
              }
            }
            else if (!nextQ && QUESTIONS[st.q].tiebreak && st.mode === "bonus") {
              await kv.set("state", { ...st, phase: "final" }) // the winner was decided before the bonus round
            }
            else if (!nextQ) {
              // One player clear at the top wins. More than one still level: stop for the random draw.
              const f = finalists(st, await leaderboard(st)).map((p) => p.id)
              if (f.length > 1) await kv.set("state", { ...st, phase: "draw", finalists: f })
              else await kv.set("state", { ...st, phase: "final", winner: f[0] || null })
            }
            else if (nextQ.tiebreak) {
              // Decide once, from the final regular scores: a tie at the top makes it a tiebreaker.
              const lb = await leaderboard(st)
              const mode = lb.length >= 2 && lb[0].pts > 0 && lb[0].pts === lb[1].pts ? "tie" : "bonus"
              const top = lb.length && lb[0].pts > 0 ? lb.filter((p) => p.pts === lb[0].pts).map((p) => p.id) : []
              // No tie: the winner is announced now and the bonus round is just for them.
              const extra = mode === "bonus" ? { winner: top[0] || null } : {}
              await kv.set("state", { ...st, phase: "tiebreak", mode, only: top, ...extra })
            }
            else await open(st.q + 1)
          }
          break
        case "draw":
          if (st.phase === "draw" && st.finalists && st.finalists.length) {
            const winner = st.finalists[Math.min(st.finalists.length - 1, Math.floor(random() * st.finalists.length))]
            await kv.set("state", { ...st, phase: "final", winner, drawn: true })
          }
          break
        // Its own action, so a repeated or retried "next" can never skip past the pop-up.
        case "tiebreak": if (st.phase === "tiebreak" && nextQ) await open(st.q + 1); break
        // What someone in the room shouted, typed in by the host. Empty text goes back to the real answer.
        case "custom": {
          const inQ = st.phase === "question" || st.phase === "reveal"
          if (!inQ || !QUESTIONS[st.q].shout) return { error: "Not now" }
          await kv.set(customKey(st), { text: clean(arg, 30) })
          break
        }
        case "remove": {
          if (!ID_RE.test(arg || "")) return { error: "Bad player id" }
          const p = await kv.get(P(st) + "p/" + arg)
          if (p) { await kv.set(P(st) + "p/" + arg, { ...p, removed: true }); nameCache.delete(st.round + ":" + arg) }
          break
        }
        case "reset": await kv.set("state", fresh(st.round + 1)); break
        // What the big screen shows: the fireplace, the trivia game or the awards. It never changes the game itself.
        case "scene":
          if (!SCENES.includes(arg)) return { error: "Unknown screen" }
          // Remember which trivia game was last up, so it stays the active one under the fireplace or the awards.
          await shared.set("scene", { scene: arg, trivia: arg.startsWith("trivia") ? arg : ((await shared.get("scene")) || {}).trivia || "trivia" })
          break
        default: return { error: "Unknown action" }
      }
      return { ok: true }
    },
  }
}
