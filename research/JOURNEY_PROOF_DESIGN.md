# Showing you are on the same train without showing your ticket (design only)

Nothing here is built. It answers research question X9: how little could a rider reveal and still take part?

## Today, in the demo

The rider gives a reference **and** a personal code to the server. The server learns the exact booking. Other riders learn nothing.

## What a real service would need to know

1. This person holds a confirmed berth.
2. On this train and date, in this coach, for these stops.
3. Only once: one booking must not become two accounts.

It does **not** need a name, age, phone number, booking number or fare.

## Idea

The railway, or whoever issues tickets, signs a small digital statement for the rider's phone: train run, coach, berth, stops, valid until. The phone shows only the parts a service asks for.

| Step | Who learns what |
|---|---|
| Issue | The issuer already knows the booking. It does not learn where the statement is used |
| Enter | The service sees the run, coach, berth and stops, and a one-time number made for this service and this run |
| Again | The same booking gives the same number for this run, so a second account is noticed. On another run it gives a different one, so trips cannot be linked |
| Cancel | The issuer publishes a short list of cancelled statements. The service checks it without asking about anyone in particular |

Existing building blocks: selective-disclosure credentials (such as SD-JWT or BBS signatures) and per-service pseudonyms. Which one fits is an open question.

## What it would not solve

- Someone who lends their phone or sells their account.
- A service that keeps the berth and watches who sits there. Coach and berth together still point to a person on the train.
- **It needs an issuer.** Without the railway's agreement no such statement exists, and this project must not pretend otherwise. That is why it stays a design.

## Result

By this design a service would hold four facts instead of a full ticket, and could not link trips. No booking reference is revealed. Untested, and not reviewed by a specialist.
