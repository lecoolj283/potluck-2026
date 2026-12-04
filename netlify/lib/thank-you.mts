import { getStore } from "@netlify/blobs"
import nodemailer from "nodemailer"

// Thank-you email each guest gets ONCE, the first time they sign up.
// Sent from Leland's Gmail through Gmail's own mail server. Needs two Netlify
// environment variables, never stored in this public repo:
//   GMAIL_USER          - the Gmail address to send from
//   GMAIL_APP_PASSWORD  - a Google "app password" for that account
// If either is missing, nothing is sent and sign-ups work as before.
//
// "Once" is guaranteed by a claim blob "thankyou/<rsvp id>" written with onlyIfNew
// before sending, so two requests can never both email the same guest.
// Sample entries (sample: true) are never emailed.

const SITE = "https://potluck-2026.netlify.app"
const store = () => getStore({ name: "potluck-rsvps", consistency: "strong" })
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string))

function creds() {
  const user = Netlify.env.get("GMAIL_USER")
  const pass = (Netlify.env.get("GMAIL_APP_PASSWORD") || "").replace(/\s+/g, "")
  return user && pass ? { user, pass } : null
}

export function thankYouHtml(first: string, dish: string) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>Thanks for signing up!</title></head>
<body bgcolor="#FDF1E4" style="margin:0;padding:0;background-color:#FDF1E4;">
<div style="display:none;max-height:0;overflow:hidden;">You're bringing ${esc(dish)}. See you Saturday, Dec 12 at 5:00 PM!</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FDF1E4" style="background-color:#FDF1E4;">
<tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#fffaf3" style="max-width:600px;background-color:#fffaf3;border:2px solid #dda147;border-radius:14px;overflow:hidden;">

<tr><td align="center" style="padding:24px 24px 0;font-family:Georgia,'Times New Roman',serif;font-size:13px;letter-spacing:5px;font-weight:bold;color:#a83c24;text-transform:uppercase;">The Edmund</td></tr>
<tr><td align="center" style="padding:6px 24px 0;"><img src="${SITE}/email/logo.png" width="300" alt="2026 Potluck" style="display:block;width:300px;max-width:80%;height:auto;border:0;"></td></tr>
<tr><td align="center" style="padding:4px 24px 14px;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:18px;color:#a83c24;">Presented by <b>Leland Jenkins</b></td></tr>
<tr><td><img src="${SITE}/email/art.jpg" width="600" alt="Leland and their dog with a turkey by the Christmas tree" style="display:block;width:100%;height:auto;border:0;"></td></tr>
<tr><td bgcolor="#a83c24" style="background-color:#a83c24;height:6px;line-height:6px;font-size:0;">&nbsp;</td></tr>

<tr><td style="padding:28px 30px 8px;font-family:Georgia,'Times New Roman',serif;color:#26401f;">
<div style="font-size:30px;font-weight:bold;line-height:1.15;">You're on the list, ${esc(first)}!</div>
<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:16px;line-height:1.55;color:#2e281f;padding-top:12px;">Thank you for signing up for the 2026 Edmund Potluck. I'm so glad you're coming!</div>
</td></tr>

<tr><td style="padding:12px 30px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FDF1E4" style="background-color:#FDF1E4;border:1px solid #ecdcc4;border-radius:12px;">
<tr><td style="padding:16px 18px;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;">
<div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;color:#6b5d4b;">You're bringing</div>
<div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:bold;color:#26401f;padding-top:4px;">${esc(dish)}</div>
</td></tr></table>
</td></tr>

<tr><td style="padding:12px 30px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#26401f" style="background-color:#26401f;border-radius:12px;">
<tr><td align="center" bgcolor="#26401f" style="background-color:#26401f;border-radius:12px;padding:20px 16px;font-family:Georgia,'Times New Roman',serif;">
<div style="font-size:15px;color:#FDF1E4;">Saturday</div>
<div style="font-size:34px;font-weight:bold;color:#f0d29b;line-height:1.1;">December 12</div>
<div style="font-size:19px;font-weight:bold;font-style:italic;color:#FDF1E4;padding-top:2px;">5:00 PM</div>
<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:14px;color:#f0d29b;padding-top:10px;">4th Floor Kitchen Room &middot; The Edmund</div>
</td></tr></table>
</td></tr>

<tr><td style="padding:16px 30px 6px;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:16px;line-height:1.55;color:#2e281f;">
At the end of the night, everyone votes for <b style="color:#a83c24;">Best Appetizer</b>, <b style="color:#a83c24;">Best Entree</b> and <b style="color:#a83c24;">Best Dessert</b>, and the winners take home an award.
</td></tr>

<tr><td align="center" style="padding:20px 30px 8px;">
<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td align="center" bgcolor="#a83c24" style="background-color:#a83c24;border-radius:999px;"><a href="${SITE}/?invite" style="display:inline-block;background-color:#a83c24;color:#FDF1E4;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:16px;font-weight:bold;text-decoration:none;padding:14px 28px;border-radius:999px;"><span style="color:#FDF1E4;">See the sign-up board</span></a></td></tr></table>
</td></tr>

<tr><td style="padding:14px 30px 26px;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:15px;line-height:1.55;color:#6b5d4b;">
If anything changes, just reply to this email. Know a neighbor who'd like to come? Forward them the link above.
<div style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:18px;color:#26401f;padding-top:14px;">See you there!<br><b style="font-style:normal;">Leland</b></div>
</td></tr>

</table>
</td></tr></table>
</body></html>
`
}

export function thankYouText(first: string, dish: string) {
  return `You're on the list, ${first}!

Thank you for signing up for the 2026 Edmund Potluck. I'm so glad you're coming!

You're bringing: ${dish}

Saturday, December 12, dinner at 5:00 PM
4th Floor Kitchen Room, The Edmund

At the end of the night, everyone votes for Best Appetizer, Best Entree and Best Dessert, and the winners take home an award.

See the sign-up board: ${SITE}/?invite

If anything changes, just reply to this email. Know a neighbor who'd like to come? Forward them the link above.

See you there!
Leland`
}

/** Email one guest, at most once ever. Never throws. */
export async function sendThankYou(entry: any) {
  const c = creds()
  if (!c || !entry || entry.sample === true || !entry.id || !entry.email) return
  const s = store()
  const claimKey = "thankyou/" + entry.id
  const claim = await s.set(claimKey, new Date().toISOString(), { onlyIfNew: true })
  if (!claim.modified) return
  const first = String(entry.name || "").trim().split(/\s+/)[0] || "neighbor"
  try {
    const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: c, connectionTimeout: 8000, socketTimeout: 8000 })
    await t.sendMail({
      from: { name: "Leland Jenkins", address: c.user },
      to: entry.email,
      subject: `Thanks for signing up, ${first}! See you Dec 12`,
      html: thankYouHtml(first, entry.dish),
      text: thankYouText(first, entry.dish),
    })
  } catch (err) {
    console.error("thank-you email failed", entry.id, err)
    // Let a later request retry. Only a rejected address (e.g. a typo) counts toward
    // giving up after 3 tries; login or network problems never use up a guest's email.
    let tries = 0
    if ((err as any)?.code === "EENVELOPE") {
      tries = (Number(await s.get("thankyou-tries/" + entry.id).catch(() => 0)) || 0) + 1
      await s.set("thankyou-tries/" + entry.id, String(tries)).catch(() => {})
    }
    if (tries < 3) await s.delete(claimKey).catch(() => {})
  }
}

/**
 * One-time catch-up for guests who signed up before thank-you emails existed.
 * Sends to at most `batch` un-thanked guests per call, so no request runs long;
 * the site's normal traffic finishes the rest. Stops for good once everyone is done.
 */
export async function thankYouBackfill(allRsvps: () => Promise<any[]>, batch = 3) {
  try {
    if (!creds()) return
    const s = store()
    if (await s.get("meta/thankyou-backfill-done")) return
    const { blobs } = await s.list({ prefix: "thankyou/" })
    const done = new Set(blobs.map((b) => b.key.slice("thankyou/".length)))
    const todo = (await allRsvps()).filter((r: any) => r && r.sample !== true && r.email && !done.has(r.id))
    if (!todo.length) { await s.set("meta/thankyou-backfill-done", new Date().toISOString()); return }
    for (const r of todo.slice(0, batch)) await sendThankYou(r)
  } catch (err) {
    console.error("thank-you backfill error", err)
  }
}
