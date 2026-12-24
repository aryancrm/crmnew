# Geography is the base: the Philippines, its regions, provinces, cities and towns, and every hospital and doctor in them (plan, 30 Nov 2026)

Aryan, 30 Nov: "Everywhere the main hierarchy, the division, stays on geography. The whole
Philippines, inside it 18 regions, inside them provinces, inside them cities and towns. We give
Javed a region and every province in it comes to him by itself. Not exactly that either: a region
has 10 provinces, 5 are Javed's and 5 Vanessa's; every hospital and every doctor of a province is
under whoever has that province. A hospital must sit properly: in this city, this town, this
province, this region, the Philippines, so there is no confusion anywhere. Read the geography
properly, the latest data, how hospitals are there; then the plan."

## 1. The Philippines' geography (read 30 Nov 2026)

**The levels**: Philippines → **Region** (18) → **Province** (82) → **City or Municipality** (149
cities, 1,493 municipalities) → **Barangay** (42,011, the smallest unit; every address names one).
Counts from the Philippine Statistics Authority's Standard Geographic Code (PSGC), the official
list, latest update as of 30 Sep 2025.

**Why Metro Manila looks different**: Metro Manila (the National Capital Region, NCR) is the only
region with **no provinces**. It is 16 cities (Manila, Quezon City, Makati, Pasig, Taguig…) and one
municipality (Pateros), each standing equal to a province. For maps and statistics the PSA groups
them in **4 districts** (First District = the City of Manila; Second, Third, Fourth), marked "not a
province" in its own list. So in our tree **NCR's 4 districts stand in the province level**, and
every region then has the same shape. A few other places are also listed apart in the PSA's list
("not a province": the City of Isabela in Region IX, and BARMM's Special Geographic Area); they sit
in the province level the same way.

**Cities and towns**: a *city* has a charter; a *municipality* is a town. 33 cities are "highly
urbanized" (Cebu City, Davao City, Iloilo City…) and governed apart from their province, but they
stand inside it on the map, so we keep each under its geographic province (Cebu City under Cebu).

**Recent changes** (already in the CRM's list): the Negros Island Region (2024: Negros Occidental,
Negros Oriental, Siquijor, the 18th region); Sulu back in Region IX (July 2025); Maguindanao split
into del Norte and del Sur (2022); BARMM's Special Geographic Area (2024). The PSA updates its list
every quarter; we bring each update in as a one-time data step.

**The CRM has this list today** (`apps/api/src/places/psgc-2026q3.json`, the map's and the town
picker's): all 18 regions, the 82 provinces plus NCR's 4 districts and the 2 "not a province"
entries (88), and all 1,642 cities and municipalities, each with its official 10-digit code. It
matches the PSA's latest counts and changes. **Barangays are not in it yet** (step 1 below).

## 2. Hospitals in the Philippines (read 30 Nov 2026)

- Every hospital needs the Department of Health's **License to Operate**. DOH classifies hospitals
  (Administrative Order 2012-0012): **General** hospitals at **Level 1, 2 or 3** (Level 3 the
  biggest, teaching and training), and **Specialty** hospitals; below them infirmaries, clinics and
  other facilities.
- The DOH keeps the **National Health Facility Registry (NHFR)**: the official master list of every
  health facility, each with **a unique facility code**, its type, its place and its beds,
  downloadable by region.
- PhilHealth publishes its accredited hospitals by level as well.

So **a hospital is known by its NHFR facility code** (one hospital, one code, as a doctor is one PRC
number: never by its name), and its place is the NHFR's: barangay, city, province, region.

## 3. The tree for everything

**Philippines → Region → Province (or NCR district) → City / Municipality → Barangay →**
**the hospital, the clinic, the pharmacy, the patient's home.**

- Every customer gets **one exact place**: its city or municipality (and barangay when known). The
  province, the region and the Philippines follow by themselves.
- **A hospital**: its NHFR code and place, its level and beds; the doctors who work there.
- **A doctor**: his PRC number; the hospitals he works in and his clinic, each with its place.
- **A patient**: their home's place; their doctor.

## 4. Dividing by geography (as Aryan explained it)

1. **A business gets places.** Javed's (Prescription), Vanessa's (Hospital) are given places: a
   whole region, or some of its provinces, or some cities. A region given brings **every province
   and city in it by itself**; a province given to the other business inside that region is carved
   out of it. **The narrowest wins** (a city over its province, a province over its region).
   Example: Region VII has Bohol, Cebu and others: Cebu to Javed, Bohol to Vanessa: **every hospital
   and every doctor in Cebu is Javed's, every one in Bohol Vanessa's.**
2. **Inside a business, the head divides the same way**: his places into territories (a seat each).
   A territory is shown by what it covers ("Cebu · Cebu City, Mandaue, Lapu-Lapu…"), with a base
   city for its name; never a single town's name for a whole area.
3. **The seat's person today works it**; when people move, the territory stays.
4. **No place is in two territories of one business**, and none is left without one: the CRM
   refuses an overlap and lists every place not covered ("Not covered: 14 municipalities in
   Bohol"), so nothing is ever unclear.
5. So for any customer: **its place → the business holding that place → the territory → today's
   person → their lead → their head.** Every screen, list, figure and sale reads it from there.

## 5. Moving over (the old HQs as the template)

1. **Barangays**: bring the PSA's barangay list into the CRM (42,011, each under its city).
2. **Hospitals**: bring the NHFR's hospitals (code, name, level, beds, place); tie our hospital
   customers to them by code (a match checked by a person when only the name agrees).
3. **Places of customers**: read every customer's typed town into its city code with the CRM's
   place reader; what it can't read waits in "Place to set", never guessed.
4. **Businesses' places**: Aryan gives Javed and Vanessa their regions or provinces; each old HQ
   becomes a territory of whole places with its old name as the base city; Javed's hospital-named
   HQs (SL NORTH, EAST AVE, TAFT…) become the cities their hospitals stand in.
5. Every step a one-time data step (local and live the same); orders already made keep their credit.

## 6. Screens

- **Places**: the tree (Philippines → Region → Province → City → Barangay), each with its
  hospitals, doctors, patients and who holds it in each business; and the map (built).
- **Give places** (the CEO): which business has which regions, provinces, cities.
- **Territories** (each head): split their places among their seats; overlaps and gaps shown.
- **Every list** (the Directory, the master, Headquarters, Sales vs target) filters by region,
  province, city; each row says its place in full.

## 7. To confirm with Aryan (so the plan is his)

1. **Is it one business per place for doctors and hospitals?** In a province given to Javed,
   Vanessa has no hospital and no doctor at all (and the other way round)?
2. **Who is not divided by place?** Subir's drugstores, distributors and chains, the Online desk's
   patients (MD Telesales), Bidding's government buyers: they keep their own way? (A guarantee letter
   is only how an order is paid and processed, not a business: Aryan, 30 Nov.)

## Sources

- [PSA: Third Quarter 2025 PSGC Updates](https://psa.gov.ph/classification/psgc/node/1684080966); [PSGC summary](https://psa.gov.ph/classification/psgc/summary)
- [Administrative divisions of Metro Manila](https://en.wikipedia.org/wiki/Administrative_divisions_of_Metro_Manila); [PSA: NCR](https://psa.gov.ph/classification/psgc/citimuni/1300000000)
- [Republic Act 12000 (Negros Island Region)](https://lawphil.net/statutes/repacts/ra2024/ra_12000_2024.html); [PSA press release, June 2024](https://psa.gov.ph/system/files/scd/Press-Release-June2024PSGC.pdf)
- [DOH AO 2012-0012, hospital classification](https://legaldex.com/laws/rules-and-regulations-governing-the-new-classification-of-hospitals-and); [NHFR guidelines](https://legaldex.com/laws/guidelines-on-the-implementation-of-the-national-health-facility-registry); [PhilHealth accredited hospitals](https://www.philhealth.gov.ph/partners/providers/facilities/accredited/HOSP_053125.pdf)

## 8. My recommendation (Aryan, 30 Nov: "leave my opinion aside, think for yourself how to build it so we cover the whole country")

**1. Know the whole country first, then divide it.** Three master lists, each from an official
source and each entry with one unique number:
- **Places**: the PSA's list (have it; add barangays for addresses).
- **Hospitals**: every hospital in the DOH's registry (its facility code, level, beds, place),
  whether we sell to it or not. Today we only know the ones that bought.
- **Doctors**: by PRC number, with each hospital or clinic he practises in. Built from what we have
  (Zoho, the field), growing with every visit.
Then "covering the country" becomes a number: per province, how many hospitals exist, how many we
visit, how many buy.

**2. Every customer stands at one exact place** (city or town, picked from the list, never typed).
Old customers are read into places; what can't be read waits in "Place to set".

**3. Divide by line, not by place alone.** Each line sells something different to someone different:
- **Hospital** (Vanessa): the hospital as a buyer (POs, formulary). By the hospital's place.
- **Rx** (Javed): the doctor as a prescriber, and the patients he sends. By the place of the
  hospital or clinic where he practises.
- **Business** (Subir: B2B, CLIDP), **MT**, **Bidding**: by account (a chain buys centrally); the
  place is only for reports.
- **Online desk**: by enquiry, not by place. (A guarantee letter is how an order is paid and
  processed, never a business of its own: Aryan, 30 Nov.)
So the same province can have a Hospital territory and an Rx territory: no clash, because each
covers its own customers and its own sales. A big hospital becomes one **account** with two people
on it (Vanessa's CHC for the hospital, Javed's for its doctors), each seeing the other's work.
I don't recommend splitting provinces between Javed and Vanessa: each would then have to do both
jobs in their provinces.

**4. Inside a line, territories are made of whole places**: provinces by default; cities and towns
only where a province is split (Metro Manila, Cebu, Davao). No overlap inside a line; every gap
shown. A territory's name is its base city, but it always shows what it covers.

**5. Where a line has nobody** (Rx is in Metro Manila, Cebu and Davao only), a rule per place says
who holds it meanwhile: the line's head, or the other line's person there. One setting per place,
seen on the map, changed when someone is hired.

**6. One screen for the country**: the map of provinces coloured by coverage per line (hospitals
existing / visited / buying, doctors known, sales vs target), opening to the province, its cities,
its hospitals and doctors. This is where expansion is planned.

**Order**: (1) places with barangays, the hospital registry, every customer's place; (2) territories
of whole places per line, old HQs moved over, overlaps and gaps shown; (3) the country map and the
master, the directories reading from it; (4) credit and lists switched to the territories, history
kept.

## 9. Aryan's way (30 Nov, evening): the map is the base, built in phases

"Not your plan. A map everywhere: Javed's map with the areas he covers, and dots: hospitals, doctor
referrals, patients. Geocode everything. Provinces are divided between Javed and Vanessa (that is
the clashes' cause). A doctor buying onco goes to Javed, hematology or anesthesia to Vanessa, but
not a hard wall (Javed's MedRep may take an anesthesia order). The hierarchy of which area is
under whom is kept. Work on the map: zoom, see where each hospital is, who bought where. Step one:
the whole Philippines map with the regions marked; put everything into the map: it is the base of
the whole business."

**Phases**
1. **The Philippines map** (built 30 Nov): `/places`, "Philippines map" in Javed's Look up. A real
   map (MapLibre; OpenFreeMap's street map underneath) with the PSA's borders on top: the 18 regions
   in their colours and names; a region pressed opens its provinces (Metro Manila's 4 districts), a
   province its cities and municipalities (cities deeper), a town picked in orange; the trail, the
   list beside the map (Luzon, Visayas, Mindanao; counts) and the search all move the same map; the
   address keeps where one is (Back works, a place can be sent as a link). Files built by
   `apps/web/scripts/build-ph-geo.mjs` from the PSA's boundaries (regions light, provinces and towns
   sharp), loaded a level at a time.
2. **Who holds each place** (built 30 Nov; Aryan: "how would you give the places yourself? it must
   be in someone's control" → "CEO only"; since 25 Dec the company's Admin too, on the Company chart,
   PLAN 54): nothing is given by the CRM itself. On the map, the
   **CEO** opens a region, province or city and gives it to a business (Hospital Division,
   Prescription Business, Sales & Marketing, Modern Trade; never the Patient Assistance Program,
   which is how guarantee-letter orders are processed, not a business) or takes it back; everything inside
   comes with it, except a place given on its own (the narrowest wins). A business's **head** splits
   only his own business's places among his seats (Javed: CEBU NORTH, TAFT…). The map colours each
   place by its business (grey: not given yet), with a legend; the opened place says who holds it,
   whether given on its own or through its province or region, its territory, and its history (who
   gave or split it, when, when it ended). Nothing is deleted (`place_grant`, `place_seat`, migration
   0182). Readable by the CEO, Admin, Management and the leads and heads.
3. **Every customer on the map**: each hospital, doctor and patient geocoded (its address to a point,
   checked against its town); dots by kind (hospitals, doctors by referral and dispense, patients),
   zoom to see each; press a dot for the customer. Drugstores and Subir's other accounts
   (distributors, chains, clinics) get their own colour too. **Patients are counted, not dotted**
   (Aryan, 30 Nov: "won't patients be too many? keep it light"): each town shows its number of
   patients and is shaded by it; a patient's dot shows only once one town is open. On/off switches
   per kind. **Kept light**: the map asks the server only for what is on screen at that zoom
   (counts per town from the server, dots only for the open area, close dots grouped into one
   number), so thousands of customers never load at once.
4. **Sales on the map**: who bought where, by period; each head's map of his areas and figures.

**Phase 3, step 1: every hospital (built 30 Nov, evening).** Aryan: "the ministry's data won't have
every hospital, and our old Zoho data has hospitals; see what is best, plan it and tell me first."
The plan he approved: the **Department of Health's registry is the base list** (every licensed
hospital, by its registry code, whether or not it buys from us); **our own hospitals** (the field
app's 2,059, Zoho's buying ones) come in on the switch day and are **joined to it one by one by a
person** (the screen suggests one in the same town, a person confirms; never by name alone); one
of ours not in the registry stays our own entry with its town; a new hospital is picked from the
registry or added. Built:
- The registry read on 30 Nov (nhfr.doh.gov.ph opens only from the Philippines: read through
  Aryan's Philippine connection): **1,363 hospitals** (Level 3: 125, Level 2: 431, Level 1: 785,
  no level: 22; Government 473, private 890), in 522 towns and 86 provinces. Kept: code, name,
  old names, level, beds, owner, town (PSGC), barangay, street, phone, licence. Manila's districts
  (Sampaloc, Tondo…) are the City of Manila; Sulu's towns are read in Region IX.
  `apps/api/scripts/build-hospitals.mjs` → `apps/api/src/places/hospitals-nhfr.json` (the same on
  this computer and live); `GET /api/places/hospitals` for everyone signed in (public data).
- **The registry gives a town, not an exact spot**, so hospitals are **counted, not pinned**: a
  circle per province over the country and a region, per town once a province is open (pressed: it
  opens); beside the map, the place's hospitals (levels and owners counted, biggest first; a row
  opens its address, phone, old names, code); the search finds a hospital by name, old name or
  code and opens its town; a "Hospitals" switch.
- Next: our own hospitals joined to the registry (switch day); doctors at their hospital; patients
  counted per town.

**Phase 3, step 2: each hospital its own dot, and ours or not (built 30 Nov, night).** Aryan: "press a
hospital and see whether it is ours, whose it is, all of that; and zoomed in, eight hospitals stay
one circle '8', not marked on their own streets."
- **Each hospital at its barangay**: the registry gives a barangay (1,362 of 1,363 match the PSA's
  barangay borders; the last is Sulu's code change), so each hospital stands at its barangay's
  middle, several in one barangay in a ring about 120 m wide. Over the country and a region:
  counted per province; inside an open province: one dot per hospital, bigger by level, filled when
  ours, its name once zoomed in. The registry has no exact street spot; an exact spot set by a
  person on the map is a later step if wanted.
- **A dot or a row pressed opens the hospital**: ours or not first (our customer, its HQ and who
  holds it, 12 months' sales without VAT, invoices, the last one, not paid yet, its doctors in our
  CRM, who joined it and when); then the business and territory its town falls under (from the
  CEO's places and the head's split); address, phone, owner, old names, registry code, licence.
- **Joining ours to the registry** (`hospital_join`, migration 0183): the CEO, Management, the
  Admin, or the head of the business holding the hospital's town finds our hospital customer by the
  name or code he types and presses Join; one registry hospital per customer and one customer per
  hospital; "Not this customer: take it off"; every join and its end kept in the History. A seller
  reads no card.
- Pressed on the copy (as the CEO and as Javed, with test hospitals): dots per hospital in Tarlac,
  a dot pressed, the CEO giving Tarlac to the Prescription Business, the CEO joining, Javed joining
  in his own province and refused in Pasay, a customer already joined shown greyed, take off and
  join again with both in the history, the customer link, close.


**Phase A: the map for everyone, bigger and tidier (built 30 Nov, night).** Aryan: "the map looks
small, give it more screen; the data beside it should show properly, one scrolls far to see it; open
it for the CEO and the MedReps, how their areas show; then use these places everywhere, since people
type them themselves; and who decides each MedRep's area, from where: make a good system, in phases."
- The map and the column beside it fill the screen under the title (nothing scrolls on a 1280×800
  screen); the trail and the key sit on the map (the key starts folded); beside it the search and
  one view at a time: the opened hospital or place, the hospitals, the regions/provinces/towns.
- In the menus: the CEO's Company folder (beside the old Map, which colours by target: kept until
  Aryan says, see below), Management's, the leads' and heads' Look up, and every MedRep in the
  field ("My area on the map", those with the field visits folder; not the office, telesales or
  Online desk sellers).
- A MedRep sees **his own area**: the places his head split to his seat (or a seat he acts in),
  in blue, part-his regions and provinces light blue, the rest grey; he lands on the province that
  holds his places, with each hospital; "My area" lists his places (a press opens each). Inside his
  area a hospital's card shows ours or not and its figures; outside it, only the registry's facts
  ("Not your area"). `GET /api/places/mine`.
- The old CEO Map (Company → Map: provinces coloured by each seat against its target, from the
  HQs' typed towns): taken off on Aryan's word (30 Nov); sales against target on this map is phase 4.

**Phase B: places picked, never typed (built 30 Nov, night; Aryan: "Yes, phase B").**
Checked first what already picks: since 23 Nov the MedRep's town picker (`mr/towns.tsx`, every
city and town of the PSA with its province) already serves the day plan and home, a doctor added in
the field, an HQ's towns, the local holidays, an employee's work town and HR's people; they keep the
town's name (not its code) and move to codes with phase C. Typed by hand were only two:
1. **A customer's town** (add and edit): now picked (the search reads "sta rosa", "las pinas",
   "qc"), then its **barangay** (all 42,006 of the PSA's, each town's own list; Manila's with its
   district); the street stays typed. Kept as codes (`customer.town_code`, `barangay_code`,
   migration 0184); the town's name is its `city` ("City of Tarlac, Tarlac"), so lists and searches
   go on as before. A town typed before stays as it was and is shown beside the picker; when it
   reads as one town by the CRM's one reading rule the picker asks "is it City of Tarlac, Tarlac?
   Yes, this one": a person confirms, nothing is changed by itself. A desk's new customer finds its
   HQ from the picked town (the one HQ whose towns, read as places, hold it).
2. **An Online desk enquiry's town** (new and edit): the same picker (`lead.town_code`,
   `barangay_code`, migration 0185); the codes go on to the customer the enquiry becomes.
- One picker for both (`places/place-picker.tsx`); `GET /api/places/search`, `/api/places/read`;
  barangays: `apps/web/scripts/build-barangays.mjs` → `public/maps/geo/barangays/`, and
  `apps/api/src/places/barangays.json` for the server's check (a barangay of another town is
  refused).
- Not done yet: a hospital customer picked straight from the ministry's list (its town and
  barangay with it); the guarantee-letter hand-over takes the picked customer's town as words.

**Phase C (after B): who decides each area, from where.** One chain, on the map, every change kept:
the **CEO** gives places to a business (built); the business's **head** splits them to his
territories, each a seat (built); the **MedRep** holding the seat works it, and whoever acts in the
seat sees it too (built). Still to build: each HQ's typed towns offered to its head as a ready split
("from TAFT's towns: Manila, Pasay…"), confirmed by him, never put in by itself; the HQ pages, the
team pages and the customers' lists read the territory from the map instead of the typed towns;
a customer's territory from its town. **Answered (Aryan, 30 Nov): only the head splits** (the
team leads don't). **Answered (Aryan, 30 Nov): "yes, follow the map"** ("we bring the data in
fresh, don't worry about it").

**Phase C, step 1: doctors and hospitals follow the map (built 30 Nov, night).** A doctor's or
hospital's town in a territory (the narrowest split, within the business the town is given to, to a
seat with an HQ) puts it in that seat's HQ (`customer.map_seat_id`, `area_id`; migration 0186):
when it is added or its town changes, when a head splits or moves a place, when the CEO gives a
place to another business (its old territories there end). A place taken back leaves its customers
where they were. A doctor's orders already counted for his HQ; a **hospital's orders now count for
its territory's seat whoever takes them** (an empty seat: the lead above it), as a doctor's; orders
already placed keep their seat. Patients, drugstores and distributors don't move (the Online desk
and B2B keep their own; a patient's sale follows its doctor). Management's hand-picked HQ doesn't
stand over the map's ("Area (from the map)", greyed); the customer's page says "· by the map".
Every move is kept (`customer_move`: from, to, the place, why, by whom, when). A one-time data step
("2026-11-30 follow-the-map") lines up what was split before, the same on every server.
Pressed on the copy: the test hospital in the City of Tarlac went to NCL (Gienel's list), then
Javed moved the City of Tarlac to KALAW: it went to Angelica, off Gienel's list.
Next: the HQ pages and team lists read territories from the map; each HQ's typed towns offered to
its head as a ready split; the older town pickers keep codes.

**30 Nov, night: the old map off, full screen on.** Aryan: "take the old map off the CEO's page,
put the new one; and full screen: an option so the side pane goes and only the map shows." The
CEO's Company → Map (provinces by each seat against its target, from the HQs' typed towns) is gone:
the Company folder and the team page's "Map" open the Philippines map; the old address forwards to
it. On the map, "Full screen": the map covers the whole window (the menu and the column beside it
go; the browser's own full screen too where it allows), the trail and key stay, a hospital pressed
floats its card on the map; Esc or "Exit full screen" comes back. A dot takes a press a few pixels
around it (it was easy to miss and open the town instead).

## 10. The map is the master (Aryan, 30 Nov, night)

"Don't call it Philippines map, something better, and right after Home: most things are managed
from here. Many things will repeat in the side panel: press each one and see. The map is the
master, so much changes: check the divisions and the rules already there. Give Javed and Vanessa
areas as you understand them; match old Zoho's hospitals to the new ones and mark which were
Javed's, which MedRep's." Then: **end the HQ system completely**, but "save it first; if my boss
doesn't like it we bring it back, or a switch between the two if it isn't too complicated."

**Done:**
- Renamed **Territory Map** ("My territory" for a MedRep), right after Home in every menu.
- **Places given** (this computer's CRM and the copy, as the CEO; not live): the 18 regions to the
  Hospital Division; to the Prescription Business the cities where its HQs work (Manila, Quezon
  City, Pasig, Taguig, Makati, Mandaluyong, San Juan; Cebu City, Mandaue, Lapu-Lapu; Davao City)
  and Tarlac. Nothing split to HQs (the heads decide that).
- **Zoho's hospitals marked**: 169 of the 216 that bought (invoices to 16 Nov) matched the registry
  for certain; each card shows who sold it (person, seller name, business), how much, invoices,
  first and last; the map colours hospitals by who sold them the most. Hospital Division sold 140
  of them, Sales & Marketing (bidding) 37, the Prescription Business 13; 76 an earlier seller not
  on today's chart. The 45 not matched: docs/ZOHO-HOSPITALS-UNMATCHED.md, for a person.

**The side panel, pressed (CEO, Javed, Vanessa, a MedRep on the copy): what repeats the map**
1. Javed's **Headquarters** (each HQ, who works it, "Edit HQs") and the HQ towns edit: the map's
   territories do this once HQs end.
2. **Where the team is**, **Today's places** (Team on the map) and Team today's **Everyone on the
   map**: three views of where people are today; one "People today" layer on the Territory Map.
3. Hospital lists: Vanessa's **Hospitals** board (accreditation, formulary: keep), **Hospitals &
   doctors**, **Team's customers / KOLs, hospitals, KBLs**, the CEO's **Hospitals**: several lists
   of the same customers.
4. **Whole business → Ask for Person / Region / Area**: the Region and Area come from the map.

**The rules, checked against the map as master**
- A doctor's sales go to his HQ (0180) and a hospital's now to its territory (0186): keep; once HQs
  end, "his HQ" is the territory his hospital's town is in.
- A doctor in two HQs (`customer_hq`, "where he saw the patient"): becomes his hospitals in two
  territories.
- A new customer joins the HQ of whoever adds it (PLAN 258): still so for patients; doctors and
  hospitals follow the map (0186).
- The Online desk keeps its own; PAP is how guarantee-letter orders are processed: unchanged.
- **Found against a rule**: Divisions and the Hospital Division's team list show "Patient Assistance
  Program" as a division/team; PAP is no business (Aryan, 30 Nov): to be left out of those lists.
- Targets and Sales vs target count by seat: unchanged (only the seat's name changes).

**The HQ plan (to approve), with the switch**
- **Saved first**: a save point of this version, and a copy of the database, before anything.
- **Nothing deleted**: the HQs, their names and towns stay in the CRM.
- **A switch for the CEO, "Areas by: HQs / Map territories"**: one helper names every seat's area
  on 32 screens; on "Map territories" it names it by its places ("Marwin · Manila, Pasay"), the
  Headquarters page and "Edit HQs" give way to the Territory Map, the typed HQ towns are no longer
  read; on "HQs" everything is as today. One press back.

**The repeats removed (Aryan, 30 Nov: "remove what you found; People today on the map, and its
own page too so places can be seen properly; then the next work in phases"):**
- **People today**: "Where the team is" renamed People today, with a real map on top (each field
  person's place now, named, and the day's places joined in order; `field/people-map.tsx`), the
  list under it; "Today's places" left the menus (its page stays, for one person's day). On the
  Territory Map, "People today" in the key puts the same dots on the map (leads, heads, the CEO).
- The team-customer lists ("Team's customers", the field app's "KOLs, hospitals, KBLs") left the
  menus: Team today's "Customers" opens them; Vanessa keeps her Hospitals board and Hospitals &
  doctors.
- The Patient Assistance Program left the Divisions page and the team lists (menus, team switch);
  its person stays in the business's whole, its sales in the business's figures.
- Javed's Headquarters and the "Ask for → Area" request go with the HQ switch (in map mode they
  give way to the Territory Map); "Ask for → Region" asks for a team box, not a place: it stays.

**The HQ switch, in phases** (Aryan: "end HQs completely, but save it first, or a switch"):
1. Save point (this version marked, the database copied) and the CEO's switch "Areas by: HQs /
   Map territories" (kept with the company; on the Territory Map, CEO only).
2. In map mode, every seat's area named by its places, not its HQ name: the one helper the 32
   screens use; each person "Marwin · Manila, Pasay"; a seat with no places "no places yet".
3. In map mode, the Headquarters page, "Edit HQs" and "Ask for → Area" give way to the Territory
   Map; the HQs' typed towns are no longer read anywhere.
4. Check every screen that showed an HQ, in both modes; then the switch stays where the CEO puts it.

**The HQ switch, phases 2 and 3 (built 30 Nov, night).** Aryan: "the switch and the old HQs aren't
needed that much: do what you think right, start phase 2." In map mode (the CEO's switch):
- Every area is named by the places its seat holds on the map ("City of Manila · Marwin Dy";
  "no places yet"; the Online desk stays ON SITE): on the server one helper (team/hq-name.ts) reads
  each company's area names kept in memory (`places/area-names.ts`, read again when a place is
  given or split or the switch pressed, at most a minute old); on the screens the same helper reads
  them once when the CRM opens. Seen on Headquarters, Team today, People today, Whole business,
  Sales vs target, Doctors.
- The Headquarters page is "Territories", with "Areas are on the Territory Map →" in place of
  "Edit HQs"; "Ask for → Area" is gone (a new area is a split on the map).
- In HQ mode everything is as before (checked: Edit HQs, NCL/TAFT/EAST AVE, Ask for → Area).
- Doctors and hospitals follow the map in both modes (Aryan: the old HQs aren't needed much).

## 11. Next (Aryan, 30 Nov, night)

1. **People today on the Home page** of the heads and the CEO (Vanessa, Subir, Javed): the map of
   where each of their people is now, where each will visit today and whom (the day's planned
   visits), and how much is done so far (visits closed, orders), each business's people a screen of
   its own, shown well. "I liked People today very much."
2. Then the **Management**, **Finance** and **Dispatch** screens.

**People today on the Home page (built 30 Nov, night; Aryan: "yes, start it"; then "horizontal, as
People today, the data a little below").** `field/people-today-card.tsx`:
- The map across the width: where each field person is now (named), their day's places joined in
  order, and the day's visits at their customers' pins (green done, amber to visit, red missed; a
  visit's customer card now carries its pin). Under it a card per person: started (since when) or
  not (or off: rest day, holiday, leave, WFH, OB), visits done of the day's, missed, orders booked
  at visits, the day's towns, and whom they visit next; a card opens their day's visits.
- What waits for the lead (day reports, visits to judge, tour plans, plan changes, expenses) as
  chips on top; links to People today and Team today.
- On the CEO's Home after the month's boxes, a tab per business (Hospital Division · Vanessa,
  Prescription Business · Javed, Sales & Marketing · Subir, Modern Trade); on a head's or lead's
  Home in place of "The field today" (its figures and waiting items are in this card); on Javed's
  Home after his business. Pressed on the copy with a test day (Angelica: day started, a visit to
  the test hospital, checked in and pinned): CEO's tabs, Javed's Home, Vanessa's Home.

**The HQ switch, phase 4: every HQ screen checked in both modes (30 Nov, night; Aryan: "you forgot
phases 2, 3, 4?").** On the copy with test splits, as Javed (32 pages: Home, Headquarters, Team
today, People today, Today's places, Whole business, Sales vs target, Scorecards, Targets, Sales
performance, Speed, Doctors to call, Doctors & patients, Who's working, Leave, Visits report, Visit
reports, Tour plans, Visits, Expenses, Team's customers, Calls, Doctors, Orders, Collections, a
customer, Samples, Attendance report, Company tree, Vacant seats), as the CEO (Company tree, a
business's and a division's Whole business, Divisions, By person, Scorecards, Team today, the map,
Hospitals, the Customers and Sales by channel reports, People) and as a MedRep (Home, My score, Tour
plan, My day, customers, Doctors, My territory). Found and fixed: By person printed the area's whole
name ("HOS | GENSAN") past the helper; a page drawn before the area names were read kept the HQ name
(a MedRep's Home showed NCL): the CRM now reads them before drawing a page, and the switch reloads
the CRM. Back in HQ mode every page names the HQs again.
**Left as it is, to ask Aryan**: the **Target sheet** (the company's own sheet, its HQ column is where
the targets are set) keeps the HQ names in map mode.

**The map's own phases still to do**: phase 3's doctors and patients on the map (doctors at their
hospital or clinic, patients counted per town) and phase 4, sales on the map; then the Management,
Finance and Dispatch screens.

**Phase 3, the rest: doctors and patients on the map (built 30 Nov, night; Aryan: "yes, doctors and
patients").** `places/customers-on-map.ts`, `GET /api/places/customers`; in the key, "Doctors" and
"Patients, counted per town":
- **A doctor where he is**: his pin from a visit, else his hospital (its registry place when joined,
  else its town), else his own picked town; never a guessed spot. Violet dots, named when zoomed in;
  pressed: his card (specialty, where he works, whose he is: his HQ or the HQs he sits in, how the
  map knows where he is, a link to him). A doctor with no pin, hospital or town is counted as "with
  no place yet".
- **Patients only counted, never where they live**: per province over the country and a region, per
  town inside an open province (teal counts beside the hospitals' counts); a press opens the place.
  No name or address goes to the map. Patients with no town picked yet are counted as such.
- Each person sees the doctors and patients they see anywhere in the CRM (the customer lists' rule);
  HR and the other desks without customers see none. Points: `apps/web/scripts/build-points.mjs` →
  `apps/api/src/places/place-points.json` (every region, province, city and town's middle).
- Pressed on the copy: the test doctor in the City of Manila (his card with his two HQs), the two
  test patients counted in Manila and Pasay, Marwin seeing what his customer list shows.

**Phase 4: sales on the map (built 30 Nov, night; Aryan: "yes, sales").** `places/sales-on-map.ts`,
`GET /api/places/sales` and `/api/places/sales/:code`; in the key, "Colour by: Sales":
- Regions, provinces and towns coloured light to dark green by how much was sold there (without VAT,
  as every sales figure in the CRM), against the most sold at that level; grey where nothing was
  sold. A period to pick: this month, last month, last 30 days, this year (Manila days).
- The key shows the period's total and what was sold to customers with no town picked yet (not on
  the map). Hovering a place shows its sales.
- The Details tab: the open place's (or the whole country's) sales, invoices, customers, its best
  customers by name (each opens), and patients only summed, never named.
- A sale counts in the town of its customer's picked place. Each person sees the sales of the
  customers they see anywhere in the CRM (a MedRep his own); HR and desks without customers none.
- Pressed on the copy as Javed: Sales, each of the four periods (this month nothing yet; November's
  test invoice of ₱25,870.80 under last month, last 30 days and this year), the country, NCR (City
  of Manila dark green, the other districts grey), hovering Manila. Not pressed: a top customer
  (the only test sale is a patient's).

**Next**: the Management, Finance and Dispatch screens.


## 12. The revamp (Aryan, 1 Dec: "the map is the main thing; think properly how it lines up")

Phases: 1. the map as the page, the area outlined, who works where; 2. giving areas with one clear
button (CEO to businesses, heads to their people); 3. the map's territories everywhere in place of
the HQ names (the switch goes, the old HQs kept); 4. People today at the top of the Home; 5. masters
for hospitals, doctors and patients.

**Phase 1 (1 Dec, in progress).** The page as the Company tree: a white bar (the name, where one is,
the counts, the area switch), the map under it to the page's end, its tools floating on it (one small
bar: hospitals, doctors, patients, people today, off at first; full screen), the panel sliding in at
the right side with Hide (full screen keeps it), the key folded at the bottom left. The area alone at
first: a head's business's places, a lead's or MedRep's own; one blue outline round all of it (its
places joined); over the country its provinces drawn so each person's part shows in their colour;
places nobody works yet amber; the rest under a light veil; a hospital count only inside the area.
"Your area" in the panel: people, hospitals, doctors, patients, sales (this month), who works where
(each person: their places, hospitals, doctors, patients, sales; a press fits the map to their part),
what nobody works yet (a press opens it). The CEO and the desks pick a business, or the whole country
coloured by business. Aryan's notes while it was built: the side panel, not under the map; keep Hide;
no blue borders; no +/- buttons; the layer buttons small.

**Phase 1, second round (1 Dec; Aryan: "the same map for everyone, only the person and so the data
change; the CEO has a switcher, everyone else sees their own work lit apart").**
- **Whose map.** The CEO, the Admin and Management start on the whole country (coloured by business);
  the CEO and the Admin switch with "See the map as": any business, team or person. A head starts on
  their business, a team lead on their team (the seats under the units they lead), a MedRep on their
  own places. A press on a business or person goes down to it, "Back" comes up. Office seats (by the
  seat's own mark, else its channel) have no territory and are not listed.
- **Who gave it.** "Places given by Naresh Bishnoi, 30 Nov" on a business; "by Javed Shaikh" on a
  person, and on a MedRep's own map (`MyPlaces.seats[].given`).
- **Giving places.** "Give places to the businesses" (CEO, whole country) and "Give places to the
  people" (the head and the CEO, a business): pick who, press places on the map (a second press takes
  it back), Undo at once. And on any place's card, the give or split choice right there.
- **The narrowest wins on the map too.** A town of Gienel's province split to Marwin is Marwin's: it
  is cut out of Gienel's outline and counts, and its card names Marwin.
- **Any place pressed** (region, province, town) opens its card: where it sits (each step opens), whose
  it is, who gave it, give or split, its hospitals (ours of all), doctors, patients and sales, a few of
  each by name (a press opens their history), and the places inside with whose each is. A town
  pressed opens where it is (the map stays); a region or province is gone into.
- **As one zooms** past a region's size its provinces are drawn, past a province's its towns, with
  their names, coloured as the rest, without a press.
- **Pins**: lollipop pins, hospitals rose (filled when ours), doctors violet, patients teal, growing in
  one by one from the area's middle; the picked one bigger with a dark ring. Patients are pins now,
  each round their town's middle (never where they live). Our hospitals not matched to the ministry's
  list are pins at their town too.
- **History** in the panel, from the customer page's own data and check: orders, what they buy,
  owed; a doctor's two ways and his visits; a patient's doctor and next refill; a hospital's doctors.
- **Colours**: people's colours bright and apart from the pins' (no rose, violet, teal); white borders
  inside the area; a soft blue glow round its outline; nobody-yet grey; the rest lightly veiled.
- Pressed on the copy (test doctors and patients added in Gienel's, Antonette's and Marwin's towns):
  as Javed (pins on, Gienel's row, Capas pressed, split Capas to Marwin and back, a patient's card),
  as the CEO (whole country, the switcher to Gienel and back, give Tarlac to Merry Joyce then Undo),
  as Gienel (My territory, Tarlac Provincial Hospital's card), as Honey Cordero (her team). Not pressed:
  people today's pins, a patient with orders on the map (the copy's only one is in Marwin's Manila).

**Two designs, for the boss to choose (1 Dec; Aryan: "put a switch so I show the boss both; the one he
likes becomes final").** "Design: Today's / Classic" on the map's bar, kept per browser. Classic is the
old CEO map's look (Aryan's photo): every province drawn on a warm page, each place in the colour of
how the person working it stands against their month's target (dark green on pace, green worked with
no target, amber behind, rose far behind, pale yellow seat vacant, grey nobody's), solid over the
country and see-through as one zooms so the streets show, thin white borders, a dark border on the
place under the mouse, and the old map's card on hover: the place, where it lies, who works it (title,
HQ, business), under whom, their sold of target (%). Pins, cards, histories, the switcher and giving
places are the same in both. The old map's separate Metro Manila box was tried and left out (Aryan:
"don't bring it"). The figures are the team board's (Sales vs target's).

**Phases 3–5 (2 Dec; Aryan: "you do all of it, put it live at the end").**
- **3. The map's territories everywhere.** The HQ switch went: areas are the map's, always. A seat with
  places on the map is named by them ("Tarlac"); a seat with none yet keeps its HQ's name (the old HQs
  kept, never "no places yet"); an on-site seat stays ON SITE. Giving or splitting a place renames at once.
- **4. People today at the top** of the CEO's Home and the heads' and leads' Homes.
- **5. The masters.** "Every hospital" (`/hospitals/country`): the Department of Health's 1,363, each with
  where it is, owner, level, beds, whose area it falls in (narrowest wins, as on the map) and whether it
  is ours; search, region, All / Our customers / Not yet ours; a press opens our customer's page, else the
  map at its province. The CEO's menu has a Customers folder (Every hospital, Our hospitals, Doctors,
  Patients, All customers); Javed's and Vanessa's menus have Every hospital beside their customer lists.
