# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- Office and field people of 2MG and GetMeds (Philippine pharma distributors): MedReps, team leads, heads, Management, Finance, Dispatch, HR and the Admin, each in their own app of Bishnoi One (Sales Hub, CRM, Field, HR, Books…).
- Field reps (Field app): MedReps whose seat works in the field, on mixed phones and tablets, between clinics, hospitals and drugstores, often on weak signal. Their job each day: visit the doctors and accounts on their tour plan, record each call (why they came, the medicines detailed and how the doctor took them, samples given), plan the next visit, and send the day report. Their leads approve tour plans and expenses and watch the team's day.

## Product Purpose
One system for selling medicines: orders from the customer to Management, Finance and Dispatch; the customers and the work around them (CRM); the field's visits (Field); people and pay (HR). Success for Field: every planned visit done or skipped with a reason, recorded on the spot, with the four field KPIs (calls a field day, coverage and frequency, tour plan kept, sales from their area).

## Positioning
The visits, the orders and the customers live in one record: a visit knows the customer's refill day, their orders this month and their class (A 4, B 2, C 1 visits a month), so the day's route can be ordered by what matters.

## Operating Context
- The tour plan (a month of days, each a town and the people to see) is sent to the team lead and approved.
- A day starts with "Start working" (the town and the phone's place), visits are checked in and out at the place (distance from the clinic's pin), and the day ends with a day report and an evening huddle.
- Samples and gifts come from the rep's own stock; expenses are claimed and approved.
- Philippine terms: Dr. / Dra., PRC number, towns and provinces, Manila time.

## Capabilities and Constraints
- Visit data the system stores: day, status (planned, done, skipped, missed), check-in time and place, distance from the pin, done time, objective (one of the company's call objectives), medicines detailed with a reaction (will prescribe, prescribes, needs info, not interested), notes, next visit day, skip reason (not available, busy, clinic closed, out of town, rescheduled, other), working with, priority, photos, samples given, orders taken.
- Visit documents (15 Dec): a rep adds photos or files to a visit either by taking a picture right in the app (the phone or tablet camera) or by uploading one already on the device; both go through the file store and stay on the visit.
- React web app, phone-first for Field; the same app serves desktop. Tailwind, lucide icons, Poppins.
- Keep the server load small: lists capped, work done on the device where possible.

## Brand Commitments
- Name: Bishnoi One; each app (Sales Hub, CRM, Field…) is part of one family: same name, fonts and parts.
- Field is "its own tool, same family" (the developer, 15 Dec 2026): phone-first, its own look for the field.
- Quality bar named by the developer (15 Dec 2026): Veeva CRM's call report (detailing, samples, compliance) together with Uber Driver / Grab's one-job-at-a-time, route-led, big-status, almost-no-typing flow.
- Language: plain, simple English; no jargon (no KOL/KBL in screens).

## Evidence on Hand
- Practice copy with sample field reps (sample.rx@getmeds.ph and others), their tour plans, visits and doctors.
- No real photos of reps or clinics; do not invent customers, numbers or claims for screens that ship.

## Product Principles
1. One job at a time: the screen shows the next thing to do and one button for it.
2. Record at the place, in seconds: picks over typing, nothing asked twice.
3. The plan is the route: the tour plan and the customer's state order the day, not the rep's memory.
4. Every visit ends known: done, or skipped with a reason; nothing silently missed.
5. Same family: Field looks like itself, but its parts and words match the other Bishnoi One apps.

## Accessibility & Inclusion
Used outdoors in daylight on small and mid-range screens: large touch targets, strong contrast, readable type at arm's length.
