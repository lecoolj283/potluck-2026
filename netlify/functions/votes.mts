import { getStore } from "@netlify/blobs"
import type { Config } from "@netlify/functions"
import { createVoting } from "../../votes/engine.mjs"

// Award voting API at /api/votes.
// Votes live in their own blob store ("potluck-votes"). The sign-up list ("potluck-rsvps")
// is only ever READ here, to build the ballot from real (non-sample) dishes.
// Phones: GET ?voter=<phone id>, POST {action:"checkin", voter, name, dish, award} or {action:"vote", voter, picks}.
// Host (needs the host passcode in x-host-key): GET ?host=1,
// POST {action:"goto"|"missing"|"reset"|"add"|"checkinSignup"|"category"|"remove"}.

const votesStore = () => getStore({ name: "potluck-votes", consistency: "strong" })
const signupStore = () => getStore({ name: "potluck-rsvps", consistency: "strong" })

const kv = {
  get: (k: string) => votesStore().get(k, { type: "json" }),
  set: (k: string, v: unknown) => votesStore().setJSON(k, v),
  del: (k: string) => votesStore().delete(k),
  list: async (prefix: string) => (await votesStore().list({ prefix })).blobs.map((b) => b.key),
}

async function readSignups() {
  const s = signupStore()
  const { blobs } = await s.list({ prefix: "rsvp/" })
  return Promise.all(blobs.map((b) => s.get(b.key, { type: "json" })))
}

const voting = createVoting(kv, readSignups)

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
        if (!isHost(req)) return json({ error: "Wrong passcode." }, 401)
        return json(await voting.hostView())
      }
      return json(await voting.guestView(url.searchParams.get("voter") || ""))
    }
    const body: any = await req.json().catch(() => ({}))
    let out: any
    if (body.action === "vote") out = await voting.vote(body.voter, body.picks)
    else if (body.action === "checkin") out = await voting.checkin(body.voter, body)
    else {
      if (!isHost(req)) return json({ error: "Wrong passcode." }, 401)
      out = await voting.host(body)
    }
    return json(out, out.error ? 400 : 200)
  } catch (e) {
    console.error("votes function error", e)
    return json({ error: "Something went wrong. Please try again." }, 500)
  }
}

export const config: Config = { path: "/api/votes", method: ["GET", "POST"] }
