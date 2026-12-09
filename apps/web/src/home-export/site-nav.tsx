// The exported home page's navbar and footer, filled with this app's own navigation: Systems
// (the portal's workspaces in three columns, Selling, Operations and Office, each opening its own
// sign-in, /login/<key>), Solutions (/solutions/<slug>, Aryan 3 Dec) and About Us (/about); no Sign up (Aryan, 27 Nov: the Admin adds people). The look is the export's (its classes, logo and icons); the icons beside each
// workspace are the portal's own tile icons.

import {
  Boxes,
  Building2,
  Handshake,
  Hospital,
  type LucideIcon,
  Mail,
  Pill,
  Stethoscope,
  TrendingUp,
  Truck,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { heroLogo } from "../portal/hero-logos";
import { SOLUTION_GROUPS, solutionLink, solutionsIn } from "../portal/solutions-data";
import { systemLink } from "../portal/systems-data";
import { ALL_SYSTEMS, signInPath, type Workspace } from "../workspaces";
import { Icon, OrbitLogo, useScrollPosition } from "./HomePage.jsx";
import "./site-nav.css";

const GROUPS = [
  { id: "selling", label: "Selling", note: "Field, teams and the online desk" },
  { id: "operations", label: "Operations", note: "Approvals, money, stock and delivery" },
  { id: "office", label: "Office", note: "People, compliance and the company" },
] as const;

type GroupId = (typeof GROUPS)[number]["id"];
const inGroup = (id: GroupId) => ALL_SYSTEMS.filter((one) => one.group === id);
/** A system's sign-in, for the workspace search; a system on the way has none. The menus and the
 *  footer open the system's own page instead (/systems/<key>, Aryan 7 Dec), with its sign-in there. */
const signInTo = (one: Workspace) => (one.soon ? "#" : signInPath(one.key));

/** A workspace's own logo, the same as in the hero and the Systems menu. */
function TileIcon({ workspace }: { workspace: Workspace }) {
  return (
    <img
      src={heroLogo(workspace.key)}
      alt=""
      aria-hidden="true"
      decoding="async"
      style={{ display: "block", width: "100%", height: "100%", objectFit: "contain" }}
    />
  );
}

/** The logo and the Sign in links. On the home page (/) they scroll; on another page (the
 *  About page) they go to the home page first, and to its systems section for Sign in. */
function usePlaces() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const home = pathname === "/";
  return {
    toTop: () => (home ? window.scrollTo({ top: 0, behavior: "smooth" }) : navigate("/")),
    toWorkspaces: () => {
      const section = home && document.getElementById("systems");
      if (section) section.scrollIntoView({ behavior: "smooth" });
      else navigate("/#systems");
    },
    /** Sign in: first the choice of system (/signin, Aryan 25 Nov), then its sign-in. */
    toSignIn: () => navigate("/signin"),
  };
}

/** The workspace search: as you type, a short list of matching workspaces opens under the bar
 *  (nothing shows on a click alone); Enter or a click opens the one picked. */
function SearchBar({ className = "", onOpen }: { className?: string; onOpen?: () => void }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const listId = `hx-workspaces${className ? "-drawer" : ""}`;

  const words = query.trim().toLowerCase();
  const matches = words
    ? [
        ...ALL_SYSTEMS.filter((one) => one.label.toLowerCase().startsWith(words)),
        ...ALL_SYSTEMS.filter(
          (one) => !one.label.toLowerCase().startsWith(words) && `${one.label} ${one.about}`.toLowerCase().includes(words),
        ),
      ]
    : [];
  const shown = focused && words.length > 0;

  const go = (one: Workspace) => {
    setQuery("");
    setFocused(false);
    input.current?.blur();
    if (one.soon) return;
    onOpen?.();
    navigate(signInTo(one));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = matches[active] ?? matches[0];
    if (found) go(found);
  };

  return (
    <form
      className={`nav__search nav__search--suggest ${className}`}
      role="search"
      onSubmit={submit}
      onClick={() => input.current?.focus()}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <Icon name="search" size={18} />
      <input
        ref={input}
        type="text"
        name="q"
        autoComplete="off"
        placeholder="Search workspaces"
        aria-label="Search workspaces"
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        value={query}
        onFocus={() => setFocused(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setFocused(true);
        }}
        onKeyDown={(event) => {
          if (!shown) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((now) => Math.min(now + 1, Math.max(matches.length - 1, 0)));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((now) => Math.max(now - 1, 0));
          } else if (event.key === "Escape") {
            event.stopPropagation();
            setFocused(false);
          }
        }}
      />
      {shown && (
        <div className="search-suggest" id={listId} role="listbox" aria-label="Workspaces">
          {matches.length ? (
            matches.map((one, i) => (
              <button
                key={one.key}
                type="button"
                role="option"
                aria-selected={i === active}
                className={`search-suggest__item ${i === active ? "is-active" : ""}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => go(one)}
              >
                <img src={heroLogo(one.key)} alt="" width={26} height={26} />
                <span>
                  <strong>{one.label}</strong>
                  <small>{one.about}</small>
                </span>
              </button>
            ))
          ) : (
            <p className="search-suggest__none">No workspace by that name.</p>
          )}
        </div>
      )}
    </form>
  );
}

/** "Systems": every workspace in three columns, Selling, Operations and Office. */
function SystemsPanel({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="mega mega--systems">
      <div className="systems-menu">
        {GROUPS.map((group) => (
          <section key={group.id} className="systems-menu__col" aria-labelledby={`systems-${group.id}`}>
            <p className="systems-menu__head" id={`systems-${group.id}`}>
              {group.label}
            </p>
            <p className="systems-menu__note">{group.note}</p>
            <ul>
              {inGroup(group.id).map((one) => (
                <li key={one.key}>
                  <Link className="systems-menu__app" to={systemLink(one.key)} onClick={onNavigate}>
                    <img src={heroLogo(one.key)} alt="" width={28} height={28} decoding="async" />
                    <span>
                      <strong>
                        {one.label}
                        <Icon name="arrowRight" size={14} />
                      </strong>
                      <small>{one.about}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mega__footer">
        <span>Your own login opens what your role allows.</span>
        <Link className="link-arrow" to="/systems" onClick={onNavigate}>
          All systems <Icon name="arrowRight" size={16} />
        </Link>
      </div>
    </div>
  );
}

/** "Solutions": who Bishnoi One is for, in three columns: by industry, by team, by company size. */
function SolutionsPanel({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="mega mega--systems">
      <div className="systems-menu">
        {SOLUTION_GROUPS.map((group) => (
          <section key={group.id} className="systems-menu__col" aria-labelledby={`solutions-${group.id}`}>
            <p className="systems-menu__head" id={`solutions-${group.id}`}>
              {group.label}
            </p>
            <p className="systems-menu__note">{group.note}</p>
            <ul>
              {solutionsIn(group.id).map((one) => (
                <li key={one.slug}>
                  <Link className="systems-menu__app" to={solutionLink(one)} onClick={onNavigate}>
                    <SolutionGlyph slug={one.slug} />
                    <span>
                      <strong>
                        {one.label}
                        <Icon name="arrowRight" size={14} />
                      </strong>
                      <small>{one.short}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mega__footer">
        <span>The same systems, seen from where you stand.</span>
        <Link className="link-arrow" to="/solutions" onClick={onNavigate}>
          All solutions <Icon name="arrowRight" size={16} />
        </Link>
      </div>
    </div>
  );
}

type Menu = "systems" | "solutions";

export function Navbar() {
  const { toTop, toSignIn } = usePlaces();
  const [openMenu, setOpenMenu] = useState<Menu | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSystems, setMobileSystems] = useState(false);
  const [mobileSolutions, setMobileSolutions] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const scrollY = useScrollPosition();
  useEffect(() => {
    if (!mobileOpen) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [mobileOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpenMenu(null);
      setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Hover intent: a short grace period so the panel doesn't flicker shut between trigger and panel.
  const openWithIntent = (id: Menu | null) => {
    window.clearTimeout(closeTimer.current);
    setOpenMenu(id);
  };
  const closeWithIntent = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpenMenu(null), 140);
  };
  const closeAll = () => {
    setOpenMenu(null);
    setMobileOpen(false);
  };

  return (
    <>
      <header
        className={`nav is-scrolled ${scrollY < 8 ? "is-top" : ""}`}
        onMouseLeave={closeWithIntent}
      >
        <div className="nav__inner shell shell--wide">
          <a
            className="nav__brand"
            href="#top"
            aria-label="Bishnoi One, back to the top"
            onClick={(event) => {
              event.preventDefault();
              closeAll();
              toTop();
            }}
          >
            <OrbitLogo variant="lockup" />
          </a>

          <nav className="nav__links nav__links--pill" aria-label="Main">
            <div className="nav__item" onMouseEnter={() => openWithIntent("systems")} onFocus={() => openWithIntent("systems")}>
              <button
                type="button"
                className={`nav__trigger ${openMenu === "systems" ? "is-open" : ""}`}
                aria-expanded={openMenu === "systems"}
                onClick={() => setOpenMenu(openMenu === "systems" ? null : "systems")}
              >
                Systems
                <Icon name="chevronDown" size={16} />
              </button>
            </div>
            <div className="nav__item" onMouseEnter={() => openWithIntent("solutions")} onFocus={() => openWithIntent("solutions")}>
              <button
                type="button"
                className={`nav__trigger ${openMenu === "solutions" ? "is-open" : ""}`}
                aria-expanded={openMenu === "solutions"}
                onClick={() => setOpenMenu(openMenu === "solutions" ? null : "solutions")}
              >
                Solutions
                <Icon name="chevronDown" size={16} />
              </button>
            </div>
            <Link className="nav__trigger" to="/about" onClick={closeAll}>
              About Us
            </Link>
            <Link className="nav__trigger" to="/contact" onClick={closeAll}>
              Contact Us
            </Link>
          </nav>

          <SearchBar />

          <div className="nav__actions">
            <a
              className="btn btn--gradient btn--sm nav__login"
              href="/signin"
              onClick={(event) => {
                event.preventDefault();
                closeAll();
                toSignIn();
              }}
            >
              Sign in
            </a>
            <button
              type="button"
              className="nav__burger"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((open) => !open)}
            >
              <Icon name={mobileOpen ? "close" : "menu"} size={24} />
            </button>
          </div>
        </div>

        <div className={`nav__panel ${openMenu ? "is-open" : ""}`} onMouseEnter={() => openWithIntent(openMenu)} onMouseLeave={closeWithIntent}>
          <div className="nav__panel-inner shell">{openMenu === "systems" && <SystemsPanel onNavigate={() => setOpenMenu(null)} />}
            {openMenu === "solutions" && <SolutionsPanel onNavigate={() => setOpenMenu(null)} />}</div>
        </div>
      </header>

      {/* The phone drawer; `inert` keeps its links out of the tab order while it is shut. */}
      <div className={`drawer ${mobileOpen ? "is-open" : ""}`} aria-hidden={!mobileOpen} inert={!mobileOpen}>
        <div className="drawer__scroll">
          <SearchBar className="nav__search--drawer" onOpen={() => setMobileOpen(false)} />
          <nav className="drawer__nav" aria-label="Mobile">
            <div className={`drawer__group ${mobileSystems ? "is-open" : ""}`}>
              <button type="button" className="drawer__trigger" aria-expanded={mobileSystems} onClick={() => setMobileSystems(!mobileSystems)}>
                Systems
                <Icon name="chevronDown" size={20} />
              </button>
              <div className="drawer__sub">
                <div className="drawer__sub-inner">
                  {GROUPS.map((group) => (
                    <div key={group.id} className="drawer__systems-group">
                      <p className="drawer__systems-head">{group.label}</p>
                      {inGroup(group.id).map((one) => (
                        <Link key={one.key} to={systemLink(one.key)} onClick={() => setMobileOpen(false)}>
                          <strong>{one.label}</strong>
                          <span>{one.about}</span>
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className={`drawer__group ${mobileSolutions ? "is-open" : ""}`}>
              <button type="button" className="drawer__trigger" aria-expanded={mobileSolutions} onClick={() => setMobileSolutions(!mobileSolutions)}>
                Solutions
                <Icon name="chevronDown" size={20} />
              </button>
              <div className="drawer__sub">
                <div className="drawer__sub-inner">
                  {SOLUTION_GROUPS.map((group) => (
                    <div key={group.id} className="drawer__systems-group">
                      <p className="drawer__systems-head">{group.label}</p>
                      {solutionsIn(group.id).map((one) => (
                        <Link key={one.slug} className="drawer__solution" to={solutionLink(one)} onClick={() => setMobileOpen(false)}>
                          <SolutionGlyph slug={one.slug} />
                          <span>
                            <strong>{one.label}</strong>
                            <span>{one.short}</span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <Link className="drawer__trigger" to="/about" onClick={() => setMobileOpen(false)}>
              About Us
            </Link>
            <Link className="drawer__trigger" to="/contact" onClick={() => setMobileOpen(false)}>
              Contact Us
            </Link>
          </nav>
          <div className="drawer__actions">
            <a
              className="btn btn--gradient btn--block btn--lg"
              href="/signin"
              onClick={(event) => {
                event.preventDefault();
                closeAll();
                toSignIn();
              }}
            >
              Sign in
            </a>
          </div>
        </div>
      </div>
      <button
        type="button"
        className={`drawer__scrim ${mobileOpen ? "is-open" : ""}`}
        aria-label="Close menu"
        inert={!mobileOpen}
        onClick={() => setMobileOpen(false)}
      />
    </>
  );
}

/** A small icon before each solution in the Solutions menu (Aryan, 4 Dec). */
const SOLUTION_ICON: Record<string, LucideIcon> = {
  "pharma-distributors": Pill,
  "hospital-suppliers": Hospital,
  clinics: Stethoscope,
  wholesalers: Boxes,
  sales: Handshake,
  finance: Wallet,
  "warehouse-and-dispatch": Truck,
  hr: Users,
  "small-teams": UserRound,
  "growing-companies": TrendingUp,
  "many-branches": Building2,
};

/** A solution's icon in its small orange square. */
function SolutionGlyph({ slug }: { slug: string }) {
  const Glyph = SOLUTION_ICON[slug];
  if (!Glyph) return null;
  return (
    <span className="solution-glyph" aria-hidden="true">
      <Glyph size={16} strokeWidth={2} />
    </span>
  );
}

/** The company's email, on the footer's last line (Aryan, 4 Dec). */
const COMPANY_EMAIL = "bishnoione@one.com";

/** The social circles on the footer's last line, each in its own colour (Aryan, 4 Dec). A blank
 *  address shows the circle without a link: put each page's address here when there is one. */
const SOCIALS: { name: string; url: string; colour: string; path: string }[] = [
  {
    name: "Facebook",
    url: "",
    colour: "#1877f2",
    path: "M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3z",
  },
  {
    name: "Instagram",
    url: "",
    colour: "linear-gradient(45deg, #feda75 0%, #fa7e1e 25%, #d62976 55%, #962fbf 80%, #4f5bd5 100%)",
    path: "M12 7.4a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2zm0 7.6a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm4.8-8.9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2zM20.9 8c-.1-1.4-.4-2.7-1.5-3.8S17 2.8 15.6 2.7c-1.5-.1-5.8-.1-7.3 0-1.4.1-2.7.4-3.8 1.5S3 6.6 2.9 8c-.1 1.5-.1 5.8 0 7.3.1 1.4.4 2.7 1.5 3.8s2.4 1.4 3.8 1.5c1.5.1 5.8.1 7.3 0 1.4-.1 2.7-.4 3.8-1.5s1.4-2.4 1.5-3.8c.1-1.5.1-5.8.1-7.3zm-2 9.2a3 3 0 0 1-1.7 1.7c-1.2.5-4 .4-5.2.4s-4.1.1-5.2-.4a3 3 0 0 1-1.7-1.7c-.5-1.2-.4-4-.4-5.2s-.1-4.1.4-5.2a3 3 0 0 1 1.7-1.7C8 4.6 10.8 4.7 12 4.7s4.1-.1 5.2.4a3 3 0 0 1 1.7 1.7c.5 1.2.4 4 .4 5.2s.1 4.1-.4 5.2z",
  },
  {
    name: "LinkedIn",
    url: "",
    colour: "#0a66c2",
    path: "M6.9 8.8H3.6V20h3.3V8.8zM5.2 3.5a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zM20.4 13.6c0-3-1.6-5.1-4.4-5.1-1.5 0-2.5.8-2.9 1.6V8.8H9.9V20h3.3v-5.6c0-1.5.3-2.9 2.1-2.9s1.8 1.7 1.8 3V20h3.3v-6.4z",
  },
  {
    name: "X",
    url: "",
    colour: "#000000",
    path: "M17.8 3.5h2.9l-6.4 7.3 7.5 9.9h-5.9l-4.6-6-5.3 6H3.1l6.8-7.8-7.2-9.4h6l4.2 5.5 4.9-5.5zm-1 15.5h1.6L7.9 5.1H6.2l10.6 13.9z",
  },
  {
    name: "YouTube",
    url: "",
    colour: "#ff0000",
    path: "M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3z",
  },
  {
    name: "TikTok",
    url: "",
    colour: "#010101",
    path: "M16.6 5.8a4.3 4.3 0 0 1-1-2.8h-3.1v12.4a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.7a5.8 5.8 0 1 0 5 5.7V9.1a7.3 7.3 0 0 0 4.3 1.4V7.4a4.3 4.3 0 0 1-3.4-1.6z",
  },
];

/** A social mark in white, drawn here (the icon sets have no brand marks). */
function SocialMark({ social }: { social: { path: string } }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="#ffffff" fillRule="evenodd">
      <path d={social.path} />
    </svg>
  );
}

/** What the company's system really does, from its own rules, in place of the export's badges. */
const FACTS: { icon: "shield" | "people" | "check" | "board"; text: string }[] = [
  { icon: "people", text: "Your own login" },
  { icon: "shield", text: "Your role checked on every action" },
  { icon: "check", text: "Every change kept, who and when" },
  { icon: "board", text: "Nothing with history is deleted" },
];

export function Footer() {
  const { toSignIn } = usePlaces();
  return (
    <footer className="footer">
      <div className="shell footer__top">
        <div className="footer__brand">
          <OrbitLogo />
          <p>
            Bishnoi One is the company portal: sales, approvals, money, stock, dispatch and people working from the same
            records. Pick your workspace and sign in as yourself.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" }}>
            <Link className="btn btn--gradient btn--sm" to="/signup">
              Create your account
            </Link>
            <a
              className="link-arrow"
              href="/signin"
              onClick={(event) => {
                event.preventDefault();
                toSignIn();
              }}
            >
              Sign in <Icon name="arrowRight" size={16} />
            </a>
          </div>
        </div>

        <nav className="footer__cols" aria-label="Footer">
          {GROUPS.map((group) => (
            <div key={group.id} className="footer__col">
              <h4>{group.label}</h4>
              <ul>
                {inGroup(group.id).map((one) => (
                  <li key={one.key}>
                    <Link to={systemLink(one.key)}>
                      <span className="footer__logo">
                        <TileIcon workspace={one} />
                      </span>
                      {one.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="footer__col">
            <h4>Bishnoi One</h4>
            <ul>
              <li>
                <Link to="/systems">
                  <Icon name="puzzle" size={16} className="footer__glyph" />
                  Systems
                </Link>
              </li>
              <li>
                <Link to="/help">
                  <Icon name="check" size={16} className="footer__glyph" />
                  Help and guides
                </Link>
              </li>
              <li>
                <Link to="/solutions">
                  <Icon name="board" size={16} className="footer__glyph" />
                  Solutions
                </Link>
              </li>
              <li>
                <Link to="/about">
                  <Icon name="sparkle" size={16} className="footer__glyph" />
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/contact">
                  <Icon name="headset" size={16} className="footer__glyph" />
                  Contact Us
                </Link>
              </li>
              <li>
                <a
                  href="/signin"
                  onClick={(event) => {
                    event.preventDefault();
                    toSignIn();
                  }}
                >
                  <Icon name="arrowRight" size={16} className="footer__glyph" />
                  Sign in
                </a>
              </li>
            </ul>
          </div>
        </nav>
      </div>

      <div className="shell footer__badges">
        {FACTS.map((fact) => (
          <span key={fact.text}>
            <Icon name={fact.icon} size={16} /> {fact.text}
          </span>
        ))}
      </div>

      <div className="shell footer__bottom">
        <p>© {new Date().getFullYear()} Bishnoi One. All rights reserved.</p>
        <a className="footer__email" href={`mailto:${COMPANY_EMAIL}`}>
          <Mail size={16} aria-hidden="true" /> {COMPANY_EMAIL}
        </a>
        <ul className="footer__socials" aria-label="Follow us">
          {SOCIALS.map((social) => (
            <li key={social.name}>
              {social.url ? (
                <a href={social.url} target="_blank" rel="noreferrer" aria-label={social.name} style={{ background: social.colour }}>
                  <SocialMark social={social} />
                </a>
              ) : (
                <span title={social.name} style={{ background: social.colour }}>
                  <SocialMark social={social} />
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
