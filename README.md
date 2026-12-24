# 2026 Potluck site

Sign-up site for the 2026 Potluck at The Edmund: https://potluck-2026.netlify.app/?invite

- `public/index.html` is the whole site (intro, invitation, sign-up form, share screen, Host Tracker).
- `netlify/functions/rsvps.mts` is the sign-up API at `/api/rsvps` (Netlify Blobs).
- Every push to `main` deploys to Netlify automatically.

## Pages

- `/` is the 2026 Potluck (December 12, 2026). It is finished and stays as it is.
- `/events/` is "Come On Up", the list of all events, with links to each one.
- `/valentines/` is Valentine's Fondue (February 13, 2027). It is a copy of the potluck page with its own
  look and its own sign-up list (`/api/valentine-rsvps`, Blobs store `valentine-rsvps`), so the two
  events never share guest data.
