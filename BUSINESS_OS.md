# GetClausery Business Operating System
**Target: $10k/mo → $100k/mo+**

This is the single source of truth for how GetClausery gets its first paying customers and scales. No guessing. Strict math. Daily numbers.

---

## 1. UNIT ECONOMICS & FUNNEL MATH

### Pricing (from `app/config.js`)
| Plan | Price | Billing | MRR per customer |
|------|-------|---------|------------------|
| Free | $0 | — | $0 |
| Pro | $19 | /month | $19 |
| Pro Yearly | $190 | /year | $15.83 |
| Team | $49 | /month (5 seats) | $49 |
| Team Seat | $9 | /seat/month | $9 |
| API | $79 | /month + $8/1k overage | $79+ |
| Lifetime | $99 | one-time | $99 (one-time) |

### $10,000/month — The Math

**Revenue mix to hit $10k MRR:**

| Plan | Price | Customers | MRR |
|------|-------|-----------|-----|
| Pro monthly | $19 | 200 | $3,800 |
| Pro yearly | $190 | 20 | $3,167 (annualized) |
| Team | $49 | 40 | $1,960 |
| API | $79 | 15 | $1,185 |
| **Total** | | **275 customers** | **~$10,112 MRR** |

**Daily funnel required (at 3% trial-to-paid close rate):**

| Metric | Daily | Monthly |
|--------|-------|---------|
| Search impressions | 4,000 | 120,000 |
| CTR to site (3%) | 120 | 3,600 |
| App opens (80%) | 96 | 2,880 |
| Trial starts (15%) | 14 | 432 |
| Paid closes (3%) | 0.42 | ~13 |
| New MRR/day | ~$235 | ~$7,050 |

To net $10k/mo after accounting for churn (~5% monthly), you need ~15 new paid customers/week, which means ~14 trial starts/day, which means ~96 app opens/day, which means ~120 site visits/day, which means ~4,000 search impressions/day.

### $100,000/month — The Math

**Revenue mix to hit $100k MRR:**

| Plan | Price | Customers | MRR |
|------|-------|-----------|-----|
| Pro monthly | $19 | 1,500 | $28,500 |
| Pro yearly | $190 | 150 | $23,750 (annualized) |
| Team | $49 | 300 | $14,700 |
| Team seats (avg 3 extra) | $27 | 300 | $8,100 |
| API | $79 | 100 | $7,900 |
| API overage (avg 5k renders) | $40 | 100 | $4,000 |
| Lifetime (one-time, not MRR) | $99 | — | — |
| **Total MRR** | | **~2,350 customers** | **~$86,950** |
| **+ Lifetime one-time revenue** | | **~150/yr** | **~$12,250/mo avg** |
| **Grand Total** | | | **~$99,200/mo** |

**Daily funnel required (at 3% trial-to-paid close rate):**

| Metric | Daily | Monthly |
|--------|-------|---------|
| Search impressions | 40,000 | 1.2M |
| CTR to site (3%) | 1,200 | 36,000 |
| App opens (80%) | 960 | 28,800 |
| Trial starts (15%) | 144 | 4,320 |
| Paid closes (3%) | 4.3 | ~130 |
| New MRR/day | ~$2,350 | ~$70,500 |

---

## 2. THE DAILY "NEW CASH" SCORECARD

Print this. Tape it to your monitor. Every day you fill in the numbers before you close your laptop.

| Metric | Target | Actual | Status |
|--------|--------|--------|--------|
| New Cash ($) | $350/day ($10.5k/mo) | | |
| Paid closes (count) | 2/day | | |
| Trial starts (count) | 14/day | | |
| App opens (count) | 96/day | | |
| Site visits | 120/day | | |
| Search impressions | 4,000/day | | |
| Outbound sent (emails/LinkedIn) | 40/day | | |
| Outbound replies | 4/day | | |
| Demo/concierge calls | 2/day | | |

**Rule: If New Cash is $0 for 3 consecutive days, you do not write code. You do outbound.**

---

## 3. KILL EVERY LEAK

### ✅ DONE: Removed free zip giveaway
- **Home page** (`site/home.mjs`): "Download them all (.zip)" → "Start 14-day Pro trial" button
- **Business kit page** (`site/business-kit.mjs`): Both free zip download links → trial CTA
- **Business kit FAQ**: Updated to position trial as the path to the full kit

### ✅ DONE: Finished Lifetime Pass
- `app/config.js`: `CHECKOUT_URLS.lifetime` set to `mailto:getclausery@gmail.com?subject=Clausery%20Lifetime%20Pro%20key%20request`
- The lifetime section now shows on `/pricing/` with a "Get Lifetime Pro" button that opens an email to request a lifetime key
- One-time $99 purchase, Pro for life, 5 browser profiles

### ⏳ TODO: Clausery.ai SERP disambiguation
The disambiguation is already present across the site (homepage title, about page, FAQ, footer). Keep it — it prevents SERP leakage to the other company.

### ⏳ TODO: Wire every page to the funnel
Every calculator, guide, and template page needs a sticky CTA button that goes to `/app/#/trial` or `/pricing/`. Audit:
- `site/free-tools/` — calculators should end with "Upgrade to Pro to save this calculation"
- `site/guides/` — every guide should end with "Start free trial to apply this"
- `site/templates/` — every template page should end with "Generate this document in the app"

---

## 4. DAILY OUTBOUND MACHINE

### Schedule (Monday–Friday, 9:00 AM – 5:00 PM ET)

| Time | Block | Activity | Output |
|------|-------|----------|--------|
| 9:00–9:30 | Scorecard | Update yesterday's numbers, check Stripe/Lemon Squeezy | Done |
| 9:30–11:30 | Outbound Block 1 | Cold emails + LinkedIn (25 prospects) | 25 sent |
| 11:30–12:00 | Follow-up | Reply to yesterday's responses | Inbox zero |
| 12:00–13:00 | Lunch | — | — |
| 13:00–15:00 | Outbound Block 2 | Cold emails + LinkedIn (25 prospects) | 25 sent |
| 15:00–15:30 | Follow-up | Second-touch follow-ups | Inbox zero |
| 15:30–16:30 | Concierge | Handle "send me 3 templates" requests | 2–3 done |
| 16:30–17:00 | Scorecard | Log today's numbers, plan tomorrow | Done |

**Non-negotiable rule: 40 outbound touches per day. No exceptions. No "I'll code instead."**

### Target list (build once, reuse)
1. **Law firms** (1–10 attorneys): NDAs, engagement letters, retainer agreements
2. **HR teams** (20–200 employees): offer letters, warning letters, promotion letters
3. **Consultancies** (1–20 people): SOWs, contracts, proposals, invoices
4. **Landlords/property managers**: lease agreements, rent receipts, notices to vacate

Source: LinkedIn Sales Navigator, local chamber of commerce, Google Maps, Yellow Pages.

---

## 5. COLD OUTREACH SCRIPT (WORD-FOR-WORD)

### Initial Cold Email

**Subject:** Word templates for [Company Name]

```
Hi [First Name],

I run Clausery — we make free Word document templates for small businesses (invoices, contracts, NDAs, offer letters, etc.).

I noticed [Company Name] is a [law firm/HR team/consultancy] of about [size] people. Most teams your size are still typing documents from scratch or paying $50+/month for document automation they don't need.

I can send you 3 templates your team actually uses — customized for your workflow — and have them set up in Clausery in 24 hours. You fill in the blanks, download a finished Word doc, send it. No account required to start.

Interested? I'll pick the 3 templates and set them up for free.

Best,
[Your name]
getclausery@gmail.com
```

### Concierge Offer (reply to interested prospects)

**Subject:** Re: Word templates for [Company Name]

```
Hi [First Name],

Here's the concierge offer:

1. You reply with the 3 document types you use most (e.g., engagement letter, NDA, invoice)
2. I configure them in Clausery with your branding, terms, and fields
3. You get a private link — your team fills in answers, downloads finished Word docs
4. Free for 14 days (Pro trial), then $19/month if you keep it

No contract, no credit card to start. Just reply with your 3 document types and I'll have them ready by tomorrow.

[Your name]
```

### Follow-Up Cadence

| Touch | Timing | Message |
|-------|--------|---------|
| #1 | Day 0 | Initial cold email (script above) |
| #2 | Day 3 | "Quick bump — did this get buried?" + restate concierge offer |
| #3 | Day 7 | "One more attempt — here's a specific template for your industry" + attach example |
| #4 | Day 14 | "Closing the loop — if now isn't a good time, when should I follow up?" |
| #5 | Day 30 | Value-add: send a relevant guide or template example |
| #6 | Day 60 | "Last attempt — remove you from my list if not interested" |

**Rule: Stop after 6 touches. Move the prospect to a 90-day nurture list.**

---

## 6. CONTENT DISTRIBUTION SYSTEM

### Input: 87 templates + guides (already built)

### Output per week:
- **3 YouTube Shorts** (60 seconds each): "How to write an [template] in 60 seconds"
- **5 LinkedIn posts**: Template of the week, customer story, how-to tip
- **1 Show HN / Product Hunt / AlternativeTo post** per month

### YouTube Shorts Template
```
[0-5s] Hook: "You're writing your [NDAs/invoices/contracts] wrong."
[5-30s] Demo: Open Clausery → pick template → fill 3 questions → download Word
[30-45s] Pain point: "No formatting errors. No missing clauses. No $50/month software."
[45-60s] CTA: "Free at getclausery.github.io. Start your trial."
```

### LinkedIn Post Template
```
I just helped a [law firm / HR team / consultancy] stop typing their [NDAs / offer letters / SOWs] from scratch.

They were using Word templates but still copying and pasting client details into every document. Now they use Clausery — fill in 4 questions, download a finished Word doc in 30 seconds.

Free to start. 14-day Pro trial, no card.

Link in comments. #legaltech #hrtech #smallbusiness
```

### Distribution checklist (weekly):
- [ ] Monday: YouTube Short #1 (template demo)
- [ ] Tuesday: LinkedIn post #1 (customer story)
- [ ] Wednesday: YouTube Short #2 (how-to)
- [ ] Thursday: LinkedIn post #2 (tip/trick)
- [ ] Friday: YouTube Short #3 (comparison vs competitor)
- [ ] Monthly: Show HN / Product Hunt / AlternativeTo launch

---

## 7. STRIKE TRIGGERS & RULES

### Weekly review (Friday 4:00 PM)

| Channel / Page / Offer | Target | Actual | Action if missed 2 weeks |
|------------------------|--------|--------|--------------------------|
| Outbound replies | 4/week | | Rewrite script |
| Trial-to-paid close rate | 3% | | Improve onboarding |
| Site conversion (visit→trial) | 12% | | Rewrite homepage CTA |
| YouTube Short views | 500/video | | Change hook/thumbnail |
| LinkedIn engagement | 5% | | Change posting time |
| New Cash ($) | $350/day | | Code freeze, outbound only |

### Strike rules:
1. **Strike 1:** Channel misses target 1 week → note it, try one variation
2. **Strike 2:** Channel misses target 2 consecutive weeks → cut budget or rewrite completely
3. **Strike 3:** Channel misses target 3 consecutive weeks → CUT IT. Move resources elsewhere.

### Code freeze rule:
If New Cash = $0 for 3 consecutive days, no feature work. Only outbound, pricing changes, or landing page fixes.

### Refund rule:
If a customer asks for a refund within 30 days, refund immediately. No questions. Log the reason. If >5% of customers refund, investigate the product.

---

## 8. IMPLEMENTATION CHECKLIST (START TODAY)

### Day 1 (Today)
- [ ] Finish lifetime pass ✅ (checkout URL set, section visible on pricing)
- [ ] Remove free zip giveaway ✅ (home page + business kit)
- [ ] Create BUSINESS_OS.md ✅ (this document)
- [ ] Send first 40 outbound emails
- [ ] Record New Cash = $0 (day 1 baseline)

### Day 2–7
- [ ] Send 40 outbound emails/day
- [ ] Publish 1 YouTube Short + 2 LinkedIn posts
- [ ] Follow up on all responses
- [ ] Hit first paid close (target: by day 7)

### Week 2
- [ ] Audit all template pages for sticky CTAs
- [ ] Add "Start trial" button to every calculator page
- [ ] Launch Show HN post
- [ ] Target: 5 paid customers ($95 MRR)

### Month 1
- [ ] Target: 15 paid customers ($285 MRR)
- [ ] Optimize trial-to-paid close rate
- [ ] Add Team plan outreach to HR teams
- [ ] Target: $1k MRR by end of month 1

---

## 9. CODE CHANGES SUMMARY

| File | Change | Reason |
|------|--------|--------|
| `app/config.js` | `CHECKOUT_URLS.lifetime` set to mailto | Lifetime pass visible & functional |
| `site/home.mjs` | Removed "Download them all (.zip)" → trial CTA | Kill value leak |
| `site/business-kit.mjs` | Removed free zip downloads → trial CTA | Kill value leak |
| `site/business-kit.mjs` | Updated FAQ to position trial | Align with funnel |

Next: sticky CTAs on every page, pricing page optimization, Team plan outbound list.
