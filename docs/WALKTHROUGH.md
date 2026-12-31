# A five-minute walkthrough

Say the words in quotation marks, or your own. Everything shown is made up.

**Before you begin.** Run `npm start` and open `http://127.0.0.1:4310/replay`. Keep the [results](RESULTS.md) open in another tab.

## 1. The problem (30 seconds)

"On a train, people often want another berth. Today they walk around and ask. That fails when no two people want each other's place. This is a simulation: no real trains, no real passengers, and it never changes a ticket."

## 2. Three people, no pairs (45 seconds)

Go to **Three people who cannot swap in pairs** and press **Work it out**.

"Pairing helps nobody here. A circle of three helps all three. On the left of the table is what I expected, written before the engine existed. On the right is what it worked out just now."

## 3. The obvious answer is wrong (45 seconds)

Next case, **Work it out**.

"Taking the first good pair helps two people and blocks four. The engine looks at the whole coach before it chooses. B stays put, and is no worse off."

## 4. Someone gets on later (45 seconds)

"B leaves halfway. If A simply takes the berth, two people hold one berth for the rest of the trip. So the rule refuses. An experiment, off by default, lets them swap for the shared part and then go back."

## 5. Yes, said in a tunnel (60 seconds)

Press **Next step** six times, slowly.

"The phone has no signal and its clock is wrong. The yes is saved, but never shown as agreed. The plan changes meanwhile. The old yes is thrown away, and the rider is asked again."

## 6. Do not trust me (45 seconds)

Load the decision, change one number, watch it be refused.

"The proof is checked by separate code that shares nothing with the engine."

## 7. What I found, including the bad news (45 seconds)

Open the results.

"With everyone saying yes, circles of up to four always did at least as well as pairs. But when one in five refuses, they do worse, unless the search runs again without those who said no. That is why it does. And if only one rider in twenty takes part, most trains help nobody."

## To show the whole product

Open `http://127.0.0.1:4310`, choose the example, and finish a swap with the computer as the other rider. For two people, use `/control` and send the second rider's link to a private window. Staff work is at `/staff`.

## If something goes wrong

- The showcase needs no server. `npm run build:showcase` makes a copy that runs on its own.
- **Replay this case** starts any case again. The same case always gives the same answer.
- `npm run walkthrough` shows a full swap in the terminal.
