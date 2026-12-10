// The Contact routes (/contact and /articles/<slug>, Aryan 4 Dec), under the home page's navbar and
// above its footer, as the About page (about-page.tsx).

import { lazy, Suspense, useEffect } from "react";
import { Navigate, useParams } from "react-router-dom";
import { ARTICLES } from "./articles-data";
import { ArticleView, ContactPage } from "./contact";

const AboutPage = lazy(() => import("../home-export").then((module) => ({ default: module.AboutPage })));

export function ContactRoute() {
  // /contact#articles (an article's "All articles"): go to the slider once the page is in. The
  // frame scrolls to the top when it first shows, so this waits a moment after it.
  useEffect(() => {
    if (window.location.hash !== "#articles") return;
    const later = window.setTimeout(() => document.getElementById("articles")?.scrollIntoView(), 150);
    return () => window.clearTimeout(later);
  }, []);
  return (
    // solid-nav: the navbar stays white here, even at the top where it is see-through elsewhere
    // (site-nav.css), so the dark form under it never shows through (Aryan, 4 Dec).
    <main className="solid-nav relative isolate min-h-dvh overflow-x-clip bg-white font-[Poppins,sans-serif]">
      <Suspense fallback={<div className="min-h-dvh bg-white" />}>
        <AboutPage>
          <ContactPage />
        </AboutPage>
      </Suspense>
    </main>
  );
}

export function ArticleRoute() {
  const { slug } = useParams();
  const article = ARTICLES.find((each) => each.slug === slug);
  if (!article) return <Navigate to="/contact#articles" replace />;
  // key: a new article starts at the top (the frame scrolls up once when it first shows).
  return (
    <main key={article.slug} className="relative isolate min-h-dvh overflow-x-clip bg-white font-[Poppins,sans-serif]">
      <Suspense fallback={<div className="min-h-dvh bg-white" />}>
        <AboutPage>
          <ArticleView article={article} />
        </AboutPage>
      </Suspense>
    </main>
  );
}
