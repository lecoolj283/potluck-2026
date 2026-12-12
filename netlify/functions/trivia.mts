import { getStore } from "@netlify/blobs"
import type { Config } from "@netlify/functions"
import { createGame } from "../../trivia/engine.mjs"
import { QUESTIONS } from "../../trivia/questions.mjs"

// Potluck trivia API at /api/trivia.
// Its own blob store ("potluck-trivia"): it never reads or writes the sign-up list.
// Phones: GET ?id=<player id>, POST {action:"join"|"answer"}.
// Big screen (needs the host passcode in x-host-key): GET ?host=1 (add &pack=1 for the backup question pack),
// POST {action:"start"|"reveal"|"scores"|"next"|"tiebreak"|"remove"|"reset"}, or {action:"custom", text} for the
// dog name someone shouted (the host remote at /trivia?remote sends it).
// ?room=check is a separate practice room used by the big screen's "System check"; it never mixes with the real game.

const store = () => getStore({ name: "potluck-trivia", consistency: "strong" })
const kvFor = (prefix: string) => ({
  get: (k: string) => store().get(prefix + k, { type: "json" }),
  set: (k: string, v: unknown) => store().setJSON(prefix + k, v),
  setNew: async (k: string, v: unknown) => (await store().setJSON(prefix + k, v, { onlyIfNew: true })).modified,
  list: async (p: string) => (await store().list({ prefix: prefix + p })).blobs.map((b) => b.key.slice(prefix.length)),
})
const games = {
  main: createGame(kvFor("main/"), QUESTIONS),
  check: createGame(kvFor("check/"), QUESTIONS, { settleMs: 250 }),
}

function isHost(req: Request) {
  const key = Netlify.env.get("HOST_KEY")
  const given = req.headers.get("x-host-key") || ""
  return !!key && given.length > 0 && given === key
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } })

export default async (req: Request) => {
  try {
    const url = new URL(req.url)
    const game = url.searchParams.get("room") === "check" ? games.check : games.main
    if (req.method === "GET") {
      if (url.searchParams.has("host")) {
        if (!isHost(req)) return json({ error: "Wrong passcode" }, 401)
        const view: any = await game.hostView()
        if (url.searchParams.has("pack")) view.pack = game.pack()
        return json(view)
      }
      return json(await game.playerView(url.searchParams.get("id") || ""))
    }
    const body: any = await req.json().catch(() => ({}))
    let out: any
    switch (body.action) {
      case "join": out = await game.join(body.id, body.name); break
      case "answer": out = await game.answer(body.id, body.q, body.choice, body.have, body.text); break
      default:
        if (!isHost(req)) return json({ error: "Wrong passcode" }, 401)
        out = await game.host(body.action, body.action === "custom" ? body.text : body.action === "scene" ? body.scene : body.id)
    }
    return json(out, out.error ? 400 : 200)
  } catch (e) {
    console.error(e)
    return json({ error: "Something went wrong. Try again." }, 500)
  }
}

export const config: Config = { path: "/api/trivia", method: ["GET", "POST"] }
