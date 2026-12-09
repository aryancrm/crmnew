// The Solutions pages (/solutions/<slug>, Aryan 3 Dec): who Bishnoi One is for, by industry, by team
// and by company size. Words only, and only what the systems really do (portal/about.tsx DETAILS):
// no made-up customers or numbers. The navbar's Solutions menu and the footer read this list too.
// Aryan, 7 Dec: more detail on each page, written for that page only (nothing repeated from page to
// page), with two full paragraphs (the challenge and the result) and each benefit explained.

export type SolutionGroup = "industry" | "team" | "size";

export const SOLUTION_GROUPS: { id: SolutionGroup; label: string; note: string }[] = [
  { id: "industry", label: "By industry", note: "The kind of business you run" },
  { id: "team", label: "By team", note: "The desk you work at" },
  { id: "size", label: "By company size", note: "How big you are today" },
];

export type Solution = {
  slug: string;
  group: SolutionGroup;
  /** In the menu and the page's badge. */
  label: string;
  /** One line under the label in the menu. */
  short: string;
  title: string;
  /** The title's second line, in orange. */
  accent: string;
  intro: string;
  /** "The challenge": a heading and one full paragraph on this reader's situation and what it costs. */
  overview: { heading: string; text: string };
  /** What gets in the way today: a short heading and two sentences each. */
  problems: { head: string; text: string }[];
  /** The systems this reader would open, by workspace key (workspaces.ts). */
  systems: string[];
  /** How a day or an order goes with Bishnoi One. */
  steps: { head: string; text: string }[];
  /** "The result": a heading and one full paragraph on what changes with Bishnoi One. */
  outcome: { heading: string; text: string };
  /** What they gain: a short heading and a line or two saying why it matters. Not repeated on
   *  another page, nor in this page's feature blocks. */
  gets: { head: string; text: string }[];
};

export const SOLUTIONS: Solution[] = [
  // By industry
  {
    slug: "pharma-distributors",
    group: "industry",
    label: "Pharma distributors",
    short: "From the rep's order to the books",
    title: "Built for pharma distribution",
    accent: "every order, batch and peso in one place",
    intro:
      "Your reps take orders in the field, Management approves them, Finance confirms the payment, and Dispatch packs it by batch and delivers it. Bishnoi One keeps every step on the same record, so nobody retypes or chases.",
    overview: {
      heading: "Distribution only works when every desk sees the same order",
      text: "A pharma distributor runs on hand-offs. A MedRep takes the order at the hospital, Management checks the customer and the price, Finance waits for the payment, the warehouse picks a batch and Dispatch finds a courier. When each of those steps lives in a different chat, sheet or notebook, orders wait without anyone noticing, invoices are typed twice and nobody can say which batch reached which customer. The cost is not only time. It shows up as late deliveries, missed collections and a slow answer when a hospital, an auditor or the regulator asks a question your records should answer at once.",
    },
    problems: [
      {
        head: "Orders lost between desks",
        text: "An order is texted, typed into a sheet, then typed again for the invoice and the delivery. Every retyping is a chance for a wrong price, a wrong quantity or an order that quietly stops.",
      },
      {
        head: "Batches you can't trace",
        text: "When a recall comes, nobody can say quickly which customers got which batch. The answer is pieced together from delivery papers while the clock runs.",
      },
      {
        head: "Reps you can't see",
        text: "Visits, samples and collections live in notebooks until the month ends. By the time the figures arrive, the chance to help a rep who is behind has passed.",
      },
    ],
    systems: ["sales", "management", "finance", "inventory", "dispatch", "regulatory"],
    steps: [
      { head: "The rep takes the order", text: "During the visit or on the phone, with the patient's prescription attached." },
      { head: "Management approves it", text: "Approve, send back or hold, after checking the customer and the prices." },
      { head: "Finance confirms", text: "Finance confirms the payment against the invoice made when the order was approved." },
      { head: "Packed, delivered, posted", text: "Dispatch packs it by batch and follows it to the door; the sale and its cost go to the books." },
    ],
    outcome: {
      heading: "From the first visit to the final posting, one record",
      text: "With Bishnoi One, the order a rep takes is the record every desk works on until it reaches the books. Nobody retypes it, so the price the customer agreed is the price on the invoice. Nobody has to chase it, because each desk opens to the orders waiting on it and anything stuck for two days rises to the top. And nobody guesses where stock went, because each line's batch is recorded as the order is packed. Orders move without phone calls, money is followed up on time, and every question about an order, a batch or a payment is answered from the record.",
    },
    gets: [
      {
        head: "Prices checked before stock moves",
        text: "Management looks at the customer and the price on every order before anything is packed, so a wrong price is fixed before it reaches an invoice.",
      },
      {
        head: "Returns decided on the record",
        text: "Returns come to Management to approve. Nothing is taken back without a decision, and the decision stays with the name of who made it.",
      },
      {
        head: "New accounts looked at first",
        text: "New customers come to Management to check before you sell to them, so you know who you are shipping to and on what terms.",
      },
      {
        head: "Profit that matches what shipped",
        text: "The cost of each sale is posted with it, so profit and loss shows what really left the warehouse, not an estimate made at month end.",
      },
      {
        head: "Collections owned by the rep",
        text: "Each rep sees the collections they have to make, so the person who knows the customer is the one who follows up the payment.",
      },
      {
        head: "Field work seen during the month",
        text: "Visits, orders and samples are recorded as they happen, so a manager can help a rep who is behind in week two, not after the month closes.",
      },
    ],
  },
  {
    slug: "hospital-suppliers",
    group: "industry",
    label: "Hospital suppliers",
    short: "Hospitals, doctors and government tenders",
    title: "For suppliers to hospitals",
    accent: "accounts, tenders and deliveries together",
    intro:
      "Selling to hospitals means many people per account, long payment terms and government tenders. Bishnoi One keeps each hospital's doctors, orders, payments and deliveries on one page.",
    overview: {
      heading: "Hospitals buy through many people, over long terms",
      text: "A hospital account is never one person. There are doctors who prescribe, a pharmacy that orders, a purchasing office that decides and an accounts team that pays, often weeks after delivery. Add government tenders with fixed closing dates, and the work becomes a long relationship that has to be remembered across visits, reps and months. When that memory sits with each rep, accounts go quiet when people move, payment terms run past due without a call, and good tenders are found only after they close.",
    },
    problems: [
      {
        head: "Accounts spread across people",
        text: "Each rep knows their own doctors and contacts. When a rep leaves or changes territory, the account goes quiet and the next person starts from zero.",
      },
      {
        head: "Terms that slip",
        text: "Cheques and payment terms are followed in a sheet that one person keeps. Nobody else sees what is overdue until it is very late.",
      },
      {
        head: "Tenders found too late",
        text: "Government tenders are spotted by chance, often after the closing date. Business you could have bid for goes to someone else.",
      },
    ],
    systems: ["sales", "leads", "management", "finance", "dispatch", "bidding"],
    steps: [
      { head: "Every hospital on record", text: "Its doctors, patients, visits and orders, seen by the rep and their team lead." },
      { head: "Orders on the hospital's terms", text: "Cash, transfer, cheque or terms, set on the order and checked before stock moves." },
      { head: "Delivered and followed", text: "Each shipment followed to the hospital's door, with the delivery kept on the order." },
      { head: "Collections in view", text: "What each hospital owes, and since when, for the rep and for Finance." },
    ],
    outcome: {
      heading: "Accounts that grow instead of going quiet",
      text: "Bishnoi One keeps the whole relationship with each hospital on the company's record rather than in one rep's phone. Every visit, doctor, order and payment adds to the account's history, so a new rep picks up where the last one stopped and a manager can see which accounts need attention. Payment terms are set on each order, so overdue money is visible to the rep and to Finance at the same time. And with new PhilGEPS tenders brought in every hour, your team sees opportunities while there is still time to prepare a bid.",
    },
    gets: [
      {
        head: "A smooth hand-over between reps",
        text: "When a territory changes hands, the new rep sees every visit, doctor and open order, so the hospital never has to start again with you.",
      },
      {
        head: "Key doctors seen regularly",
        text: "Reps plan their visits on a calendar, so the doctors who matter are visited on a rhythm, not only when an order is due.",
      },
      {
        head: "Late payments followed by two people",
        text: "The rep and Finance see the same overdue amounts, so a late payment gets a visit and a call instead of a line in a sheet nobody reads.",
      },
      {
        head: "Answers when a hospital asks",
        text: "When a purchasing office asks where its order is, anyone working the account can see the shipment and its step.",
      },
      {
        head: "Managers who can step in",
        text: "Team leads see their people's hospitals, orders and collections, so they can act before a good account slips away.",
      },
      {
        head: "Agreed terms respected every time",
        text: "Each hospital order is checked by Management before stock moves, so the price and terms agreed with the hospital are applied on every order.",
      },
    ],
  },
  {
    slug: "clinics",
    group: "industry",
    label: "Clinics",
    short: "Patients, prescriptions and messages",
    title: "For clinics that sell medicines",
    accent: "patients, Rx and orders without the paper",
    intro:
      "Patients write on Messenger, send a photo of their prescription and want their medicine delivered. Bishnoi One brings the message, the Rx, the order and the payment together.",
    overview: {
      heading: "Patients expect a quick answer and a delivery to the door",
      text: "Today a patient sends a message at night, attaches a photo of their prescription and asks whether you have the medicine and how soon it can arrive. The same clinic also takes phone calls and website enquiries. Each conversation is a sale waiting to happen, but only if someone answers it, checks the prescription, confirms the payment and arranges the delivery. When those steps live in separate phones and chats, enquiries are missed, prescriptions are lost and loyal patients are treated like strangers each time they come back.",
    },
    problems: [
      {
        head: "Messages everywhere",
        text: "Enquiries arrive on Messenger, the website and the phone, each answered by whoever happens to see it. Some are never answered at all.",
      },
      {
        head: "Prescriptions on phones",
        text: "The prescription photo sits in one person's chat instead of with the order. Whoever approves or delivers the order cannot see it.",
      },
      {
        head: "Patients you don't follow up",
        text: "Nobody knows who is due to come back for more. Repeat orders depend on the patient remembering to ask.",
      },
    ],
    systems: ["online", "sales", "finance", "dispatch"],
    steps: [
      { head: "One inbox", text: "Every message from every channel arrives in one place, and each becomes a lead." },
      { head: "The order with its Rx", text: "The patient's prescription is kept with the order it belongs to." },
      { head: "Paid and invoiced", text: "Payment confirmed and the invoice made from the order." },
      { head: "Delivered and remembered", text: "Delivered to the patient's door; the patient earns points for next time." },
    ],
    outcome: {
      heading: "Every enquiry answered, every patient remembered",
      text: "With Bishnoi One, the clinic works from one inbox instead of several phones. Each message becomes a lead with an owner, so it is answered and followed through to an order. The prescription travels with that order, so the people who check, approve and deliver it all see the same document. Payment and invoice come from the same record, and the patient's history and points are kept for the next time. Patients get a faster, more personal service, and the clinic stops losing sales in unanswered chats.",
    },
    gets: [
      {
        head: "Leads with an owner",
        text: "Each enquiry becomes a lead someone is responsible for, so no message is left for “someone else” to answer.",
      },
      {
        head: "Service across shifts",
        text: "The whole conversation and its order sit in one place, so the next person on duty picks up where the last one stopped.",
      },
      {
        head: "Nothing delivered unpaid",
        text: "Finance confirms each payment before the order is packed, so medicine never leaves the clinic before the money is checked.",
      },
      {
        head: "New channels, same inbox",
        text: "Each channel the clinic sells on is set up in the Online desk, so a new channel joins the same inbox instead of adding another app.",
      },
      {
        head: "Invoices without typing",
        text: "The invoice is made from the order, so the patient's name, medicine and price are never typed twice.",
      },
      {
        head: "An answer to “where is my order?”",
        text: "Each delivery is followed to the door, so when a patient asks where their medicine is, you can tell them.",
      },
    ],
  },
  {
    slug: "wholesalers",
    group: "industry",
    label: "Wholesalers",
    short: "Stock, purchasing and many customers",
    title: "For wholesalers",
    accent: "stock that matches the books",
    intro:
      "Many products, many customers, several warehouses. Bishnoi One keeps buying, stock, selling and the books on the same records, so the count and the accounts agree.",
    overview: {
      heading: "At wholesale volumes, counts that disagree cost real money",
      text: "A wholesaler moves many products to many customers, often from more than one warehouse. Margins are thin, so every box that goes missing, expires on the shelf or is sold without being paid for comes straight out of profit. Yet in most businesses buying, stock, sales and accounts are kept by different people in different files. The warehouse count and the books drift apart, purchase orders are placed by feel, and nobody can say at a glance which customers owe money and for how long.",
    },
    problems: [
      {
        head: "Counts that don't match",
        text: "The warehouse says one number and the accounts say another. Each month someone spends days finding out why.",
      },
      {
        head: "Buying by guesswork",
        text: "Purchase orders, what was received and the vendor's bill are three separate papers. You pay for stock that never arrived, or run out of stock you thought you had.",
      },
      {
        head: "Customers who owe",
        text: "Nobody sees at a glance who owes what and since when. Credit keeps being given to customers who are already late.",
      },
    ],
    systems: ["inventory", "management", "finance", "books", "dispatch"],
    steps: [
      { head: "Buy", text: "Vendors, purchase orders, receives and bills in one flow." },
      { head: "Keep", text: "Every product by batch and expiry, with adjustments and transfers between warehouses." },
      { head: "Sell", text: "Orders approved, paid, packed and shipped." },
      { head: "Account", text: "The sale, the payment and the cost posted to the books on their own." },
    ],
    outcome: {
      heading: "Stock and accounts that finally agree",
      text: "Bishnoi One runs buying, stock, selling and the books on the same records. When goods are received, the count rises by batch and expiry against the purchase order. When an order ships, the count falls and the sale and its cost are posted. Because every movement has a reason and a history, the warehouse figure and the accounts tell the same story, and a difference is something you can trace rather than argue about. You buy, sell and give credit knowing exactly where you stand.",
    },
    gets: [
      {
        head: "Buy with the full picture",
        text: "Before you place a purchase order you can see what is in every warehouse and what is close to expiry, so you don't buy what you already have.",
      },
      {
        head: "Credit given on facts",
        text: "Receivables aged by customer show who pays on time, so more credit goes to the customers who have earned it.",
      },
      {
        head: "Volume without unpaid deliveries",
        text: "Management approves each order and Finance confirms the payment before it is packed, so selling more never means shipping unpaid.",
      },
      {
        head: "Each vendor in one place",
        text: "A vendor's purchase orders, receipts and bills are kept together, so you see what you ordered, what arrived and what you still owe.",
      },
      {
        head: "A month end without the hunt",
        text: "Sales and costs are posted as they happen, so closing the month means reviewing figures, not rebuilding them.",
      },
      {
        head: "Batches traced if a supplier recalls",
        text: "Stock is kept by batch, so you can trace any batch to the customers who received it the moment a supplier issues a recall.",
      },
    ],
  },

  // By team
  {
    slug: "sales",
    group: "team",
    label: "Sales and MedReps",
    short: "Visits, orders, targets",
    title: "For sales teams and MedReps",
    accent: "your day, your customers, your score",
    intro:
      "A MedRep's day is visits, orders and collections. Their manager wants to see the team against target. Bishnoi One gives each of them their own view of the same work.",
    overview: {
      heading: "Selling is won in the field and lost in the paperwork",
      text: "A MedRep's best hours are spent with doctors, pharmacists and hospital buyers. Yet much of the day goes to writing up visits from memory, sending orders by chat and keeping track of samples, expenses and collections in a notebook. Their managers, meanwhile, need to know who is on track, who needs help and which customers are slipping, but usually find out at month end. The gap between what happens in the field and what the office can see costs sales every month.",
    },
    problems: [
      {
        head: "Reports at night",
        text: "Reps write up their visits after the day is over, from memory. Details are lost and evenings disappear into paperwork.",
      },
      {
        head: "Orders by text",
        text: "An order sent by chat waits until someone in the office types it in. The customer waits too.",
      },
      {
        head: "Targets seen at month end",
        text: "Managers learn who is behind when it is too late to help. Coaching turns into explaining the miss.",
      },
    ],
    systems: ["sales", "leads", "heads", "online"],
    steps: [
      { head: "Start the day", text: "Open today's visits, the visit plan and the calendar on the phone." },
      { head: "Visit and order", text: "Record the visit and take the order or lead on the spot." },
      { head: "Collect", text: "See the collections due and the customers to call, in one list." },
      { head: "See the score", text: "Check your own score; managers see each person against target." },
    ],
    outcome: {
      heading: "More time selling, less time reporting",
      text: "With Bishnoi One, the record is made in the moment. A visit is logged when it happens and an order goes to Management while the rep is still with the customer. That removes the evening of paperwork and the delay between the sale and the delivery. Reps watch their own score through the month, so they know exactly where they stand. Team leads and heads see the same numbers, so coaching happens in week two instead of after the target is missed.",
    },
    gets: [
      {
        head: "Orders that move the same day",
        text: "An order taken during the visit goes straight to Management, so the customer isn't waiting for it to be typed in that evening.",
      },
      {
        head: "Every visit starts with context",
        text: "Your hospitals, doctors and patients are on your phone with their history, so you walk in knowing what happened last time.",
      },
      {
        head: "Collections while you're nearby",
        text: "Customers to call and collections to make sit next to your visits, so money is followed up while you are in the area.",
      },
      {
        head: "Leads that become customers",
        text: "New leads are recorded on the spot and followed up, so an interested pharmacy becomes a customer instead of a lost business card.",
      },
      {
        head: "Coaching based on what happened",
        text: "Team leads see their people's calls and visits as well as their orders, so coaching is about real work, not impressions.",
      },
      {
        head: "Held orders explained at once",
        text: "If Management holds or sends back an order, the rep and their lead see why straight away and can sort it out with the customer.",
      },
    ],
  },
  {
    slug: "finance",
    group: "team",
    label: "Finance",
    short: "Payments, invoices, the books",
    title: "For finance teams",
    accent: "the books written as the work happens",
    intro:
      "Finance confirms payments, makes invoices and closes the month. In Bishnoi One the invoice comes from the order and the books are posted as each order moves, so month end is checking, not typing.",
    overview: {
      heading: "Finance should close the month, not rebuild it",
      text: "In many distributors, Finance sits at the end of a long line. Orders arrive as messages, payments arrive as screenshots and deposit slips, and every invoice is typed from scratch. At month end the team waits for sheets from every desk, then spends days matching deposits to customers and correcting what was typed wrongly. The result is late reports, owners deciding on last month's numbers, and a finance team with no time left for the work that actually protects the business.",
    },
    problems: [
      {
        head: "Invoices typed twice",
        text: "The order is typed again to make the invoice. Every copy is a chance for the two to disagree.",
      },
      {
        head: "Payments to match",
        text: "Bank deposits are matched to customers by hand. A payment without a clear reference can take hours to place.",
      },
      {
        head: "A slow month end",
        text: "The month waits for sheets from every desk. Reports arrive when the decisions they should inform have already been made.",
      },
    ],
    systems: ["finance", "books", "management", "ceo"],
    steps: [
      { head: "Check the payment", text: "Orders waiting for payment: cash, transfer, cheque or terms." },
      { head: "Invoice from the order", text: "Made from the approved order, with refunds and credit notes kept beside it." },
      { head: "Bank and journals", text: "Bank statements, reconciliation, expenses and journals in the same books." },
      { head: "Report", text: "The month's statements and VAT, from the same records." },
    ],
    outcome: {
      heading: "Books that are current every day",
      text: "Bishnoi One makes Finance part of the order line instead of its last stop. Payments are confirmed against the order before anything ships, the invoice is created when the order is approved, and the sale, payment and cost are posted to the books as the order moves. Bank statements are reconciled in the same place as the journals. By the time the month ends, most of the work is already done and the reports are ready to review. Finance moves from typing to checking, and the business decides on today's numbers.",
    },
    gets: [
      {
        head: "Nothing ships unpaid",
        text: "Dispatch only sees orders Finance has confirmed, so stock never leaves before the money has been checked.",
      },
      {
        head: "Every figure traced to its order",
        text: "Sales, payments and costs are posted from the orders themselves, so any figure in the books can be followed back to the order behind it.",
      },
      {
        head: "Receivables the rep sees too",
        text: "What each customer owes, and for how long, is the same figure the responsible rep sees, so collections and Finance work from one list.",
      },
      {
        head: "Pay vendors for what arrived",
        text: "Vendor bills sit beside the purchase orders and receipts they belong to, so you pay for what was ordered and received.",
      },
      {
        head: "Fewer “where are we?” questions",
        text: "The CEO sees the books and every report in their own view, so Finance spends less time preparing figures on request.",
      },
      {
        head: "Cash you can stand behind",
        text: "Each deposit and bank charge is matched to the books, so the cash you report is the cash in the bank.",
      },
    ],
  },
  {
    slug: "warehouse-and-dispatch",
    group: "team",
    label: "Warehouse and dispatch",
    short: "Stock, packing and delivery",
    title: "For the warehouse and dispatch",
    accent: "pack only what is approved and paid",
    intro:
      "The warehouse should never ship an order that is not approved or not paid, and should always know which batch went where. Bishnoi One gives Inventory and Dispatch a clear list of what to do next.",
    overview: {
      heading: "The warehouse is where mistakes become expensive",
      text: "Once a box leaves the warehouse, a mistake is hard to take back. Ship an order that was never approved or paid, and the company chases money it may never see. Send out the newest batch while older stock expires at the back, and the loss is written off. Lose track of which batch went to which customer, and a recall turns into days of searching delivery papers. Most warehouses work from printed lists and phone calls, so the people packing the boxes rarely have the full picture.",
    },
    problems: [
      {
        head: "Packing the wrong orders",
        text: "Orders are packed before they are approved or paid. Stopping them later costs time, and sometimes the stock itself.",
      },
      {
        head: "Expiry surprises",
        text: "Old batches sit at the back while new ones go out. They are found only when it is too late to sell them.",
      },
      {
        head: "Where is it now?",
        text: "Nobody can say which courier has the parcel. Every customer call becomes a call to the warehouse.",
      },
    ],
    systems: ["inventory", "dispatch", "management"],
    steps: [
      { head: "Receive", text: "Purchase orders received into stock, by batch and expiry." },
      { head: "Clear the way", text: "Management approves each order and Finance clears the payment." },
      { head: "Pack by batch", text: "Only cleared orders reach Dispatch, which picks each line's batch as it packs." },
      { head: "Ship and follow", text: "Shipments and couriers, each order followed to the customer." },
    ],
    outcome: {
      heading: "A clear list, and every box accounted for",
      text: "Bishnoi One gives the warehouse and Dispatch one reliable list of what to do next. Only orders that are approved and cleared reach Dispatch to pack, and each line's batch is picked as it is packed, the one that expires first filled in. Every receipt, adjustment and transfer is recorded by batch, so the count on screen matches the shelf, and a batch trace shows where any batch went. Packers work with confidence, nothing leaves early, and the warehouse stops being the place where problems are discovered.",
    },
    gets: [
      {
        head: "Fewer calls from the office",
        text: "Sales and Finance can see an order's step and its shipment themselves, so the warehouse isn't interrupted to ask where an order is.",
      },
      {
        head: "Short deliveries caught at the door",
        text: "Goods are received against their purchase order, by batch and expiry, so a delivery that falls short is noticed when it arrives.",
      },
      {
        head: "Samples accounted for",
        text: "Samples handed to reps are recorded against each rep, so promotional stock is counted like any other stock.",
      },
      {
        head: "Less stock written off",
        text: "Expiry is visible on every batch, so older stock can be moved while there is still time to sell it.",
      },
      {
        head: "Ready for an inspection",
        text: "Every stock movement has a date, a batch and a person, so you can show an inspector the full history of any product.",
      },
      {
        head: "Two desks, one flow",
        text: "Inventory and Dispatch work on the same order, so the hand-off from picking to shipping needs no paperwork.",
      },
    ],
  },
  {
    slug: "hr",
    group: "team",
    label: "HR",
    short: "People, attendance, payroll",
    title: "For HR teams",
    accent: "people, time and pay in one place",
    intro:
      "HR keeps the company chart, attendance, leave and payroll. In Bishnoi One each person signs in as themselves, asks for leave and sees their own payslips, and HR approves and pays from the same records.",
    overview: {
      heading: "People work is detailed, personal and never finished",
      text: "HR keeps the company chart up to date as people join, move and leave, gathers attendance from the office and the field, approves leave and runs payroll on time, every time. Each of those tasks touches people's pay and their trust in the company. When the work runs on paper forms, scanned signatures and payslips sent one by one, mistakes creep in, approvals wait in someone's inbox and employees keep asking HR questions they could answer themselves.",
    },
    problems: [
      {
        head: "Leave on paper",
        text: "Leave forms are signed, scanned and lost. Nobody is sure what was approved or how many days are left.",
      },
      {
        head: "Attendance from many places",
        text: "Time is gathered from the field and the office by hand. Errors are found only when someone's pay is wrong.",
      },
      {
        head: "Payslips by email",
        text: "Each payslip is made and sent one by one. Payday becomes HR's busiest and most stressful day.",
      },
    ],
    systems: ["hr", "office", "admin"],
    steps: [
      { head: "Everyone on the chart", text: "Each person in their seat, with their own login." },
      { head: "Attendance", text: "The attendance report, and a day fixed when someone asks." },
      { head: "Leave", text: "Asked for in the system, approved by the right person." },
      { head: "Pay", text: "Payroll run; each person sees their own payslip." },
    ],
    outcome: {
      heading: "HR that runs on the same records as the business",
      text: "In Bishnoi One every person sits in a seat on the company chart and signs in as themselves. Leave and corrections to a day are asked for in the system and go to the right approver. Attendance is gathered into one report, payroll is run from it, and each person sees their own payslips when they sign in. Because it is the same chart the rest of the company works on, HR's changes and the Admin's logins always agree. HR spends its time on people, not on paperwork.",
    },
    gets: [
      {
        head: "Fewer questions to HR",
        text: "People see their own leave, forms and payslips when they sign in, so HR spends less time answering the same questions.",
      },
      {
        head: "Approvals that don't wait",
        text: "Each request is in the system rather than in an email, so it is visible and decided even when someone is away.",
      },
      {
        head: "A daily work log for the office",
        text: "Office staff keep their daily work log in the system, so managers see what was done without asking for a report.",
      },
      {
        head: "Pay built on checked time",
        text: "Payroll is run from the attendance report, so a wrong day is corrected before pay is worked out, not after.",
      },
      {
        head: "Vacant seats in view",
        text: "Empty seats stay on the chart, so you can see where to hire and whose work needs covering in the meantime.",
      },
      {
        head: "Pay kept private",
        text: "Each person sees only their own pay and records; managers and HR see only what their role allows.",
      },
    ],
  },

  // By company size
  {
    slug: "small-teams",
    group: "size",
    label: "Small teams",
    short: "A few people, every job",
    title: "For small teams",
    accent: "one login, every job covered",
    intro:
      "In a small company a few people cover every job. Bishnoi One keeps each order moving through its steps in order, and one person can hold two seats, so nothing waits for a new hire.",
    overview: {
      heading: "In a small company, everyone does a bit of everything",
      text: "When there are only a handful of you, the same person may take an order in the morning, check a payment at lunch and pack a delivery in the afternoon. That flexibility is your strength, but it also means the business runs on memory. Orders sit in chats, stock is counted in a sheet and the money is in another. When the owner is away or someone is sick, nobody is sure what is pending. Most business software is built for big companies and takes months to set up, so small teams stay on sheets for far too long.",
    },
    problems: [
      {
        head: "Everything in one head",
        text: "When the owner is away, nobody knows what is pending. Customers wait until they are back.",
      },
      {
        head: "Sheets and chats",
        text: "Orders, stock and money are in different files. Answering one customer's question means opening three of them.",
      },
      {
        head: "No time to set up software",
        text: "Big systems take months to start and need a specialist. A small team can't stop working to learn one.",
      },
    ],
    systems: ["sales", "management", "finance", "inventory", "dispatch", "admin"],
    steps: [
      { head: "Set up in an afternoon", text: "Add your people and give each a login." },
      { head: "Two seats if needed", text: "One person can hold two seats while the team is small." },
      { head: "Work in order", text: "Each order goes through its steps, nothing skipped." },
      { head: "Grow into it", text: "Add people to seats as you hire." },
    ],
    outcome: {
      heading: "Big-company discipline, without the big-company setup",
      text: "Bishnoi One gives a small team the same order line a large distributor uses, without the long project. You add your people, give each a login and start with the systems you need. One person can hold two seats, so the work is covered without hiring early, and each order still goes through approval, payment, packing and posting in the right order. Everything lives on one record, so the business no longer depends on any one person's memory.",
    },
    gets: [
      {
        head: "Holidays without worry",
        text: "When someone is away, their open orders, payments and deliveries are on the record for whoever covers for them.",
      },
      {
        head: "Grow without switching",
        text: "As you hire, give new people their own seats; the records, history and setup you already have stay as they are.",
      },
      {
        head: "Ready for your accountant",
        text: "Sales, payments and costs are already posted, so your accountant reviews the books instead of building them from receipts.",
      },
      {
        head: "One place for each customer",
        text: "A customer's orders and what they owe are kept together, so one question no longer means searching three files.",
      },
      {
        head: "Promise only what you have",
        text: "Every product is kept with its batch and expiry, so you know what you can sell before you promise it.",
      },
      {
        head: "Your numbers, any time",
        text: "Profit and loss and what customers owe are ready whenever you want to look, without building a spreadsheet.",
      },
    ],
  },
  {
    slug: "growing-companies",
    group: "size",
    label: "Growing companies",
    short: "New teams and managers",
    title: "For growing companies",
    accent: "add teams without losing sight",
    intro:
      "As you hire, the work splits into teams, managers and heads. Bishnoi One gives each level its own view, so the CEO still sees the whole company and each manager sees their own people.",
    overview: {
      heading: "Growth adds layers, and layers hide problems",
      text: "Growth is good news that brings new problems. The founder who once saw every order now hears about issues second-hand. New team leads are promoted but don't have their team's numbers. Targets are set in a spreadsheet and checked once a month. More people are changing more records, and when something goes wrong it is hard to say who did what. Without a system that grows with the structure, the company becomes harder to steer exactly when it needs steering most.",
    },
    problems: [
      {
        head: "The owner can't see it all",
        text: "With more people between the owner and the customer, problems arrive late and already filtered.",
      },
      {
        head: "Managers without numbers",
        text: "Team leads don't see their team's orders and figures. They manage by feel and by asking around.",
      },
      {
        head: "Who did that?",
        text: "Changes are made and nobody knows by whom. Mistakes repeat because their cause is never found.",
      },
    ],
    systems: ["leads", "heads", "ceo", "hr", "admin", "management"],
    steps: [
      { head: "Build the chart", text: "Channels, managers and people, each in their seat." },
      { head: "Set targets", text: "Targets for each manager and each person." },
      { head: "Each level its view", text: "Team leads, heads and the CEO each see what is theirs." },
      { head: "Check the history", text: "The audit shows who did what, and when." },
    ],
    outcome: {
      heading: "A company that grows without losing control",
      text: "Bishnoi One is organised around your company chart. Channels, heads, team leads and people each sit in their own seat, and that chart decides what every person sees and can do. Targets are set for each manager and person, and progress is visible all month. The CEO's view brings together what is waiting on them to decide and how each part of the company is doing. Every action is checked against the person's role and kept in the audit, so adding people adds capacity, not risk.",
    },
    gets: [
      {
        head: "Promotions that work on day one",
        text: "When someone becomes a team lead, they move into the seat and see their team's orders and figures straight away.",
      },
      {
        head: "Decisions that come to you",
        text: "Exceptions and items waiting on the CEO arrive in one list, so nothing important is buried in a chat.",
      },
      {
        head: "Problems seen while there is time",
        text: "Order speed and progress against target are visible every day, so a team falling behind is noticed while it can still catch up.",
      },
      {
        head: "One way of working",
        text: "Every team follows the same order steps, so a new team works the way the rest of the company already does.",
      },
      {
        head: "Hiring planned around seats",
        text: "Add a seat on the chart before you hire, so the new person's place, manager and work are clear before they arrive.",
      },
      {
        head: "HR in step with the business",
        text: "People, attendance, leave and payroll sit on the same chart as sales, so HR and the business never keep two lists.",
      },
    ],
  },
  {
    slug: "many-branches",
    group: "size",
    label: "Many branches",
    short: "Branches, warehouses, companies",
    title: "For companies with many branches",
    accent: "every branch on the same records",
    intro:
      "Branches, warehouses and even sister companies, each working on its own and still adding up. Bishnoi One shows sales by channel, branch and person, moves stock between warehouses and can run several companies, each with its own data.",
    overview: {
      heading: "More locations mean more places for numbers to hide",
      text: "Each new branch, warehouse or sister company adds people, stock and customers in a different place. Often each one starts its own spreadsheet, so head office sees the full picture only when the figures are collected at month end. One warehouse runs short while another holds too much of the same product. Sister companies share files and staff in ways that blur whose customers and money are whose. The bigger the group gets, the harder it becomes to compare branches, move resources and keep each business clean.",
    },
    problems: [
      {
        head: "Each branch its own sheet",
        text: "Figures are collected from every branch at month end. By then they describe a month that is already over.",
      },
      {
        head: "Stock in the wrong place",
        text: "One warehouse runs out while another has too much. Customers wait for stock the company already owns.",
      },
      {
        head: "Companies mixed up",
        text: "Sister companies share files that should be kept apart. Untangling them later is slow and risky.",
      },
    ],
    systems: ["ceo", "heads", "inventory", "books", "admin"],
    steps: [
      { head: "Every branch on record", text: "Each branch's people and sales in their own place." },
      { head: "Move stock", text: "Transfers between warehouses, kept by batch." },
      { head: "See it whole", text: "Sales by channel, branch and person in one view." },
      { head: "Keep companies apart", text: "Each company's data in its own database, on one server." },
    ],
    outcome: {
      heading: "Run the whole group, with each part kept clean",
      text: "Bishnoi One puts every branch on the same records while keeping each one's work in its own place. Leadership sees how every branch is doing at any time, without waiting for sheets. Stock is kept per warehouse and moved by batch, so a shortage is solved from inside the group. Sister companies each run on their own database, with their own people, customers and books. The result is a group that can be compared, balanced and audited, and branches that work on their own without drifting apart.",
    },
    gets: [
      {
        head: "The same service in every branch",
        text: "Every branch follows the same order steps and checks, so a customer is served the same way wherever they buy.",
      },
      {
        head: "Branch managers focused on their branch",
        text: "The company chart decides who sees which branch, so local managers work on their own customers and figures.",
      },
      {
        head: "People and logins managed centrally",
        text: "The Admin sets up people, seats and logins for every branch in one place, and closes them just as quickly when someone leaves.",
      },
      {
        head: "Reports without merging sheets",
        text: "Each company's books and reports come from its branches' own records, so nobody merges spreadsheets at month end.",
      },
      {
        head: "Errors caught before they spread",
        text: "Data checks look for figures that don't add up, so a problem in one branch is found before it reaches the others.",
      },
      {
        head: "A new branch without a new system",
        text: "A new branch joins the same chart and records, so it works the company's way from its first day.",
      },
    ],
  },
];

export const solutionsIn = (group: SolutionGroup) => SOLUTIONS.filter((one) => one.group === group);
export const solutionLink = (one: Solution) => `/solutions/${one.slug}`;
