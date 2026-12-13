# API response lab

When a customer says an integration is broken, the HTTP status says whose side to check. This page makes the call, then writes the sentence you could send back.

**Live:** https://api-response-lab.vercel.app

## What you can try

- Weather for Delhi. That is a real Open-Meteo call, with no API key. Change the city and run it again.
- "A city the service does not know." The response is HTTP 200 with an empty list. That is not a 404, and it is not an outage.
- Look up the GitHub username. The page shows how many public calls are left on this IP. The default is `CHITRANGrai`.
- A username that does not exist (404), and a call that sends a fake GitHub token (401). The token is the string `github_pat_demo_invalid`. It was never a real key, and the page never asks you to paste one.
- Status drills for 400, 429, and 500. Those hit `httpbin.org`, whose `/status` route only returns the status you ask for, so the error branch can be shown without touching a real account.

The host list is fixed: Open-Meteo, GitHub, and httpbin.org. The city and username are checked before they are sent.

## Setup

```bash
python -m http.server 8080
```

Open http://localhost:8080. The calls need a network. No install step.

## Issues I hit and how I solved them

- **A success can still be a failed lookup.** Geocoding an unknown city returns 200 and an empty `results` list. The page treats that as "check the spelling," not as a server failure.
- **A missing HTTP response is not a 500.** If the browser is blocked or the call times out at 12 seconds, there is no status code. The note says to retry once and not to blame the customer's settings yet.
- **httpstat.us never reached the page.** The browser blocked it (no CORS header), so a 500 drill looked like a network failure. That failure mode is still explained on the page, and the drills now use httpbin.org, which allows browser calls.
- **GitHub's public limit is easy to burn from a demo.** Unauthenticated calls share 60 an hour per IP. The 429 button does not use GitHub. It uses httpbin.org, and the page says so.
- **A real token does not belong on a public page.** The 401 path sends a hardcoded fake bearer token. There is no token field.

## What I would improve

- Add one sandbox payment call, still with a publishable test key kept off the page, if a reviewer wants to see a vendor SDK.
- Show the retry decision as a timeline: wait, one call, stop.

## Stack

HTML, CSS, and JavaScript. The browser calls the APIs directly. Nothing is stored.
