import { HomeLink, StatusScreen } from "@/components/status-screen";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { applyActionCode, onAuthStateChanged } from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase/client";

/** Path of a link back into this website; anything else is ignored. */
function ownPath(url: string | null): string | null {
  if (!url) return null;
  try {
    const target = new URL(url);
    if (target.origin !== window.location.origin) return null;
    return `${target.pathname}${target.search}`;
  } catch {
    return null;
  }
}

export function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const continuePath = ownPath(searchParams.get("continueUrl"));
  const [status, setStatus] = useState("Confirming your email…");

  useEffect(() => {
    const oobCode = searchParams.get("oobCode");
    if (oobCode) {
      void applyActionCode(firebaseAuth, oobCode)
        .then(() => {
          setStatus("Email confirmed. You can continue to your portal.");
        })
        .catch(() => {
          setStatus(
            "This verification link may have expired or already been used. You can sign in directly.",
          );
        });
      return;
    }

    const unsubscribe = onAuthStateChanged(firebaseAuth, (user) => {
      if (user) {
        setStatus("Email confirmed. You can continue to your portal.");
      } else {
        setStatus(
          "If you opened this from an email link, confirmation may take a moment. You can sign in once verified.",
        );
      }
    });

    return () => unsubscribe();
  }, [searchParams]);

  return (
    <StatusScreen message={status}>
      {continuePath ? (
        <Link
          to={continuePath}
          className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover"
        >
          Continue to Sign In
        </Link>
      ) : (
        <HomeLink />
      )}
    </StatusScreen>
  );
}
