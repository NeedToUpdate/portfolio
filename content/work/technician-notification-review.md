---
title: "Late Technician Notifications: Root Cause Review"
date: "2026-12-20"
techs: ["azure", "containers", "legacy"]
keywords:
  [
    "architecture review",
    "root cause analysis",
    "customer notifications",
    "legacy integration",
    "field service",
  ]
impact: "Reviewed a planned fix for late technician notifications and traced them to a different cause. One 60-second check replaced planned changes to two legacy systems."
priority: 3
category: systems
role: "Architecture design and technical oversight"
previewImage: "/images/technician-notification-review.svg"
previewImageAlt: "The existing path runs from the field service system through the legacy integration and the legacy CRM to the email system. A new notification service sits on that path and passes every update through. The legacy call to the email system is disabled. The new service holds each on route message for 60 seconds, checks the job again, and sends it to the email system itself."
related: ["/work/integration-platform", "/work/customer-offers-legacy-platform"]
context:
  - term: "Client"
    value: "Large Canadian home services company"
  - term: "Scope"
    value: "Field service notifications"
  - term: "Change"
    value: "One new service, one 60-second check"
  - term: "Legacy impact"
    value: "One notification call disabled"
comments:
  - question: "What made you question the explanation before you'd even seen the architecture?"
    answer: |-
      There's a bit of psychology to working with legacy systems. Spend enough time with them and you start to get a sense of the engineering culture that existed ten or fifteen years before you arrived.

      From what I'd seen elsewhere in the company, the prevailing attitude at the time was to build the simplest thing that worked and move on.

      In a way, I was getting to know the ghosts of developers who came before me. I would have been genuinely surprised to find a queue. My bet was that someone had written the equivalent of a single “if” statement. If the status changes to “on route,” send the message.
  - question: "How did you decide how long to wait before sending the notification?"
    answer: "We tested how long status updates took under peak load. We picked a delay that gave a technician's next update enough time to arrive, while still giving customers advance notice, even if the technician was only five minutes away."
---

## The problem

Customers of a large Canadian home services company were getting “technician on the way” notifications hours after the appointment was finished. The timing issues seemed to line up with outages in the field service system, so the team assumed messages were piling up during downtime and then firing after recovery.

The team was already designing a fix when I joined, tracking outages in the field service system and carrying that information through every message.

They had asked me to sit in on a single meeting to review the proposed solution for correctness and efficiency. The notification linked back to the self-service portal my team managed, so the problem was familiar.

## The stakes

The proposed fix would have meant changes to two legacy systems and added more complexity to an already complicated integration.

We'd heard the same complaints from customers on days when the field service system was running perfectly well. Even if the proposed fix worked exactly as intended, we'd still have a problem to solve. Sooner or later, we'd end up back where we started.

## The constraints

When a technician marked a job as “on route,” the same update that triggered the customer notification also set other business processes in motion. The team no longer knew exactly how some of those processes worked.

We needed a way to stop the message from going out while letting the rest of the workflow run as usual.

## The solution

After reviewing the architecture diagrams and walking through the app with a planning supervisor, I couldn't find a single queue. There was nowhere for a backlog of messages to form.

What had piled up was work. Once the field service application came back online, technicians caught up on their outstanding jobs. Even a moment spent in “on route” was enough to trigger a notification.

The developers placed a new service between the field service system and the existing integration, then added a 60-second grace period for the “on route” notification.

After a minute, the service checked the job again. If it was still marked “on route,” it sent the notification. Otherwise, it discarded it.

The integration stayed as it was, apart from disabling its notification call. The new service took over that one call.

## Decision points

| Decision | Options | Why this path |
| --- | --- | --- |
| How to handle late notifications | Track outages and introduce new procedures for technicians, or apply a single grace period | Both situations triggered the same behavior. A single check covered both at the cost of delaying legitimate notifications by a minute. |
| Where to implement the check | Modify the existing integration or introduce a separate service | A separate service gave us one more component to maintain, but let us change the notification behavior without disturbing the other business processes. |

## The result

The fix was tiny, but it helped move the company toward its long-term goal of retiring the legacy platform and moving those responsibilities to Azure. By building the notification service directly into that target architecture, the developers advanced the migration without disturbing the existing workflow.

The service also gave the team visibility into their field operations they'd never had. Every job status change passed through a service they understood and controlled. Information that had been buried in a legacy system was now available to build tools that would otherwise have been out of reach.

## What this proves

When another team asks me to review a solution, I give the problem itself just as much scrutiny. Even a well-designed solution can be unnecessarily complicated if the assumptions behind it go unchallenged.

Some of the most valuable work I do as an architect happens before anyone writes a line of code. Sometimes that means helping a team realize how much less they actually need to build.
