# SPEC: The 2:47 a.m. page

GOAL:    a backend dev watches a checkout outage get diagnosed in the real Server Lens UI and ends wanting to run `npm install node-server-lens`.
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps
TIME:    34.6 s x 30 = 1038 frames. No music bed (no music source available); UI sound effects only.

LOOK:
- Ground: the product's own: #0b0b0c with radial lifts #262629 (90% 110%) and #17171a (30% -10%), SVG fractal grain at 7% overlay.
- Night desk (phone, terminal): #121110 to #0a0a0a radial with a warm lamp lift #2a2620 at 62% 40%, grain 9%.
- Ink #f2f2f4, muted #8c8c93. Accent lime #c2ec44 only on: the hub URL, the found row callout, the end card mark and command. Purple #d37ff6 only where the product uses it (bars, active nav, POST pills).
- Status colours as in the product: red #ff5d72 errors, green #4fd16b live.
- Type: Inter 300 for UI and titles (product face), titles 96-120 px with -2.5% tracking; JetBrains Mono 400 for code, logs and terminal.
- Medium: the real dashboard markup and CSS from public/index.html, laid out at 1280 x 720 and scaled 1.5x, so base UI text lands at 20-25 px and punch-ins (1.3-1.6x) take it to 28-40 px.

OBJECTS:
- Phone: 480 x 960 px body, 64 px radius, 3 px #2e2e33 rim, inner 10 px black bezel, lock screen with 2:47 at 168 px Inter 200, two solid #1c1c1f notification cards (no glass).
- Terminal: 1500 x 760 px window, #0a0b0c, 44 px title bar with three grey dots, mono 24 px #b7bcc4.
- Cursor: macOS-style arrow, 30 px in design space (45 px on screen, about 4.2% of height), white with black 2 px outline.

MOTION:
- Enter: expo.out 0.5-0.7 s. Camera moves: power2.inOut 0.6-0.8 s. Zoom-throughs: power3.in 0.4-0.5 s with blur up to 14 px.
- Titles: per word blur 6 px to 0 and opacity 0 to 1 in 0.13 s, 0.08 s apart, no translate. Landed titles hold dead still.
- Typing: clip-path steps, 0.045 s per character. List stagger 0.09 s.
- Clicks: cursor scale 1 to 0.86 to 1 over 0.16 s; the UI changes on the rebound frame.

SHOTS:
1. 0.0-3.4 phone. Phone on the desk already lit at frame 0 (thumbnail). 0.25 buzz (x jitter 6 px, 0.4 s), first alert drops in. 1.2 second buzz and alert. 1.4-2.4 push to the alerts. 2.9-3.4 zoom through the phone. Sound: two buzzes.
2. 3.4-7.4 terminal. Enters large and settles. Types `ssh prod-api-1`, then `tail -f /var/log/app.log`; the log wall scrolls faster and blurs. Title "The answer is in here. Somewhere." at 1.3, holds to 3.9. Dip cut out. Sound: key ticks.
3. 7.4-12.4 setup. "Three lines." lands left; card types `npm install node-server-lens` (added 1 package), then the three .env lines; HUB_URL in lime. 4.2 zoom through the URL into the dashboard. Sound: key ticks, whoosh on the zoom.
4. 12.4-29.4 dashboard (17 s, one stage). Overview: KPIs count, chart bars grow, push into the chart, cursor hovers the spike (tooltip: errors). Click Requests, then Errors only: the 500s on POST /api/checkout. Click Live Logs, lines stream, search "timeout" types, matches highlight. Click API Endpoints: /api/checkout p95 8.0 s in red, row marked, caption "02:49. Found it." Pull back, open the server switcher: four servers, all live. Sound: clicks.
5. 29.0-34.6 end card. Iris opens from the switcher. "Every server. One login." Ring draws, dot drops, wordmark wipes in, then `npm install node-server-lens` and the repo, held 2 s.

BANNED: the defaults in spec.md (dark void with small floating UI, glow, glass cards, purple gradients as decoration, everything fading up, three cards in a row, title over a dimmed screenshot, docked logo, breathing loops, click rings); invented product features (the chart bar is hovered, never clicked to navigate); any UI that is not in public/index.html.

QA:
- 0.0: phone readable as a phone, 2:47 legible.
- 5.5: terminal title readable, log wall unreadable on purpose.
- 10.0: three .env lines fully typed and legible.
- 15.5: chart with the hovered spike and its tooltip.
- 18.4: Requests filtered to 500s, rows at 26 px or more.
- 22.6: logs filtered to "timeout" with marks.
- 25.4: API Endpoints row for /api/checkout marked, caption readable.
- 28.5: switcher open with four live servers.
- 34.0: end card with mark, name and command.
