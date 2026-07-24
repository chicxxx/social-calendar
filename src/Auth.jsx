import { useState } from "react";
import { supabase } from "./supabase";

const P = {
  cream: "#F5F0E8", darkGreen: "#1C3A2E", gold: "#C9A84C",
  lightGold: "#E8D5A3", darkText: "#1A1A1A", muted: "#6B7280",
  white: "#FFFFFF", card: "#FDFAF4", border: "#E8D5A388",
  red: "#C53030", redBg: "#FFF5F5", redBorder: "#FEB2B2",
};

export default function Auth() {
  const [mode, setMode] = useState("signin"); // "signin" | "signup"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(""); setMessage(""); setLoading(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMessage("Check your email to confirm your account, then sign in.");
      }
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: P.cream, display: "flex",
      alignItems: "center", justifyContent: "center", padding: 20 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;1,400&family=DM+Sans:wght@400;500;600;700&display=swap');
        *{box-sizing:border-box;}
      `}</style>
      <div style={{ width: "100%", maxWidth: 380, background: P.white, borderRadius: 16,
        padding: 32, border: `1px solid ${P.border}`, boxShadow: "0 4px 20px rgba(0,0,0,.06)" }}>
        <h1 style={{ margin: 0, fontFamily: "'Playfair Display',serif", fontSize: 22, color: P.darkGreen,
          textAlign: "center" }}>
          ✦ Social Calendar
        </h1>
        <p style={{ margin: "4px 0 24px", fontSize: 12, color: P.muted, textAlign: "center",
          fontFamily: "'DM Sans',sans-serif" }}>
          {mode === "signin" ? "Sign in to continue" : "Create your account"}
        </p>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ padding: "11px 14px", borderRadius: 10, border: `1px solid ${P.border}`,
              fontFamily: "'DM Sans',sans-serif", fontSize: 13, outline: "none" }}
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ padding: "11px 14px", borderRadius: 10, border: `1px solid ${P.border}`,
              fontFamily: "'DM Sans',sans-serif", fontSize: 13, outline: "none" }}
          />

          {error && (
            <div style={{ background: P.redBg, border: `1px solid ${P.redBorder}`, color: P.red,
              borderRadius: 8, padding: "8px 12px", fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>
              {error}
            </div>
          )}
          {message && (
            <div style={{ background: P.gold + "22", border: `1px solid ${P.gold}44`, color: P.darkGreen,
              borderRadius: 8, padding: "8px 12px", fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{ marginTop: 4, padding: "12px 14px", borderRadius: 10, border: "none",
              background: P.darkGreen, color: P.cream, fontFamily: "'DM Sans',sans-serif",
              fontSize: 13, fontWeight: 700, cursor: loading ? "default" : "pointer",
              opacity: loading ? 0.7 : 1 }}
          >
            {loading ? "Please wait…" : mode === "signin" ? "Sign In" : "Sign Up"}
          </button>
        </form>

        <p style={{ textAlign: "center", marginTop: 18, fontSize: 12, color: P.muted,
          fontFamily: "'DM Sans',sans-serif" }}>
          {mode === "signin" ? "Don't have an account?" : "Already have an account?"}{" "}
          <button
            onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(""); setMessage(""); }}
            style={{ background: "none", border: "none", color: P.darkGreen, fontWeight: 700,
              cursor: "pointer", fontFamily: "'DM Sans',sans-serif", fontSize: 12, padding: 0 }}
          >
            {mode === "signin" ? "Sign up" : "Sign in"}
          </button>
        </p>
      </div>
    </div>
  );
}
