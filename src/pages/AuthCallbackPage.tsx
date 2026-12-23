import { HomeLink, StatusScreen } from "@/components/status-screen";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
    <StatusScreen message={status}>
      <HomeLink />
    </StatusScreen>
  );
}
