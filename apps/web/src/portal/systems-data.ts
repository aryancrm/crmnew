// A page for each system (/systems/<key>, Aryan 7 Dec): what it is, who uses it, what it holds, a day in
// it and the systems it works with, before its sign-in. Words only, and only what each system really
// has: its screens are the ones in its own menu (menus.ts), its points the portal's (about.tsx DETAILS).
// No made-up customers or numbers. The Systems menu, the footer and the Solutions pages link here.

export type SystemPage = {
  key: string;
  /** The title's second part, in the system's colour. */
  tagline: string;
  intro: string;
  /** Who signs in to it. */
  who: string;
  /** "What it's for": a heading and one full paragraph. */
  overview: { heading: string; text: string };
  /** Screens from its own menu, shown in the picture of the system. */
  menu: string[];
  /** What you can do in it: six, each a heading and a line or two. */
  can: { head: string; text: string }[];
  /** A day in it, four steps. */
  day: { head: string; text: string }[];
  /** The systems it hands work to or takes work from, and how. */
  works: { key: string; text: string }[];
  /** Where its people sign in, when not at its own sign-in (Bidding: at MedReps for now). */
  signInAt?: string;
  /** A photo hero in place of the centred title (MedReps, Aryan 7 Dec): the headline's lines, where
   *  "spark" and "check" are small round badges between the words, and the photo beside three shapes. */
  photo?: { src: string; alt: string; lines: string[][] };
  /** A summary under the photo hero (Aryan, 7 Dec): topic tags on the left; on the right the
   *  system's badge and a statement (words between ** are bold). */
  snapshot?: { tags: string[]; statement: string };
  /** A grey card with a conversation icon, a statement and a line under it, beside a photo
   *  (Aryan, 7 Dec), under the summary. */
  story?: { heading: string; sub: string; src: string; alt: string };
  /** A grid of cards (Aryan, 7 Dec), under the story: a person on arcs, the logo on a dashed grid, a
   *  quote ringed by initials, and a tall card with a heading over a moving 3D picture. Words between
   *  ** in the heading take the system logo's gradient. */
  bento?: { photo: string; alt: string; heading: string; quote: string; initials: string[] };
};

export const SYSTEM_PAGES: SystemPage[] = [
  // Selling
  {
    key: "sales",
    tagline: "the MedRep's whole day on one phone",
    photo: {
      src: "/medrepshero.webp",
      alt: "A MedRep in an orange blazer talking with two colleagues across a desk, all smiling",
      lines: [["Sell in the field", "spark", "with"], ["every visit", "check", "and order"], ["on one phone"]],
    },
    snapshot: {
      tags: ["Visits", "Tour plans", "Orders", "Refills to call", "Samples & gifts", "Expenses", "My score"],
      statement:
        "MedReps turns a rep's day into **records made on the spot**: each visit checked in, each order sent to Management and each sample counted, **while the rep is still with the customer**.",
    },
    story: {
      heading: "MedReps works just as well from a desk, for reps who sell on the phone.",
      sub: "Customers to call and refills due in one list: the call logged, the order placed and the next refill day set.",
      src: "/medrepsimage.webp",
      alt: "A MedRep at her desk with a laptop and phone, going through papers",
    },
    bento: {
      photo: "/medrepimage2.webp",
      alt: "A MedRep in an orange blazer, arms folded, smiling",
      heading: "See how **MedReps** changes a rep's day",
      quote: "Empowering reps, one visit at a time",
      initials: ["RM", "CS", "JL", "AD", "MP"],
    },
    intro:
      "MedReps is where the sales people work: in the field visiting doctors, hospitals and pharmacies, or on the phone with customers. Visits, orders, collections, samples and the rep's own score are all on one screen.",
    who: "MedReps: the company's sales people, in the field and on the phone",
    overview: {
      heading: "Built for the person in front of the customer",
      text: "Most of a MedRep's day is spent on the road. They plan their visits, see doctors and buyers, take orders, follow up payments and hand out samples, often all before lunch. MedReps puts that whole day on their phone. They start working, open today's visits, record what happened at each one and take the order while they are still with the customer. The order goes straight to Management, the visit goes into their record and their score moves. Nothing is written up at night from memory, and nothing waits for someone in the office to type it in.",
    },
    menu: ["My day", "Visits", "Tour plan", "Create new order", "My orders", "Customers to call", "Collections", "My score", "My expenses", "My samples & gifts"],
    can: [
      { head: "Start the day and visit", text: "Start working, open today's visits and record each one as it happens. Visit a doctor opens the day in one press." },
      { head: "Plan the tour", text: "Plan your visits for the coming days in the tour plan and send it to your team lead to approve." },
      { head: "Take orders on the spot", text: "Create a new order during the visit. If Management sends it back, it returns to you with the reason." },
      { head: "Call the right customers", text: "Customers to call and refills due are listed for you, so repeat orders don't depend on the customer remembering." },
      { head: "Collect what is owed", text: "See what your customers owe and the collections you have to make, next to your visits." },
      { head: "Samples, gifts and expenses", text: "Record the samples and gifts you hand out and your expenses, for your lead to approve and Finance to pay back." },
    ],
    day: [
      { head: "Start working", text: "Open My day and see today's visits from your tour plan." },
      { head: "Visit and order", text: "Record the visit and take the order or the lead while you are there." },
      { head: "Collect and call", text: "Follow up payments and call the customers due for a refill." },
      { head: "Check your score", text: "See your score and sales move as the day's work is recorded." },
    ],
    works: [
      { key: "management", text: "Your orders go to Management to approve, send back or hold." },
      { key: "leads", text: "Your team lead approves your tour plan and expenses and sees your score." },
      { key: "finance", text: "Finance confirms the customer's payment and pays back your expenses." },
      { key: "inventory", text: "Inventory hands out the samples you give to doctors." },
    ],
  },
  {
    key: "leads",
    tagline: "your team's month, as it happens",
    intro:
      "Team leads is the sales managers' system. It opens on the team's month, each person against their target, with the team's orders, visits, plans, expenses and leave to look after.",
    who: "Team leads: the sales managers and coaches who lead a team of MedReps",
    overview: {
      heading: "Lead the team with the numbers in front of you",
      text: "A team lead is judged on the team's month, but most of what decides it happens out of sight: in the field, on the phone and in customers' offices. Team leads brings that into view. The home screen shows each person against their target, so it is clear in the first week who needs help. Tour plans and expenses arrive to approve, the team's visits and calls are there to review, and orders that Management held or sent back show up so they can be fixed with the customer. The lead spends their time coaching and unblocking, not collecting figures.",
    },
    menu: ["Home", "Whole team", "Scorecards", "Approve tour plans", "Expenses to approve", "Team visits", "Attendance Today", "Leave Requests", "Form Requests", "Targets", "Collections"],
    can: [
      { head: "Each person against target", text: "The home screen is the team's month: each person's sales against their target, all month long." },
      { head: "Approve plans and expenses", text: "Tour plans and expenses come to you to approve, so the field work is agreed before it is done." },
      { head: "See the team's visits", text: "The team's visits, calls and visit reports, to coach on what each person actually did." },
      { head: "Know who's working", text: "Attendance Today, and the leave and forms of your people waiting for your answer." },
      { head: "Follow the team's money", text: "Your team's customers and collections, so overdue accounts are followed up early." },
      { head: "Ask for an exception", text: "When a deal needs it, ask your head or Management for an exception, and the answer stays on the record." },
    ],
    day: [
      { head: "Read the month", text: "Open the team's month and see who is ahead and who is behind." },
      { head: "Approve", text: "Answer the tour plans, expenses and leave waiting on you." },
      { head: "Coach", text: "Review visits and calls, and step in where a person needs help." },
      { head: "Unblock orders", text: "Sort out orders that were held or sent back with the customer." },
    ],
    works: [
      { key: "sales", text: "Your MedReps' plans, expenses, visits and scores come to you." },
      { key: "heads", text: "Your head sees your team against target and answers your exceptions." },
      { key: "management", text: "Management approves your team's orders and can hold or send them back." },
      { key: "hr", text: "Leave you approve is kept with HR's records for attendance and payroll." },
    ],
  },
  {
    key: "heads",
    tagline: "every channel, manager and person in view",
    intro:
      "Heads is for the heads of the business. Each channel and its managers against the month's target, every order of their people, and the sales organisation and map of their part of the company.",
    who: "Heads of the business: the people over channels, divisions and their managers",
    overview: {
      heading: "See your part of the company, not a spreadsheet of it",
      text: "A head is responsible for several teams, often across channels and places, and needs to know where the month stands without waiting for each manager's report. Heads shows each channel and its managers against the month's target, drilled down to the people under them. Every order of their people, the customers, collections and what is owed are there too. Heads also set the targets for their managers and people, and see the sales organisation and its map. The result is a head who manages by exception: the teams on track are left to work, and attention goes where it is needed.",
    },
    menu: ["Whole business", "Sales vs target", "Scorecards", "Targets", "Collections", "Team today", "Visits report", "Attendance Today", "Leave Requests", "Form Requests", "Customers"],
    can: [
      { head: "Channels against target", text: "Each of your channels and its managers against the month's target, down to each person." },
      { head: "Set targets", text: "Set the targets for your managers and their people, and follow them through the month." },
      { head: "Scorecards", text: "Scorecards for your teams, so performance is compared on the same terms." },
      { head: "Every order of your people", text: "All the orders of the people under you, with their step, in one list." },
      { head: "Customers and collections", text: "Your part's customers, collections and what is owed to the company." },
      { head: "The field, today", text: "Who is working, the team's day and the visits report, without calling each manager." },
    ],
    day: [
      { head: "Check the month", text: "Open the whole business and see each channel against target." },
      { head: "Find the gap", text: "Go down from a channel to the manager and the person behind it." },
      { head: "Act", text: "Talk to the manager, adjust targets or answer an exception." },
      { head: "Follow the money", text: "Check collections and what is owed before the month closes." },
    ],
    works: [
      { key: "leads", text: "Your team leads' teams and figures roll up to you." },
      { key: "ceo", text: "The CEO sees your channels in the company's view." },
      { key: "management", text: "Management answers price and order exceptions with you." },
      { key: "hr", text: "Who's working and leave come from HR's records." },
    ],
  },
  {
    key: "online",
    tagline: "every message turned into an order",
    intro:
      "The Online desk is where Messenger, the websites and patients' cases come in. Every enquiry becomes a lead, each patient has a history and points, and refills due are listed to call.",
    who: "The Online desk: the people who answer patients and customers online",
    overview: {
      heading: "One desk for everyone who finds you online",
      text: "More and more patients start with a message: a question on Messenger, a form on the website, a photo of a prescription. Each of those is a sale if someone answers it quickly and follows it through. The Online desk brings every channel into one inbox and turns each enquiry into a lead, so nothing is left unanswered. From the lead comes the order, with the patient kept on record. Patients collect points, refills due are listed to call back, and guarantee-letter cases (PAP) are followed in their own list. The desk works from one screen instead of several phones.",
    },
    menu: ["Leads & enquiries", "Inbox", "My patients with PAP", "Refills due", "My orders", "Patients", "Points", "My score"],
    can: [
      { head: "One inbox", text: "Messenger and the company's websites in one inbox, with the replies still waiting in view." },
      { head: "Every enquiry a lead", text: "Each enquiry becomes a lead in Leads & enquiries, the desk's main list, and a new lead is one press away." },
      { head: "Patients and their points", text: "Each patient's orders and history, and the points they earn for ordering again." },
      { head: "Refills due", text: "Patients due for a refill are listed to call, so repeat orders don't wait on the patient." },
      { head: "Guarantee-letter cases", text: "Patients with PAP are followed as cases, through the guarantee letter to the order." },
      { head: "Your own score", text: "Your orders and your score, so the desk sees what its work brings in." },
    ],
    day: [
      { head: "Answer the inbox", text: "Reply to the messages waiting, oldest first." },
      { head: "Work the leads", text: "Turn each enquiry into an order, with the patient on record." },
      { head: "Call the refills", text: "Call the patients whose medicine is due again." },
      { head: "Follow the cases", text: "Move PAP cases along until their order is placed." },
    ],
    works: [
      { key: "management", text: "Orders from the desk go to Management to approve." },
      { key: "finance", text: "Finance confirms payments and follows the money from guarantee letters." },
      { key: "dispatch", text: "Dispatch packs and delivers the patient's order to their door." },
      { key: "admin", text: "The Admin sets up the online pages and mail the inbox reads." },
    ],
  },
  {
    key: "bidding",
    tagline: "government tenders, from finding to the bid",
    intro:
      "Bidding will be the system for government tenders: finding them, bidding and recording awards. Today the tender work already runs inside MedReps for the bidding team.",
    who: "The bidding team: the people who find and bid for government tenders",
    overview: {
      heading: "Tenders found in time, bids made on the record",
      text: "Government tenders are an important part of selling to hospitals, and they come with fixed closing dates and long lists of documents. Missing one is often a matter of not seeing it in time. Today the bidding team already has the tender work inside MedReps: a tender finder that reads PhilGEPS every hour and brings in new tenders, a list of tenders the team is working, a bid report of how each one went and the company's documents needed for a bid. Bidding, as its own system, will bring this together for the team. Until it is ready, the bidding team signs in at MedReps.",
    },
    menu: ["Tenders", "Tender finder", "Bid report", "Documents"],
    can: [
      { head: "The tender finder", text: "Reads PhilGEPS every hour and brings new tenders into the CRM, with their closing dates." },
      { head: "Tenders being worked", text: "The tenders the team has taken up, each with its step." },
      { head: "The bid report", text: "How each bid went, so the team learns which tenders it wins." },
      { head: "The company's documents", text: "The papers a bid needs, kept in one place and ready to attach." },
    ],
    day: [
      { head: "Check new tenders", text: "See what the tender finder brought in since yesterday." },
      { head: "Pick the ones to bid", text: "Take up the tenders that fit, before they close." },
      { head: "Prepare the papers", text: "Gather the company's documents for each bid." },
      { head: "Record the result", text: "Keep each bid's outcome in the bid report." },
    ],
    works: [
      { key: "sales", text: "Today the bidding team signs in at MedReps, where the tender work lives." },
      { key: "heads", text: "Heads see the tenders and the bid report for their division." },
    ],
    signInAt: "sales",
  },
  {
    key: "marketing",
    tagline: "campaigns, ads and social media",
    intro: "Digital Marketing is on the way: the company's campaigns, ads and social media in one system.",
    who: "The marketing team",
    overview: {
      heading: "On the way",
      text: "Digital Marketing will be the marketing team's system for the company's campaigns, ads and social media, beside the Online desk where the enquiries those campaigns bring in are answered. It is not open yet. When it is, it will sign in like every other system, with each person's own login.",
    },
    menu: [],
    can: [],
    day: [],
    works: [{ key: "online", text: "Enquiries from campaigns are answered at the Online desk." }],
  },

  // Operations
  {
    key: "management",
    tagline: "every order checked before it moves",
    intro:
      "Management is where every order is approved, sent back or held. It also holds the returns to decide, the customers to check and the orders that have stopped moving.",
    who: "Management: the people who approve every order",
    overview: {
      heading: "The checkpoint every order passes through",
      text: "Before an order uses stock or money, someone has to look at it: is the customer real and checked, is the price right, are the papers in order? Management is that checkpoint. Every order arrives in one list, each with the name of the person who took it. Management approves it, sends it back with a reason or holds it. The same desk decides returns, checks the new customers MedReps add from the field and keeps an eye on orders that have been stuck for more than two days at Finance or Dispatch. One common screen serves the whole Management team, so the work is shared and nothing waits on one person.",
    },
    menu: ["Orders to approve", "Sent back", "On hold", "Stuck over 2 days", "Returns to approve", "Returns to credit", "Customers to check", "All orders", "Customers", "Team figures"],
    can: [
      { head: "Approve, send back or hold", text: "Every order to approve in one list, each with its person's name. Approve it, send it back with a reason, or hold it." },
      { head: "Orders that stopped", text: "Orders sent back, on hold or stuck for more than two days at Finance or Dispatch, to chase." },
      { head: "Returns", text: "Returns to approve, and returns Dispatch has checked for you to credit." },
      { head: "Customers to check", text: "New customers MedReps added from the field, looked at before you sell to them." },
      { head: "Look anything up", text: "All orders, customers, hospitals, doctors and patients, to check an order against." },
      { head: "The team's figures", text: "Management's own team figures, so the desk sees how fast it works." },
    ],
    day: [
      { head: "Open the list", text: "See every order waiting to approve, oldest first." },
      { head: "Decide", text: "Approve, send back or hold, after checking the customer and the price." },
      { head: "Chase", text: "Look at orders stuck over two days and move them on." },
      { head: "Close the loop", text: "Decide returns and check new customers." },
    ],
    works: [
      { key: "sales", text: "MedReps' orders and new customers come to you to check." },
      { key: "finance", text: "Approved orders go to Finance to confirm the payment." },
      { key: "dispatch", text: "Dispatch checks returned goods for you to credit." },
      { key: "online", text: "Orders from the Online desk come to you too." },
    ],
  },
  {
    key: "finance",
    tagline: "payments checked, the books kept",
    intro:
      "Finance confirms payments, makes invoices, collects what is owed and keeps the books, from bills and banking to BIR returns and the financial reports.",
    who: "Finance: the people who handle payments, invoices and the books",
    overview: {
      heading: "Money checked at the right moment, and recorded once",
      text: "Finance sits between the sale and the delivery: no order should leave the warehouse before its payment is checked. In Finance, approved orders wait in one list for the payment to be confirmed, whether it is cash, a transfer, a cheque or terms. The invoice is made from the order when Management approves it, money to collect and money received are tracked by customer, and refunds, credit notes and guarantee letters are kept beside the orders they belong to. The same system holds the other side of the books: vendor bills and EWT, payments made, operating expenses, MedRep reimbursements and payroll. Banking, reconciliation, BIR returns and the financial reports close the circle.",
    },
    menu: ["Dashboard", "Orders to check", "Money to collect", "Money received", "Invoices", "Bills & EWT", "Banking", "Reconcile", "BIR readiness", "Financial reports"],
    can: [
      { head: "Check the payment", text: "Approved orders wait for Finance to confirm the payment: cash, transfer, cheque or terms." },
      { head: "Collect and receive", text: "Money to collect, late payments first, and money received, by customer." },
      { head: "Invoices and credits", text: "Invoices made from the order, with credit notes, refunds, returns and guarantee letters kept with them." },
      { head: "Pay what the company owes", text: "Vendor bills and EWT, payments made, vendor credits, operating expenses, MedRep reimbursements and payroll." },
      { head: "Banking", text: "Bank statements and their rules, reconciliation, transfers and deposits." },
      { head: "BIR and reports", text: "BIR readiness, returns, Form 2307 and SAWT, the chart of accounts, journals, the financial reports and transaction locking." },
    ],
    day: [
      { head: "Confirm payments", text: "Clear the orders waiting for their payment to be checked." },
      { head: "Collect", text: "Follow up money to collect, late payments first." },
      { head: "Pay and post", text: "Enter bills, expenses and reimbursements." },
      { head: "Reconcile", text: "Match the bank statement and check the day's books." },
    ],
    works: [
      { key: "management", text: "Approved orders come from Management for the payment check." },
      { key: "dispatch", text: "Once the payment is confirmed, the order goes to Dispatch to pack." },
      { key: "books", text: "Everything Finance records is in the Books, with the reports." },
      { key: "hr", text: "Payroll from HR is posted to the books." },
    ],
  },
  {
    key: "inventory",
    tagline: "every medicine, batch and expiry",
    intro:
      "Inventory holds the stock and the purchasing: every medicine by batch and expiry, stock by warehouse, adjustments, transfers, batch trace, samples, and buying from vendors.",
    who: "Inventory: the people who keep the stock and do the buying",
    overview: {
      heading: "Stock you can count on, bought when it is needed",
      text: "For a medicine business, stock is not just a number. Each box has a batch and an expiry, sits in a particular warehouse and may one day need to be traced in a recall. Inventory keeps all of it. Every medicine and its price, stock by warehouse and the stock report, adjustments with their reason and transfers between warehouses. Batch trace shows where any batch went, and samples handed to reps are counted. On the buying side, Inventory shows what to do and what to buy again, and runs vendors, purchase orders, receives, bills and payments. Stock and purchasing work on the same records as sales, so what is sold and what is on the shelf agree.",
    },
    menu: ["Overview", "Medicines & prices", "Medicine requests", "Stock by warehouse", "Stock report", "Adjustments", "Transfers", "Batch trace", "Samples to reps", "Purchase orders"],
    can: [
      { head: "Every medicine and price", text: "Medicines and their prices, and the medicine requests that come in from the team." },
      { head: "Stock by warehouse", text: "Stock in each warehouse, by batch and expiry, and the stock report." },
      { head: "Adjustments and transfers", text: "Every adjustment with its reason, and transfers between warehouses, each kept by batch." },
      { head: "Batch trace", text: "Where any batch went, customer by customer, for a recall or a question." },
      { head: "Samples to reps", text: "Samples handed to the MedReps, counted like any other stock." },
      { head: "Buying", text: "What to buy again, vendors, purchase orders, receives, bills, payments made and vendor credits." },
    ],
    day: [
      { head: "Check the overview", text: "Open the overview and the list of what to buy again." },
      { head: "Answer requests", text: "Look at the medicine requests from the team and the samples to hand out." },
      { head: "Receive", text: "Receive deliveries against their purchase orders." },
      { head: "Move and adjust", text: "Transfer stock between warehouses and record adjustments." },
    ],
    works: [
      { key: "dispatch", text: "Dispatch packs from your stock, picking each order's batches." },
      { key: "sales", text: "MedReps receive samples and send medicine requests." },
      { key: "books", text: "Purchase orders, bills and payments are kept in the Books." },
      { key: "management", text: "Management sees stock when it checks an order." },
    ],
  },
  {
    key: "dispatch",
    tagline: "pack, ship and follow every order",
    intro:
      "Dispatch packs and delivers. Only approved, paid orders reach its list, and each one is followed on the road until it is delivered.",
    who: "Dispatch: the people who pack and deliver",
    overview: {
      heading: "Only the right orders leave, and every one arrives",
      text: "The worst mistake a warehouse can make is sending out an order that should not have gone. Dispatch is built so that cannot happen: an order reaches its list only after Management has approved it and Finance has confirmed the payment. Dispatch packs it, giving each line its batch (the one that expires first is filled in), ships it, and the order moves to On the road and then to Delivered, so anyone can see where it is. Orders on hold are kept apart, and goods that come back are checked here before Management credits them. The desk always knows what to do next and never has to guess whether an order is ready.",
    },
    menu: ["To pack & ship", "On the road", "Delivered", "On hold", "Returns to check", "All orders", "Customers"],
    can: [
      { head: "To pack and ship", text: "Only approved, cleared orders, ready to pack; each line's batch is picked as you pack, the one that expires first filled in." },
      { head: "On the road", text: "Orders shipped and on their way, with the shipment and courier." },
      { head: "Delivered", text: "Orders that reached the customer, kept on the record." },
      { head: "On hold", text: "Orders held back are kept apart, so they aren't packed by mistake." },
      { head: "Returns to check", text: "Goods coming back are checked here before Management credits them." },
      { head: "Look up", text: "All orders and customers, to answer a question about any delivery." },
    ],
    day: [
      { head: "Pack", text: "Work through the orders ready to pack and ship." },
      { head: "Ship", text: "Hand them to the courier; they move to On the road." },
      { head: "Follow", text: "Mark each order delivered when it arrives." },
      { head: "Check returns", text: "Check goods that came back, for Management to credit." },
    ],
    works: [
      { key: "finance", text: "Orders come to you after Finance confirms the payment." },
      { key: "inventory", text: "You pack from Inventory's stock, by batch and expiry." },
      { key: "management", text: "Management credits the returns you check." },
      { key: "online", text: "Patients' orders from the Online desk are delivered to their door." },
    ],
  },

  // Office
  {
    key: "hr",
    tagline: "people, time and pay on one chart",
    intro:
      "HR keeps the company chart and everything about the people on it: joining, attendance, leave and forms, timekeeping, schedules, holidays and payroll.",
    who: "HR: the people team",
    overview: {
      heading: "Everything about the company's people, kept in one place",
      text: "HR's work touches everyone in the company, every day. In HR, each person sits in a seat on the org chart, in a position, a channel and an area. New hires and account requests come in to be set up, and vacant seats show where to hire. Attendance Today, the DTR, work schedules and holidays feed the attendance report, and leave and forms arrive to approve, with who approves what set out clearly. Payroll is run from the same records, and documents, reports and import and export keep HR connected to everything else.",
    },
    menu: ["HR Dashboard", "Employees", "New Hires", "Leave Requests", "Form Requests", "Payroll", "DTR", "Attendance Today", "Org Chart", "HR Documents"],
    can: [
      { head: "The org chart", text: "Everyone on the org chart, with positions, channels and areas, and the vacant seats." },
      { head: "New hires and account requests", text: "New hires and people asking for an account, set up in their seat." },
      { head: "Attendance", text: "Attendance Today, the DTR, work schedules, holidays and the attendance report." },
      { head: "Leave and forms", text: "Leave Requests and Form Requests to approve, and who approves orders." },
      { head: "Payroll", text: "Payroll run from the attendance and the people on the chart." },
      { head: "Documents and reports", text: "HR documents, reports, and import and export for the people records." },
    ],
    day: [
      { head: "Check who's working", text: "See today's attendance across the office and the field." },
      { head: "Approve", text: "Answer the leave and forms waiting." },
      { head: "Set people up", text: "Seat the people joining and the new sign-ups." },
      { head: "Run payroll", text: "On payday, run payroll from the checked attendance." },
    ],
    works: [
      { key: "admin", text: "The Admin gives and closes each person's login." },
      { key: "finance", text: "Payroll is posted to the books by Finance." },
      { key: "office", text: "Office staff ask for leave and see their payslips." },
      { key: "leads", text: "Team leads approve their people's leave and see who's working." },
    ],
  },
  {
    key: "regulatory",
    tagline: "registrations and quality on time",
    intro:
      "Regulatory keeps the registration pipeline and the product registrations (CPRs), every complaint and side-effect to a due day, and the company's documents.",
    who: "Regulatory: the people who look after registrations and quality",
    overview: {
      heading: "Registrations, complaints and documents, never late",
      text: "A medicine company can only sell what is registered, and has to answer every complaint and side-effect within its deadline. Regulatory keeps that work on the record. The pipeline follows each product on its way to registration, and the registrations (CPRs) list shows what is registered and when it must be renewed. Complaints and side-effects are each kept to a due day, so none is answered late. The company's documents sit in one place, ready when a bid or an inspector needs them, and the team keeps a daily work log of what it has done.",
    },
    menu: ["Pipeline", "Registrations (CPRs)", "Complaints & side-effects", "Documents", "My work log"],
    can: [
      { head: "The pipeline", text: "Each product on its way to registration, step by step." },
      { head: "Registrations (CPRs)", text: "What is registered and when each registration must be renewed." },
      { head: "Complaints and side-effects", text: "Each one kept to a due day, so none is answered late." },
      { head: "The company's documents", text: "The company's papers in one place, ready when they are needed." },
      { head: "A daily work log", text: "Each person's work log, and for the team's mentor, the team's logs." },
    ],
    day: [
      { head: "Check what's due", text: "See the complaints and renewals due soonest." },
      { head: "Move the pipeline", text: "Take each registration a step further." },
      { head: "Keep the papers", text: "Add and update the company's documents." },
      { head: "Log the day", text: "Write the day's work in the work log." },
    ],
    works: [
      { key: "ceo", text: "The CEO sees the pipeline and registrations in the reports." },
      { key: "bidding", text: "The company's documents are used for tender bids." },
    ],
  },
  {
    key: "office",
    tagline: "your work, leave and pay",
    intro: "Office staff is for the office team: a daily work log, leave and forms, payslips, documents and messages.",
    who: "Office staff: the people who work in the office",
    overview: {
      heading: "A simple place for your own work",
      text: "Not everyone needs a full desk of orders or stock. The office team needs a clear place for their own day and their own records. Office staff gives each person a daily work log to record what they did, and the same login holds their leave and forms, their payslips, their documents and their messages. Each person sees only their own records, and HR and their manager answer from their side.",
    },
    menu: ["My work log", "Leave & forms", "My payslips", "My documents", "Chats"],
    can: [
      { head: "My work log", text: "Record each day's work, for your manager to see." },
      { head: "Leave and forms", text: "Ask for leave and send forms, and see their answers." },
      { head: "My payslips", text: "Your own payslips, whenever you need them." },
      { head: "My documents and chats", text: "Your documents and your messages, in the same place." },
    ],
    day: [
      { head: "Sign in", text: "Open your own work log for today." },
      { head: "Work and log", text: "Record what you did as you go." },
      { head: "Ask", text: "Send a leave request or a form when you need one." },
      { head: "Check", text: "See answers, payslips and messages." },
    ],
    works: [
      { key: "hr", text: "HR answers your leave and forms and runs your payroll." },
      { key: "admin", text: "The Admin gives you your login." },
    ],
  },
  {
    key: "ceo",
    tagline: "the whole company in one view",
    intro:
      "The CEO's system shows what waits on them to decide, sales by channel, branch and person, scorecards, targets and speed, the company tree, the people, the audit, and the books and every report.",
    who: "The CEO",
    overview: {
      heading: "Run the company from what is happening now",
      text: "A CEO needs two things from a system: to know what is waiting on them, and to see how the company is doing without asking anyone for a report. The CEO's view puts both on one screen. Decisions and approvals waiting on the CEO come first. Then the company: the target sheet, the divisions and the company tree, sales by channel and person, customers, calls and sales performance, down to a custom report. The people side is there too, with vacant seats, who approves what and the audit of who did what and when. With the books and every report at hand, the CEO works from today's numbers, not last month's.",
    },
    menu: ["To decide", "Target sheet", "Divisions", "Company tree", "Company view", "Map", "People", "Approvals", "Audit", "Custom report"],
    can: [
      { head: "What waits on you", text: "Decisions and approvals waiting for the CEO, first on the screen." },
      { head: "Sales, every way", text: "The target sheet, sales by channel, branch and person, sales performance and calls." },
      { head: "The company's shape", text: "Divisions, the company tree, the company view and the map." },
      { head: "People and control", text: "People, vacant seats, approvals, who approves what and the audit." },
      { head: "Customers", text: "The company's customers, as a report." },
      { head: "The books and any report", text: "The books, every report and a custom report for any question." },
    ],
    day: [
      { head: "Decide", text: "Clear what is waiting on you." },
      { head: "Read the company", text: "Check the target sheet and sales by channel." },
      { head: "Look closer", text: "Go down into a division, a branch or a person." },
      { head: "Check control", text: "Look at the audit and the books when needed." },
    ],
    works: [
      { key: "heads", text: "Heads' channels and managers roll up to your view." },
      { key: "books", text: "The books and every report are yours to open." },
      { key: "hr", text: "People and vacant seats come from HR's chart." },
      { key: "admin", text: "The audit is shared with the Admin." },
    ],
  },
  {
    key: "admin",
    tagline: "setup, logins and the audit",
    intro: "Administration sets the company up: people, seats and logins, company details, the online pages and mail, the data checks and the audit.",
    who: "The Administrator",
    overview: {
      heading: "The controls behind every other system",
      text: "Every other system depends on a few things being right: the right people with the right logins, the company's details, and data that can be trusted. Administration is where those are kept. The Admin gives each person their login and closes it when they leave. Company details and the online pages and mail are set here. Data checks look for figures that don't add up, a slow-screens list shows any screen that takes too long, and the audit shows who did what, and when. It is a small system, but it is the one that keeps all the others safe.",
    },
    menu: ["Overview", "Accounts", "Company details", "Online pages & mail", "Data checks", "Slow screens", "Audit"],
    can: [
      { head: "Accounts and logins", text: "Each person's login, given by the Admin and closed when they leave." },
      { head: "Company details", text: "The company's own details, used across every system." },
      { head: "Online pages and mail", text: "The pages and mail the Online desk's inbox reads from." },
      { head: "Data checks", text: "Checks that look for figures that don't add up, so problems are found early." },
      { head: "Slow screens", text: "Any screen that takes too long, so it can be fixed." },
      { head: "The audit", text: "Who did what, and when, across the whole company." },
    ],
    day: [
      { head: "Open the overview", text: "Start from the Admin panel's overview." },
      { head: "Manage logins", text: "Give logins to new people and close those of people who left." },
      { head: "Run the checks", text: "Look at the data checks and slow screens." },
      { head: "Review the audit", text: "Check who changed what when a question comes up." },
    ],
    works: [
      { key: "hr", text: "People HR seats on the chart get their login from you." },
      { key: "online", text: "The online pages and mail you set feed the Online desk's inbox." },
      { key: "ceo", text: "The CEO shares the audit with you." },
    ],
  },
  {
    key: "books",
    tagline: "accounts, banking and every report",
    intro:
      "Books is the company's accounting: receivables and payables, expenses and journals, banking and reconciliation, credit notes and the chart of accounts, BIR, and every report from the general ledger to AR aging.",
    who: "Finance, the CEO and the Administrator",
    overview: {
      heading: "The company's accounts, written as the work happens",
      text: "Most accounting programs sit apart from the business and are fed by typing. Books is fed by the work itself. Sales, payments and costs are posted from the orders as they move, purchase orders and bills come from Inventory, and payroll comes from HR. Its home shows receivables, payables, cash flow, income and expense at a glance. Behind it are expenses, journals, transfers and deposits, bank statements and reconciliation, credit notes, refunds and the chart of accounts, BIR returns and certificates, and transaction locking to close a period. Every report is there, from the general ledger to AR aging.",
    },
    menu: ["Home", "Expenses", "Manual journals", "Banking", "Reconcile", "Credit notes", "Chart of accounts", "BIR returns", "Financial reports", "Transaction locking"],
    can: [
      { head: "The home", text: "Receivables, payables, cash flow, income and expense at a glance." },
      { head: "Expenses and journals", text: "Operating expenses, manual journals, transfers and deposits." },
      { head: "Banking", text: "Bank statements and their rules, and reconciliation." },
      { head: "Credits and accounts", text: "Credit notes, refunds and the chart of accounts." },
      { head: "BIR", text: "BIR readiness, returns, Form 2307 and SAWT, and the tax settings." },
      { head: "Every report, and locking", text: "Every report from the general ledger to AR aging, and transaction locking to close a period." },
    ],
    day: [
      { head: "Read the home", text: "Check receivables, payables and cash." },
      { head: "Record", text: "Enter expenses and journals not posted by the orders." },
      { head: "Reconcile", text: "Match the bank statement to the books." },
      { head: "Close", text: "Run the reports and lock the period at month end." },
    ],
    works: [
      { key: "finance", text: "Finance's payments, invoices and bills are posted here." },
      { key: "inventory", text: "Purchase orders and vendor bills come from Inventory." },
      { key: "hr", text: "Payroll comes from HR." },
      { key: "ceo", text: "The CEO reads the books and the reports." },
    ],
  },
  {
    key: "workdrive",
    tagline: "the company's shared files",
    intro: "WorkDrive is on the way: the company's shared files, in one place, with the same logins as everything else.",
    who: "Everyone in the company",
    overview: {
      heading: "On the way",
      text: "WorkDrive will keep the company's shared files in one place, opened with the same login as every other system, so documents stop living in personal drives and chats. It is not open yet. Until then, each system keeps the files that belong to its own work, such as prescriptions with their orders and the company's documents in Regulatory.",
    },
    menu: [],
    can: [],
    day: [],
    works: [{ key: "regulatory", text: "Today the company's documents are kept in Regulatory." }],
  },
];

export const systemPage = (key: string) => SYSTEM_PAGES.find((one) => one.key === key);
export const systemLink = (key: string) => `/systems/${key}`;
