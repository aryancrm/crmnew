# Places first: the Philippines as a hierarchy, and territories built on it (plan, 30 Nov 2026)

Aryan, 30 Nov: "Keep the old classification (the HQs) only as a template. I asked my boss: a big
region, and inside it a small place made the HQ: one man covers all of UP, but the HQ is named
Lucknow, so only Lucknow's name shows. I don't like the classification they made. Tell me something
better. India has 28 states, districts inside them, cities inside those; every city has doctors and
hospitals. Make that hierarchy for the Philippines."

## 1. What is wrong with the HQs today

- **A name, not an area**: "HOS | BAGUIO" covers Baguio, Ilocos and La Union, but only "Baguio"
  shows; Javed's HQs are named after hospitals (SL NORTH, EAST AVE, TAFT) and have no area at all.
- **Typed towns, not places**: an HQ's towns are words ("Cebu North", "Davao South") the system
  can't always read; a customer's town is typed too.
- **Overlaps can't be seen**: Javed's TAFT and Vanessa's PASAY both sit on Manila; nothing shows it,
  and a town in two HQs places a new customer in neither.

## 2. The hierarchy (the government's own list, already in the CRM)

**Region → Province → City / Municipality** (PSGC, 3Q 2026: 18 regions, 82 provinces with Metro
Manila's 4 districts, 1,642 cities and municipalities; each has its official code). Barangays can
be added later if a city ever needs splitting (see question 2).

Every customer gets **one exact place**: the city or municipality of their address (a hospital's,
a clinic's, a pharmacy's, a patient's). From it the CRM knows its province and region by itself.
A doctor's place is his clinic's; the hospitals he works in have their own places.

## 3. Territories on top of places

A **territory** is what an HQ really is: **a team's area, made of whole places** (regions,
provinces, cities), with **a base city** for its name and office, and **its seat** (the person
today, who changes; the territory stays).

- Shown by what it covers, never by one name: **"BAGUIO · Benguet, Ilocos Norte, Ilocos Sur, La
  Union"**; "UP, based in Lucknow" reads "Lucknow · all of Uttar Pradesh".
- **Inside one team a place belongs to one territory only** (the CRM refuses an overlap and shows
  it); a place no territory of the team covers shows as **"Not covered"** for its head.
- **Across teams overlap is normal**: Rx, Hospital and Business all work Cebu. That is the master's
  lines (MASTER-PLAN.md): each customer is covered once per team.
- For a doctor, a team may divide **by hospital** instead of by town (Javed's way today: St. Luke's
  BGC's doctors are SL SOUTH's): a territory can hold hospitals too, and a doctor goes by his
  hospital first, else by his clinic's town (question 1).

So the division is: **customer → place (city) → for each team, the territory holding that place (or
his hospital) → its seat → today's person → their lead → their head.**

## 4. Screens

- **Places**: Region → Province → City, each with its doctors, hospitals and patients, and which
  territory of each team covers it; "Not covered" per team. On the map (built) and as a list.
- **Edit territories** (Javed for his, Vanessa for hers; the CEO all): pick regions, provinces,
  cities (and hospitals) on the map or the list; the base city; the seat. Overlaps inside the team
  refused with where they are.
- **Every list and figure** (the Directory, Headquarters, Sales vs target, the master) shows the
  territory by what it covers, and filters by region, province and city.

## 5. Moving over (the old HQs as the template)

1. Each old HQ becomes a territory with its name as the base city and its typed towns read into
   places (the CRM's place reader already reads most: "Baguio | Ilocos | La Union"); what it can't
   read ("Cebu North", "Davao South") is listed for Javed and Vanessa to set on the map.
2. Javed's hospital HQs get their hospitals (SL NORTH = St. Luke's QC…) and the towns around them,
   as he decides.
3. Every customer's typed town read into a place; whatever can't be read waits in "Place to set",
   never guessed.
4. Each step a one-time data step, so local and live stay the same; old orders keep their credit.

## 6. Questions for Aryan

1. **Javed's doctors: by hospital or by town?** A doctor at St. Luke's BGC: SL SOUTH's because of
   the hospital (as Javed's HQ names say), or the territory of his clinic's town?
2. **Is the city small enough?** Or must a big city (Quezon City, Manila) be split by barangay
   between two people?
