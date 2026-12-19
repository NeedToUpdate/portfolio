---
title: "Customer Offers on a Retiring Platform"
date: "2026-07-01"
techs: ["nextjs", "typescript", "legacy"]
keywords:
  [
    "minimum viable release",
    "legacy system reuse",
    "adapter pattern",
    "incremental delivery",
    "feature flags",
  ]
impact: "Put offer redemption on the customer website in three weeks by reusing routes on a platform due for retirement. The business passed its annual target in November."
priority: 1
category: systems
role: "Led engineering and delivery"
previewImage: "/images/customer-offers-legacy-platform.svg"
previewImageAlt: "A customer reviews and claims an offer on the customer website. Two generic API calls, check eligibility and apply offer, pass through an adapter to the unchanged legacy routes. A dashed box marks the new offers engine, which will connect to the same adapter later."
related: ["/work/technician-notification-review", "/work/self-service-platform-consolidation"]
context:
  - term: "Client"
    value: "Large Canadian home services company"
  - term: "Timeline"
    value: "3 weeks, planning through QA"
  - term: "Scope"
    value: "One offer, start to finish"
  - term: "Outcome"
    value: "Annual target met in November"
comments:
  - question: "When does it make sense to build on a system you're planning to retire?"
    answer: |-
      You keep the target state in mind, but you can't forget about the intermediate states. Depending on the size of the system and the complexity of the organization, you may go through several intermediate states before you get there. Some you couldn't possibly anticipate when you started. Priorities change, and the business still needs to move forward in the meantime.

      There's nothing wrong with taking a step back if it lets you take two forward right after.
  - question: "How much should you build before putting something in front of customers?"
    answer: |-
      Customers have never seen your roadmap. What you consider an unfinished product might be perfectly complete for them.

      I have two requirements. The product doesn't have to be feature-complete, but every feature you ship should look and work like a finished product. You also have to be able to measure how customers use it.

      Where are customers dropping off? Are they repeatedly clicking something that doesn't respond? How many actually complete the flow?

      You can always build more, but if you don't know what customers are doing with what you've already built, how do you know what to build next?
---

## The problem

By midyear, a large Canadian home services company had reached just 10% of its annual target for offer redemptions. Other projects had taken priority, leaving the company with six months to close the gap.

Customers who regularly visited the company's website to manage their accounts had no way to see or claim offers they were eligible for. Those offers were available only through a legacy mobile app that very few customers used. The app processed offers through backend routes on a platform the company planned to retire.

## The stakes

Offer redemptions were a key performance indicator for the customer experience team and its leadership.

At the current pace, the company was on track to finish the year at just 20% of its target. Every month that passed made closing that gap increasingly difficult.

## The constraints

We didn't have time to build something substantial ourselves. The architects were understandably reluctant to add another dependency on the platform they planned to retire.

Another team was already building a new offers engine. Waiting for it put the annual target at risk, and our team had neither the time nor the incentive to duplicate that effort.

## The solution

After consulting with the team, we found that the mobile app's backend routes would be easy to reuse.

We built a lightweight front end for offers on the website. A small red dot drew eligible customers' attention to an offer they could review and claim without leaving their account.

The website used one API call to check eligibility and another to apply the offer to the customer's account. On the backend, we used the adapter pattern to translate both calls into requests the legacy platform understood.

The first release supported one offer at a time. To switch offers, we only had to change the offer code behind the API.

When the new offers engine becomes available, we can connect it to the same API without changing the front end.

## Decision points

| Decision | Options | Why this path |
| --- | --- | --- |
| Offer processing | Wait for the new offers engine or reuse the legacy routes | The new engine had no confirmed release date. Reusing the legacy routes gave the business more time to reach its annual target. |
| Scope | Build the full offers experience or support one offer from start to finish | Customers only needed to review and claim a single offer. Supporting multiple offers would have added work without changing what customers could do at launch. |

## Rollout

We put every change behind feature flags, allowing a gradual rollout and A/B testing between flows.

Over two months, we analyzed click-through rates and made four additional releases to improve the customer experience.

By the end of the rollout, the click-through rate had tripled.

## The result

Our first release took three weeks from planning through QA. We spent just one of those weeks writing code. The mobile app's backend routes were already running in production, so we could focus testing on the new web experience. The rollout went smoothly.

By mid-December, the new offers engine had slipped down the priority list and still hadn't launched. Had we waited for it, customers still wouldn't have been able to claim offers on the website.

We reached our annual target for offer redemptions in November. By mid-December, we were 33% above it.

At this pace, it's expected that we'll comfortably exceed next year's higher target without further development.

## What this proves

Engineering judgment comes from understanding why a best practice exists and recognizing when the circumstances warrant an exception.

The path to a target state is rarely a straight line, particularly in a large organization where priorities and timelines can change. Part of my responsibility as an engineering leader is to keep that long-term direction in sight while making practical decisions that allow the business to move forward today.
