# 2026 Potluck site

Sign-up site for the 2026 Potluck at The Edmund: https://potluck-2026.netlify.app/?invite

- `public/index.html` is the whole site (intro, invitation, sign-up form, share screen, Host Tracker).
- `netlify/functions/rsvps.mts` is the sign-up API at `/api/rsvps` (Netlify Blobs).
- Every push to `main` deploys to Netlify automatically.
