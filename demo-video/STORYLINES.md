# Node Server Lens: launch film storylines

One thing to remember: "I can see every server, live, from one login, with a three-line setup."
Real data travelling through every version: a `POST /api/checkout` request that starts timing out.
All UI is the real dashboard (public/index.html) running against a seeded local hub, never a mockup.

## A. The 2:47 a.m. page (recommended: a situation every backend dev has lived)

- Device / form: a moment in someone's day, told as one continuous take.
- The viewer sees a phone light up at 02:47 ("checkout is failing"), a terminal drowning in `tail -f` output, then three env lines that open the real dashboard, where the answer is found in four clicks. They feel the relief of finding the bug in seconds instead of grepping.
- First 2 s: dark desk, phone buzzes face-up, lock screen reads "02:47 · Checkout API: 500 errors"; the notification card is lime-edged.
- Beats: page at 02:47 → ssh + `tail -f` wall of text scrolls past unreadable → "Three lines" title, the .env types in → camera pushes into the real Overview, traffic chart draws with a red spike → click spike → Requests (errors only) → Live Logs search "timeout" highlights → API Endpoints: `/api/checkout` p95 in red → pull back to the server switcher, every server listed → end card.
- Look: the product's own ground (near-black #0b0b0c with its grain), the terminal in a cooler grey, lime #c2ec44 rationed for the fix and the end card.
- Sound: low ambient pad that turns warmer at the reveal; phone buzz, keyboard, soft UI clicks on every cursor action.

## B. Three lines

- Device / form: type carries the argument, as an object-to-object chain.
- Giant kinetic numbers ("1 dependency", "3 env variables", "$0 a month"), then each of the three env lines becomes the thing it unlocks: USER/PASS turns into the sign-in card, HUB_URL into a server appearing in the switcher, NAME into the label "yojra.com" landing on that server. Clean, fast, very "developer tool".
- First 2 s: a lime "1" fills the frame, the word "dependency" slams in beside it, cut on the beat to "3".
- Beats: three numbers → the three env lines typed → line 1 morphs into the sign-in card → line 2 into the switcher (server pops in, green dot) → line 3 renames it → dashboard tour on the beat (traffic, logs, endpoints) → claim → end card.
- Look: flat colour fields cut on the beat (lime, purple, near-black), the product's Inter-style type set huge.
- Sound: tight electronic track at ~110 bpm, cuts land on the beat, typing ticks.

## C. Through the lens (the bold one)

- Device / form: match cuts on one shape, the ring in the logo.
- The lime ring of the logo is the only constant: it becomes the status-code donut, then the uptime ring, then the green "live" dot, then a camera lens the viewer looks through into each page. The film never leaves the circle until the end card, where it settles back into the logo.
- First 2 s: a thick lime ring spins in on black, the light dot drops into its centre, then the ring irises open onto live logs streaming.
- Beats: ring → iris into Live Logs → ring becomes the status donut (Status Codes) → becomes the live dot in the switcher → lens over the traffic chart, which draws → lens over API Endpoints → ring closes back into the logo → end card.
- Look: black ground, the ring as the only lime element, UI seen through circular masks, grain throughout.
- Sound: one sustained synth note that rises with each match cut, a soft "whoomp" on every iris.

## Assumptions (all versions)

- Length 30-40 s, 1920x1080 at 30 fps (a 1080x1350 vertical cut for the LinkedIn feed can be added after).
- Music and sound effects, no voiceover. Free options only: royalty-free music and generated UI sounds, nothing paid.
- Real screens captured from a local throwaway hub with seeded demo data, not your live hub.
