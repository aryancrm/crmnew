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
   patients (MD Telesales), PAP's letters, Bidding's government buyers: they keep their own way?

## Sources

- [PSA: Third Quarter 2025 PSGC Updates](https://psa.gov.ph/classification/psgc/node/1684080966); [PSGC summary](https://psa.gov.ph/classification/psgc/summary)
- [Administrative divisions of Metro Manila](https://en.wikipedia.org/wiki/Administrative_divisions_of_Metro_Manila); [PSA: NCR](https://psa.gov.ph/classification/psgc/citimuni/1300000000)
- [Republic Act 12000 (Negros Island Region)](https://lawphil.net/statutes/repacts/ra2024/ra_12000_2024.html); [PSA press release, June 2024](https://psa.gov.ph/system/files/scd/Press-Release-June2024PSGC.pdf)
- [DOH AO 2012-0012, hospital classification](https://legaldex.com/laws/rules-and-regulations-governing-the-new-classification-of-hospitals-and); [NHFR guidelines](https://legaldex.com/laws/guidelines-on-the-implementation-of-the-national-health-facility-registry); [PhilHealth accredited hospitals](https://www.philhealth.gov.ph/partners/providers/facilities/accredited/HOSP_053125.pdf)
