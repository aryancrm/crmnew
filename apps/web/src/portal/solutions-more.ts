// The Solutions pages' richer parts (Aryan, 3 Dec: "detailed, like monday.com, clean and modern"):
// each page's sample board in the hero, three feature blocks with a small picture each, and its
// questions. The pictures hold sample rows, marked as such on the page; the words say only what the
// systems really do.

/** A status pill's colour, as on a board. */
export type Status = "done" | "working" | "stuck" | "waiting" | "new";

export const STATUS_LOOK: Record<Status, string> = {
  done: "bg-[#00c875] text-white",
  working: "bg-[#fdab3d] text-white",
  stuck: "bg-[#df2f4a] text-white",
  waiting: "bg-[#579bfc] text-white",
  new: "bg-[#a25ddc] text-white",
};

export type Row = { label: string; meta: string; status: Status; pill: string };

export type More = {
  /** The page's soft colour behind the hero picture and the feature pictures. */
  tint: { soft: string; strong: string };
  board: { title: string; columns: [string, string, string]; rows: Row[] };
  features: { eyebrow: string; title: string; text: string; points: string[]; card: { title: string; rows: Row[] } }[];
  faqs: { q: string; a: string }[];
};

const ORANGE = { soft: "#fff1e8", strong: "#f36b21" };
const BLUE = { soft: "#eaf2ff", strong: "#2563eb" };
const GREEN = { soft: "#e8f8ef", strong: "#16a34a" };
const PURPLE = { soft: "#f3ecff", strong: "#7c3aed" };

/** Asked on every page. */
export const COMMON_FAQS: More["faqs"] = [
  {
    q: "Does everyone get their own login?",
    a: "Yes. Each person signs in with their own login ID and password, and sees only what their role allows. The role is checked on every action, not only by hiding buttons.",
  },
  {
    q: "Can a record be deleted by mistake?",
    a: "Nothing with history is deleted. Orders are cancelled, payments reversed and records archived, and every change keeps who made it and when.",
  },
];

export const MORE: Record<string, More> = {
  "pharma-distributors": {
    tint: ORANGE,
    board: {
      title: "Orders this week",
      columns: ["Customer", "Step", "Amount"],
      rows: [
        { label: "Metro General Hospital", meta: "₱24,150", status: "done", pill: "Delivered" },
        { label: "Bayview pharmacy", meta: "₱58,900", status: "working", pill: "Packing" },
        { label: "Riverside clinic", meta: "₱12,400", status: "waiting", pill: "Payment" },
        { label: "Davao drugstore", meta: "₱8,750", status: "stuck", pill: "On hold" },
        { label: "Iloilo hospital", meta: "₱31,200", status: "new", pill: "To approve" },
      ],
    },
    features: [
      {
        eyebrow: "The order line",
        title: "One order, six steps, no retyping",
        text: "The rep's order is the same record Management approves, Finance clears and Dispatch packs and delivers. Each desk sees only the orders waiting on it.",
        points: ["The patient's Rx kept with the order", "Approve, send back or hold", "Orders stuck over two days shown"],
        card: {
          title: "Order 2MG-500021",
          rows: [
            { label: "Taken by the MedRep", meta: "Mon 9:14", status: "done", pill: "Done" },
            { label: "Approved by Management", meta: "Mon 11:02", status: "done", pill: "Done" },
            { label: "Payment confirmed", meta: "Mon 15:40", status: "done", pill: "Done" },
            { label: "Packed by batch", meta: "Tue 8:30", status: "working", pill: "Now" },
          ],
        },
      },
      {
        eyebrow: "Stock and recalls",
        title: "Know which batch went where",
        text: "Every medicine is kept by batch and expiry. When a recall comes, a batch trace shows every customer who received it.",
        points: ["Batch and expiry on every line", "Transfers between warehouses", "Samples handed to reps, counted"],
        card: {
          title: "Batch trace · CPC-2411",
          rows: [
            { label: "Metro General Hospital", meta: "120 boxes", status: "done", pill: "Delivered" },
            { label: "Riverside clinic", meta: "40 boxes", status: "done", pill: "Delivered" },
            { label: "Main warehouse", meta: "60 boxes", status: "waiting", pill: "In stock" },
          ],
        },
      },
      {
        eyebrow: "Compliance",
        title: "Registrations and complaints on time",
        text: "Regulatory keeps the registration pipeline and every complaint or side-effect to a due day, with the company's documents beside them.",
        points: ["Registration pipeline", "Complaints and side-effects to a due day", "The company's documents in one place"],
        card: {
          title: "Due this month",
          rows: [
            { label: "Product registration renewal", meta: "Dec 12", status: "working", pill: "In progress" },
            { label: "Side-effect report", meta: "Dec 5", status: "stuck", pill: "Due soon" },
            { label: "Customer complaint", meta: "Dec 20", status: "new", pill: "New" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can reps take orders from their phone?", a: "Yes. MedReps take orders and leads on the spot, during the visit, and see their visits, collections and score on the same screen." },
      { q: "Does the invoice come from the order?", a: "Yes. Finance makes the invoice from the approved order, and the sale, payment and cost are posted to the books as the order moves." },
    ],
  },

  "hospital-suppliers": {
    tint: BLUE,
    board: {
      title: "Hospital accounts",
      columns: ["Hospital", "Next", "Owed"],
      rows: [
        { label: "Metro General Hospital", meta: "₱142,000", status: "done", pill: "Visited" },
        { label: "Northpoint Hospital", meta: "₱88,500", status: "working", pill: "Order" },
        { label: "Seaside Hospital", meta: "₱0", status: "waiting", pill: "Visit Thu" },
        { label: "Hillcrest Hospital", meta: "₱64,300", status: "stuck", pill: "Overdue" },
        { label: "PhilGEPS tender", meta: "Closes Dec 9", status: "new", pill: "Tender" },
      ],
    },
    features: [
      {
        eyebrow: "Accounts",
        title: "Every hospital on one page",
        text: "Each hospital keeps its doctors, patients, visits, orders and what it owes. When a rep moves on, the account stays with the company.",
        points: ["Hospitals, doctors and patients", "Visit plans and a calendar", "The account follows the seat, not the person"],
        card: {
          title: "Metro General Hospital",
          rows: [
            { label: "Dr. Santos · Oncology", meta: "Visited Mon", status: "done", pill: "Visited" },
            { label: "Dr. Reyes · Cardiology", meta: "Thu 10:00", status: "waiting", pill: "Planned" },
            { label: "Pharmacy head", meta: "Order open", status: "working", pill: "Order" },
          ],
        },
      },
      {
        eyebrow: "Collections",
        title: "Terms you can follow",
        text: "Cash, transfer, cheque or terms: every order carries its terms, and Finance and the rep see what each hospital owes and since when.",
        points: ["What each customer owes", "Collections each rep has to make", "Payments received and refunds owed"],
        card: {
          title: "To collect",
          rows: [
            { label: "Hillcrest Hospital", meta: "₱64,300 · 45 days", status: "stuck", pill: "Overdue" },
            { label: "Northpoint Hospital", meta: "₱88,500 · 20 days", status: "working", pill: "Due" },
            { label: "Metro General", meta: "₱142,000 · cheque", status: "done", pill: "Received" },
          ],
        },
      },
      {
        eyebrow: "Tenders",
        title: "Government tenders, found in time",
        text: "A tender finder reads PhilGEPS every hour and hands new tenders to the CRM. Bidding, for bids and awards, is coming soon.",
        points: ["New tenders found every hour", "Closing dates in view", "Bids and awards (coming soon)"],
        card: {
          title: "New tenders",
          rows: [
            { label: "Oncology drugs, Region VII", meta: "Closes Dec 9", status: "new", pill: "New" },
            { label: "Antibiotics, DOH", meta: "Closes Dec 15", status: "new", pill: "New" },
            { label: "Insulin supply, LGU", meta: "Closes Dec 2", status: "stuck", pill: "Closed" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can a manager see their reps' accounts?", a: "Yes. Team leads see their team's customers, orders and collections; heads see every channel and manager under them." },
      { q: "Is Bidding ready?", a: "The tender finder already brings in PhilGEPS tenders. The Bidding system, for bids and awards, is coming soon." },
    ],
  },

  clinics: {
    tint: PURPLE,
    board: {
      title: "Patient enquiries",
      columns: ["Patient", "Channel", "Step"],
      rows: [
        { label: "Maria C.", meta: "Messenger", status: "new", pill: "New" },
        { label: "Jose R.", meta: "Website", status: "working", pill: "Rx check" },
        { label: "Ana L.", meta: "Messenger", status: "waiting", pill: "Payment" },
        { label: "Paolo D.", meta: "Phone", status: "done", pill: "Delivered" },
        { label: "Liza M.", meta: "Messenger", status: "done", pill: "Delivered" },
      ],
    },
    features: [
      {
        eyebrow: "One inbox",
        title: "Every message in one place",
        text: "Messenger, the websites and the phone come into one inbox. Each enquiry becomes a lead, so nobody is left without an answer.",
        points: ["One inbox for every message", "Leads and enquiries", "The channels you sell on"],
        card: {
          title: "Inbox",
          rows: [
            { label: "Maria C. · \"Do you have…\"", meta: "2 min", status: "new", pill: "New" },
            { label: "Jose R. · sent a photo", meta: "14 min", status: "working", pill: "Replied" },
            { label: "Ana L. · \"Paid via GCash\"", meta: "1 h", status: "waiting", pill: "Check" },
          ],
        },
      },
      {
        eyebrow: "Prescriptions",
        title: "The Rx stays with the order",
        text: "The patient's prescription is kept with the order it belongs to, so whoever checks, approves or delivers sees it.",
        points: ["Rx kept with the order", "Checked before it is approved", "No photos lost in one person's chat"],
        card: {
          title: "Order for Jose R.",
          rows: [
            { label: "Prescription photo", meta: "Attached", status: "done", pill: "Kept" },
            { label: "Customer and prices", meta: "Checked", status: "done", pill: "Done" },
            { label: "Management approval", meta: "Waiting", status: "working", pill: "Now" },
          ],
        },
      },
      {
        eyebrow: "Patients",
        title: "Patients who come back",
        text: "Patients collect points on their orders, and their history is kept, so the next order is quicker.",
        points: ["Patients' points", "Each patient's orders", "Delivered to their door"],
        card: {
          title: "Patients' points",
          rows: [
            { label: "Paolo D.", meta: "1,240 points", status: "done", pill: "Gold" },
            { label: "Liza M.", meta: "620 points", status: "waiting", pill: "Silver" },
            { label: "Maria C.", meta: "0 points", status: "new", pill: "New" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Which channels come into the inbox?", a: "Messenger and the company's websites today. Each channel the company sells on is set up in the Online desk." },
      { q: "Who can see a patient's prescription?", a: "The people working that order: the person who took it, Management who approves it and the desks after them. Each person's role decides what they see." },
    ],
  },

  wholesalers: {
    tint: GREEN,
    board: {
      title: "Stock by warehouse",
      columns: ["Product", "Warehouse", "Count"],
      rows: [
        { label: "Capecitabine 500 mg", meta: "Main", status: "done", pill: "1,240" },
        { label: "Imatinib 400 mg", meta: "Cebu", status: "working", pill: "86 low" },
        { label: "Amoxicillin 500 mg", meta: "Main", status: "stuck", pill: "Expiring" },
        { label: "Insulin glargine", meta: "Davao", status: "waiting", pill: "PO sent" },
        { label: "Metformin 500 mg", meta: "Main", status: "done", pill: "3,900" },
      ],
    },
    features: [
      {
        eyebrow: "Buying",
        title: "From purchase order to bill",
        text: "Vendors, purchase orders, what was received and the vendor's bill are one flow, so stock and money agree.",
        points: ["Vendors and purchase orders", "Receives by batch and expiry", "Bills matched to what came in"],
        card: {
          title: "PO-1182 · vendor",
          rows: [
            { label: "Ordered", meta: "500 boxes", status: "done", pill: "Done" },
            { label: "Received", meta: "480 boxes", status: "working", pill: "Part" },
            { label: "Bill", meta: "₱412,000", status: "waiting", pill: "To pay" },
          ],
        },
      },
      {
        eyebrow: "Warehouses",
        title: "Stock in the right place",
        text: "Adjustments and transfers between warehouses are kept by batch, so every count has a history.",
        points: ["Transfers between warehouses", "Adjustments with a reason", "Expiry in view"],
        card: {
          title: "Transfers",
          rows: [
            { label: "Main → Cebu", meta: "120 boxes", status: "done", pill: "Arrived" },
            { label: "Main → Davao", meta: "60 boxes", status: "working", pill: "On the way" },
            { label: "Count adjustment", meta: "−4 boxes", status: "new", pill: "Reason kept" },
          ],
        },
      },
      {
        eyebrow: "The books",
        title: "Accounts that keep up",
        text: "Sales, payments and costs are posted to the books as orders move. Bank statements are reconciled and every report is ready.",
        points: ["Bank reconciliation", "AR aging: who owes what", "Profit and loss, VAT"],
        card: {
          title: "Receivables",
          rows: [
            { label: "0–30 days", meta: "₱1.2M", status: "done", pill: "Current" },
            { label: "31–60 days", meta: "₱340K", status: "working", pill: "Follow up" },
            { label: "Over 60 days", meta: "₱88K", status: "stuck", pill: "Overdue" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can I run several warehouses?", a: "Yes. Stock is kept per warehouse, by batch and expiry, with transfers and adjustments between them." },
      { q: "Do I still need a separate accounting program?", a: "Books in Bishnoi One holds the journals, banking, reconciliation and reports, from the general ledger to AR aging." },
    ],
  },

  sales: {
    tint: ORANGE,
    board: {
      title: "My day",
      columns: ["Visit", "Time", "Result"],
      rows: [
        { label: "Metro General Hospital", meta: "9:00", status: "done", pill: "Order" },
        { label: "Dr. Santos", meta: "10:30", status: "done", pill: "Visited" },
        { label: "Bayview pharmacy", meta: "13:00", status: "working", pill: "Now" },
        { label: "Collect: Hillcrest Hospital", meta: "15:00", status: "stuck", pill: "Overdue" },
        { label: "New lead: Ana L.", meta: "16:00", status: "new", pill: "Call" },
      ],
    },
    features: [
      {
        eyebrow: "In the field",
        title: "Plan the day, take the order",
        text: "Today's visits, the visit plan and the calendar on the phone. Orders and leads are taken on the spot, not typed at night.",
        points: ["Visit plan and calendar", "Orders and leads in the field", "Samples, gifts and expenses"],
        card: {
          title: "Today",
          rows: [
            { label: "Visits planned", meta: "6", status: "waiting", pill: "Plan" },
            { label: "Orders taken", meta: "2", status: "done", pill: "Sent" },
            { label: "Samples given", meta: "14", status: "new", pill: "Counted" },
          ],
        },
      },
      {
        eyebrow: "For managers",
        title: "Your team against target",
        text: "Team leads see each person against their target, their team's orders, and the calls and visits their people make.",
        points: ["Each person against target", "Orders held or sent back", "Calls and visits of your people"],
        card: {
          title: "Team · this month",
          rows: [
            { label: "Ryan", meta: "₱139,752 · 92%", status: "done", pill: "On track" },
            { label: "Carla", meta: "₱98,400 · 71%", status: "working", pill: "Behind" },
            { label: "Mark", meta: "₱41,200 · 38%", status: "stuck", pill: "Help" },
          ],
        },
      },
      {
        eyebrow: "For heads",
        title: "Every channel in one view",
        text: "Heads see each channel and its managers against the month's target, the sales organisation and the map of their part.",
        points: ["Channels against target", "Every order of your people", "Targets for managers and people"],
        card: {
          title: "Channels",
          rows: [
            { label: "Hospital", meta: "₱2.1M · 88%", status: "done", pill: "On track" },
            { label: "Telesales", meta: "₱940K · 64%", status: "working", pill: "Behind" },
            { label: "Online", meta: "₱610K · 102%", status: "done", pill: "Ahead" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can a rep ask for a better price?", a: "A team lead can ask their head or Management for an exception, and the answer stays on the record." },
      { q: "Does the manager see the same numbers as the rep?", a: "Yes. Everyone works on the same records, so the rep's score and the manager's team figures always agree." },
    ],
  },

  finance: {
    tint: GREEN,
    board: {
      title: "Payments to check",
      columns: ["Order", "Method", "Amount"],
      rows: [
        { label: "2MG-500021", meta: "₱24,150", status: "done", pill: "Transfer" },
        { label: "2MG-500018", meta: "₱58,900", status: "working", pill: "Cheque" },
        { label: "2MG-500017", meta: "₱12,400", status: "waiting", pill: "Terms" },
        { label: "2MG-500014", meta: "₱8,750", status: "stuck", pill: "Not found" },
        { label: "2MG-500012", meta: "₱31,200", status: "done", pill: "Cash" },
      ],
    },
    features: [
      {
        eyebrow: "Payments",
        title: "Check the payment, make the invoice",
        text: "Orders wait for Finance to confirm payment. The invoice is made from the order when it is approved, with refunds and credit notes kept beside it.",
        points: ["Cash, transfer, cheque or terms", "Invoice from the order", "Refunds owed and credit notes"],
        card: {
          title: "2MG-500021",
          rows: [
            { label: "Payment", meta: "₱24,150 transfer", status: "done", pill: "Confirmed" },
            { label: "Invoice", meta: "INV-3302", status: "done", pill: "Made" },
            { label: "Posted to books", meta: "Sale and cost", status: "done", pill: "Done" },
          ],
        },
      },
      {
        eyebrow: "Banking",
        title: "Reconcile without the sheets",
        text: "Bank statements come in and are matched to payments. Expenses, journals, transfers and deposits sit in the same books.",
        points: ["Bank statements and reconciliation", "Expenses and journals", "Transfers and deposits"],
        card: {
          title: "Bank · December",
          rows: [
            { label: "Deposit ₱58,900", meta: "Dec 2", status: "done", pill: "Matched" },
            { label: "Deposit ₱12,000", meta: "Dec 2", status: "working", pill: "To match" },
            { label: "Bank charge ₱150", meta: "Dec 1", status: "new", pill: "Expense" },
          ],
        },
      },
      {
        eyebrow: "Reports",
        title: "Month end, already written",
        text: "Profit and loss, balance sheet, cash flow and VAT come from the same records. Every report, from the general ledger to AR aging.",
        points: ["Profit and loss and balance sheet", "Cash flow and VAT", "General ledger and AR aging"],
        card: {
          title: "This month",
          rows: [
            { label: "Sales", meta: "₱3.6M", status: "done", pill: "Up" },
            { label: "Cost of sales", meta: "₱2.2M", status: "waiting", pill: "Posted" },
            { label: "VAT payable", meta: "₱386K", status: "working", pill: "Due 20th" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can a paid invoice be changed?", a: "No: it is reversed or a credit note is made, so the history stays whole and every change shows who made it." },
      { q: "Who sees the books?", a: "Finance, the CEO and the Admin. Other desks see only what their own work needs." },
    ],
  },

  "warehouse-and-dispatch": {
    tint: BLUE,
    board: {
      title: "To pack today",
      columns: ["Order", "Courier", "Step"],
      rows: [
        { label: "2MG-500021", meta: "Courier", status: "done", pill: "Shipped" },
        { label: "2MG-500018", meta: "Courier", status: "working", pill: "Packing" },
        { label: "2MG-500017", meta: "Own van", status: "waiting", pill: "Ready" },
        { label: "2MG-500016", meta: "Courier", status: "new", pill: "New" },
        { label: "2MG-500011", meta: "Courier", status: "done", pill: "Delivered" },
      ],
    },
    features: [
      {
        eyebrow: "Only what is ready",
        title: "Pack approved, paid orders only",
        text: "An order reaches Dispatch's list only after Management approves it and Finance confirms the payment. Nothing goes out early.",
        points: ["Approved, paid orders to pack", "The batch that expires first, filled in", "Nothing skipped"],
        card: {
          title: "Before packing",
          rows: [
            { label: "Approved by Management", meta: "Yes", status: "done", pill: "Done" },
            { label: "Payment confirmed", meta: "Yes", status: "done", pill: "Done" },
            { label: "Batch picked", meta: "CPC-2411", status: "working", pill: "Now" },
          ],
        },
      },
      {
        eyebrow: "Stock",
        title: "Batch, expiry and every move",
        text: "Inventory keeps every medicine by batch and expiry, with adjustments and transfers between warehouses and the samples handed to reps.",
        points: ["Batch and expiry", "Transfers and adjustments", "Batch trace for a recall"],
        card: {
          title: "Expiring soon",
          rows: [
            { label: "Amoxicillin · AMX-0921", meta: "Jan 2027", status: "stuck", pill: "60 days" },
            { label: "Metformin · MTF-1103", meta: "Mar 2027", status: "working", pill: "120 days" },
            { label: "Capecitabine · CPC-2411", meta: "Nov 2027", status: "done", pill: "Fine" },
          ],
        },
      },
      {
        eyebrow: "Delivery",
        title: "Follow it to the door",
        text: "Shipments and couriers are kept with the order, so anyone can see where it is, all the way to the customer.",
        points: ["Shipments and couriers", "Each order followed", "Delivered, on the record"],
        card: {
          title: "Shipment 2MG-500021",
          rows: [
            { label: "Packed", meta: "Tue 9:10", status: "done", pill: "Done" },
            { label: "With the courier", meta: "Tue 13:00", status: "done", pill: "Done" },
            { label: "Delivered", meta: "Wed", status: "working", pill: "On the way" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can the warehouse pack an order that isn't paid?", a: "No. Unpaid or unapproved orders don't appear on Dispatch's list, and the system checks it again when the order moves." },
      { q: "How does a recall work?", a: "A batch trace shows every customer who received the batch, so you can reach them the same day." },
    ],
  },

  hr: {
    tint: PURPLE,
    board: {
      title: "HR this week",
      columns: ["Request", "Person", "Step"],
      rows: [
        { label: "Vacation leave, 2 days", meta: "Carla", status: "new", pill: "To approve" },
        { label: "Fix a day: Nov 28", meta: "Mark", status: "working", pill: "Checking" },
        { label: "Sick leave, 1 day", meta: "Ryan", status: "done", pill: "Approved" },
        { label: "Payroll: Dec 1–15", meta: "Everyone", status: "waiting", pill: "Dec 15" },
        { label: "New hire: seat TL3", meta: "Bea", status: "done", pill: "Login given" },
      ],
    },
    features: [
      {
        eyebrow: "People",
        title: "The whole company chart",
        text: "Everyone sits in a seat on the company chart, with their own login. When someone joins or leaves, the seat stays and the work goes on.",
        points: ["Everyone in the company chart", "Logins given and taken back", "Each move kept in HR's trail"],
        card: {
          title: "Sales · Hospital channel",
          rows: [
            { label: "Head · Anna", meta: "HOS1", status: "done", pill: "Filled" },
            { label: "Team lead · Bea", meta: "TL2", status: "done", pill: "Filled" },
            { label: "MedRep · empty seat", meta: "MR14", status: "stuck", pill: "Vacant" },
          ],
        },
      },
      {
        eyebrow: "Time",
        title: "Attendance and leave",
        text: "The attendance report in one place. People ask for leave, or to fix a day, in the system, and the right person approves it.",
        points: ["The attendance report", "Leave to approve", "Ask to fix a day"],
        card: {
          title: "Leave to approve",
          rows: [
            { label: "Carla · Dec 8–9", meta: "Vacation", status: "new", pill: "New" },
            { label: "Mark · Dec 4", meta: "Personal", status: "working", pill: "Checking" },
            { label: "Ryan · Dec 1", meta: "Sick", status: "done", pill: "Approved" },
          ],
        },
      },
      {
        eyebrow: "Pay",
        title: "Payroll and payslips",
        text: "Payroll is run from the same records, and each person sees their own payslips when they sign in.",
        points: ["Payroll", "Payslips for each person", "Each person's own forms"],
        card: {
          title: "Payroll · Dec 1–15",
          rows: [
            { label: "Attendance locked", meta: "Dec 14", status: "done", pill: "Done" },
            { label: "Payroll checked", meta: "Dec 15", status: "working", pill: "Now" },
            { label: "Payslips out", meta: "Dec 15", status: "waiting", pill: "Next" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can people see their own payslips?", a: "Yes. Each person signs in as themselves and sees their own payslips, leave and forms, and nothing of anyone else's." },
      { q: "What happens when someone leaves?", a: "Their login is closed and their seat stays on the chart, with its customers and work, ready for the next person." },
    ],
  },

  "small-teams": {
    tint: GREEN,
    board: {
      title: "Getting started",
      columns: ["Task", "Who", "Step"],
      rows: [
        { label: "Add your people", meta: "Admin", status: "done", pill: "Done" },
        { label: "Give each a login", meta: "Admin", status: "done", pill: "Done" },
        { label: "Add your products", meta: "Inventory", status: "working", pill: "Now" },
        { label: "Add your customers", meta: "Sales", status: "waiting", pill: "Next" },
        { label: "Take your first order", meta: "Everyone", status: "new", pill: "Today" },
      ],
    },
    features: [
      {
        eyebrow: "Quick start",
        title: "Up and running in an afternoon",
        text: "Add your people, give each a login and start. There is nothing to install: it runs in the browser and on the phone.",
        points: ["Add people and logins", "Works in the browser", "Start with the systems you need"],
        card: {
          title: "Your team",
          rows: [
            { label: "Owner", meta: "CEO", status: "done", pill: "Signed in" },
            { label: "Sales person", meta: "MedRep", status: "done", pill: "Signed in" },
            { label: "Office", meta: "Finance + Dispatch", status: "waiting", pill: "Invited" },
          ],
        },
      },
      {
        eyebrow: "In order",
        title: "Every order goes through its steps",
        text: "Even in a small team, orders are approved, paid, packed and posted in order, so nothing is forgotten when someone is away.",
        points: ["Orders in order", "Nothing skipped", "Anyone can see what's pending"],
        card: {
          title: "Pending",
          rows: [
            { label: "To approve", meta: "3 orders", status: "new", pill: "3" },
            { label: "To check payment", meta: "2 orders", status: "waiting", pill: "2" },
            { label: "To pack", meta: "1 order", status: "working", pill: "1" },
          ],
        },
      },
      {
        eyebrow: "Safe",
        title: "Records you can trust",
        text: "Every change keeps who made it and when, and nothing with history is deleted. The data checks catch what doesn't add up.",
        points: ["Every change kept", "Nothing deleted", "Data checks"],
        card: {
          title: "Recent changes",
          rows: [
            { label: "Price changed", meta: "by Owner · 9:12", status: "waiting", pill: "Kept" },
            { label: "Order cancelled", meta: "by Sales · 8:40", status: "stuck", pill: "Kept" },
            { label: "Payment added", meta: "by Office · 8:15", status: "done", pill: "Kept" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can one person do two jobs?", a: "Yes. One person can hold two seats, which suits a small team, and you add people to seats as you hire." },
      { q: "Do I need every system?", a: "No. Start with the ones you need, such as orders, stock and money, and add more later." },
    ],
  },

  "growing-companies": {
    tint: ORANGE,
    board: {
      title: "Waiting on you",
      columns: ["Decision", "From", "Step"],
      rows: [
        { label: "Price exception", meta: "Telesales", status: "new", pill: "To decide" },
        { label: "Order over limit", meta: "Hospital", status: "working", pill: "Review" },
        { label: "New team lead seat", meta: "HR", status: "waiting", pill: "Proposed" },
        { label: "Return: ₱12,400", meta: "Management", status: "stuck", pill: "Held" },
        { label: "December targets", meta: "Heads", status: "done", pill: "Set" },
      ],
    },
    features: [
      {
        eyebrow: "Structure",
        title: "Teams, managers and heads",
        text: "Build the chart as you grow: channels, managers and people, each in a seat. Each level sees its own part, and the CEO sees it all.",
        points: ["Channels and managers", "Each level its own view", "The tree decides who sees what"],
        card: {
          title: "Sales organisation",
          rows: [
            { label: "Hospital · Anna", meta: "3 teams", status: "done", pill: "Head" },
            { label: "Telesales · Miguel", meta: "2 teams", status: "done", pill: "Head" },
            { label: "Online · Rosa", meta: "1 team", status: "done", pill: "Head" },
          ],
        },
      },
      {
        eyebrow: "Targets",
        title: "Scorecards everyone understands",
        text: "Targets for each manager and person, scorecards and speed, so problems show early, not at month end.",
        points: ["Targets for managers and people", "Scorecards and speed", "Sales by channel, branch and person"],
        card: {
          title: "Scorecard",
          rows: [
            { label: "Hospital", meta: "88% of target", status: "done", pill: "On track" },
            { label: "Telesales", meta: "64% of target", status: "working", pill: "Behind" },
            { label: "Order speed", meta: "1.4 days", status: "waiting", pill: "Good" },
          ],
        },
      },
      {
        eyebrow: "Control",
        title: "Know who did what",
        text: "The audit shows who did what and when, and the role is checked on every action, so more people never means less control.",
        points: ["The audit", "Role checked on every action", "Logins given and closed by the Admin"],
        card: {
          title: "Audit",
          rows: [
            { label: "Order approved", meta: "Management · 10:02", status: "done", pill: "Kept" },
            { label: "Target changed", meta: "Head · 9:30", status: "waiting", pill: "Kept" },
            { label: "Login closed", meta: "Admin · 9:00", status: "stuck", pill: "Kept" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can a manager lead two teams?", a: "Yes. The company chart decides it: someone leading two teams sees both, and can switch between them or see them together." },
      { q: "Does the CEO need to ask for reports?", a: "No. The CEO's view shows what waits on them to decide, sales by channel, branch and person, and every report." },
    ],
  },

  "many-branches": {
    tint: BLUE,
    board: {
      title: "Sales by branch",
      columns: ["Branch", "This month", "Step"],
      rows: [
        { label: "Manila", meta: "₱3.6M", status: "done", pill: "On track" },
        { label: "Cebu", meta: "₱1.4M", status: "working", pill: "Behind" },
        { label: "Davao", meta: "₱980K", status: "done", pill: "On track" },
        { label: "Iloilo", meta: "₱420K", status: "stuck", pill: "Low stock" },
        { label: "Sister company", meta: "Own books", status: "waiting", pill: "Separate" },
      ],
    },
    features: [
      {
        eyebrow: "The whole picture",
        title: "Every branch in one view",
        text: "Sales by channel, branch and person in one place, and what waits on you to decide, without collecting sheets.",
        points: ["Sales by channel, branch and person", "Scorecards and targets", "What waits on you"],
        card: {
          title: "Today",
          rows: [
            { label: "Orders across branches", meta: "48", status: "done", pill: "Live" },
            { label: "Waiting on approval", meta: "6", status: "new", pill: "6" },
            { label: "Stuck over two days", meta: "1", status: "stuck", pill: "1" },
          ],
        },
      },
      {
        eyebrow: "Stock",
        title: "Move stock where it's needed",
        text: "Transfers between warehouses are kept by batch, so a branch that runs low is filled from one that has too much.",
        points: ["Stock per warehouse", "Transfers by batch", "Expiry in view"],
        card: {
          title: "Transfers",
          rows: [
            { label: "Manila → Iloilo", meta: "200 boxes", status: "working", pill: "On the way" },
            { label: "Cebu → Davao", meta: "80 boxes", status: "done", pill: "Arrived" },
            { label: "Manila → Cebu", meta: "120 boxes", status: "waiting", pill: "Planned" },
          ],
        },
      },
      {
        eyebrow: "Several companies",
        title: "Sister companies, kept apart",
        text: "Several companies can run on one server, each with its own database: their own people, customers and books, never mixed.",
        points: ["Each company's own data", "One server", "Own people, customers and books"],
        card: {
          title: "Companies",
          rows: [
            { label: "Company one", meta: "Own database", status: "done", pill: "Running" },
            { label: "Company two", meta: "Own database", status: "done", pill: "Running" },
            { label: "New company", meta: "Set up", status: "new", pill: "New" },
          ],
        },
      },
    ],
    faqs: [
      { q: "Can branches see each other's data?", a: "Only if their role allows it. The company chart decides who sees which branch; the CEO and the Admin see everything." },
      { q: "Are sister companies' books kept apart?", a: "Yes. Each company has its own database, so its people, customers and books are never mixed with another's." },
    ],
  },
};
