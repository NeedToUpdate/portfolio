---
title: "Self-Service Platform Consolidation"
date: "2026-11-01"
techs: ["nextjs", "typescript", "capacitor", "legacy"]
keywords:
  [
    "platform consolidation",
    "self-service portal",
    "legacy modernization",
    "capacitor mobile app",
    "web and mobile consolidation",
  ]
impact: "Consolidated separate self-service websites and mobile apps onto one Next.js portal. The team now builds a feature once and maintains it in one place."
priority: 2
category: systems
role: "Led engineering and architecture"
previewImage: "/images/self-service-platform-consolidation.svg"
previewImageAlt: "A customer reaches one Next.js customer portal through the web, an iOS app, or an Android app. Capacitor wraps the portal for both mobile apps. The portal holds service, billing, and booking sections, with one set of prompts shared across all of them."
related: ["/work/billing-portal-rebuild", "/work/customer-offers-legacy-platform"]
context:
  - term: "Client"
    value: "Large Canadian energy and home services company"
  - term: "Scope"
    value: "Self-service web, iOS, and Android"
  - term: "Approach"
    value: "One portal, wrapped with Capacitor"
  - term: "Outcome"
    value: "Build once, maintain in one place"
comments:
  - question: "When you consolidate multiple platforms, how do you decide what's worth carrying forward?"
    answer: "I start by asking why each step exists. The business assumes customers have to re-enter their address because the website can't retrieve it. The developers assume the business needs customers to confirm it. But if all you need is confirmation, why make someone type their entire address again?"
  - question: "When should you prioritize a migration over building new features?"
    answer: "Why choose? It's a false dichotomy. By challenging what needed to be carried forward, we made room for new features within the migration itself. And by consolidating the platforms, every new feature reached a wider audience with the same development effort."
---

## The problem

A large Canadian energy and home services company had a problem with its customer-facing products. Over time, it had built each self-service capability on a different tech stack. Some applications had become difficult to support because the original developers had left, taking much of the business context with them.

Customers booked service appointments through one portal and paid their bills through another. When marketing emailed customers a link to book an appointment without signing in, it sent them to a third application with its own infrastructure.

The result was a disjointed customer experience. Customers who switched between the website and the mobile app could find that a feature they relied on in one was missing from the other.

## The stakes

Customers who couldn't complete a task online often turned to the call center. Every extra call carried a cost. Frustration with the digital experience also surfaced in public reviews, damaging the company's reputation.

Missing features carried a financial cost of their own. A customer using the mobile app had no way to enroll in pre-authorized payments or update their credit card. Every missed opportunity to do so increased the risk of a late or failed payment.

## The constraints

The company couldn't afford to update all four channels at once. On mobile alone, the iOS and Android apps had drifted apart. The budget didn't cover a full redesign of the mobile experience and a separate rebuild for each platform.

Updating the legacy applications in place carried its own risk. When the original developers left, much of the knowledge needed to maintain those applications went with them. Too few people still understood how to change them safely.

## The solution

We chose the existing service portal as the foundation for all self-service applications. It was already built with Next.js and TypeScript, both widely used and well understood.

That mattered for a company that had already seen what happens when the people who understand a system leave.

We consolidated the standalone websites into the portal, including the [billing portal](/work/billing-portal-rebuild), and used Capacitor to run the same application on iOS and Android. The team could now build a feature once and maintain it in one place.

## Decision points

| Decision | Options | Why this path |
| --- | --- | --- |
| Mobile development | Build separate native apps or wrap the existing portal with Capacitor | Capacitor let our Next.js and TypeScript engineers reuse the portal. We had no Swift or Kotlin developers and no budget for two native builds. For simple account tasks, the extra performance and platform-specific design of native apps didn't justify the cost. |

## The result

Customers now have access to the same features regardless of where they enter the portal. Previously, customers who went straight to billing never saw the prompt to enroll in pre-authorized payments. It appeared only on the service portal.

The same prompt now reaches customers whether they come to pay a bill or book a service visit. The team has since added prompts to verify account details and claim eligible offers. Each prompt works across the portal without a separate version for each site.

## What this proves

Rebuilding the mobile apps would have brought them up to date. The next feature released on the website would have started the same problem all over again.

My role was to find a way to keep those applications in step within the company's budget. As a team, we made each investment in the website an investment in mobile as well.
