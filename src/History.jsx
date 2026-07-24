import { useEffect, useState } from "react";
import { supabase } from "./supabase";

const P = {
  cream: "#F5F0E8", darkGreen: "#1C3A2E", gold: "#C9A84C",
  lightGold: "#E8D5A3", darkText: "#1A1A1A", muted: "#6B7280",
  white: "#FFFFFF", card: "#FDFAF4", border: "#E8D5A388",
  red: "#C53030", redBg: "#FFF5F5", redBorder: "#FEB2B2",
};

export default function History() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      const { data, error } = await supabase
        .from("posts")
        .select("*")
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) setError(error.message);
      else setRows(data || []);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <p style={{ textAlign: "center", color: P.muted, marginTop: 28,
        fontFamily: "'DM Sans',sans-serif", fontSize: 13 }}>
        Loading history…
      </p>
    );
  }

  if (error) {
    return (
      <div style={{ background: P.redBg, border: `1px solid ${P.redBorder}`, color: P.red,
        borderRadius: 8, padding: "10px 14px", fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>
        {error}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <p style={{ textAlign: "center", color: P.muted, marginTop: 28,
        fontFamily: "'DM Sans',sans-serif", fontSize: 13 }}>
        No history yet — posts you create will show up here.
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {rows.map((row) => (
        <div key={row.id} style={{ background: P.white, borderRadius: 12, padding: 14,
          border: `1px solid ${P.border}`, display: "flex", gap: 12, alignItems: "center" }}>
          {row.image && (
            <img src={row.image} alt="" style={{ width: 48, height: 48, borderRadius: 8,
              objectFit: "cover", flexShrink: 0 }} />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 12, fontWeight: 700,
              color: P.darkText }}>
              {row.brand_name || "Untitled"} · {row.platform}
            </div>
            <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: P.muted,
              whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {row.caption || "—"}
            </div>
          </div>
          <div style={{ fontSize: 10, color: P.muted, fontFamily: "'DM Sans',sans-serif",
            flexShrink: 0 }}>
            {row.created_at ? new Date(row.created_at).toLocaleDateString() : ""}
          </div>
        </div>
      ))}
    </div>
  );
}
