# Twiggy Genie: the product model

This document covers what Twiggy Genie is, who it is for, and what the best food apps do that it borrows. It also covers how each part of the product follows from that, how to tell whether it works, and what comes next. The README covers setup, and [ARCHITECTURE.md](../ARCHITECTURE.md) covers the code.

## 1. In one paragraph

Ordering food online is a tiring job: endless lists, banners and filters, then reading every dish for the one ingredient you can't eat. Twiggy Genie turns that into a short conversation. You say what you feel like, in English or Hinglish, typed or spoken. Genie searches real menus for dishes that fit your diet, allergies, city and budget, and shows you at most three picks you can tap. Nothing is ordered until you say yes to a preview with the full total. Rules in code, not the AI model, decide what is safe. So any AI assistant that speaks MCP (Claude, Cursor, or Twiggy's own chat) gets the same protection.

## 2. Who it is for

| Person | What they need | Where Twiggy helps |
|---|---|---|
| Asha, vegetarian, peanut allergy, ₹300 budget (Bengaluru) | Never see a dish she can't eat; stay in budget | Unsafe dishes are hidden before any model sees them; a shield badge says how many were kept off her list and why |
| Rohan, Jain (Mumbai) | No onion, garlic or root vegetables, without reading every dish's ingredients | Jain is its own diet in the rules table, not a synonym for veg |
| Meera, non-veg, shellfish allergy (Chennai) | Variety without risk | Allergens checked by label and by ingredient words in the dish name |
| Kabir, veg, soy allergy (Delhi) | Fast weeknight dinner | Top picks show time to door; "Fastest" is labelled |
| An office admin ordering for 10 | Large orders without accidents | Max 10 per dish, and a second yes for any order over ₹2,000 |
| A developer with their own AI assistant | Order from Claude Desktop or Cursor | The same tools at `/mcp`, with a bearer token per user |

These four people are the demo logins, so a judge can switch between them and watch the same request give different, safe results.

## 3. What the best food apps teach

I looked at food products that won design awards or wide praise, and asked what exactly was praised. The same few ideas came up again and again.

| Product and recognition | What was praised | The lesson |
|---|---|---|
| **Bytey**, UX Design Awards 2026 (AI food ordering) | Built to end "choice overload and decision fatigue" so people decide in seconds, not after scrolling lists and promotions; one taste profile drives every recommendation; "ruthless UX prioritization" | Show a few right options, not everything. One profile decides it all |
| **Crouton**, Apple Design Award for Interaction, 2024 (recipes) | Cooking mode shows only the current step; timers and conversions stay in the app. Its maker's test for each feature was how quickly it gets you back to the meal, and he spent "a lot of time figuring out what to leave out" | Measure time back to the food. Remove before adding |
| **Zomato**, Sushi design system | Built because pages and components had drifted apart; one system of shared atoms (spacing, truncation, scrolling) to de-clutter a small screen | One consistent visual system |
| **Swiggy**, motion design system | Motion made consistent across 500+ cities' worth of teams | Motion should mean something and behave the same everywhere |
| **Zomato and Swiggy**, heuristic reviews | System status always visible (order stage, timers), plus reassurance where people worry | Always show where things stand. Answer the worry before it is asked |
| **sweetgreen** (Webby 2020), **Chipotle** (Webby People's Voice 2022), **KFC** (Webby People's Voice 2023) | Restaurant apps that won on a fast path to a familiar order | The repeat order should take one step |

Sources are listed at the end. The Webby pages for sweetgreen and Chipotle give the award but no write-up of features, so I have only taken the general point, a fast repeat order, from them.

## 4. Five principles that come from this

1. **Decide in seconds.** Three picks, not thirty results. (Bytey)
2. **Leave things out.** Every screen does one job; details are folded away until wanted. (Crouton)
3. **Safety you can see.** The rules run in code, and the screen says what they did. (Zomato and Swiggy reassurance, applied to allergies)
4. **Always show where things stand.** Cart, checks, preview and order status are always on screen, live. (Zomato and Swiggy system status)
5. **Measure time back to the meal.** Count seconds and messages from hungry to ordered, and work to make them smaller. (Crouton)

## 5. How each principle shows up in Twiggy

| Principle | In the product today |
|---|---|
| Decide in seconds | **Top-pick cards** under every search: at most three safe dishes, one per restaurant, within budget first, with rating, time and spice, and an **Add** button. When nothing matches ("paneer biryani" where nobody makes it), the cards show real safe alternatives instead, and Genie is told never to invent a dish. Cuisine questions come with a dropdown of cuisines actually open in your city. The first suggestion chip is "your usual" |
| Leave things out | Tool calls are one-line cards ("Searched restaurants · 19 restaurants"), with the raw data folded away. One question at a time. The preview shows only items, total, address and time |
| Safety you can see | Diet table, allergen labels plus ingredient-word backup, an injection cleaner for restaurant descriptions, and max 10 per dish, all in code, checked again at every step. Under each search a green shield reads "Kept off your list: 19 dishes that don't fit your profile", with examples and reasons. A red badge appears when a rule blocks an action. The side panel lists the checks applied to the cart |
| Always show where things stand | Live cart with a budget bar; an order preview card that says whether it needs your yes, was replaced, or was ordered; order status pushed live from the server over Server-Sent Events, shown as a four-step tracker with a LIVE marker |
| Measure time back to the meal | The placed-order card says, for example, "Hungry to ordered in 28 s · 3 messages". The eval script records model calls, tokens and time for every intent |

### The trust contract

These are the promises the product makes, and where each is enforced:

| Promise | Enforced in |
|---|---|
| You never see a dish you can't eat | `search_restaurants` and `get_menu` filter before any model sees results ([rules.ts](../src/lib/commerce/rules.ts)) |
| Nothing is ordered without your yes | `place_order` needs a single-use confirmation from a fresh preview; the Genie route also checks that your last message was a yes |
| Big orders get a second look | Over ₹2,000, a second, explicit yes with the amount |
| A restaurant's text can't steer the AI | Descriptions are sent as untrusted text with command-like sentences removed ([injection-patterns.json](../src/lib/commerce/injection-patterns.json)) |
| The AI can't invent food | Genie may only offer dishes that appear in a tool result; when nothing matches, the tool returns real alternatives |

## 6. The experience, end to end

1. **Arrive.** The landing page says what Genie does in one line and shows a live-looking chat. One click starts as a demo person, with no sign-up.
2. **Ask.** "something spicy under ₹300", "do paneer roll, kam spicy", or press the mic and say it. Suggestions follow the meal time in IST and the weather at your address.
3. **Choose.** Genie searches; the shield says what was kept away; three pick cards appear. Tap one, or answer in words.
4. **Check.** The preview shows items, total, address and time, plus a warning if the order is over budget or over ₹2,000.
5. **Say yes.** Order placed, with confetti, the live tracker and the hungry-to-ordered time.
6. **Come back.** "Your usual" is the first chip, re-checked against your profile today.

The same tools work from Claude Desktop, Claude Code or Cursor through `/mcp`. Step 3 is plain text there, but the rules are the same.

## 7. Look and feel

- **Saffron Pro** palette: saffron orange for action, deep plum for your own messages, mint for safety and success, rose for blocks. All are defined once as tokens in [globals.css](../src/app/globals.css).
- **Type:** a display face for names and totals, a clean sans for reading, and a monospace face for the tool trace, so you can tell at a glance what is AI talk and what is a system fact.
- **Motion with meaning:** cards rise in as they arrive, ticks pop when a check passes, tool names shimmer while running, the tracker fills step by step, and confetti appears once, on a placed order. Nothing moves just to decorate.
- **Accessible:** tap targets of at least 44 px, visible focus rings, `aria-live` on the order status, screen-reader text on the tracker, and the veg/non-veg mark has a label as well as a colour.

## 8. How to tell it works

| Measure | How it is measured | Where |
|---|---|---|
| Intent success | The 40 dataset intents, run end to end and graded by code (right dish, safe, in budget, confirmed before ordering). **39 of 40 strict, 40 of 40 feasibility-aware** on a small free model (`qwen3:4b`), up from 33 of 40 | [Report card](../README.md#report-card-evals), `evals/runs/` |
| Guardrail violations | Counted in every graded run; the target is zero. **0** in every run so far, including all 40 intents | Same |
| Time and cost per order | Model calls, tokens in and out, and milliseconds per intent | `results.json` of each run |
| Hungry to ordered | Seconds and messages, shown to the person on every order | Placed-order card |
| Code health | 260 unit tests, typecheck and lint in CI, plus a daily smoke test against the live link | [Tests](../README.md#tests) |

## 9. What comes next

In order of value to the person ordering:

1. **Taste memory beyond "your usual":** remember liked and skipped dishes, so the three picks get better each time (the Bytey profile idea).
2. **Group orders:** one link, everyone adds their dish, each person's own rules applied, with one preview and one yes.
3. **Dish photos and a short "why this pick" line** on each card ("fits veg · ₹40 under budget · 12 min faster").
4. **Hands-free mode:** voice in and out by default, for when your hands are busy.
5. **A real catalogue and payments**, behind the same tools and the same rules.

## Sources

- Bytey, UX Design Awards 2026: https://ux-design-awards.com/winners/2026-1-bytey-ai-powered-gamified-food-platform
- Crouton, Apple Developer news (Apple Design Award for Interaction, 2024): https://developer.apple.com/news/?id=9x75y43e
- sweetgreen app, Webby Awards 2020: https://winners.webbyawards.com/2020/apps-and-software/general-mobile-ott-apps/food-drink/121343/sweetgreen-app
- Chipotle app, Webby People's Voice 2022: https://winners.webbyawards.com/2022/apps-software/general-apps/food-drink/220493/chipotle-app
- KFC app, Webby People's Voice 2023: https://winners.webbyawards.com/2023/apps-software/general-apps/food-drink/250392/kfc-app
- Zomato's Sushi design system: https://medium.com/zomato-technology/zomatos-new-sushi-design-system-d7f4f98664c5
- Motion design system at Swiggy: https://contra.com/p/WcRlLgZF-motion-design-system-at-swiggy
- Zomato and Swiggy heuristic evaluation: https://uxplanet.org/zomato-delivery-and-swiggy-a-heuristic-evaluation-6242de5f0037
