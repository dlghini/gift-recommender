# Experience recommendations: quality plan

Draft for approval, 2026-11-29. Nothing here is built.

## The rule

The finder shows an experience only when we can link to a specific product that passes every check below. If nothing passes, it shows a physical gift in that slot.

| Check | Proposed bar |
|---|---|
| Right activity | The listing delivers the activity named on the card |
| Right place | In the recipient's city or within about 40 miles |
| Bookable | Returned by a live search, or present and available in a current product feed |
| Right price | At or under the top of the shopper's budget |
| Quality | 4.0 stars or better with at least 5 reviews, where the source gives ratings |
| Pays us, and is a real experience | No gift cards, store or ticket credit, bundles, dining collection or movie tickets (Giftory rule) |

The card shows the product's real name and price and links straight to it.

## Why

In the 2026-11-29 coverage check, our Viator search links showed at least 3 matching results in the first 8 for 27 of 189 activity and city pairs. Adding Giftory still left 106 pairs with neither. See `experience-gap-check-2026-11-29.md`.

## What changes the picture: Viator's partner API

Viator's partner guide lists product search and free-text search as open to Basic Access affiliates, with a destination filter, and says an affiliate can generate a key from the dashboard. Results may be cached for up to 1 hour.

In an earlier test against Viator's sandbox (test data, not live), a search filtered to one city returned matching titles or nothing at all. "Go kart" in Austin returned zero rather than unrelated tours, and product links carried our affiliate ID. A search that can honestly return zero is what this rule needs.

## Live API test, 2026-11-29

The production key works. 200 free-text searches (20 activities, 10 cities) and category searches ran with no errors. Median response was about 0.33 seconds, and every product link carried our affiliate ID. "Kayak tour" in Austin returned 27 products with kayak tours first, where the website search showed none in its first 8.

Search results are still not safe to show unfiltered. I hand-checked one product from each of 64 pairs that passed the rating floor (4.0, 5+ reviews) and listed the city as primary destination:

| How the listing matched | Right activity |
|---|---|
| Title and Viator's category both | 25 of 26 (96%); 22 of 26 also within about 40 miles |
| Title only | 8 of 16 |
| Category only | 4 of 22 |
| All | 37 of 64 (58%) |

Under "title and category agree", Viator has a listing for 54 of 200 pairs (29% weighted by how often we suggest each activity). Giftory title matches would add up to 45 more (53% weighted combined). A hand check of one Giftory listing for each of those 45 found 36 right.

So the rule changes as follows:

- Viator: require title and category to agree. Check distance from the product's start location, because "primary destination" includes day trips 70 to 90 miles out.
- Both sources: add the second model pass and retest. Neither source meets the launch gate on matching rules alone, and 26 checks are too few to pass it.
- Category filters on Viator combine as "all of", so search one category at a time.
- Activities without a Viator category (botanical gardens) need the model pass or are not shown.

## Model pass test, 2026-11-29

Nine cities not in the first test (Dayton has no Viator destination and no Giftory collection), 20 activities each. Rules, then a distance check, then a model pass.

| Measure | claude-opus-5-5 | claude-haiku-5-5 |
|---|---|---|
| Pairs with a card, of 180 | 67 | 68 (55 the same listing) |
| Hand-checked right | 64 of 67 (95.5%) | 66 of 68 (97%); 63 if three loose cruise matches count as wrong |
| API cost of the run | $0.62 | $0.02 |

The gate is 48 of 50 (96%). The larger model lands just under it. The cheaper one passes only if a sunset cruise without sails counts. No gift cards appeared.

Misses and the fix for each:

- A golf lesson about 45 miles out, and one listed only as "in Florida" (both Giftory, which gives no coordinates). Resolve the town named in a Giftory listing to a distance, and drop listings with no usable location.
- A cannabis-themed painting class. Add a content rule for cannabis and other adult themes.
- Cruise wording: define the activity as a sunset cruise, or require sails.

Checks were made by Claude from titles and the start of each description, so they are not independent of the model pass. See `experience-card-check-2026-11-29.md` for every card with a link. A sample of 30 rejected listings showed no clear losses, with some strict calls (outdoor escape games, a food walking tour refused as a walking tour).

Of the 67 cards, walking tours appeared in 9 of 9 cities, brewery tours in 8, cooking classes and food tours in 7, painting in 6 and escape rooms in 5. Laser tag, go-karting, live music and sunset sailing had none.

Use claude-haiku-5-5 for the live pass, subject to a latency test and a fresh accuracy run after the fixes.

## Built, 2026-11-29 (branch `feature/verified-experiences`, not merged)

The finder now follows the rule for Viator. On cities used in no earlier test, the finished code was hand-checked at 67 of 70 right, just under the 96% gate on the full set. The three misses (two "brew" tours without working breweries, one sail with no sunset) led to tighter rules that have not been scored again. No gift cards or wrong-state results appeared in that set; an earlier run had offered a Tijuana day trip, which is now rejected. Matching by Viator category alone was dropped, so fewer pairs get a card: 16% to 31% across the new city groups, smaller markets lowest.

`VIATOR_API_KEY_LIVE` is saved in Vercel (Production and Preview). Each listing's pass or fail is remembered for 30 days.

## Final rules scored, 2026-11-29

57 cards from 23 cities used in no earlier test: 55 right (96.5%), which passes the 96% gate by one borderline card (54 of 57 would fail). First 50: 48. No gift cards or wrong-state results. Only 57 of 460 pairs got a card; Omaha, Grand Rapids and Virginia Beach got none (Virginia Beach had timeouts; Omaha and Grand Rapids have almost no matching listings). 9 pairs timed out. Misses: a sail offered as a live music show, and a cooking class that refuses single bookings. The same sail also appeared as that city's sunset cruise, and nothing yet stops one finder run showing a listing twice. Cards: `experience-card-check-final-2026-11-29.md`.

Why the other pairs got none (same 460, traced stage by stage):

| Where it dropped out | Share |
|---|---|
| Viator returned no listing for that activity in that city | 68% |
| Got a card | 12% |
| Listings in the category, but no title naming the activity | 8% |
| Too few reviews or rating under 4.0 | 6% |
| Rejected by the model pass | 3% |
| Over budget, blocked, too far or based elsewhere | about 2% |

The three misses were then fixed (one card per listing, single-booking refusals read from descriptions, live music must be a show). These fixes have targeted tests only, not a new accuracy score.

## Phases

### 0. Pause finder experience cards (now)

- Finder recommends physical gifts only.
- Hide the "experiences or physical gifts" question, so nobody can ask for something we won't show.
- Swap the experience example on the home page for a product.
- Saved lists keep working.

Cost: PostHog showed 5 finder clicks to Viator, all between 8/26 and 9/2, and we have seen no booking. Risk: the Giftory application says experiences are a regular part of the finder, and a reviewer may look while they are paused. Guides still show experiences.

### 1. Finish testing the live Viator API

Done: production key saved as `VIATOR_API_KEY_LIVE`; 20 by 10 test run; first hand check.

1. Done: model pass and distance check run on fresh cities (see above). After the fixes, rerun on new data against the launch gate.
2. Ask affiliateapi@tripadvisor.com whether a Basic Access integration needs certification before going live, and whether any rules restrict indexing of API content. Send only with Daniel's OK.
3. Add the key to Vercel when we build.

If the checks cannot pass the launch gate, experiences stay paused for Viator and we reassess.

### 2. Build verification into the finder

- Ask "Where do they live?" before generating, prefilled and editable. No city means no experience cards.
- For each experience idea, search the destination, filter by the checks, and have a second model pass reject listings that don't deliver the activity.
- Generate enough spare product ideas to fill any dropped slot.
- If someone wanted experiences and none pass, say so plainly and show gifts.
- Changing the city on a card runs the check again.
- Time limit on the lookup (start at 3 seconds). If it runs out, show a gift.
- Log every idea that fails, with city and activity. That list is the real gap report.

### 3. Add Giftory (after approval)

- Daily sync of their product feed through Awin, with the exclusion filter applied.
- Every city where they have a matching listing.
- Use a verified Viator product first. Use Giftory where Viator has none. This replaces the earlier by-activity routing table, which was only needed because we could not score Viator live. Revisit the order once Giftory answers on rate and returning customers.
- Keep Giftory links out of the results email unless they approve it. Their terms require approval for email.

### 4. Guides (after the 12/7 search check)

Guide experience links carry no city, so they cannot meet the place check. Options: add a "find it near them" city box that runs the same verification, or remove the picks. Until then, replace or remove the picks the link audit rated weak. Keep API product content out of server-rendered guide pages until the indexing question is answered.

## Gates

| Gate | Pass condition | If it fails |
|---|---|---|
| Launch | At least 48 of 50 hand-checked cards correct. Zero gift cards or wrong-state results | Stay paused, fix, retest |
| Monthly | 30 live links re-checked, at least 95% correct | Pause that source |
| Business | Existing limit: under 20 clicks combined from the first two experience programs by 1/31 means we add no more | Hold at two programs |

The share of ideas that survive the checks gets reported, but it is not a pass condition. A low share means fewer cards, not worse ones.

The 1/31 date may leave little time after launch. Moving it to 60 days after launch is Daniel's call.

## Unknowns

- Whether the fixes hold up on new data, and how much time the live checks add to a finder run.
- 25 of the 53 Viator cards had no coordinates, so their distance rests on the model pass.
- Viator's own API documentation page refused our fetch. The certification page suggests launch approval and a restriction on search indexing; neither is confirmed.
- Giftory approval, commission rate, and the returning-customer rule.
- Some activities will have nothing anywhere in a given city. Those cards will not appear.

## Sources

- https://partnerresources.viator.com/travel-commerce/technical-guide/
- https://partnerresources.viator.com/travel-commerce/affiliate/basic-access/golden-path/
- https://partnerresources.viator.com/travel-commerce/certification/
