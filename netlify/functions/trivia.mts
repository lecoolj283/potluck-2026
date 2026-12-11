import { getStore } from "@netlify/blobs"
import type { Config } from "@netlify/functions"
import { createGame } from "../../trivia/engine.mjs"
import { QUESTIONS } from "../../trivia/questions.mjs"

// Potluck trivia API at /api/trivia.
// Its own blob store ("potluck-trivia"): it never reads or writes the sign-up list.
// Phones: GET ?id=<player id>, POST {action:"join"|"answer"}.
// Big screen (needs the host passcode in x-host-key): GET ?host=1, POST {action:"start"|"reveal"|"scores"|"next"|"final"|"reset"}.

const store = () => getStore({ name: "potluck-trivia", consistency: "strong" })
const kv = {
  get: (k: string) => store().get(k, { type: "json" }),
  set: (k: string, v: unknown) => store().setJSON(k, v),
  setNew: async (k: string, v: unknown) => (await store().setJSON(k, v, { onlyIfNew: true })).modified,
  list: async (prefix: string) => (await store().list({ prefix })).blobs.map((b) => b.key),
}
const game = createGame(kv, QUESTIONS)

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
    if (req.method === "GET") {
      if (url.searchParams.has("host")) {
        if (!isHost(req)) return json({ error: "Wrong passcode" }, 401)
        return json(await game.hostView())
      }
      return json(await game.playerView(url.searchParams.get("id") || ""))
    }
    const body: any = await req.json().catch(() => ({}))
    let out: any
    switch (body.action) {
      case "join": out = await game.join(body.id, body.name); break
      case "answer": out = await game.answer(body.id, body.q, body.choice, body.have); break
      default:
        if (!isHost(req)) return json({ error: "Wrong passcode" }, 401)
        out = await game.host(body.action)
    }
    return json(out, out.error ? 400 : 200)
  } catch (e) {
    console.error(e)
    return json({ error: "Something went wrong. Try again." }, 500)
  }
}

export const config: Config = { path: "/api/trivia", method: ["GET", "POST"] }
