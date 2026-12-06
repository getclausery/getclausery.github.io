# Clausery Automation Tools

Automation infrastructure for the GetClausery business operating system. Run these instead of working from memory or a schedule.

## Daily Automation

```bash
# Dry run (safe, shows what would happen)
node tools/automate.mjs --dry-run

# Live run (sends emails, generates content, checks metrics)
node tools/automate.mjs
```

The daily runner executes:
1. **Sequence tracker** — checks which prospects are due for their next touch
2. **Email generator** — sends due cold emails (max 40/day)
3. **Shorts generator** — creates YouTube Shorts scripts
4. **LinkedIn generator** — creates LinkedIn posts
5. **Strike trigger** — checks conversion metrics against targets

## Outbound Pipeline

### Add a prospect
Edit `tools/outbound/prospects.json` — add prospect objects with name, company, email, segment, industry, size.

### Send due emails
```bash
node tools/outbound/email-generator.mjs --all
```

### Check who's due
```bash
node tools/outbound/sequence-tracker.mjs
```

### Daily quota: 40 outbound touches (non-negotiable)

## Content Generation

### YouTube Shorts scripts
```bash
node tools/content/shorts-generator.mjs          # Generate all 5 scripts
node tools/content/shorts-generator.mjs --list   # List available scripts
node tools/content/shorts-generator.mjs --template NDA  # Generate one
```
Output: `tools/content/out/shorts/` — record each script (60 seconds), upload as YouTube Short.

### LinkedIn posts
```bash
node tools/content/linkedin-generator.mjs          # Generate all 7 posts
node tools/outbound/linkedin-generator.mjs --list  # List available posts
node tools/content/linkedin-generator.mjs --template NDA  # Generate one
```
Output: `tools/content/out/linkedin/` — post one per day on LinkedIn.

## Funnel & Metrics

### Record an event
```bash
node tools/funnel/trial-tracker.mjs --event trial_start --value 14 --date 2026-12-05
node tools/funnel/trial-tracker.mjs --event paid_close --value 2 --date 2026-12-05
node tools/funnel/trial-tracker.mjs --report --date 2026-12-05
```

### Weekly strike trigger review
```bash
node tools/metrics/strike-trigger.mjs --week 2026-W49
```

**Strike rules:**
- Miss target 1 week → warning, try one variation
- Miss target 2 consecutive weeks → cut channel or rewrite completely
- New Cash = $0 for 3 consecutive days → code freeze, outbound only

## Events (funnel tracker)
`trial_start`, `paid_close`, `site_visit`, `app_open`, `search_impression`, `outbound_sent`, `outbound_reply`, `youtube_view`, `linkedin_engagement`, `zero_cash_day`, `reset_zero_cash`

## Targets (from BUSINESS_OS.md)
| Metric | Daily Target |
|--------|-------------|
| New Cash | $350 |
| Paid closes | 2 |
| Trial starts | 14 |
| App opens | 96 |
| Site visits | 120 |
| Search impressions | 4,000 |
| Outbound touches | 40 |

## Weekly Targets
| Metric | Weekly Target |
|--------|-------------|
| Outbound replies | 4 |
| Trial-to-paid close rate | 3% |
| Site visit→trial | 12% |
| YouTube Short views | 500/video |
| LinkedIn engagement | 5% |
