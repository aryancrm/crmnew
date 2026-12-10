// The technology articles under the Contact page's form (Aryan, 4 Dec): sample articles written for
// now, to be swapped for real ones. Each card on the slider is one of three looks: a quote, a big
// number, or a picture card. Every number here is one of Bishnoi One's own rules (PLAN), not a
// claim about another company. /articles/<slug> shows the whole article. The first two are the featured ones, the
// slider's first view (Aryan, 4 Dec): the map in the field, and the 130-person test.

export type ArticleLook = "quote" | "number" | "picture";

export type Article = {
  slug: string;
  /** The small label on the card's top left, such as "Technology". */
  tag: string;
  title: string;
  /** The card's big line: the quote, or the number ("15 min"). */
  big: string;
  /** Under the big line: the number's meaning, or who said the quote. */
  under: string;
  look: ArticleLook;
  /** The card's picture, from /public. */
  picture: string;
  /** The small chip on the picture's bottom left. */
  chip: string;
  /** The article's first lines, on its page and in search results. */
  summary: string;
  /** The article's body, one paragraph each. */
  body: string[];
  minutes: number;
};

export const ARTICLES: Article[] = [
  {
    slug: "the-map-in-the-field",
    tag: "Field sales",
    title: "The map in a rep's pocket: areas, hospitals and the day's visits",
    big: "Every hospital",
    under: "From the Department of Health's list, on one map",
    look: "picture",
    picture: "/myday.webp",
    chip: "MedReps",
    summary:
      "Reps plan their day on a map of their own areas, with every hospital on the Department of Health's list and whose area each one falls in.",
    body: [
      "A rep's day starts with My day: the visits planned, the orders waiting and the customers to follow up. The map shows the rep's own areas and the hospitals inside them.",
      "Heads and the CEO see People today at the top of their Home: who is out in the field and where, without a single phone call.",
      "Because the hospital list comes from the Department of Health, new reps do not have to build their customer list from nothing; it is already on the map, marked with whose area it is.",
    ],
    minutes: 5,
  },
  {
    slug: "tested-with-130-people",
    tag: "Quality",
    title: "Tested with 130 people before anyone signs in",
    big: "130",
    under: "People in the test that checks who sees what",
    look: "number",
    picture: "/home-export/images/office2.jpg",
    chip: "Data checks",
    summary:
      "Before each change goes out, an automatic test builds a company of 130 people and checks that each one sees only what their role allows.",
    body: [
      "A system with many roles can go wrong in quiet ways: a rep sees another team's customers, or a head misses one of their own people. These mistakes are hard to spot by clicking around.",
      "So every change to Bishnoi One runs a test company of 130 people, from reps to the CEO, and checks what each one can see and do. If a single person sees something they should not, the change does not go out.",
      "Alongside it, the data checks in the Admin panel compare the real company's records against each other, so a mistake in the data is found by the system before it is found by a customer.",
    ],
    minutes: 3,
  },
  {
    slug: "nothing-with-history-is-deleted",
    tag: "Data you can trust",
    title: "Why nothing with history is ever deleted",
    big: "Nothing with history is deleted: cancel, reverse, archive.",
    under: "Bishnoi One, house rule",
    look: "quote",
    picture: "/home-export/images/howwework.jpg",
    chip: "Bishnoi One",
    summary:
      "A deleted record hides a mistake; a reversed one shows it and fixes it. Here is why every order, payment and stock move in Bishnoi One keeps its past.",
    body: [
      "When an order is wrong, the easy thing is to delete it and start again. The trouble is that the order already touched other records: stock was held, an invoice may have gone out, a rep's numbers moved. Deleting it leaves holes that nobody can explain a month later.",
      "Bishnoi One never deletes a record that has history. An order is cancelled, a payment is reversed, a customer is archived. Each of those is a new step on the record, with who did it and when, so Finance and Management can always follow what happened.",
      "This also makes the system easier to check. The Admin panel's data checks compare the records against each other every day; because nothing disappears, a number that does not add up can always be traced back to the step that changed it.",
    ],
    minutes: 3,
  },
  {
    slug: "fifteen-minute-reply",
    tag: "Online desk",
    title: "The 15-minute reply: how the Online desk keeps patients waiting less",
    big: "15 min",
    under: "To answer every new enquiry",
    look: "number",
    picture: "/huddle.webp",
    chip: "Online desk",
    summary:
      "A patient who asks about a medicine and hears nothing for an hour buys elsewhere. The Online desk's clock shows who is waiting and for how long.",
    body: [
      "Every new enquiry that reaches the Online desk starts a 15-minute clock. The desk sees the enquiries waiting for a reply at the top of its day, oldest first, with the time left on each.",
      "At 8:00 every morning the desk's coach gets a short pulse: enquiries still waiting, replies that came late yesterday, and orders to check on. Nothing has to be counted by hand.",
      "The point is not to rush people. It is to make sure no patient is forgotten in a busy inbox, and that the coach can help the desk before a late reply becomes a lost customer.",
    ],
    minutes: 4,
  },
  {
    slug: "one-login-every-role-checked",
    tag: "Security",
    title: "Your own login, your role checked on every action",
    big: "Every call",
    under: "Checks the person's role, not just the screen",
    look: "picture",
    picture: "/home-export/images/tablelaptop.png",
    chip: "Admin",
    summary:
      "Hiding a button is not security. In Bishnoi One the server checks who you are and what your seat may do each time you save, approve or open something.",
    body: [
      "Many systems keep people out of a page by hiding its link. Anyone who finds the address can still open it. Bishnoi One works the other way round: every request to the server is checked against the person's role before anything is shown or saved.",
      "Everyone signs in as themselves, with their seat's login ID and a password only they know. The first password is a one-time one; they choose their own right after. Two-step sign-in adds a code from their phone.",
      "Because every action is tied to one person, the activity log can say exactly who approved a discount, changed a price or released an order, and when.",
    ],
    minutes: 3,
  },
  {
    slug: "fourteen-workspaces-one-record",
    tag: "Technology",
    title: "Fourteen workspaces, one set of records",
    big: "14",
    under: "Workspaces working from the same records",
    look: "number",
    picture: "/home-export/images/office.jpg",
    chip: "Bishnoi One",
    summary:
      "Sales, Finance, Dispatch, Inventory and HR each have their own screens, but they all read and write the same orders, customers and stock.",
    body: [
      "In most companies each team keeps its own spreadsheet, and the numbers never quite agree. Bishnoi One gives each team its own workspace with the screens it needs, but every workspace works on the same records underneath.",
      "When a rep books an order, Finance sees it to approve, Inventory sees the stock it needs, and Dispatch sees it to ship. Nobody copies anything from one sheet to another.",
      "Each workspace shows only what that team needs to do its work, so the screens stay simple even though the system underneath is large.",
    ],
    minutes: 4,
  },
  {
    slug: "money-in-whole-centavos",
    tag: "Finance",
    title: "Money in whole centavos: why the totals always add up",
    big: "₱0.00",
    under: "Difference between the order, the invoice and the books",
    look: "picture",
    picture: "/home-export/images/desk.png",
    chip: "Books",
    summary:
      "Computers are bad at decimals. Bishnoi One keeps every amount as a whole number of centavos, so no total is ever off by a rounding error.",
    body: [
      "Ask a computer to add 0.10 and 0.20 and it may not give exactly 0.30. Across thousands of orders, those tiny errors make the order, the invoice and the books disagree by a few centavos.",
      "Bishnoi One stores every amount as a whole number of centavos. ₱1,250.50 is kept as 125,050 centavos. Adding, discounting and splitting are done on whole numbers, and the peso sign is only added when the number is shown.",
      "The result is simple: the order, the invoice, the payment and the books always show the same total.",
    ],
    minutes: 3,
  },
];
