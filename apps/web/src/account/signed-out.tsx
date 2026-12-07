// Where an app's page sends a browser that isn't signed in (5 Dec 2026): the one sign-in, which
// opens the page asked for once signed in. The root itself is the home page (shell.tsx).

import { Navigate, useLocation } from "react-router-dom";

export function SignedOut() {
  const location = useLocation();
  return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />;
}
