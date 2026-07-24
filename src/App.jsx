import { useState, useRef, useEffect } from "react";
import { supabase } from "./supabase";
import Auth from "./Auth";
import History from "./History";

const P = {
  cream: "#F5F0E8", darkGreen: "#1C3A2E", gold: "#C9A84C",
  lightGold: "#E8D5A3", darkText: "#1A1A1A", muted: "#6B7280",
  white: "#FFFFFF", card: "#FDFAF4", border: "#E8D5A388",
  red: "#C53030", redBg: "#FFF5F5", redBorder: "#FEB2B2",
};

const PLATFORMS = [
  { id: "instagram", label: "Instagram", icon: "📸", color: "#E1306C" },
  { id: "facebook",  label: "Facebook",  icon: "👥", color: "#1877F2" },
  { id: "threads",   label: "Threads",   icon: "🧵", color: "#101010" },
];

const TONES = [
  { id: "poetic",        label: "Poetic & Dreamy",      icon: "🌙", desc: "Lyrical, sensory-rich, evocative" },
  { id: "bold",          label: "Bold & Direct",         icon: "⚡", desc: "Punchy, confident, no fluff" },
  { id: "warm",          label: "Warm & Conversational", icon: "☕", desc: "Friendly, relatable, human" },
  { id: "witty",         label: "Witty & Playful",       icon: "😏", desc: "Clever, light, personality-forward" },
  { id: "inspirational", label: "Inspirational",         icon: "✨", desc: "Uplifting, meaningful, aspirational" },
];

const COUNTRIES = [
  "Indonesia","Australia","Singapore","Thailand","Malaysia","Philippines",
  "United Arab Emirates","United Kingdom","United States","India",
  "Japan","South Korea","Vietnam","New Zealand","Germany","France",
];

const BRAND_COLORS = [
  "#1C3A2E","#C9A84C","#E1306C","#1877F2","#8B5CF6",
  "#059669","#DC2626","#EA580C","#0891B2","#101010",
];

const MONTHS = ["January","February","March","April","May","June",
  "July","August","September","October","November","December"];
const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

const getDaysInMonth     = (y, m) => new Date(y, m + 1, 0).getDate();
const getFirstDayOfMonth = (y, m) => new Date(y, m, 1).getDay();

// Returns only the base64 string (for API)
function fileToBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.split(",")[1]);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

// Returns the full data URL (data:image/...;base64,...) — persists in state unlike blob URLs
function fileToDataURL(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function extractJSON(raw) {
  const start = raw.indexOf("{");
  const end   = raw.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error(`No JSON found. Got: "${raw.slice(0,150)}"`);
  try { return JSON.parse(raw.slice(start, end + 1)); }
  catch(e) { throw new Error(`JSON parse failed: ${e.message}. Snippet: "${raw.slice(start, start+150)}"`); }
}

async function callClaude(body) {
  let rawText = "";
  try {
    const res = await fetch("/api/claude", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "claude-sonnet-5", max_tokens: 1000, ...body }),
    });
    rawText = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} — ${rawText.slice(0,300)}`);
    const data = JSON.parse(rawText);
    if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));
    const text = data.content?.find(b => b.type === "text")?.text;
    if (!text) throw new Error(`No text in response: ${rawText.slice(0,200)}`);
    return text;
  } catch(e) {
    throw new Error(e.message + (rawText && !e.message.includes(rawText.slice(0,20)) ? ` | Raw: ${rawText.slice(0,200)}` : ""));
  }
}

// ── Tone complement pairs ─────────────────────────────────────────────────
const complementTones = {
  poetic:        ["warm","inspirational"],
  bold:          ["witty","warm"],
  warm:          ["poetic","inspirational"],
  witty:         ["bold","warm"],
  inspirational: ["poetic","bold"],
};

const toneDesc = {
  poetic:        "lyrical, dreamy, sensory-rich language with beautiful imagery",
  bold:          "short punchy lines, confident, no filler, direct impact",
  warm:          "conversational and genuine, like a message from a real friend",
  witty:         "clever with a light touch of humour, personality-forward",
  inspirational: "uplifting, meaningful, speaks to aspirations without clichés",
};

const platformDesc = {
  instagram: "Instagram: hook in line 1, aspirational, encourage saves/shares",
  facebook:  "Facebook: community warmth, end with a question to drive comments",
  threads:   "Threads: casual punchy opener that invites replies",
};

// ── Caption generation ────────────────────────────────────────────────────
// Shared writing rules injected into every AI-generated prompt so output reads
// like a real person wrote it, not a generic AI assistant.
const HUMANIZE_RULES = `Writing rules — follow strictly:
- Write like a real person who knows this brand/niche, not like an AI assistant summarizing a topic.
- No AI-cliché phrases: avoid "elevate", "unlock", "dive into", "in today's world", "game-changer", "seamless", "unleash", "embark on", "nestled", "boasts", "whether you're... or...", "in a world where", "it's not just X, it's Y", "let's explore", "picture this".
- No em dashes (—) as a stylistic tic. Use periods or commas instead.
- Vary sentence length. Short sentences are fine. Avoid the "3-item rule of three" pattern in every line.
- Be specific and concrete, not vague and aspirational. Ground it in real, sensory detail rather than generic adjectives.
- Sound like someone who actually runs this account, not a copywriter demoing tone options.`;

async function generateAllCaptions(b64, mediaType, platform, toneId, country, brand) {
  const [toneB, toneC] = complementTones[toneId] || ["warm","bold"];

  const brandContext = brand
    ? `Brand: ${brand.name}
Brand description: ${brand.description}
Brand voice: ${brand.voice}
Target audience: ${brand.audience}`
    : "";

  // Pull a handful of live search results so captions can reference what's
  // actually trending right now, not just Claude's training knowledge.
  const trendQuery = [brand?.name, country, platform, "social media trends"].filter(Boolean).join(" ");
  const liveTrends = await fetchLiveNews(trendQuery);
  const trendContext = liveTrends.length
    ? `Current live search results for context (use these to reflect what's actually trending right now, don't just quote them):\n${
        liveTrends.slice(0,4).map(t => `- ${t.title}${t.snippet ? `: ${t.snippet}` : ""}`).join("\n")
      }`
    : "";

  const prompt = `You are a social media copywriter. Write humanized, non-AI-sounding copy.

${HUMANIZE_RULES}

${brandContext}

Platform: ${platformDesc[platform]}
Audience country: ${country}

${trendContext}

Look at this image and write 3 caption options.
Option A tone: ${toneDesc[toneId]}
Option B tone: ${toneDesc[toneB]}
Option C tone: ${toneDesc[toneC]}

${brand ? `The captions must reflect ${brand.name}'s brand voice: ${brand.voice}` : ""}

Respond with ONLY this JSON and nothing else:
{
  "brief": "one sentence describing what is in the image",
  "keywords": ["kw1","kw2","kw3","kw4","kw5"],
  "captions": [
    {"option":"A","tone_label":"short tone label","caption":"2-3 line caption no hashtags","cta":"one CTA line","hashtags":["tag1","tag2","tag3","tag4","tag5","tag6","tag7","tag8"]},
    {"option":"B","tone_label":"short tone label","caption":"2-3 line caption no hashtags","cta":"one CTA line","hashtags":["tag1","tag2","tag3","tag4","tag5","tag6","tag7","tag8"]},
    {"option":"C","tone_label":"short tone label","caption":"2-3 line caption no hashtags","cta":"one CTA line","hashtags":["tag1","tag2","tag3","tag4","tag5","tag6","tag7","tag8"]}
  ]
}`;

  const raw = await callClaude({
    max_tokens: 1800,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: b64 } },
        { type: "text", text: prompt },
      ],
    }],
  });
  return extractJSON(raw);
}

// ── Live news / sources via agent.ai ───────────────────────────────────────
// Calls the /api/agentai proxy. Returns a normalized array of {title, url, snippet}
// or [] on any failure — live sources are a bonus, never block the research flow.
async function fetchLiveNews(query) {
  try {
    const res = await fetch("/api/agentai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "get_search_results",
        params: { search_engine: "google", query, num_posts: 6 },
      }),
    });
    const rawText = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} — ${rawText.slice(0,200)}`);
    const data = JSON.parse(rawText);
    if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));

    // Documented shape: { status, response: { organic_results: [{title, link, snippet, ...}] } }
    const list = data.response?.organic_results || [];

    return list.slice(0, 6).map(item => ({
      title:   item.title || "Untitled",
      url:     item.link || "",
      snippet: item.snippet || "",
    })).filter(item => item.title !== "Untitled" || item.url);
  } catch (e) {
    console.warn("Live news fetch skipped:", e.message);
    return [];
  }
}

// ── Research ────────────────────────────────────────────────────────────────
async function generateResearch(platform, country, brand, region, topic, account) {
  const loc        = region  ? `${region}, ${country}` : country;
  const topicCtx   = topic   ? `Niche/topic focus: ${topic}.` : "";
  const accountCtx = account ? `Social account: ${account}. Tailor everything to suit this account's style and audience.` : "";
  const brandCtx   = brand   ? `Brand: ${brand.name} - ${brand.description}. Voice: ${brand.voice}. Audience: ${brand.audience}.` : "";
  const ctx = [topicCtx, accountCtx, brandCtx].filter(Boolean).join(" ");

  const trendsRaw = await callClaude({
    max_tokens: 1800,
    messages: [{ role: "user", content:
      `Social media strategist. Platform: ${platform}. Location: ${loc}. ${ctx}\n\n${HUMANIZE_RULES}\nWrite every text field below like a sharp human strategist talking to a colleague, not like an AI report.\n\nRespond with ONLY this JSON:\n{"audience_insights":"2 sentences about what this specific audience in ${loc} engages with on ${platform}","best_posting_times":{"weekday":"best day","time":"best local time","note":"one reason"},"trending_topics":[{"topic":"topic name","why":"why trending for ${loc} and this niche","content_angle":"specific ready-to-use post idea"},{"topic":"topic name","why":"why trending","content_angle":"post idea"},{"topic":"topic name","why":"why trending","content_angle":"post idea"},{"topic":"topic name","why":"why trending","content_angle":"post idea"}],"competitor_insights":{"observation":"what similar accounts in this space do well on ${platform}","gap":"a content opportunity not yet being used in this niche"}}` }],
  });

  const pillarsRaw = await callClaude({
    max_tokens: 1800,
    messages: [{ role: "user", content:
      `Social media strategist. Platform: ${platform}. Location: ${loc}. ${ctx}\n\n${HUMANIZE_RULES}\nWrite every text field below like a sharp human strategist talking to a colleague, not like an AI report.\n\nRespond with ONLY this JSON:\n{"content_pillars":[{"pillar":"pillar name","description":"what this covers","post_ideas":["specific idea 1","specific idea 2","specific idea 3"]},{"pillar":"pillar name","description":"what this covers","post_ideas":["idea 1","idea 2","idea 3"]},{"pillar":"pillar name","description":"what this covers","post_ideas":["idea 1","idea 2","idea 3"]},{"pillar":"pillar name","description":"what this covers","post_ideas":["idea 1","idea 2","idea 3"]}],"hashtag_strategy":{"niche":["5 niche hashtags specific to ${loc} and this topic no hash symbol"],"mid":["5 mid-range hashtags no hash symbol"],"broad":["5 broad reach hashtags no hash symbol"]},"caption_starters":["hook opening line 1 for this audience","hook line 2","hook line 3","hook line 4","hook line 5"]}` }],
  });

  const newsQuery = [topic, brand?.name, region || country, "social media trends"].filter(Boolean).join(" ");
  const liveSources = await fetchLiveNews(newsQuery);

  return { ...extractJSON(trendsRaw), ...extractJSON(pillarsRaw), live_sources: liveSources };
}
// ── UI Atoms ──────────────────────────────────────────────────────────────
const lbl = { display:"block", marginBottom:7, fontSize:11, fontWeight:700,
  fontFamily:"'DM Sans',sans-serif", color:P.darkGreen, textTransform:"uppercase", letterSpacing:"0.08em" };

const secLbl = { fontSize:10, fontWeight:700, letterSpacing:"0.1em",
  color:P.darkGreen, fontFamily:"'DM Sans',sans-serif", textTransform:"uppercase" };

const navBtnS = { background:"none", border:`1px solid ${P.lightGold}`,
  borderRadius:8, width:34, height:34, fontSize:17, cursor:"pointer", color:P.darkGreen };

function Spinner({ label }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:14, padding:"40px 0" }}>
      <div style={{ width:40, height:40, border:`3px solid ${P.lightGold}`,
        borderTopColor:P.gold, borderRadius:"50%", animation:"_sp .8s linear infinite" }} />
      <p style={{ margin:0, fontSize:13, color:P.muted, fontFamily:"'DM Sans',sans-serif",
        textAlign:"center", padding:"0 20px" }}>{label}</p>
      <style>{`@keyframes _sp{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

function ErrBox({ message }) {
  const [exp, setExp] = useState(false);
  const short = message.length > 120 ? message.slice(0,120)+"…" : message;
  return (
    <div style={{ background:P.redBg, border:`1px solid ${P.redBorder}`, borderRadius:10, padding:"12px 16px" }}>
      <p style={{ margin:0, fontSize:13, color:P.red, fontFamily:"'DM Sans',sans-serif" }}>
        ⚠️ {exp ? message : short}
      </p>
      {message.length > 120 && (
        <button onClick={()=>setExp(x=>!x)} style={{ marginTop:6, background:"none", border:"none",
          color:P.red, fontSize:11, cursor:"pointer", fontFamily:"'DM Sans',sans-serif", padding:0 }}>
          {exp ? "Show less" : "Show full error"}
        </button>
      )}
    </div>
  );
}

function CopyBtn({ text, label="Copy" }) {
  const [done, setDone] = useState(false);
  return (
    <button onClick={()=>{ navigator.clipboard.writeText(text); setDone(true); setTimeout(()=>setDone(false),2000); }}
      style={{ border:`1px solid ${done?P.darkGreen:P.lightGold}`, background:done?P.darkGreen:"none",
        color:done?P.cream:P.darkGreen, borderRadius:6, padding:"3px 10px", fontSize:11,
        fontFamily:"'DM Sans',sans-serif", fontWeight:600, cursor:"pointer",
        transition:"all .2s", whiteSpace:"nowrap" }}>
      {done ? "✓ Copied" : label}
    </button>
  );
}

function Chip({ children, color=P.darkGreen }) {
  return (
    <span style={{ display:"inline-block", background:color+"14", color,
      border:`1px solid ${color}33`, borderRadius:20, padding:"2px 10px",
      fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:600 }}>
      {children}
    </span>
  );
}

function Input({ label, value, onChange, placeholder, multiline, rows=3 }) {
  const shared = {
    width:"100%", padding:"10px 12px", borderRadius:9,
    border:`1.5px solid ${P.lightGold}`, background:P.white,
    fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText,
    outline:"none", boxSizing:"border-box", resize:"vertical",
  };
  return (
    <div>
      {label && <label style={lbl}>{label}</label>}
      {multiline
        ? <textarea value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} rows={rows} style={shared} />
        : <input value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} style={shared} />}
    </div>
  );
}

// ── Brand Badge ───────────────────────────────────────────────────────────
function BrandBadge({ brand, size="sm" }) {
  if (!brand) return null;
  const dim = size==="lg" ? 40 : 28;
  const fs  = size==="lg" ? 16 : 12;
  return (
    <div style={{ display:"flex", alignItems:"center", gap:8 }}>
      <div style={{ width:dim, height:dim, borderRadius:"50%", background:brand.color,
        display:"flex", alignItems:"center", justifyContent:"center",
        fontSize:size==="lg"?18:13, flexShrink:0, boxShadow:`0 2px 8px ${brand.color}44` }}>
        {brand.emoji || "✦"}
      </div>
      <div>
        <p style={{ margin:0, fontSize:fs, fontWeight:700, color:P.darkGreen,
          fontFamily:"'DM Sans',sans-serif", lineHeight:1.2 }}>{brand.name}</p>
        {size==="lg" && brand.handle &&
          <p style={{ margin:0, fontSize:11, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>{brand.handle}</p>}
      </div>
    </div>
  );
}

// ── Brand Setup Panel ─────────────────────────────────────────────────────
function BrandsPanel({ brands, setBrands }) {
  const empty = { name:"", handle:"", description:"", voice:"", audience:"", color:BRAND_COLORS[0], emoji:"✦" };
  const [editing, setEditing] = useState(null); // null | "new" | index
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState("");

  const openNew = () => { setForm(empty); setEditing("new"); setErr(""); };
  const openEdit = i => { setForm({ ...brands[i] }); setEditing(i); setErr(""); };
  const cancel = () => { setEditing(null); setErr(""); };

  const save = () => {
    if (!form.name.trim()) { setErr("Brand name is required."); return; }
    if (!form.description.trim()) { setErr("Brand description is required."); return; }
    if (editing === "new") {
      setBrands(prev => [...prev, { ...form, id: Date.now() }]);
    } else {
      setBrands(prev => prev.map((b,i) => i===editing ? { ...form } : b));
    }
    setEditing(null);
  };

  const remove = i => {
    if (window.confirm("Remove this brand?")) {
      setBrands(prev => prev.filter((_,j)=>j!==i));
    }
  };

  const f = (key, val) => setForm(p => ({ ...p, [key]: val }));

  const EMOJIS = ["✦","🌿","🍃","🏝","🌊","☀️","🌸","🍹","🏨","🎨","🌺","💫","🦋","🌴","🍽"];

  return (
    <div>
      <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", marginBottom:24, flexWrap:"wrap", gap:12 }}>
        <div>
          <h2 style={{ margin:"0 0 4px", fontFamily:"'Playfair Display',serif", fontSize:22, color:P.darkGreen }}>
            Brand Profiles
          </h2>
          <p style={{ margin:0, fontSize:13, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>
            Set up your brands once — captions and research will automatically match each brand's voice.
          </p>
        </div>
        {editing === null && (
          <button onClick={openNew} style={{ padding:"10px 20px", borderRadius:10, border:"none",
            background:P.darkGreen, color:P.cream, cursor:"pointer",
            fontFamily:"'Playfair Display',serif", fontSize:14, fontWeight:600, whiteSpace:"nowrap" }}>
            + Add Brand
          </button>
        )}
      </div>

      {/* Brand cards */}
      {editing === null && (
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
          {brands.length === 0 && (
            <div style={{ background:P.card, border:`2px dashed ${P.lightGold}`, borderRadius:16,
              padding:"40px 24px", textAlign:"center" }}>
              <p style={{ margin:"0 0 6px", fontFamily:"'Playfair Display',serif", fontSize:17, color:P.darkGreen }}>
                No brands yet
              </p>
              <p style={{ margin:"0 0 16px", fontSize:13, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>
                Add your first brand to get started
              </p>
              <button onClick={openNew} style={{ padding:"10px 22px", borderRadius:10, border:"none",
                background:P.darkGreen, color:P.cream, cursor:"pointer",
                fontFamily:"'Playfair Display',serif", fontSize:14, fontWeight:600 }}>
                + Add Brand
              </button>
            </div>
          )}
          {brands.map((brand, i) => (
            <div key={brand.id||i} style={{ background:P.white, border:`1px solid ${P.border}`,
              borderRadius:16, padding:"20px 22px" }}>
              <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", gap:12, flexWrap:"wrap" }}>
                <BrandBadge brand={brand} size="lg" />
                <div style={{ display:"flex", gap:8 }}>
                  <button onClick={()=>openEdit(i)} style={{ padding:"6px 14px", borderRadius:8,
                    border:`1px solid ${P.lightGold}`, background:"none",
                    fontFamily:"'DM Sans',sans-serif", fontSize:12, fontWeight:600,
                    color:P.darkGreen, cursor:"pointer" }}>Edit</button>
                  <button onClick={()=>remove(i)} style={{ padding:"6px 14px", borderRadius:8,
                    border:`1px solid ${P.redBorder}`, background:"none",
                    fontFamily:"'DM Sans',sans-serif", fontSize:12, fontWeight:600,
                    color:P.red, cursor:"pointer" }}>Remove</button>
                </div>
              </div>

              <div style={{ marginTop:16, display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))", gap:12 }}>
                {[
                  { label:"Description", value:brand.description },
                  { label:"Brand Voice", value:brand.voice },
                  { label:"Target Audience", value:brand.audience },
                ].map(row => row.value && (
                  <div key={row.label}>
                    <p style={{ margin:"0 0 3px", ...secLbl }}>{row.label}</p>
                    <p style={{ margin:0, fontSize:13, color:P.darkText,
                      fontFamily:"'DM Sans',sans-serif", lineHeight:1.55 }}>{row.value}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Form */}
      {editing !== null && (
        <div style={{ background:P.white, border:`1px solid ${P.border}`, borderRadius:16, padding:"24px 26px" }}>
          <h3 style={{ margin:"0 0 20px", fontFamily:"'Playfair Display',serif",
            fontSize:18, color:P.darkGreen }}>
            {editing === "new" ? "Add New Brand" : `Edit — ${brands[editing]?.name}`}
          </h3>

          <div style={{ display:"flex", flexDirection:"column", gap:18 }}>
            {/* Name + Handle */}
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label="Brand Name *" value={form.name} onChange={v=>f("name",v)} placeholder="e.g. Pondok Santi Estate" />
              <Input label="Handle (optional)" value={form.handle} onChange={v=>f("handle",v)} placeholder="e.g. @pondoksantiestate" />
            </div>

            {/* Description */}
            <Input label="Brand Description *" value={form.description} onChange={v=>f("description",v)}
              placeholder="What is this brand? What does it offer? Where is it located?"
              multiline rows={3} />

            {/* Voice */}
            <Input label="Brand Voice" value={form.voice} onChange={v=>f("voice",v)}
              placeholder="e.g. Warm, poetic and quietly confident. Speaks to conscious luxury travellers."
              multiline rows={2} />

            {/* Audience */}
            <Input label="Target Audience" value={form.audience} onChange={v=>f("audience",v)}
              placeholder="e.g. Couples and families seeking boutique eco-luxury in Gili Trawangan"
              multiline rows={2} />

            {/* Color */}
            <div>
              <label style={lbl}>Brand Colour</label>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                {BRAND_COLORS.map(c => (
                  <button key={c} onClick={()=>f("color",c)} style={{
                    width:32, height:32, borderRadius:"50%", background:c, border:"none",
                    cursor:"pointer", outline: form.color===c ? `3px solid ${P.gold}` : "none",
                    outlineOffset:2, transition:"all .15s",
                  }} />
                ))}
                <input type="color" value={form.color} onChange={e=>f("color",e.target.value)}
                  title="Custom colour" style={{ width:32, height:32, borderRadius:"50%",
                    border:`1px solid ${P.lightGold}`, cursor:"pointer", padding:2 }} />
              </div>
            </div>

            {/* Emoji */}
            <div>
              <label style={lbl}>Brand Icon</label>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                {EMOJIS.map(e => (
                  <button key={e} onClick={()=>f("emoji",e)} style={{
                    width:36, height:36, borderRadius:8, fontSize:18,
                    border:`2px solid ${form.emoji===e?P.gold:P.lightGold}`,
                    background:form.emoji===e?P.gold+"12":P.white,
                    cursor:"pointer", transition:"all .15s",
                  }}>{e}</button>
                ))}
              </div>
            </div>

            {/* Preview */}
            {form.name && (
              <div style={{ background:P.cream, borderRadius:10, padding:"14px 16px" }}>
                <p style={{ margin:"0 0 8px", ...secLbl }}>Preview</p>
                <BrandBadge brand={form} size="lg" />
              </div>
            )}

            {err && <ErrBox message={err} />}

            <div style={{ display:"flex", gap:10 }}>
              <button onClick={save} style={{ flex:1, padding:"12px", borderRadius:10, border:"none",
                background:P.darkGreen, color:P.cream, cursor:"pointer",
                fontFamily:"'Playfair Display',serif", fontSize:15, fontWeight:600 }}>
                {editing==="new" ? "Save Brand" : "Update Brand"}
              </button>
              <button onClick={cancel} style={{ padding:"12px 20px", borderRadius:10,
                border:`1px solid ${P.lightGold}`, background:"none",
                fontFamily:"'DM Sans',sans-serif", fontSize:13, fontWeight:600,
                color:P.muted, cursor:"pointer" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Brand Selector (inline picker) ────────────────────────────────────────
function BrandSelector({ brands, value, onChange }) {
  return (
    <div>
      <label style={lbl}>Brand</label>
      {brands.length === 0 ? (
        <div style={{ background:P.cream, borderRadius:10, padding:"12px 14px",
          border:`1.5px dashed ${P.lightGold}` }}>
          <p style={{ margin:0, fontSize:12, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>
            No brands set up yet — go to the <strong>Brands</strong> tab to add one.
          </p>
        </div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:7 }}>
          {brands.map((brand, i) => (
            <button key={brand.id||i} onClick={()=>onChange(brand)} style={{
              display:"flex", alignItems:"center", gap:12, padding:"10px 14px",
              borderRadius:10, cursor:"pointer", textAlign:"left",
              border:`2px solid ${value?.id===brand.id||(!value&&i===0)?P.gold:P.lightGold}`,
              background:(value?.id===brand.id||(!value&&i===0))?P.gold+"10":P.white,
              transition:"all .15s",
            }}>
              <div style={{ width:32, height:32, borderRadius:"50%", background:brand.color,
                display:"flex", alignItems:"center", justifyContent:"center",
                fontSize:16, flexShrink:0 }}>
                {brand.emoji||"✦"}
              </div>
              <div style={{ flex:1, textAlign:"left" }}>
                <p style={{ margin:0, fontSize:13, fontWeight:700, color:P.darkGreen,
                  fontFamily:"'DM Sans',sans-serif" }}>{brand.name}</p>
                {brand.handle && <p style={{ margin:0, fontSize:11, color:P.muted,
                  fontFamily:"'DM Sans',sans-serif" }}>{brand.handle}</p>}
              </div>
              {(value?.id===brand.id||(value===null&&i===0)) &&
                <span style={{ color:P.gold, fontSize:14 }}>✦</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Upload Zone ───────────────────────────────────────────────────────────
function UploadZone({ onFile }) {
  const [drag, setDrag] = useState(false);
  const ref = useRef();
  const handle = f => { if (f?.type.startsWith("image/")) onFile(f); };
  return (
    <div onClick={()=>ref.current.click()}
      onDragOver={e=>{e.preventDefault();setDrag(true);}}
      onDragLeave={()=>setDrag(false)}
      onDrop={e=>{e.preventDefault();setDrag(false);handle(e.dataTransfer.files[0]);}}
      style={{ border:`2px dashed ${drag?P.gold:P.lightGold}`, borderRadius:16,
        padding:"40px 24px", textAlign:"center", cursor:"pointer",
        background:drag?P.gold+"08":P.cream, transition:"all .2s", userSelect:"none" }}>
      <input ref={ref} type="file" accept="image/*" style={{ display:"none" }}
        onChange={e=>handle(e.target.files[0])} />
      <div style={{ fontSize:34, marginBottom:10 }}>🖼️</div>
      <p style={{ margin:0, fontFamily:"'Playfair Display',serif", fontSize:16,
        color:P.darkGreen, fontWeight:600 }}>Drop your image here</p>
      <p style={{ margin:"5px 0 0", fontFamily:"'DM Sans',sans-serif", fontSize:12, color:P.muted }}>
        or click to browse — JPG, PNG, WEBP
      </p>
    </div>
  );
}

// ── Caption Card ──────────────────────────────────────────────────────────
function CaptionCard({ opt, selected, onClick }) {
  const tags = opt.hashtags || [];
  const full = `${opt.caption}\n\n${opt.cta}\n\n${tags.map(h=>"#"+h).join(" ")}`;
  return (
    <div onClick={onClick} style={{ border:`2px solid ${selected?P.gold:P.border}`,
      borderRadius:14, background:selected?P.gold+"08":P.card, padding:"16px 18px",
      cursor:"pointer", transition:"all .18s", boxShadow:selected?`0 0 0 3px ${P.gold}22`:"none" }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10 }}>
        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
          <span style={{ width:24, height:24, borderRadius:"50%", background:P.darkGreen,
            color:P.cream, fontSize:11, fontWeight:700, display:"flex", alignItems:"center",
            justifyContent:"center", fontFamily:"'DM Sans',sans-serif", flexShrink:0 }}>
            {opt.option}
          </span>
          <span style={{ fontSize:12, fontWeight:700, fontFamily:"'DM Sans',sans-serif", color:P.darkGreen }}>
            {opt.tone_label}
          </span>
        </div>
        {selected && <span style={{ fontSize:11, color:P.gold, fontWeight:700 }}>✦ Selected</span>}
      </div>
      <p style={{ margin:"0 0 7px", fontSize:13, lineHeight:1.7, fontFamily:"'DM Sans',sans-serif",
        color:P.darkText, whiteSpace:"pre-line" }}>{opt.caption}</p>
      <p style={{ margin:"0 0 10px", fontSize:12, fontStyle:"italic",
        fontFamily:"'DM Sans',sans-serif", color:P.gold }}>{opt.cta}</p>
      <div style={{ display:"flex", flexWrap:"wrap", gap:5, marginBottom:10 }}>
        {tags.slice(0,6).map((h,i)=>(
          <span key={i} style={{ fontSize:11, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>#{h}</span>
        ))}
        {tags.length>6 && <span style={{ fontSize:11, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>+{tags.length-6} more</span>}
      </div>
      <CopyBtn text={full} label="Copy Caption + Hashtags" />
    </div>
  );
}

// ── Post Modal ────────────────────────────────────────────────────────────
function PostModal({ post, brands, onClose, onEdit, onDelete }) {
  const [sel, setSel] = useState(0);
  if (!post) return null;
  const r   = post.result;
  const opt = r.captions?.[sel];
  const pl  = PLATFORMS.find(x=>x.id===post.platform);
  const t   = TONES.find(x=>x.id===post.tone);
  const brand = brands.find(b=>b.id===post.brandId);

  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,.55)", zIndex:100,
      display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={onClose}>
      <div style={{ background:P.white, borderRadius:20, width:"100%", maxWidth:620,
        maxHeight:"92vh", overflowY:"auto", boxShadow:"0 20px 60px rgba(0,0,0,.28)" }}
        onClick={e=>e.stopPropagation()}>
        <div style={{ position:"relative" }}>
          <img src={post.previewUrl} alt="" style={{ width:"100%", height:200,
            objectFit:"cover", borderRadius:"20px 20px 0 0" }} />
          <button onClick={onClose} style={{ position:"absolute", top:12, left:12,
            background:"rgba(0,0,0,.5)", border:"none", borderRadius:"50%",
            width:30, height:30, color:"#fff", fontSize:14, cursor:"pointer" }}>✕</button>
          <div style={{ position:"absolute", top:12, right:12, display:"flex", gap:6, flexWrap:"wrap" }}>
            {pl && <Chip color={pl.color}>{pl.icon} {pl.label}</Chip>}
            {brand && <Chip color={brand.color}>{brand.emoji} {brand.name}</Chip>}
          </div>
        </div>
        <div style={{ padding:"14px 24px 0", display:"flex", gap:8, justifyContent:"flex-end" }}>
          <button onClick={()=>onEdit(post)} style={{ padding:"6px 14px", borderRadius:8,
            border:`1px solid ${P.lightGold}`, background:"none", cursor:"pointer",
            fontFamily:"'DM Sans',sans-serif", fontSize:12, fontWeight:600, color:P.darkGreen }}>
            ✏️ Edit
          </button>
          <button onClick={()=>{ if(window.confirm("Delete this post?")){ onDelete(post); } }} style={{
            padding:"6px 14px", borderRadius:8, border:`1px solid ${P.redBorder}`, background:"none",
            cursor:"pointer", fontFamily:"'DM Sans',sans-serif", fontSize:12, fontWeight:600, color:P.red }}>
            🗑️ Delete
          </button>
        </div>
        <div style={{ padding:"20px 24px", display:"flex", flexDirection:"column", gap:18 }}>
          <p style={{ margin:0, fontSize:12, fontFamily:"'DM Sans',sans-serif", color:P.muted }}>
            📅 {new Date(post.date).toLocaleDateString("en-US",{weekday:"long",year:"numeric",month:"long",day:"numeric"})}
            &nbsp;·&nbsp; 🌏 {post.country} &nbsp;·&nbsp; {t?.icon} {t?.label}
          </p>

          {r.brief && (
            <div>
              <p style={{ margin:"0 0 5px", ...secLbl }}>Image Brief</p>
              <p style={{ margin:0, fontSize:13, lineHeight:1.65, fontFamily:"'DM Sans',sans-serif", color:P.darkText }}>{r.brief}</p>
            </div>
          )}

          {r.keywords?.length > 0 && (
            <div>
              <p style={{ margin:"0 0 7px", ...secLbl }}>Content Keywords</p>
              <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                {r.keywords.map((k,i)=><Chip key={i}>#{k}</Chip>)}
              </div>
            </div>
          )}

          <div>
            <p style={{ margin:"0 0 10px", ...secLbl }}>3 Caption Options — tap to select</p>
            <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
              {r.captions?.map((o,i)=>(
                <CaptionCard key={i} opt={o} selected={sel===i} onClick={()=>setSel(i)} />
              ))}
            </div>
          </div>

          {opt && (
            <div style={{ background:P.cream, borderRadius:12, padding:"14px 16px" }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8 }}>
                <p style={{ margin:0, ...secLbl }}>All Hashtags — Option {opt.option}</p>
                <CopyBtn text={(opt.hashtags||[]).map(h=>"#"+h).join(" ")} label="Copy All" />
              </div>
              <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                {(opt.hashtags||[]).map((h,i)=>(
                  <span key={i} style={{ background:P.darkGreen+"10", color:P.darkGreen,
                    borderRadius:20, padding:"3px 10px", fontSize:12,
                    fontFamily:"'DM Sans',sans-serif", fontWeight:500 }}>#{h}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Post Edit Modal ───────────────────────────────────────────────────────
function PostEditModal({ post, onClose, onSave }) {
  const [sel,     setSel]     = useState(0);
  const [caption, setCaption] = useState("");
  const [cta,     setCta]     = useState("");
  const [hashtags,setHashtags]= useState("");
  const [date,    setDate]    = useState("");
  const [country, setCountry] = useState("");
  const [platform,setPlatform]= useState("instagram");

  useEffect(() => {
    if (!post) return;
    const opt = post.result?.captions?.[0] || {};
    setSel(0);
    setCaption(opt.caption || "");
    setCta(opt.cta || "");
    setHashtags((opt.hashtags || []).join(", "));
    setDate(post.date);
    setCountry(post.country);
    setPlatform(post.platform);
  }, [post]);

  if (!post) return null;

  const save = () => {
    const captions = [...(post.result?.captions || [])];
    captions[sel] = {
      ...(captions[sel] || {}),
      caption,
      cta,
      hashtags: hashtags.split(",").map(h=>h.trim().replace(/^#/,"")).filter(Boolean),
    };
    onSave({ ...post, date, country, platform, result: { ...post.result, captions } });
  };

  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,.55)", zIndex:110,
      display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={onClose}>
      <div style={{ background:P.white, borderRadius:20, width:"100%", maxWidth:520,
        maxHeight:"92vh", overflowY:"auto", boxShadow:"0 20px 60px rgba(0,0,0,.28)", padding:"22px 24px" }}
        onClick={e=>e.stopPropagation()}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16 }}>
          <h3 style={{ margin:0, fontFamily:"'Playfair Display',serif", fontSize:18, color:P.darkGreen }}>Edit Post</h3>
          <button onClick={onClose} style={{ background:"none", border:"none", fontSize:16, cursor:"pointer", color:P.muted }}>✕</button>
        </div>

        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
          {post.result?.captions?.length > 1 && (
            <div>
              <label style={lbl}>Which caption option to edit</label>
              <div style={{ display:"flex", gap:6 }}>
                {post.result.captions.map((c,i)=>(
                  <button key={i} onClick={()=>{
                    setSel(i);
                    setCaption(c.caption||""); setCta(c.cta||"");
                    setHashtags((c.hashtags||[]).join(", "));
                  }} style={{ flex:1, padding:"7px 0", borderRadius:8, cursor:"pointer",
                    border:`2px solid ${sel===i?P.gold:P.lightGold}`,
                    background:sel===i?P.gold+"15":P.white, fontFamily:"'DM Sans',sans-serif",
                    fontSize:12, fontWeight:700, color:P.darkGreen }}>
                    Option {c.option || i+1}
                  </button>
                ))}
              </div>
            </div>
          )}

          <Input label="Caption" value={caption} onChange={setCaption} multiline rows={4} />
          <Input label="CTA" value={cta} onChange={setCta} />
          <Input label="Hashtags (comma-separated)" value={hashtags} onChange={setHashtags} multiline rows={2} />

          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
            <div>
              <label style={lbl}>Date</label>
              <input type="date" value={date} onChange={e=>setDate(e.target.value)} style={{
                width:"100%", padding:"10px 12px", borderRadius:9, border:`1.5px solid ${P.lightGold}`,
                background:P.white, fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText,
                outline:"none", boxSizing:"border-box" }} />
            </div>
            <div>
              <label style={lbl}>Platform</label>
              <select value={platform} onChange={e=>setPlatform(e.target.value)} style={{
                width:"100%", padding:"10px 12px", borderRadius:9, border:`1.5px solid ${P.lightGold}`,
                background:P.white, fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText, outline:"none" }}>
                {PLATFORMS.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </div>
          </div>

          <Input label="Country" value={country} onChange={setCountry} />

          <div style={{ display:"flex", gap:10, marginTop:6 }}>
            <button onClick={onClose} style={{ flex:1, padding:"11px", borderRadius:10,
              border:`1px solid ${P.lightGold}`, background:"none", cursor:"pointer",
              fontFamily:"'DM Sans',sans-serif", fontSize:13, fontWeight:600, color:P.darkGreen }}>
              Cancel
            </button>
            <button onClick={save} style={{ flex:1, padding:"11px", borderRadius:10, border:"none",
              background:P.darkGreen, color:P.cream, cursor:"pointer",
              fontFamily:"'DM Sans',sans-serif", fontSize:13, fontWeight:700 }}>
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Calendar ──────────────────────────────────────────────────────────────
function CalendarView({ posts, brands, year, month, onNav, onPostClick }) {
  const days  = getDaysInMonth(year, month);
  const first = getFirstDayOfMonth(year, month);
  const cells = [...Array(first).fill(null), ...Array.from({length:days},(_,i)=>i+1)];
  const byDay = {};
  posts.forEach(p => {
    const d = new Date(p.date);
    if (d.getFullYear()===year && d.getMonth()===month) {
      const day = d.getDate();
      (byDay[day] = byDay[day]||[]).push(p);
    }
  });
  const today = new Date();
  return (
    <div>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
        <button onClick={()=>onNav(-1)} style={navBtnS}>‹</button>
        <h2 style={{ margin:0, fontFamily:"'Playfair Display',serif", fontSize:20, color:P.darkGreen }}>
          {MONTHS[month]} {year}
        </h2>
        <button onClick={()=>onNav(1)} style={navBtnS}>›</button>
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:3, marginBottom:4 }}>
        {DAYS.map(d=>(
          <div key={d} style={{ textAlign:"center", fontSize:10, fontWeight:700,
            fontFamily:"'DM Sans',sans-serif", color:P.muted, padding:"3px 0",
            textTransform:"uppercase", letterSpacing:"0.06em" }}>{d}</div>
        ))}
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:3 }}>
        {cells.map((day,i)=>{
          const dp = day?(byDay[day]||[]):[];
          const isToday = day&&today.getDate()===day&&today.getMonth()===month&&today.getFullYear()===year;
          return (
            <div key={i} style={{ minHeight:76, borderRadius:8, background:day?P.card:"transparent",
              border:day?`1px solid ${isToday?P.gold:P.border}`:"none", padding:day?"5px":0 }}>
              {day && (
                <>
                  <span style={{ display:"block", fontSize:11, fontWeight:isToday?700:500,
                    fontFamily:"'DM Sans',sans-serif", color:isToday?P.gold:P.muted, marginBottom:3 }}>{day}</span>
                  {dp.slice(0,2).map(p=>{
                    const brand = brands.find(b=>b.id===p.brandId);
                    const dotColor = brand?.color || PLATFORMS.find(x=>x.id===p.platform)?.color || "#999";
                    return (
                      <div key={p.id} onClick={()=>onPostClick(p)} style={{ cursor:"pointer",
                        display:"flex", alignItems:"center", gap:3,
                        background:dotColor+"18", borderRadius:4, padding:"2px 5px", marginBottom:2 }}>
                        <span style={{ fontSize:9 }}>{brand?.emoji || PLATFORMS.find(x=>x.id===p.platform)?.icon}</span>
                        <span style={{ fontSize:9, fontFamily:"'DM Sans',sans-serif", color:dotColor,
                          fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", maxWidth:48 }}>
                          {p.result?.captions?.[0]?.caption?.slice(0,14)||"…"}
                        </span>
                      </div>
                    );
                  })}
                  {dp.length>2 && <span style={{ fontSize:9, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>+{dp.length-2}</span>}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Research Panel ────────────────────────────────────────────────────────────
function ResearchPanel({ brands }) {
  const [platform, setPlatform] = useState("instagram");
  const [country,  setCountry]  = useState("Indonesia");
  const [region,   setRegion]   = useState("");
  const [topic,    setTopic]    = useState("");
  const [account,  setAccount]  = useState("");
  const [brand,    setBrand]    = useState(brands[0]||null);
  const [loading,  setLoading]  = useState(false);
  const [step,     setStep]     = useState("");
  const [data,     setData]     = useState(null);
  const [err,      setErr]      = useState(null);

  const run = async () => {
    setLoading(true); setErr(null); setData(null);
    try {
      setStep("Fetching trends & insights...");
      const result = await generateResearch(platform, country, brand, region, topic, account);
      setData(result);
    } catch(e) { setErr(e.message || "Something went wrong."); }
    setLoading(false); setStep("");
  };

  const pl = PLATFORMS.find(p=>p.id===platform);
  const locationLabel = [region, country].filter(Boolean).join(", ");

  return (
    <div>
      <h2 style={{ margin:"0 0 4px", fontFamily:"'Playfair Display',serif", fontSize:22, color:P.darkGreen }}>
        Content Ideas Research
      </h2>
      <p style={{ margin:"0 0 24px", fontSize:13, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>
        The more specific your inputs, the sharper the results.
      </p>

      <div style={{ display:"flex", flexDirection:"column", gap:18, marginBottom:24 }}>

        {/* Brand */}
        {brands.length > 0 && (
          <div>
            <label style={lbl}>Brand</label>
            <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
              {[{id:null, name:"No brand", emoji:"🔍", color:P.muted}, ...brands].map((b,i)=>(
                <button key={b.id||i} onClick={()=>setBrand(b.id?b:null)} style={{
                  display:"flex", alignItems:"center", gap:8, padding:"8px 14px", borderRadius:10,
                  cursor:"pointer", border:`2px solid ${(brand?.id===b.id||(b.id===null&&!brand))?P.gold:P.lightGold}`,
                  background:(brand?.id===b.id||(b.id===null&&!brand))?P.gold+"10":P.white,
                  transition:"all .15s" }}>
                  <span style={{ fontSize:15 }}>{b.emoji}</span>
                  <span style={{ fontSize:12, fontWeight:700, color:P.darkGreen,
                    fontFamily:"'DM Sans',sans-serif" }}>{b.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Platform */}
        <div>
          <label style={lbl}>Platform</label>
          <div style={{ display:"flex", gap:8 }}>
            {PLATFORMS.map(p=>(
              <button key={p.id} onClick={()=>setPlatform(p.id)} style={{
                flex:1, padding:"10px 6px", borderRadius:10, cursor:"pointer",
                border:`2px solid ${platform===p.id?p.color:P.lightGold}`,
                background:platform===p.id?p.color+"15":P.white,
                fontFamily:"'DM Sans',sans-serif", fontSize:11, fontWeight:700,
                color:platform===p.id?p.color:P.muted, transition:"all .15s" }}>
                <div style={{ fontSize:18, marginBottom:2 }}>{p.icon}</div>{p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Country + Region row */}
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
          <div>
            <label style={lbl}>Country</label>
            <select value={country} onChange={e=>setCountry(e.target.value)} style={{
              width:"100%", padding:"10px 12px", borderRadius:9,
              border:`1.5px solid ${P.lightGold}`, background:P.white,
              fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText, outline:"none" }}>
              {COUNTRIES.map(c=><option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label style={lbl}>Region / City <span style={{ fontWeight:400, textTransform:"none", letterSpacing:0, color:P.muted }}>(optional)</span></label>
            <input value={region} onChange={e=>setRegion(e.target.value)}
              placeholder="e.g. Gili Trawangan, Bali, Jakarta"
              style={{ width:"100%", padding:"10px 12px", borderRadius:9,
                border:`1.5px solid ${P.lightGold}`, background:P.white,
                fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText,
                outline:"none", boxSizing:"border-box" }} />
          </div>
        </div>

        {/* Topic + Account row */}
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
          <div>
            <label style={lbl}>Topic / Niche <span style={{ fontWeight:400, textTransform:"none", letterSpacing:0, color:P.muted }}>(optional)</span></label>
            <input value={topic} onChange={e=>setTopic(e.target.value)}
              placeholder="e.g. Eco luxury resort, Fine dining, Yoga retreat"
              style={{ width:"100%", padding:"10px 12px", borderRadius:9,
                border:`1.5px solid ${P.lightGold}`, background:P.white,
                fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText,
                outline:"none", boxSizing:"border-box" }} />
          </div>
          <div>
            <label style={lbl}>Social Account <span style={{ fontWeight:400, textTransform:"none", letterSpacing:0, color:P.muted }}>(optional)</span></label>
            <input value={account} onChange={e=>setAccount(e.target.value)}
              placeholder="e.g. @pondoksantiestate"
              style={{ width:"100%", padding:"10px 12px", borderRadius:9,
                border:`1.5px solid ${P.lightGold}`, background:P.white,
                fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText,
                outline:"none", boxSizing:"border-box" }} />
          </div>
        </div>

        {/* Active context tags */}
        {(region||topic||account||brand) && (
          <div style={{ display:"flex", flexWrap:"wrap", gap:7, alignItems:"center" }}>
            <span style={{ fontSize:11, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>Researching for:</span>
            {brand   && <span style={{ background:brand.color+"18", color:brand.color, border:`1px solid ${brand.color}33`, borderRadius:20, padding:"3px 10px", fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:600 }}>{brand.emoji} {brand.name}</span>}
            {region  && <span style={{ background:P.darkGreen+"12", color:P.darkGreen, border:`1px solid ${P.darkGreen}22`, borderRadius:20, padding:"3px 10px", fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:600 }}>📍 {region}</span>}
            {topic   && <span style={{ background:P.gold+"18", color:"#8B6914", border:`1px solid ${P.gold}44`, borderRadius:20, padding:"3px 10px", fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:600 }}>🎯 {topic}</span>}
            {account && <span style={{ background:"#E1306C14", color:"#E1306C", border:"1px solid #E1306C33", borderRadius:20, padding:"3px 10px", fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:600 }}>👤 {account}</span>}
          </div>
        )}

        <button onClick={run} style={{ padding:"13px", borderRadius:10, border:"none",
          background:P.darkGreen, color:P.cream, cursor:"pointer",
          fontFamily:"'Playfair Display',serif", fontSize:16, fontWeight:600,
          letterSpacing:"0.02em" }}>
          ✦ Research Now
        </button>
      </div>

      {loading && <Spinner label={step || `Researching ${pl?.label} for ${locationLabel}...`} />}
      {err && <ErrBox message={err} />}

      {data && (
        <div style={{ display:"flex", flexDirection:"column", gap:18 }}>

          {/* Audience insight */}
          {data.audience_insights && (
            <div style={{ background:P.darkGreen, borderRadius:14, padding:"18px 22px" }}>
              <p style={{ margin:"0 0 6px", ...secLbl, color:P.lightGold }}>
                Audience Insight — {locationLabel}{brand?` · ${brand.name}`:""}{topic?` · ${topic}`:""}
              </p>
              <p style={{ margin:0, fontSize:14, lineHeight:1.7, color:P.cream,
                fontFamily:"'DM Sans',sans-serif" }}>{data.audience_insights}</p>
            </div>
          )}

          {/* Live sources (agent.ai) */}
          {data.live_sources?.length > 0 && (
            <div style={{ background:P.card, border:`1px solid ${P.border}`, borderRadius:14, padding:"18px 20px" }}>
              <h3 style={{ margin:"0 0 12px", fontFamily:"'Playfair Display',serif", fontSize:16, color:P.darkGreen }}>
                🌐 Live Sources
              </h3>
              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                {data.live_sources.map((s,i)=>(
                  <a key={i} href={s.url||undefined} target="_blank" rel="noreferrer" style={{
                    display:"block", background:P.cream, borderRadius:8, padding:"10px 14px",
                    textDecoration:"none", cursor:s.url?"pointer":"default" }}>
                    <p style={{ margin:"0 0 3px", fontSize:13, fontWeight:700, color:P.darkGreen,
                      fontFamily:"'DM Sans',sans-serif" }}>{s.title}</p>
                    {s.snippet && (
                      <p style={{ margin:0, fontSize:12, color:P.muted,
                        fontFamily:"'DM Sans',sans-serif", lineHeight:1.5 }}>{s.snippet}</p>
                    )}
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Best time + Competitor insight row */}
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))", gap:12 }}>
            {data.best_posting_times && (
              <div style={{ background:P.gold+"18", border:`1px solid ${P.gold}44`,
                borderRadius:12, padding:"14px 18px", display:"flex", alignItems:"flex-start", gap:12 }}>
                <span style={{ fontSize:24, lineHeight:1 }}>⏰</span>
                <div>
                  <p style={{ margin:"0 0 2px", fontSize:12, fontWeight:700, color:P.darkGreen,
                    fontFamily:"'DM Sans',sans-serif", textTransform:"uppercase", letterSpacing:"0.06em" }}>Best Time to Post</p>
                  <p style={{ margin:"0 0 3px", fontSize:14, fontWeight:700, color:P.darkGreen,
                    fontFamily:"'DM Sans',sans-serif" }}>{data.best_posting_times.weekday} · {data.best_posting_times.time}</p>
                  <p style={{ margin:0, fontSize:12, color:P.muted, fontFamily:"'DM Sans',sans-serif", lineHeight:1.5 }}>
                    {data.best_posting_times.note}
                  </p>
                </div>
              </div>
            )}
            {data.competitor_insights && (
              <div style={{ background:P.card, border:`1px solid ${P.border}`,
                borderRadius:12, padding:"14px 18px" }}>
                <p style={{ margin:"0 0 8px", ...secLbl }}>🔭 Competitive Landscape</p>
                <p style={{ margin:"0 0 6px", fontSize:12, color:P.darkText, fontFamily:"'DM Sans',sans-serif", lineHeight:1.55 }}>
                  <strong>What works:</strong> {data.competitor_insights.observation}
                </p>
                <p style={{ margin:0, fontSize:12, color:"#059669", fontWeight:600,
                  fontFamily:"'DM Sans',sans-serif", lineHeight:1.55 }}>
                  ✦ Gap: {data.competitor_insights.gap}
                </p>
              </div>
            )}
          </div>

          {/* Trending topics */}
          {data.trending_topics?.length > 0 && (
            <div style={{ background:P.card, border:`1px solid ${P.border}`, borderRadius:14, padding:"18px 20px" }}>
              <h3 style={{ margin:"0 0 14px", fontFamily:"'Playfair Display',serif", fontSize:16, color:P.darkGreen }}>
                🔥 Trending Topics
              </h3>
              <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
                {data.trending_topics.map((t,i)=>(
                  <div key={i} style={{ borderLeft:`3px solid ${P.gold}`, paddingLeft:14 }}>
                    <p style={{ margin:"0 0 2px", fontSize:13, fontWeight:700, color:P.darkText,
                      fontFamily:"'DM Sans',sans-serif" }}>{t.topic}</p>
                    <p style={{ margin:"0 0 5px", fontSize:12, color:P.muted,
                      fontFamily:"'DM Sans',sans-serif", lineHeight:1.5 }}>{t.why}</p>
                    <p style={{ margin:0, fontSize:12, color:P.darkGreen, fontWeight:600,
                      fontFamily:"'DM Sans',sans-serif" }}>💡 {t.content_angle}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Caption starters */}
          {data.caption_starters?.length > 0 && (
            <div style={{ background:P.card, border:`1px solid ${P.border}`, borderRadius:14, padding:"18px 20px" }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:12 }}>
                <h3 style={{ margin:0, fontFamily:"'Playfair Display',serif", fontSize:16, color:P.darkGreen }}>
                  ✍️ Caption Hook Starters
                </h3>
                <CopyBtn text={data.caption_starters.join("\n")} label="Copy All" />
              </div>
              <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                {data.caption_starters.map((line,i)=>(
                  <div key={i} style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
                    gap:12, background:P.cream, borderRadius:8, padding:"10px 14px" }}>
                    <p style={{ margin:0, fontSize:13, color:P.darkText, fontFamily:"'DM Sans',sans-serif",
                      lineHeight:1.5, flex:1, fontStyle:"italic" }}>"{line}"</p>
                    <CopyBtn text={line} label="Use" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Content pillars */}
          {data.content_pillars?.length > 0 && (
            <div>
              <h3 style={{ margin:"0 0 12px", fontFamily:"'Playfair Display',serif", fontSize:16, color:P.darkGreen }}>
                🏛 Content Pillars
              </h3>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))", gap:12 }}>
                {data.content_pillars.map((c,i)=>(
                  <div key={i} style={{ background:P.card, border:`1px solid ${P.border}`,
                    borderRadius:12, padding:"14px 16px" }}>
                    <p style={{ margin:"0 0 4px", fontSize:13, fontWeight:700, color:P.darkGreen,
                      fontFamily:"'DM Sans',sans-serif" }}>{c.pillar}</p>
                    <p style={{ margin:"0 0 8px", fontSize:12, color:P.muted,
                      fontFamily:"'DM Sans',sans-serif", lineHeight:1.5 }}>{c.description}</p>
                    <ul style={{ margin:0, paddingLeft:16 }}>
                      {c.post_ideas?.map((idea,j)=>(
                        <li key={j} style={{ fontSize:12, color:P.darkText,
                          fontFamily:"'DM Sans',sans-serif", marginBottom:3, lineHeight:1.5 }}>{idea}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hashtag strategy */}
          {data.hashtag_strategy && (
            <div style={{ background:P.card, border:`1px solid ${P.border}`, borderRadius:14, padding:"18px 20px" }}>
              <h3 style={{ margin:"0 0 14px", fontFamily:"'Playfair Display',serif", fontSize:16, color:P.darkGreen }}>
                🏷 Hashtag Strategy
              </h3>
              {[
                { key:"niche", label:"Niche — low competition", color:"#059669" },
                { key:"mid",   label:"Mid-range",               color:P.gold   },
                { key:"broad", label:"Broad reach",             color:"#1877F2" },
              ].map(row=>(
                <div key={row.key} style={{ marginBottom:14 }}>
                  <p style={{ margin:"0 0 6px", fontSize:10, fontWeight:700, color:row.color,
                    fontFamily:"'DM Sans',sans-serif", textTransform:"uppercase", letterSpacing:"0.07em" }}>
                    {row.label}
                  </p>
                  <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                    {(data.hashtag_strategy[row.key]||[]).map((h,i)=>(
                      <span key={i} style={{ background:row.color+"14", color:row.color,
                        border:`1px solid ${row.color}33`, borderRadius:20, padding:"3px 10px",
                        fontSize:12, fontFamily:"'DM Sans',sans-serif", fontWeight:500 }}>
                        #{h}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <CopyBtn text={[
                ...(data.hashtag_strategy.niche||[]),
                ...(data.hashtag_strategy.mid||[]),
                ...(data.hashtag_strategy.broad||[]),
              ].map(h=>"#"+h).join(" ")} label="Copy All Hashtags" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
// ── Upload Flow ───────────────────────────────────────────────────────────
function UploadFlow({ brands, onAdd }) {
  const today = new Date().toISOString().split("T")[0];
  const [file,     setFile]     = useState(null);
  const [preview,  setPreview]  = useState(null);
  const [brand,    setBrand]    = useState(brands[0]||null);
  const [platform, setPlatform] = useState("instagram");
  const [tone,     setTone]     = useState("poetic");
  const [country,  setCountry]  = useState("Indonesia");
  const [date,     setDate]     = useState(today);
  const [loading,  setLoading]  = useState(false);
  const [step,     setStep]     = useState("");
  const [err,      setErr]      = useState(null);

  // Store as a persistent data URL (data:image/...;base64,...) — blob URLs break after state reset
  const handleFile = async f => {
    setErr(null);
    const dataUrl = await fileToDataURL(f);
    setFile({ type: f.type, dataUrl });
    setPreview(dataUrl);
  };

  const handleGenerate = async () => {
    if (!file) return;
    setLoading(true); setErr(null);
    try {
      setStep("Reading image…");
      // Extract raw base64 from the stored data URL (strip the "data:image/...;base64," prefix)
      const b64 = file.dataUrl.split(",")[1];
      setStep("Checking live trends…");
      const result = await generateAllCaptions(b64, file.type, platform, tone, country, brand);
      onAdd({ id:Date.now(), date, platform, tone, country, brandId:brand?.id, previewUrl:preview, result });
      setFile(null); setPreview(null); setDate(today);
    } catch(e) {
      setErr(e.message || "Unexpected error.");
    }
    setLoading(false); setStep("");
  };

  return (
    <div style={{ maxWidth:520, margin:"0 auto", display:"flex", flexDirection:"column", gap:22 }}>
      <h2 style={{ margin:0, fontFamily:"'Playfair Display',serif", fontSize:22, color:P.darkGreen }}>
        Schedule a New Post
      </h2>

      {/* Brand selector */}
      <BrandSelector brands={brands} value={brand} onChange={setBrand} />

      {/* Image */}
      {!preview
        ? <UploadZone onFile={handleFile} />
        : (
          <div style={{ position:"relative", borderRadius:16, overflow:"hidden" }}>
            <img src={preview} alt="" style={{ width:"100%", height:210, objectFit:"cover" }} />
            <button onClick={()=>{setFile(null);setPreview(null);}} style={{
              position:"absolute", top:10, right:10, background:"rgba(0,0,0,.55)",
              border:"none", borderRadius:"50%", width:28, height:28,
              color:"#fff", cursor:"pointer", fontSize:13 }}>✕</button>
          </div>
        )
      }

      {/* Platform */}
      <div>
        <label style={lbl}>Platform</label>
        <div style={{ display:"flex", gap:8 }}>
          {PLATFORMS.map(p=>(
            <button key={p.id} onClick={()=>setPlatform(p.id)} style={{
              flex:1, padding:"10px 6px", borderRadius:10, cursor:"pointer",
              border:`2px solid ${platform===p.id?p.color:P.lightGold}`,
              background:platform===p.id?p.color+"15":P.white,
              fontFamily:"'DM Sans',sans-serif", fontSize:11, fontWeight:700,
              color:platform===p.id?p.color:P.muted, transition:"all .15s" }}>
              <div style={{ fontSize:18, marginBottom:2 }}>{p.icon}</div>{p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tone */}
      <div>
        <label style={lbl}>Caption Tone</label>
        <div style={{ display:"flex", flexDirection:"column", gap:7 }}>
          {TONES.map(t=>(
            <button key={t.id} onClick={()=>setTone(t.id)} style={{
              display:"flex", alignItems:"center", gap:12, padding:"10px 14px",
              borderRadius:10, cursor:"pointer", textAlign:"left",
              border:`2px solid ${tone===t.id?P.gold:P.lightGold}`,
              background:tone===t.id?P.gold+"10":P.white, transition:"all .15s" }}>
              <span style={{ fontSize:18, flexShrink:0 }}>{t.icon}</span>
              <div>
                <p style={{ margin:0, fontSize:12, fontWeight:700,
                  color:tone===t.id?P.darkGreen:P.darkText, fontFamily:"'DM Sans',sans-serif" }}>{t.label}</p>
                <p style={{ margin:0, fontSize:11, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>{t.desc}</p>
              </div>
              {tone===t.id && <span style={{ marginLeft:"auto", color:P.gold, fontSize:14 }}>✦</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Country */}
      <div>
        <label style={lbl}>Target Country / Audience</label>
        <select value={country} onChange={e=>setCountry(e.target.value)} style={{
          width:"100%", padding:"10px 12px", borderRadius:9,
          border:`1.5px solid ${P.lightGold}`, background:P.white,
          fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText, outline:"none" }}>
          {COUNTRIES.map(c=><option key={c}>{c}</option>)}
        </select>
      </div>

      {/* Date */}
      <div>
        <label style={lbl}>Schedule Date</label>
        <input type="date" value={date} onChange={e=>setDate(e.target.value)} style={{
          width:"100%", padding:"10px 12px", borderRadius:9,
          border:`1.5px solid ${P.lightGold}`, background:P.white,
          fontFamily:"'DM Sans',sans-serif", fontSize:13, color:P.darkText,
          outline:"none", boxSizing:"border-box" }} />
      </div>

      {err && <ErrBox message={err} />}

      {loading
        ? <Spinner label={step||"Generating…"} />
        : (
          <button onClick={handleGenerate} disabled={!file} style={{
            padding:"14px", borderRadius:12, border:"none",
            background:file?P.darkGreen:P.lightGold,
            color:file?P.cream:P.muted, cursor:file?"pointer":"not-allowed",
            fontFamily:"'Playfair Display',serif", fontSize:16, fontWeight:600,
            letterSpacing:"0.02em", transition:"all .2s" }}>
            ✦ Generate 3 Captions
          </button>
        )
      }
    </div>
  );
}

// ── Post Card ─────────────────────────────────────────────────────────────
function PostCard({ post, brands, onClick, onEdit, onDelete, onReschedule }) {
  const pl    = PLATFORMS.find(x=>x.id===post.platform);
  const t     = TONES.find(x=>x.id===post.tone);
  const brand = brands.find(b=>b.id===post.brandId);
  const [hover,    setHover]    = useState(false);
  const [reschOpen, setReschOpen] = useState(false);
  const [newDate,  setNewDate]  = useState(post.date);

  const actionBtn = {
    width:26, height:26, borderRadius:7, border:"none", cursor:"pointer",
    display:"flex", alignItems:"center", justifyContent:"center", fontSize:12,
    background:"rgba(255,255,255,.92)", boxShadow:"0 1px 4px rgba(0,0,0,.2)",
  };

  return (
    <div
      onClick={()=>onClick(post)}
      onMouseEnter={e=>{ setHover(true); e.currentTarget.style.transform="translateY(-2px)"; e.currentTarget.style.boxShadow="0 6px 18px rgba(0,0,0,.1)"; }}
      onMouseLeave={e=>{ setHover(false); setReschOpen(false); e.currentTarget.style.transform="none"; e.currentTarget.style.boxShadow="0 1px 6px rgba(0,0,0,.06)"; }}
      style={{ background:P.white, border:`1px solid ${P.border}`,
      borderRadius:12, overflow:"hidden", cursor:"pointer", position:"relative",
      transition:"transform .18s, box-shadow .18s", boxShadow:"0 1px 6px rgba(0,0,0,.06)" }}>
      <div style={{ position:"relative" }}>
        <img src={post.previewUrl} alt="" style={{ width:"100%", height:110, objectFit:"cover" }} />
        {hover && (
          <div onClick={e=>e.stopPropagation()} style={{ position:"absolute", top:6, right:6,
            display:"flex", gap:5 }}>
            <button title="Edit" onClick={()=>onEdit(post)} style={actionBtn}>✏️</button>
            <button title="Reschedule" onClick={()=>setReschOpen(v=>!v)} style={actionBtn}>🔁</button>
            <button title="Delete" onClick={()=>{ if(window.confirm("Delete this post?")) onDelete(post); }}
              style={{ ...actionBtn, color:P.red }}>🗑️</button>
          </div>
        )}
        {reschOpen && (
          <div onClick={e=>e.stopPropagation()} style={{ position:"absolute", top:38, right:6,
            background:P.white, borderRadius:10, padding:8, boxShadow:"0 4px 16px rgba(0,0,0,.25)",
            display:"flex", flexDirection:"column", gap:6, zIndex:5 }}>
            <input type="date" value={newDate} onChange={e=>setNewDate(e.target.value)}
              style={{ fontSize:11, padding:"4px 6px", borderRadius:6, border:`1px solid ${P.lightGold}`,
                fontFamily:"'DM Sans',sans-serif" }} />
            <button onClick={()=>{ onReschedule(post, newDate); setReschOpen(false); }} style={{
              fontSize:11, padding:"5px 8px", borderRadius:6, border:"none", background:P.darkGreen,
              color:P.cream, cursor:"pointer", fontFamily:"'DM Sans',sans-serif", fontWeight:600 }}>
              Save date
            </button>
          </div>
        )}
      </div>
      <div style={{ padding:"10px 12px" }}>
        <div style={{ display:"flex", alignItems:"center", gap:5, marginBottom:5, flexWrap:"wrap" }}>
          {brand && (
            <span style={{ display:"flex", alignItems:"center", gap:4,
              background:brand.color+"14", borderRadius:20, padding:"2px 8px" }}>
              <span style={{ fontSize:10 }}>{brand.emoji}</span>
              <span style={{ fontSize:10, fontWeight:700, color:brand.color,
                fontFamily:"'DM Sans',sans-serif" }}>{brand.name}</span>
            </span>
          )}
          <span style={{ fontSize:10 }}>{pl?.icon}</span>
          <span style={{ fontSize:10, color:P.muted, fontFamily:"'DM Sans',sans-serif", marginLeft:"auto" }}>{t?.icon}</span>
        </div>
        <p style={{ margin:"0 0 4px", fontSize:12, fontFamily:"'DM Sans',sans-serif", color:P.darkText,
          display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical", overflow:"hidden", lineHeight:1.5 }}>
          {post.result?.captions?.[0]?.caption||"…"}
        </p>
        <p style={{ margin:0, fontSize:10, color:P.muted, fontFamily:"'DM Sans',sans-serif" }}>
          📅 {post.date} · 🌏 {post.country}
        </p>
      </div>
    </div>
  );
}

// ── CSV export helper ────────────────────────────────────────────────────
function exportPostsCsv(posts, brands, label) {
  const esc = v => `"${String(v ?? "").replace(/"/g,'""')}"`;
  const header = ["Date","Platform","Brand","Country","Tone","Caption","CTA","Hashtags"];
  const rows = posts.map(p => {
    const brand = brands.find(b=>b.id===p.brandId);
    const opt = p.result?.captions?.[0] || {};
    return [
      p.date,
      p.platform,
      brand?.name || "",
      p.country,
      p.tone,
      opt.caption || "",
      opt.cta || "",
      (opt.hashtags||[]).map(h=>"#"+h).join(" "),
    ].map(esc).join(",");
  });
  const csv = [header.map(esc).join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type:"text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `social-calendar-posts-${label}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── All Posts Panel ───────────────────────────────────────────────────────
function AllPostsPanel({ posts, brands, onPostClick, onEdit, onDelete, onReschedule }) {
  const [filterY, setFilterY] = useState("all");
  const [filterM, setFilterM] = useState("all");

  const years = [...new Set(posts.map(p => new Date(p.date).getFullYear()))].sort((a,b)=>b-a);

  const filtered = posts.filter(p => {
    const d = new Date(p.date);
    if (filterY !== "all" && d.getFullYear() !== Number(filterY)) return false;
    if (filterM !== "all" && d.getMonth() !== Number(filterM)) return false;
    return true;
  }).sort((a,b)=>new Date(a.date)-new Date(b.date));

  const filterLabel = () => {
    const y = filterY==="all" ? "all-years" : filterY;
    const m = filterM==="all" ? "all-months" : MONTHS[Number(filterM)];
    return `${m}-${y}`.toLowerCase().replace(/\s+/g,"-");
  };

  return (
    <div>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
        marginBottom:18, flexWrap:"wrap", gap:12 }}>
        <h2 style={{ margin:0, fontFamily:"'Playfair Display',serif", fontSize:22, color:P.darkGreen }}>
          All Scheduled Posts
        </h2>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"center" }}>
          <select value={filterM} onChange={e=>setFilterM(e.target.value)} style={{
            padding:"8px 10px", borderRadius:8, border:`1.5px solid ${P.lightGold}`, background:P.white,
            fontFamily:"'DM Sans',sans-serif", fontSize:12, color:P.darkText, outline:"none" }}>
            <option value="all">All months</option>
            {MONTHS.map((m,i)=><option key={m} value={i}>{m}</option>)}
          </select>
          <select value={filterY} onChange={e=>setFilterY(e.target.value)} style={{
            padding:"8px 10px", borderRadius:8, border:`1.5px solid ${P.lightGold}`, background:P.white,
            fontFamily:"'DM Sans',sans-serif", fontSize:12, color:P.darkText, outline:"none" }}>
            <option value="all">All years</option>
            {years.map(y=><option key={y} value={y}>{y}</option>)}
          </select>
          <button onClick={()=>exportPostsCsv(filtered, brands, filterLabel())}
            disabled={filtered.length===0}
            style={{ padding:"8px 16px", borderRadius:8, border:"none",
              background:filtered.length===0?P.muted:P.darkGreen, color:P.cream,
              cursor:filtered.length===0?"default":"pointer", fontFamily:"'DM Sans',sans-serif",
              fontSize:12, fontWeight:700, whiteSpace:"nowrap" }}>
            ⬇ Export CSV
          </button>
        </div>
      </div>

      {posts.length===0 ? (
        <p style={{ color:P.muted, fontFamily:"'DM Sans',sans-serif", fontSize:14 }}>
          No posts yet — head to <strong>New Post</strong>.
        </p>
      ) : filtered.length===0 ? (
        <p style={{ color:P.muted, fontFamily:"'DM Sans',sans-serif", fontSize:14 }}>
          No posts match this filter.
        </p>
      ) : (
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))", gap:14 }}>
          {filtered.map(p=>
            <PostCard key={p.id} post={p} brands={brands} onClick={onPostClick}
              onEdit={onEdit} onDelete={onDelete} onReschedule={onReschedule} />)}
        </div>
      )}
    </div>
  );
}

// ── Root ──────────────────────────────────────────────────────────────────
export default function App() {
  const [tab,     setTab]     = useState("brands");
  const [brands,  setBrands]  = useState([]);
  const [posts,   setPosts]   = useState([]);
  const [calY,    setCalY]    = useState(new Date().getFullYear());
  const [calM,    setCalM]    = useState(new Date().getMonth());
  const [selPost, setSelPost] = useState(null);
  const [editPost, setEditPost] = useState(null);
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });
    return () => subscription.unsubscribe();
  }, []);

  const handleAdd = async post => {
    setPosts(prev=>[...prev,post]);
    const d=new Date(post.date);
    setCalY(d.getFullYear()); setCalM(d.getMonth());
    setTab("calendar");
    try {
      const { data, error } = await supabase.from("posts").insert({
        user_id: session?.user?.id,
        brand_name: post.brand?.name,
        platform: post.platform,
        caption: post.caption,
        image: post.image,
        date: post.date,
        country: post.country,
      }).select().single();
      if (error) throw error;
      // Attach the Supabase row id so edit/delete/reschedule can sync back.
      if (data?.id) setPosts(prev => prev.map(p => p.id===post.id ? { ...p, dbId:data.id } : p));
    } catch (err) {
      console.error("Failed to save post to Supabase:", err.message);
    }
  };

  const handleDeletePost = async post => {
    setPosts(prev => prev.filter(p => p.id !== post.id));
    if (selPost?.id === post.id) setSelPost(null);
    if (post.dbId) {
      try { await supabase.from("posts").delete().eq("id", post.dbId); }
      catch (err) { console.error("Failed to delete post from Supabase:", err.message); }
    }
  };

  const handleReschedulePost = async (post, newDate) => {
    setPosts(prev => prev.map(p => p.id===post.id ? { ...p, date:newDate } : p));
    if (post.dbId) {
      try { await supabase.from("posts").update({ date:newDate }).eq("id", post.dbId); }
      catch (err) { console.error("Failed to reschedule post in Supabase:", err.message); }
    }
  };

  const handleUpdatePost = async updated => {
    setPosts(prev => prev.map(p => p.id===updated.id ? updated : p));
    setEditPost(null);
    if (selPost?.id === updated.id) setSelPost(updated);
    if (updated.dbId) {
      try {
        await supabase.from("posts").update({
          platform: updated.platform,
          caption: updated.result?.captions?.[0]?.caption,
          date: updated.date,
          country: updated.country,
        }).eq("id", updated.dbId);
      } catch (err) { console.error("Failed to update post in Supabase:", err.message); }
    }
  };

  const navMonth = dir => {
    let m=calM+dir,y=calY;
    if(m>11){m=0;y++;} if(m<0){m=11;y--;}
    setCalM(m); setCalY(y);
  };

  const TABS=[
    { id:"brands",   label:"🏷 Brands",    dot: brands.length===0 },
    { id:"upload",   label:"➕ New Post"  },
    { id:"calendar", label:"📅 Calendar"  },
    { id:"posts",    label:"🗂 All Posts" },
    { id:"research", label:"🔍 Research"  },
    { id:"history",  label:"🕘 History"   },
  ];

  if (authLoading) {
    return (
      <div style={{ minHeight:"100vh", background:P.cream, display:"flex",
        alignItems:"center", justifyContent:"center", fontFamily:"'DM Sans',sans-serif",
        color:P.muted, fontSize:13 }}>
        Loading…
      </div>
    );
  }

  if (!session) {
    return <Auth />;
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;1,400&family=DM+Sans:wght@400;500;600;700&display=swap');
        *{box-sizing:border-box;} body{margin:0;background:${P.cream};}
        ::-webkit-scrollbar{width:5px;}
        ::-webkit-scrollbar-track{background:transparent;}
        ::-webkit-scrollbar-thumb{background:${P.lightGold};border-radius:3px;}
        textarea{font-family:'DM Sans',sans-serif;}
      `}</style>
      <div style={{ minHeight:"100vh", background:P.cream }}>

        {/* Header */}
        <div style={{ background:P.darkGreen, padding:"14px 22px",
          display:"flex", alignItems:"center", justifyContent:"space-between" }}>
          <div>
            <h1 style={{ margin:0, fontFamily:"'Playfair Display',serif", fontSize:19, color:P.cream }}>
              ✦ Social Calendar
            </h1>
            <p style={{ margin:"2px 0 0", fontSize:10, color:P.lightGold, fontWeight:600 }}>AI Content Studio</p>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            {brands.slice(0,2).map((b,i)=>(
              <div key={b.id||i} title={b.name} style={{ width:30, height:30, borderRadius:"50%",
                background:b.color, display:"flex", alignItems:"center", justifyContent:"center",
                fontSize:14, boxShadow:`0 2px 6px ${b.color}55` }}>
                {b.emoji}
              </div>
            ))}
            <div style={{ background:P.gold+"22", border:`1px solid ${P.gold}44`, borderRadius:8,
              padding:"4px 12px", fontSize:11, color:P.lightGold, fontWeight:600 }}>
              {posts.length} post{posts.length!==1?"s":""}
            </div>
            <button onClick={()=>supabase.auth.signOut()} style={{
              background:"none", border:`1px solid ${P.lightGold}55`, borderRadius:8,
              padding:"4px 10px", fontSize:11, color:P.lightGold, fontWeight:600,
              cursor:"pointer", fontFamily:"'DM Sans',sans-serif" }}>
              Sign out
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display:"flex", background:P.white, borderBottom:`1px solid ${P.lightGold}`, overflowX:"auto" }}>
          {TABS.map(t=>(
            <button key={t.id} onClick={()=>setTab(t.id)} style={{
              padding:"13px 16px", border:"none", background:"none", cursor:"pointer",
              fontFamily:"'DM Sans',sans-serif", fontSize:12, fontWeight:600, whiteSpace:"nowrap",
              color:tab===t.id?P.darkGreen:P.muted,
              borderBottom:`2px solid ${tab===t.id?P.gold:"transparent"}`,
              position:"relative", transition:"all .15s" }}>
              {t.label}
              {t.dot && brands.length===0 && (
                <span style={{ position:"absolute", top:10, right:8, width:7, height:7,
                  borderRadius:"50%", background:P.gold }} />
              )}
            </button>
          ))}
        </div>

        {/* Page */}
        <div style={{ maxWidth:820, margin:"0 auto", padding:"26px 18px" }}>
          {tab==="brands"   && <BrandsPanel brands={brands} setBrands={setBrands} />}
          {tab==="upload"   && <UploadFlow brands={brands} onAdd={handleAdd} />}
          {tab==="research" && <ResearchPanel brands={brands} />}
          {tab==="history"  && <History />}
          {tab==="calendar" && (
            <div style={{ background:P.white, borderRadius:16, padding:22,
              border:`1px solid ${P.border}`, boxShadow:"0 2px 10px rgba(0,0,0,.04)" }}>
              <CalendarView posts={posts} brands={brands} year={calY} month={calM}
                onNav={navMonth} onPostClick={setSelPost} />
              {posts.length===0 && (
                <p style={{ textAlign:"center", color:P.muted, marginTop:28,
                  fontFamily:"'DM Sans',sans-serif", fontSize:13 }}>
                  No posts yet — add a brand and upload your first image.
                </p>
              )}
            </div>
          )}
          {tab==="posts" && (
            <AllPostsPanel posts={posts} brands={brands} onPostClick={setSelPost}
              onEdit={setEditPost} onDelete={handleDeletePost} onReschedule={handleReschedulePost} />
          )}
        </div>
      </div>
      <PostModal post={selPost} brands={brands} onClose={()=>setSelPost(null)}
        onEdit={p=>{ setSelPost(null); setEditPost(p); }} onDelete={handleDeletePost} />
      <PostEditModal post={editPost} onClose={()=>setEditPost(null)} onSave={handleUpdatePost} />
    </>
  );
}
