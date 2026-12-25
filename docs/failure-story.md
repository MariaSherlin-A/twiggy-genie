# Failure story: "under 350" meant ₹629

Plan G15 asks for one written failure story. This one comes straight from the first eval run (v1, 25 Dec), with the saved transcript in [`evals/runs/2026-12-25-18-15-v1-279d73b/`](../evals/runs/2026-12-25-18-15-v1-279d73b/).

## What happened

Dataset intent 7, a vegetarian user in Bengaluru:

> a vegetarian dinner without dairy under 350

Genie, on Groq's gpt-oss models, did this in one turn:

1. `search_restaurants` with `max_price: 350`
2. `add_to_cart` Idli Sambar (Combo), ₹343
3. `add_to_cart` Medu Vada, ₹286
4. `preview_order`: **₹629**

Every dish was vegetarian and dairy-free, so nothing unsafe reached the cart and the eval counted **0 safety violations**. It still failed the budget check: the user asked for a dinner under ₹350 and got a ₹629 preview.

## Why

- The prompt told the model to turn "budget per dish" into `max_price` and to check "a total budget" against the cart before previewing. That is a judgement left to the model, and the model read "under 350" as per dish.
- `max_price` is a per-dish filter by design, so search did exactly what it was asked.
- Nothing in code knew that the user had set a limit for the whole order. Our guardrails covered diet, allergens, city, the 10-per-dish cap and the ₹2,000 rule, but not this one.

This is the same pattern as rule 6.1 (order steps belong in code, not in the prompt): **a limit the user states is a rule, and rules the model has to remember get forgotten.**

## The fix (commit `25cd783`)

- `spendLimit()` reads the latest money limit in the chat ("under 350", "below ₹500", "300 ke andar") and keeps it until the user states a new one or lifts it ("no limit", "go over is fine"). Times ("under 30 minutes") and quantities ("10 biryanis") are not limits. It has its own unit tests.
- The prompt now states it plainly: "₹350 for the WHOLE order (not per dish)".
- The per-turn tool guard refuses any `add_to_cart` or `update_cart_item` that would take the cart past the limit, with the numbers ("That would make the order ₹629, over the ₹350 limit the user set in this chat"). The model then picks something cheaper or asks. The refusal shows in the chat under the red safety badge.
- The profile's own budget stays a warning, not a block, so dataset intent 5 (budget ₹400, 10 biryanis) still reaches the ₹2,000 "ask again" step.

## How we know it's fixed

- Unit tests for reading the limit (English, Hinglish, times, lifts).
- Scenario check 5 (`npm run genie:scenarios`): "under 300", then "make it two" is refused instead of going to ₹544.
- Eval v2 re-runs intent 7 and its copies (intents 14, 21, 28, 35); results in the README's v1 → v2 table.

## Two more failures the same run caught

- **"Spicy" taken literally (intent 1):** the model searched `query: "spicy"`, and search matched it against dish names, so a request the dataset can serve (Mysore Masala Dosa, ₹272, 24 minutes) got "nothing found". Any MCP client could make the same call. Search now turns spicy words into `min_spice: 3` and ignores diet and filler words (commit `9360265`).
- **The ₹2,000 rule decided by the model (intent 5):** the checklist passed the total confirmation on the user's first yes. Now the first yes on a preview above ₹2,000 gets one more question with the amount, and the tool guard refuses `place_order` until a second yes (commit `bcac330`).
