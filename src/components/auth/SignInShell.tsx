// SPDX-License-Identifier: MIT
import { Eye, EyeOff, Lock, Network, ShieldCheck } from "lucide-react";
import type React from "react";
import { useState } from "react";

import { signInLocal, type AuthProviderInfo } from "../../api/liveAdapters";

interface Props {
  readonly providers: readonly AuthProviderInfo[];
  readonly apiReachable: boolean;
  readonly latencyMs: number;
  readonly onAuthenticated: () => void;
  readonly onSwitchToFixtures: () => void;
}

export function SignInShell({
  providers,
  apiReachable,
  latencyMs,
  onAuthenticated,
  onSwitchToFixtures,
}: Props): React.JSX.Element {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setSubmitting(true);
    setError(null);
    const trimmedCode = mfaCode.trim();
    const challenge =
      mfaRequired && trimmedCode
        ? /^\d{6}$/.test(trimmedCode)
          ? { totpCode: trimmedCode }
          : { recoveryCode: trimmedCode }
        : undefined;
    const res = await signInLocal(username, password, challenge);
    setSubmitting(false);
    if (res.httpStatus === 202) {
      const challengeStatus = typeof res.data?.status === "string" ? res.data.status : "";
      if (challengeStatus === "mfa_required") {
        setMfaRequired(true);
        setError(
          "Enter your 6-digit authenticator code or a one-time recovery code to finish sign-in.",
        );
        return;
      }
      if (challengeStatus === "must_change_password") {
        setError(
          "Password rotation is required before opening the console. Rotate the local credential with your operator CLI or identity administrator.",
        );
        return;
      }
      setError("Additional authentication verification is required before sign-in can complete.");
      return;
    }
    if (res.status === "ready" && res.httpStatus === 200) {
      onAuthenticated();
    } else {
      setError(res.errorMessage ?? "Sign-in failed. Verify credentials and API connectivity.");
    }
  };

  return (
    <main
      className="page-shell"
      style={{
        width: "100vw",
        height: "100vh",
        background:
          "radial-gradient(circle at 50% 42%, rgba(34,211,238,0.09), transparent 52%), #09090b",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        style={{
          width: 400,
          maxWidth: "94vw",
          borderRadius: 14,
          border: "1px solid var(--border)",
          background: "rgba(17, 17, 20, 0.94)",
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.7)",
          padding: "28px 26px 24px",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div
            className="brand-mark"
            style={{ width: 38, height: 38, margin: "0 auto 12px", borderRadius: 10 }}
          >
            <Network size={20} />
          </div>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Sign in to Eshu Console
          </h1>
          <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--text-muted)" }}>
            Explore your code-to-cloud knowledge graph.
          </p>
        </div>

        {/* Render only validated same-origin backend SSO links */}
        {providers.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
            {providers.map((p) => (
              <a
                key={p.id}
                href={p.loginUrl}
                className="icon-btn"
                style={{
                  width: "100%",
                  justifyContent: "center",
                  padding: "9px 12px",
                  textDecoration: "none",
                  color: "var(--text)",
                }}
              >
                Continue with {p.displayName}
              </a>
            ))}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                margin: "6px 0",
                fontSize: 11,
                color: "var(--text-subtle)",
              }}
            >
              <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
              <span>or local credentials</span>
              <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
            </div>
          </div>
        ) : null}

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 5,
              fontSize: 12,
              color: "var(--text-muted)",
            }}
          >
            Email or Username
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              style={{
                height: 36,
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "#0b0b0e",
                color: "var(--text)",
                padding: "0 11px",
                fontSize: 13,
              }}
            />
          </label>

          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 5,
              fontSize: 12,
              color: "var(--text-muted)",
            }}
          >
            Password
            <div style={{ position: "relative" }}>
              <input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  width: "100%",
                  height: 36,
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "#0b0b0e",
                  color: "var(--text)",
                  padding: "0 36px 0 11px",
                  fontSize: 13,
                }}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
                style={{
                  position: "absolute",
                  right: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  border: 0,
                  background: "transparent",
                  color: "var(--text-subtle)",
                  cursor: "pointer",
                  padding: 4,
                }}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </label>

          {mfaRequired ? (
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 5,
                fontSize: 12,
                color: "var(--text-muted)",
              }}
            >
              Authenticator or Recovery Code
              <input
                type="text"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456 or recovery code"
                style={{
                  height: 36,
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "#0b0b0e",
                  color: "var(--text)",
                  padding: "0 11px",
                  fontSize: 13,
                }}
              />
            </label>
          ) : null}

          {error ? (
            <div
              className="cve-box dashed-warn"
              style={{ marginBottom: 0, fontSize: 12, color: "#fde68a" }}
            >
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting || !username.trim() || !password}
            style={{
              height: 38,
              borderRadius: 8,
              border: 0,
              background: "var(--cyan)",
              color: "#09090b",
              fontWeight: 600,
              fontSize: 13,
              cursor: submitting ? "wait" : "pointer",
              marginTop: 4,
            }}
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <div style={{ marginTop: 14, textAlign: "center" }}>
          <button
            type="button"
            className="icon-btn"
            style={{ width: "100%", justifyContent: "center" }}
            onClick={onSwitchToFixtures}
          >
            Explore Synthetic Demo Fixtures (Offline Mode)
          </button>
        </div>
      </div>

      <div className={`truth-pill ${apiReachable ? "" : "partial"}`} style={{ marginTop: 18 }}>
        {apiReachable ? <ShieldCheck size={13} /> : <Lock size={13} />}
        <span>
          {apiReachable
            ? `API Connected · ${latencyMs}ms · Browser Session CSRF Protected`
            : "No /eshu-api upstream configured · Offline Fixture Mode available"}
        </span>
      </div>
    </main>
  );
}
