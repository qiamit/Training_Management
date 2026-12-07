import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { applyActionCode, onAuthStateChanged } from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase/client";

export function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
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
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-100 px-4 text-center">
      <p className="text-sm text-slate-700">{status}</p>
      <Link to="/" className="text-sm font-semibold text-indigo-600 underline">
        Go to home
      </Link>
    </div>
  );
}
