(() => {
  const DATA = window.PREP_DATA;
  const STORE_KEY = "mba_placement_sim_v1";

  const defaultState = {
    theme: "light",
    companyId: "hul",
    companyName: "Hindustan Unilever (HUL)",
    role: "Assistant Brand Manager (ULIP)",
    track: "Marketing & Brand",
    college: "IMI Kolkata",
    contacts: [],         // { id, name, role, channel, status, note }
    scenarioIdx: 0,
    scenarioHistory: [],  // { title, choice, outcome }
    scScores: { conf: 50, comm: 50, rigor: 50, comp: 50 },
    aptAnswers: {},       // idx -> optionIdx
    gdRead: {},           // idx -> bool
    gdRubric: {},         // idx -> bool
    confChecks: {},       // idx -> bool
    starStories: [],      // { title, s, t, a, r }
    ivTrack: "role",      // "role" | "culture"
    ivIndex: { role: 0, culture: 0 },
    ivResults: { role: {}, culture: {} } // qIdx -> { text, score, breakdown, tips }
  };

  let state = loadState();
  let currentView = "dashboard";
  let aptTimerId = null, aptSec = 12 * 60, aptRunning = false;
  let gdTimerId = null, gdSec = 120, gdRunning = false;
  let breathTimer = null, breathPhase = 0, breathRunning = false;
  let recognition = null, recording = false;

  function loadState() {
    try { const r = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); return r ? { ...defaultState, ...r, scScores: { ...defaultState.scScores, ...(r.scScores || {}) }, ivIndex: { ...defaultState.ivIndex, ...(r.ivIndex || {}) }, ivResults: { role: {}, culture: {}, ...(r.ivResults || {}) } } : JSON.parse(JSON.stringify(defaultState)); }
    catch { return JSON.parse(JSON.stringify(defaultState)); }
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {} }
  function toast(msg) {
    const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(window.__tt); window.__tt = setTimeout(() => t.classList.remove("show"), 1900);
  }
  async function copy(txt) {
    try { await navigator.clipboard.writeText(txt); }
    catch { const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta); }
    toast("Copied to clipboard");
  }
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.getElementById("theme-toggle").textContent = state.theme === "dark" ? "☀️" : "🌙";
  }
  function getActiveCompany() {
    return DATA.companies.find((c) => c.id === state.companyId) || {
      id: "custom",
      name: state.companyName || "Target Company",
      track: state.track,
      defaultRole: state.role,
      careers: `https://www.google.com/search?q=${encodeURIComponent((state.companyName || "") + " careers India")}`,
      culture: ["Customer obsession", "Analytical ownership", "Collaborative integrity", "Bias for action"],
      rounds: ["CV Shortlist & Aptitude", "Group Discussion / Case", "Role Technical Interview", "HR & Culture-Fit Panel"]
    };
  }
  function fillTpl(str) {
    return str.replace(/\{COMPANY\}/g, state.companyName || "the company").replace(/\{ROLE\}/g, state.role || "this role").replace(/\{COLLEGE\}/g, state.college || "my MBA college");
  }
  function stopAllTimers() {
    if (aptTimerId) { clearInterval(aptTimerId); aptTimerId = null; aptRunning = false; }
    if (gdTimerId) { clearInterval(gdTimerId); gdTimerId = null; gdRunning = false; }
    if (breathTimer) { clearInterval(breathTimer); breathTimer = null; breathRunning = false; }
    if (recognition && recording) { try { recognition.stop(); } catch {} recording = false; }
  }

  function calcReadiness() {
    // 6 parameters, 0..100 each
    let aptRight = 0;
    DATA.aptitude.forEach((q, i) => { if (state.aptAnswers[i] === q.ans) aptRight++; });
    const aptPct = Math.round((aptRight / DATA.aptitude.length) * 100);

    const gdDone = Object.values(state.gdRead).filter(Boolean).length;
    const gdRub = Object.values(state.gdRubric).filter(Boolean).length;
    const gdPct = Math.min(100, Math.round((gdDone / 5) * 60 + (gdRub / 5) * 40));

    const confDone = Object.values(state.confChecks).filter(Boolean).length;
    const starBonus = Math.min(30, state.starStories.length * 15);
    const confPct = Math.min(100, Math.round((confDone / DATA.confidenceChecklist.length) * 70 + starBonus));

    const scAvg = Math.round((state.scScores.conf + state.scScores.comm + state.scScores.rigor + state.scScores.comp) / 4);
    const scenPct = state.scenarioHistory.length ? Math.min(100, scAvg) : 0;

    const avgIv = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b.score, 0) / arr.length) : 0;
    const rolePct = avgIv(Object.values(state.ivResults.role || {}));
    const cultPct = avgIv(Object.values(state.ivResults.culture || {}));

    const overall = Math.round((aptPct + gdPct + confPct + scenPct + rolePct + cultPct) / 6);
    return { aptPct, gdPct, confPct, scenPct, rolePct, cultPct, overall, aptRight };
  }

  function updateSidebar() {
    const r = calcReadiness();
    document.getElementById("sb-company").textContent = state.companyName || "Select Company";
    document.getElementById("sb-role").textContent = state.role || state.track;
    document.getElementById("sb-readiness").textContent = `${r.overall}/100`;
    document.getElementById("sb-bar").style.width = `${r.overall}%`;
    document.getElementById("top-readiness-chip").textContent = `Readiness: ${r.overall}%`;

    const navItems = [
      { id: "dashboard", ico: "📊", label: "Readiness Dashboard", badge: `${r.overall}%` },
      { id: "setup", ico: "🏢", label: "Company & Role Setup", badge: "" },
      { id: "contacts", ico: "🤝", label: "Contacts & Outreach", badge: `${state.contacts.length}` },
      { id: "scenarios", ico: "🎭", label: "Placement Scenarios", badge: `${state.scenarioHistory.length}/5` },
      { id: "aptitude", ico: "🧮", label: "Aptitude Round", badge: `${r.aptRight}/12` },
      { id: "gd", ico: "🗣️", label: "GD & Current Affairs", badge: `${Object.values(state.gdRead).filter(Boolean).length}/10` },
      { id: "confidence", ico: "💪", label: "Confidence & STAR Lab", badge: `${state.starStories.length}★` },
      { id: "interview", ico: "🎤", label: "Mock Interview Room", badge: `${Object.keys(state.ivResults.role || {}).length + Object.keys(state.ivResults.culture || {}).length}Q` }
    ];

    const nav = document.getElementById("nav-list");
    nav.innerHTML = `<div class="nav-section-label">Simulation Modules</div>` + navItems.map((n) => `
      <button class="nav-item${currentView === n.id ? " active" : ""}" data-view="${n.id}">
        <span class="nav-ico">${n.ico}</span><span class="nav-text">${n.label}</span>
        ${n.badge ? `<span class="nav-badge">${n.badge}</span>` : ""}
      </button>`).join("");
    nav.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => { navigate(b.dataset.view); closeSidebar(); }));
  }

  function closeSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebar-backdrop").classList.remove("open");
  }

  function navigate(view) {
    stopAllTimers();
    currentView = view;
    window.scrollTo({ top: 0, behavior: "smooth" });
    updateSidebar();
    const area = document.getElementById("content-area");
    ({ dashboard: renderDashboard, setup: renderSetup, contacts: renderContacts, scenarios: renderScenarios, aptitude: renderAptitude, gd: renderGD, confidence: renderConfidence, interview: renderInterview })[view](area);
  }

  function radarSVG(r) {
    const cx = 180, cy = 155, R = 105;
    const dims = [
      { label: "Aptitude", v: r.aptPct },
      { label: "GD Prep", v: r.gdPct },
      { label: "Confidence", v: r.confPct },
      { label: "Scenarios", v: r.scenPct },
      { label: "Role Mock", v: r.rolePct },
      { label: "Culture Fit", v: r.cultPct }
    ];
    const pt = (i, frac) => {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / dims.length;
      return [cx + Math.cos(ang) * R * frac, cy + Math.sin(ang) * R * frac];
    };
    const poly = (frac) => dims.map((_, i) => pt(i, frac).map((x) => x.toFixed(1)).join(",")).join(" ");
    const dataPoly = dims.map((d, i) => pt(i, Math.max(0.06, d.v / 100)).map((x) => x.toFixed(1)).join(",")).join(" ");
    const labels = dims.map((d, i) => {
      const [lx, ly] = pt(i, 1.24);
      return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" fill="currentColor" font-size="11" font-weight="600">${d.label} (${d.v}%)</text>`;
    }).join("");
    return `<svg viewBox="0 0 360 310" class="radar-svg" role="img" aria-label="Readiness radar chart">
      <polygon points="${poly(1)}" fill="none" stroke="var(--line)" />
      <polygon points="${poly(0.66)}" fill="none" stroke="var(--line)" />
      <polygon points="${poly(0.33)}" fill="none" stroke="var(--line)" />
      ${dims.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)" />`; }).join("")}
      <polygon points="${dataPoly}" fill="rgba(31,78,140,0.28)" stroke="var(--primary)" stroke-width="2.5" />
      ${dims.map((d, i) => { const [x, y] = pt(i, Math.max(0.06, d.v / 100)); return `<circle cx="${x}" cy="${y}" r="4" fill="var(--primary)" />`; }).join("")}
      ${labels}
    </svg>`;
  }

  function renderDashboard(area) {
    document.getElementById("topbar-kicker").textContent = `${state.companyName} · ${state.track}`;
    document.getElementById("topbar-title").textContent = "Readiness Dashboard";
    const r = calcReadiness();
    const pairs = [
      { label: "Aptitude Round", v: r.aptPct, go: "aptitude" },
      { label: "GD & Current Affairs", v: r.gdPct, go: "gd" },
      { label: "Confidence & STAR", v: r.confPct, go: "confidence" },
      { label: "Placement Scenarios", v: r.scenPct, go: "scenarios" },
      { label: "Role Mock Interview", v: r.rolePct, go: "interview" },
      { label: "Cultural-Fit Interview", v: r.cultPct, go: "interview" }
    ];
    const weakest = pairs.reduce((a, b) => (a.v < b.v ? a : b));

    area.innerHTML = `
      <section class="card hero-card">
        <span class="tag" style="background:rgba(255,255,255,0.2);color:#FFF;margin-bottom:8px;">Active Target · ${state.college}</span>
        <h2>${state.companyName} — ${state.role}</h2>
        <p>Your end-to-end MBA placement simulation: research &amp; alumni outreach links, Day-0 pressure scenarios, timed aptitude, trending GD war room, confidence &amp; STAR trainer, and a dual-track <strong>Role + Cultural-Fit Mock Interviewer</strong>.</p>
        <div class="hero-actions">
          <button class="btn btn-white" data-go="setup">Change Company / Role</button>
          <button class="btn btn-ghost-white" data-go="interview">🎤 Launch Mock Interview</button>
          <button class="btn btn-ghost-white" data-go="contacts">🤝 Find Alumni Contacts</button>
        </div>
      </section>

      <section class="grid-2">
        <div class="card">
          <h3>6-Parameter Readiness Radar</h3>
          ${radarSVG(r)}
        </div>
        <div class="card">
          <h3>Overall Placement Readiness: <span style="color:var(--primary);">${r.overall}/100</span></h3>
          <p class="muted">${r.overall >= 75 ? "Strong Day-0 shortlist readiness—keep sharpening tough mock answers." : r.overall >= 45 ? "Solid momentum! Focus next on your lowest-scoring round below." : "Just getting started—configure your company and complete one module per round."}</p>
          <div style="display:grid;gap:9px;margin:14px 0;">
            ${pairs.map((p) => `<div style="display:grid;gap:4px;">
              <div style="display:flex;justify-content:space-between;font-size:0.83rem;"><strong>${p.label}</strong><span style="font-family:var(--font-mono);color:var(--primary);">${p.v}%</span></div>
              <div class="progress-track"><div class="progress-fill" style="width:${p.v}%;"></div></div>
            </div>`).join("")}
          </div>
          <div class="notice-box"><strong>Next Best Action:</strong> Your lowest parameter is <strong>${weakest.label} (${weakest.v}%)</strong>. <button class="btn btn-sm btn-gold" data-go="${weakest.go}" style="margin-left:8px;">Practice Now →</button></div>
        </div>
      </section>

      <section class="grid-4">
        <div class="stat-tile"><span>Active Track</span><strong style="font-size:1.05rem;">${state.track}</strong><small>${getActiveCompany().rounds.length} interview rounds</small></div>
        <div class="stat-tile"><span>Contacts Logged</span><strong>${state.contacts.length}</strong><small>Alumni / recruiters</small></div>
        <div class="stat-tile"><span>STAR Stories Built</span><strong>${state.starStories.length}</strong><small>Target ≥ 3 strong stories</small></div>
        <div class="stat-tile"><span>Scenarios Played</span><strong>${state.scenarioHistory.length}/5</strong><small>Day-0 pressure drills</small></div>
      </section>
    `;
    area.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => navigate(b.dataset.go)));
  }

  function renderSetup(area) {
    document.getElementById("topbar-kicker").textContent = "Step 1 · Target Configuration";
    document.getElementById("topbar-title").textContent = "Company & Role Setup";
    const co = getActiveCompany();

    area.innerHTML = `
      <section class="card">
        <h2>Select a Pre-Loaded MBA Recruiter (12 Blueprints)</h2>
        <p class="muted">Click any company below—or enter your own custom company and role in the form right underneath.</p>
        <div class="grid-3" id="co-grid">
          ${DATA.companies.map((c) => `<button class="company-chip${state.companyId === c.id ? " active" : ""}" data-cid="${c.id}" type="button">
            <strong>${c.name}</strong><span>${c.track} · ${c.defaultRole}</span>
          </button>`).join("")}
        </div>
      </section>

      <section class="card">
        <h2>Customize Target Company, Role &amp; College</h2>
        <div class="form-grid">
          <label class="field">Company Name<input id="inp-co" value="${state.companyName}" /></label>
          <label class="field">Target Job Role<input id="inp-role" value="${state.role}" /></label>
          <label class="field">Functional Track<select id="inp-track">${DATA.tracks.map((tr) => `<option${state.track === tr ? " selected" : ""}>${tr}</option>`).join("")}</select></label>
          <label class="field">Your MBA College (for Alumni Search)<input id="inp-college" value="${state.college}" /></label>
        </div>
        <div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-primary" id="save-setup" type="button">Save &amp; Update Simulator</button>
          <button class="btn btn-outline" id="go-contacts" type="button">Find Relevant Contacts →</button>
          <button class="btn btn-outline" id="go-interview" type="button">Start Mock Interview →</button>
        </div>
      </section>

      <section class="card">
        <h3>Tailored Process Blueprint — ${co.name}</h3>
        <div class="grid-2">
          <div>
            <span class="tag tag-blue">Typical Placement Rounds</span>
            <ol style="margin-top:10px;">${co.rounds.map((rd) => `<li><strong>${rd}</strong></li>`).join("")}</ol>
          </div>
          <div>
            <span class="tag tag-gold">Core Culture Pillars (Tested in Mock Interview!)</span>
            <div style="display:flex;flex-wrap:wrap;gap:7px;margin-top:10px;">${co.culture.map((cl) => `<span class="tag tag-green">${cl}</span>`).join("")}</div>
            <p class="muted" style="margin-top:12px;font-size:0.84rem;">Official Careers: <a href="${co.careers}" target="_blank" rel="noopener">${co.careers}</a></p>
          </div>
        </div>
      </section>
    `;

    area.querySelectorAll("[data-cid]").forEach((b) => b.addEventListener("click", () => {
      const c = DATA.companies.find((x) => x.id === b.dataset.cid);
      state.companyId = c.id; state.companyName = c.name; state.role = c.defaultRole; state.track = c.track;
      save(); renderSetup(area); updateSidebar(); toast(`Loaded ${c.name}`);
    }));
    document.getElementById("save-setup").addEventListener("click", () => {
      const name = document.getElementById("inp-co").value.trim() || "Target Company";
      const match = DATA.companies.find((c) => c.name.toLowerCase() === name.toLowerCase());
      state.companyId = match ? match.id : "custom";
      state.companyName = name;
      state.role = document.getElementById("inp-role").value.trim() || "Management Trainee";
      state.track = document.getElementById("inp-track").value;
      state.college = document.getElementById("inp-college").value.trim() || "MBA College";
      save(); renderSetup(area); updateSidebar(); toast("Target updated across all modules!");
    });
    document.getElementById("go-contacts").addEventListener("click", () => navigate("contacts"));
    document.getElementById("go-interview").addEventListener("click", () => navigate("interview"));
  }

  function renderContacts(area) {
    document.getElementById("topbar-kicker").textContent = `Networking · ${state.companyName}`;
    document.getElementById("topbar-title").textContent = "Smart Contact Finder & Outreach Hub";
    const co = getActiveCompany();
    const enc = encodeURIComponent;
    const liAlumni = `https://www.linkedin.com/search/results/people/?keywords=${enc(`${state.companyName} ${state.college}`)}`;
    const liRole = `https://www.linkedin.com/search/results/people/?keywords=${enc(`${state.companyName} ${state.role}`)}`;
    const liHR = `https://www.linkedin.com/search/results/people/?keywords=${enc(`${state.companyName} campus recruiter talent acquisition India`)}`;
    const gNews = `https://www.google.com/search?q=${enc(`${state.companyName} recent news strategy 2026`)}`;
    const gExp = `https://www.google.com/search?q=${enc(`${state.companyName} ${state.role} MBA interview experience`)}`;

    const tpls = [
      { title: "1 · Alumni Coffee-Chat Request (LinkedIn DM)", body: `Hi [Name], I'm a current MBA student at ${state.college} preparing for the ${state.role} process at ${state.companyName}. Since you've walked a similar path, could I ask 2 quick questions (10 mins) about what the team looks for in interviews? Would truly appreciate any guidance!` },
      { title: "2 · Role Peer / Manager Prep Note", body: `Hello [Name], I'm actively researching the ${state.role} role at ${state.companyName} and was really impressed by your work on [specific project/team]. As I prepare for upcoming campus interviews, I'd love to hear which 1–2 skills matter most in the first 90 days.` },
      { title: "3 · Post-Chat Thank You", body: `Thank you so much for your time today, [Name]! Your advice on [key takeaway] really clarified how I'm structuring my preparation for ${state.companyName}. I'll keep you posted on how the process goes—grateful for the guidance!` }
    ];

    area.innerHTML = `
      <div class="notice-box">
        <strong>Transparency Note:</strong> A browser-only web app cannot legally scrape private LinkedIn profiles or employee directories live. Instead, PrepPilot generates <strong>live one-click search URLs</strong> tailored to <strong>${state.companyName} + ${state.role} + ${state.college}</strong> (never fake contacts!) plus outreach scripts and a personal tracker.
      </div>

      <section class="card">
        <h2>Direct Research &amp; Contact Discovery Links</h2>
        <div class="grid-3">
          <a class="link-card" href="${liAlumni}" target="_blank" rel="noopener"><strong>🎓 LinkedIn: ${state.college} Alumni ↗</strong><span>Find alumni currently working at ${state.companyName}</span></a>
          <a class="link-card" href="${liRole}" target="_blank" rel="noopener"><strong>💼 LinkedIn: Role Peers ↗</strong><span>People in "${state.role}" at ${state.companyName}</span></a>
          <a class="link-card" href="${liHR}" target="_blank" rel="noopener"><strong>🧑‍💼 LinkedIn: Campus Recruiters ↗</strong><span>Talent acquisition &amp; campus hiring team</span></a>
          <a class="link-card" href="${co.careers}" target="_blank" rel="noopener"><strong>🏢 Official Careers Page ↗</strong><span>Verify exact job descriptions &amp; values</span></a>
          <a class="link-card" href="${gExp}" target="_blank" rel="noopener"><strong>📝 Interview Experiences ↗</strong><span>Search past MBA interview rounds &amp; questions</span></a>
          <a class="link-card" href="${gNews}" target="_blank" rel="noopener"><strong>📰 Recent News &amp; Strategy ↗</strong><span>2026 initiatives to drop naturally in interviews</span></a>
        </div>
      </section>

      <section class="card">
        <h2>Personalized Outreach Templates</h2>
        <div style="display:grid;gap:12px;">
          ${tpls.map((t, i) => `<div class="tpl-box">
            <div class="tpl-head"><strong>${t.title}</strong><button class="btn btn-sm btn-outline" data-copy-tpl="${i}" type="button">Copy Message</button></div>
            <pre class="tpl-pre">${t.body}</pre>
          </div>`).join("")}
        </div>
      </section>

      <section class="card">
        <h2>Your Contact &amp; Prep Tracker (${state.contacts.length})</h2>
        <div class="form-grid" style="margin-bottom:10px;">
          <label class="field">Person Name<input id="ct-name" placeholder="e.g., Priya Nair" /></label>
          <label class="field">Title / Connection<input id="ct-role" placeholder="e.g., ABM · Senior Alum" /></label>
          <label class="field">Status<select id="ct-status"><option>To Message</option><option>Sent DM</option><option>Replied</option><option>Coffee Chat Done</option></select></label>
          <label class="field">Key Interview Tip / Note<input id="ct-note" placeholder="e.g., Focus on rural GT exposure" /></label>
        </div>
        <button class="btn btn-primary btn-sm" id="add-contact-btn" type="button">+ Log Contact</button>
        ${state.contacts.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Note</th><th></th></tr></thead><tbody>
          ${state.contacts.map((c, idx) => `<tr><td><strong>${c.name}</strong></td><td>${c.role}</td><td><span class="tag tag-blue">${c.status}</span></td><td>${c.note || "—"}</td><td><button class="btn-subtle" data-del-ct="${idx}">✕</button></td></tr>`).join("")}
        </tbody></table></div>` : `<p class="muted" style="margin-top:12px;">No contacts logged yet—click any LinkedIn link above to find real alumni and track your outreach here.</p>`}
      </section>
    `;

    area.querySelectorAll("[data-copy-tpl]").forEach((b) => b.addEventListener("click", () => copy(tpls[Number(b.dataset.copyTpl)].body)));
    document.getElementById("add-contact-btn").addEventListener("click", () => {
      const name = document.getElementById("ct-name").value.trim();
      if (!name) return toast("Enter a contact name first");
      state.contacts.push({
        name,
        role: document.getElementById("ct-role").value.trim() || "Alumni / Peer",
        status: document.getElementById("ct-status").value,
        note: document.getElementById("ct-note").value.trim()
      });
      save(); renderContacts(area); updateSidebar(); toast("Contact saved");
    });
    area.querySelectorAll("[data-del-ct]").forEach((b) => b.addEventListener("click", () => {
      state.contacts.splice(Number(b.dataset.delCt), 1); save(); renderContacts(area); updateSidebar();
    }));
  }

  function renderScenarios(area) {
    document.getElementById("topbar-kicker").textContent = "Live Decision Simulation";
    document.getElementById("topbar-title").textContent = "Placement Day Scenarios";
    const s = state.scScores;
    const doneAll = state.scenarioIdx >= DATA.scenarios.length;
    const avg = Math.round((s.conf + s.comm + s.rigor + s.comp) / 4);
    const verdict = avg >= 78 ? ["🎉 Pre-Placement Offer / Final Select!", "tag-green"] : avg >= 60 ? ["✅ Strong Final Shortlist", "tag-blue"] : ["⚠️ Waitlist — Practice Key Moves", "tag-gold"];

    area.innerHTML = `
      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <h2>Day-0 Pressure Meters</h2>
          <button class="btn-subtle" id="reset-scen" type="button">Restart Simulation</button>
        </div>
        <div class="meter-row">
          <div class="meter"><span>Confidence <strong>${s.conf}</strong></span><div class="progress-track"><div class="progress-fill" style="width:${s.conf}%"></div></div></div>
          <div class="meter"><span>Communication <strong>${s.comm}</strong></span><div class="progress-track"><div class="progress-fill" style="width:${s.comm}%"></div></div></div>
          <div class="meter"><span>Domain Rigor <strong>${s.rigor}</strong></span><div class="progress-track"><div class="progress-fill" style="width:${s.rigor}%"></div></div></div>
          <div class="meter"><span>Composure <strong>${s.comp}</strong></span><div class="progress-track"><div class="progress-fill" style="width:${s.comp}%"></div></div></div>
        </div>
      </section>

      ${doneAll ? `
        <section class="card stage-card">
          <span class="tag ${verdict[1]}">Simulation Verdict · Avg ${avg}/100</span>
          <h2 style="margin-top:8px;">${verdict[0]}</h2>
          <p class="muted">You completed all 5 campus placement pressure scenarios for <strong>${state.companyName}</strong>.</p>
          <div style="display:grid;gap:9px;margin-top:14px;">
            ${state.scenarioHistory.map((h) => `<div class="tpl-box"><strong>${h.title}</strong><p style="margin:4px 0;font-size:0.86rem;"><em>Your move:</em> ${h.choice}</p><p class="muted" style="margin:0;font-size:0.84rem;">${h.outcome}</p></div>`).join("")}
          </div>
          <button class="btn btn-primary" id="again-scen" style="margin-top:14px;">Play Again</button>
        </section>` : (() => {
          const cur = DATA.scenarios[state.scenarioIdx];
          return `<section class="card stage-card">
            <span class="tag tag-blue">Scenario ${state.scenarioIdx + 1} of ${DATA.scenarios.length}</span>
            <h2 style="margin-top:8px;">${cur.title}</h2>
            <p style="font-size:1rem;">${fillTpl(cur.context)}</p>
            <div class="q-options" style="margin-top:14px;">
              ${cur.choices.map((ch, i) => `<button class="q-opt" data-ch="${i}"><span style="font-family:var(--font-mono);font-weight:700;color:var(--primary);">${String.fromCharCode(65 + i)}.</span><span>${ch.text}</span></button>`).join("")}
            </div>
          </section>`;
        })()}
    `;

    const restart = () => { state.scenarioIdx = 0; state.scenarioHistory = []; state.scScores = { conf: 50, comm: 50, rigor: 50, comp: 50 }; save(); renderScenarios(area); updateSidebar(); };
    document.getElementById("reset-scen").addEventListener("click", restart);
    const ag = document.getElementById("again-scen"); if (ag) ag.addEventListener("click", restart);
    area.querySelectorAll("[data-ch]").forEach((b) => b.addEventListener("click", () => {
      const cur = DATA.scenarios[state.scenarioIdx];
      const ch = cur.choices[Number(b.dataset.ch)];
      ["conf","comm","rigor","comp"].forEach((k) => state.scScores[k] = Math.max(0, Math.min(100, state.scScores[k] + ch.d[k])));
      state.scenarioHistory.push({ title: cur.title, choice: ch.text, outcome: ch.outcome });
      state.scenarioIdx++;
      save(); toast(ch.outcome); renderScenarios(area); updateSidebar();
    }));
  }

  function fmtTime(s) { return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; }

  function renderAptitude(area) {
    document.getElementById("topbar-kicker").textContent = "Round 1 · Quantitative, DI, Logic & Guesstimate";
    document.getElementById("topbar-title").textContent = "Timed Aptitude Round (12 Qs)";
    let ans = 0, right = 0;
    DATA.aptitude.forEach((q, i) => { if (state.aptAnswers[i] !== undefined) { ans++; if (state.aptAnswers[i] === q.ans) right++; } });

    area.innerHTML = `
      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
          <div><h2 style="margin:0;">Aptitude Score: ${right}/${ans}</h2><p class="muted" style="margin:2px 0 0;">${Math.round((right / Math.max(1, ans)) * 100)}% accuracy across ${DATA.aptitude.length} placement questions</p></div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="timer-chip" id="apt-timer">${fmtTime(aptSec)}</span>
            <button class="btn btn-sm btn-outline" id="apt-toggle">${aptRunning ? "Pause" : "Start 12m Timer"}</button>
            <button class="btn-subtle" id="apt-reset">Reset</button>
          </div>
        </div>
        ${DATA.aptitude.map((q, qi) => {
          const ch = state.aptAnswers[qi], done = ch !== undefined, ok = ch === q.ans;
          return `<div class="q-item">
            <span class="tag tag-teal" style="margin-bottom:7px;">${q.cat}</span>
            <p class="q-stem">Q${qi + 1}. ${q.q}</p>
            <div class="q-options">${q.opts.map((o, oi) => {
              let cls = ""; if (done) { if (oi === q.ans) cls = " correct"; else if (oi === ch) cls = " wrong"; }
              return `<button class="q-opt${cls}" data-aqi="${qi}" data-aoi="${oi}" ${done ? "disabled" : ""}><strong>${String.fromCharCode(65 + oi)}.</strong> <span>${o}</span></button>`;
            }).join("")}</div>
            ${done ? `<div class="q-exp${ok ? "" : " is-wrong"}"><strong>${ok ? "Correct!" : "Incorrect."}</strong> ${q.exp}</div>` : ""}
          </div>`;
        }).join("")}
      </section>
    `;
    document.getElementById("apt-toggle").addEventListener("click", () => {
      if (aptRunning) { clearInterval(aptTimerId); aptTimerId = null; aptRunning = false; }
      else {
        aptRunning = true;
        aptTimerId = setInterval(() => {
          if (aptSec > 0) { aptSec--; const e = document.getElementById("apt-timer"); if (e) e.textContent = fmtTime(aptSec); }
          else { clearInterval(aptTimerId); aptRunning = false; toast("Time's up!"); }
        }, 1000);
      }
      document.getElementById("apt-toggle").textContent = aptRunning ? "Pause" : "Start 12m Timer";
    });
    document.getElementById("apt-reset").addEventListener("click", () => { state.aptAnswers = {}; aptSec = 12 * 60; save(); renderAptitude(area); updateSidebar(); });
    area.querySelectorAll("[data-aqi]").forEach((b) => b.addEventListener("click", () => {
      state.aptAnswers[b.dataset.aqi] = Number(b.dataset.aoi); save(); renderAptitude(area); updateSidebar();
    }));
  }

  function renderGD(area) {
    document.getElementById("topbar-kicker").textContent = "Round 2 · Group Discussion & Current Affairs";
    document.getElementById("topbar-title").textContent = "GD War Room (10 Trending Topics)";
    const rubric = ["Entered within the first 2 minutes cleanly", "Used a crisp structured point (PESTLE / Stakeholder / Pros-Cons)", "Backed arguments with at least 1 real data/example", "Listened actively & acknowledged another speaker by name", "Avoided aggressive interruptions & maintained calm posture"];

    area.innerHTML = `
      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div><h2 style="margin:0;">2-Minute Speaking Timer</h2><p class="muted" style="margin:0;">Practice speaking one complete opening or summary aloud.</p></div>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="timer-chip" id="gd-timer">${fmtTime(gdSec)}</span>
            <button class="btn btn-sm btn-primary" id="gd-start">${gdRunning ? "Pause" : "Start 2:00"}</button>
            <button class="btn-subtle" id="gd-reset">Reset</button>
          </div>
        </div>
      </section>

      <section class="card">
        <h2>Ongoing MBA GD Topics (Mark Reviewed as You Practice)</h2>
        <div style="display:grid;gap:12px;">
          ${DATA.gdTopics.map((g, i) => `
            <div class="tpl-box" style="${state.gdRead[i] ? "border-color:var(--green);" : ""}">
              <div class="tpl-head">
                <div><span class="tag tag-gold" style="margin-right:8px;">${g.tag}</span><strong>${g.title}</strong></div>
                <button class="pill-btn${state.gdRead[i] ? " active" : ""}" data-gdr="${i}">${state.gdRead[i] ? "✓ Practiced" : "Mark Practiced"}</button>
              </div>
              <p style="font-size:0.86rem;margin:6px 0;"><strong>Killer Opener:</strong> <em>"${g.opener}"</em></p>
              <div class="grid-2" style="margin-top:8px;">
                <div><span class="tag tag-green">FOR / PRO</span><ul style="margin:6px 0 0;padding-left:18px;font-size:0.83rem;">${g.pro.map((x) => `<li>${x}</li>`).join("")}</ul></div>
                <div><span class="tag tag-red">AGAINST / CONTRA</span><ul style="margin:6px 0 0;padding-left:18px;font-size:0.83rem;">${g.contra.map((x) => `<li>${x}</li>`).join("")}</ul></div>
              </div>
              <p class="muted" style="font-size:0.82rem;margin:8px 0 0;"><strong>Balanced Close:</strong> ${g.close}</p>
            </div>`).join("")}
        </div>
      </section>

      <section class="card">
        <h3>Post-GD Self-Audit Rubric</h3>
        <div style="display:grid;gap:8px;">
          ${rubric.map((rb, i) => `<label style="display:flex;gap:10px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);cursor:pointer;">
            <input type="checkbox" data-gdrb="${i}" ${state.gdRubric[i] ? "checked" : ""} style="width:17px;height:17px;accent-color:var(--green);" />
            <span style="font-size:0.87rem;">${rb}</span>
          </label>`).join("")}
        </div>
      </section>
    `;
    document.getElementById("gd-start").addEventListener("click", () => {
      if (gdRunning) { clearInterval(gdTimerId); gdRunning = false; }
      else {
        gdRunning = true;
        gdTimerId = setInterval(() => {
          if (gdSec > 0) { gdSec--; const e = document.getElementById("gd-timer"); if (e) e.textContent = fmtTime(gdSec); }
          else { clearInterval(gdTimerId); gdRunning = false; toast("2 minutes complete — wrap up cleanly!"); }
        }, 1000);
      }
      document.getElementById("gd-start").textContent = gdRunning ? "Pause" : "Start 2:00";
    });
    document.getElementById("gd-reset").addEventListener("click", () => { gdSec = 120; if (gdTimerId) clearInterval(gdTimerId); gdRunning = false; const e = document.getElementById("gd-timer"); if (e) e.textContent = "02:00"; document.getElementById("gd-start").textContent = "Start 2:00"; });
    area.querySelectorAll("[data-gdr]").forEach((b) => b.addEventListener("click", () => { state.gdRead[b.dataset.gdr] = !state.gdRead[b.dataset.gdr]; save(); renderGD(area); updateSidebar(); }));
    area.querySelectorAll("[data-gdrb]").forEach((inp) => inp.addEventListener("change", () => { state.gdRubric[inp.dataset.gdrb] = inp.checked; save(); updateSidebar(); }));
  }

  function renderConfidence(area) {
    document.getElementById("topbar-kicker").textContent = "Executive Presence & Nerves Reset";
    document.getElementById("topbar-title").textContent = "Confidence & STAR Story Lab";

    area.innerHTML = `
      <section class="card">
        <h2>4-4-4-4 Box Breathing Reset (Pre-Interview Calm)</h2>
        <div class="breath-wrap">
          <div class="breath-ring" id="breath-ring"><span id="breath-txt">Ready</span></div>
          <div>
            <p class="muted" style="max-width:460px;">Inhale 4s → Hold 4s → Exhale 4s → Hold 4s. Lowers heart rate and calms shaky voice 3 minutes before walking into a panel.</p>
            <button class="btn btn-primary" id="breath-btn" type="button">Start Breathing Guide</button>
          </div>
        </div>
      </section>

      <section class="card">
        <h2>STAR Story Builder (Saved for Interviews)</h2>
        <div class="form-grid">
          <label class="field">Story Headline<input id="st-title" placeholder="e.g., Scaled Campus Fest Sponsorships" /></label>
          <label class="field">S — Situation<input id="st-s" placeholder="Low sponsor retention 6 weeks out..." /></label>
          <label class="field">T — Task<input id="st-t" placeholder="Needed ₹4L funding from FMCG brands..." /></label>
          <label class="field">A — Action<input id="st-a" placeholder="Built custom ROI decks & pitched 18 leads..." /></label>
        </div>
        <label class="field" style="margin-top:10px;">R — Result (Quantify!)<input id="st-r" placeholder="Closed ₹5.2L (+30% over target) & 3 repeat sponsors." /></label>
        <button class="btn btn-green btn-sm" id="add-star" style="margin-top:10px;">+ Save STAR Story</button>
        <div style="display:grid;gap:10px;margin-top:14px;">
          ${state.starStories.map((st, i) => `<div class="tpl-box">
            <div class="tpl-head"><strong>★ ${st.title}</strong><div style="display:flex;gap:6px;"><button class="btn-subtle" data-cp-st="${i}">Copy 90s Pitch</button><button class="btn-subtle" data-del-st="${i}">✕</button></div></div>
            <p style="margin:0;font-size:0.85rem;"><strong>S:</strong> ${st.s} · <strong>T:</strong> ${st.t} · <strong>A:</strong> ${st.a} · <strong>R:</strong> ${st.r}</p>
          </div>`).join("")}
        </div>
      </section>

      <section class="card">
        <h2>Executive Presence Checklist</h2>
        <div style="display:grid;gap:8px;">
          ${DATA.confidenceChecklist.map((ck, i) => `<label style="display:flex;gap:10px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);cursor:pointer;">
            <input type="checkbox" data-cc="${i}" ${state.confChecks[i] ? "checked" : ""} style="width:17px;height:17px;accent-color:var(--green);" />
            <span style="font-size:0.87rem;">${ck}</span>
          </label>`).join("")}
        </div>
      </section>
    `;

    document.getElementById("breath-btn").addEventListener("click", () => {
      const ring = document.getElementById("breath-ring"), txt = document.getElementById("breath-txt"), btn = document.getElementById("breath-btn");
      if (breathRunning) { clearInterval(breathTimer); breathRunning = false; ring.className = "breath-ring"; txt.textContent = "Ready"; btn.textContent = "Start Breathing Guide"; return; }
      const phases = [{ lbl: "Inhale 4s", cls: "breath-ring inhale" }, { lbl: "Hold 4s", cls: "breath-ring inhale" }, { lbl: "Exhale 4s", cls: "breath-ring exhale" }, { lbl: "Hold 4s", cls: "breath-ring exhale" }];
      breathRunning = true; breathPhase = 0; btn.textContent = "Stop Guide";
      const tick = () => { const p = phases[breathPhase % 4]; ring.className = p.cls; txt.textContent = p.lbl; breathPhase++; };
      tick(); breathTimer = setInterval(tick, 4000);
    });

    document.getElementById("add-star").addEventListener("click", () => {
      const title = document.getElementById("st-title").value.trim();
      const s = document.getElementById("st-s").value.trim(), t = document.getElementById("st-t").value.trim(), a = document.getElementById("st-a").value.trim(), r = document.getElementById("st-r").value.trim();
      if (!title || !a || !r) return toast("Fill Headline, Action & Result!");
      state.starStories.push({ title, s, t, a, r }); save(); renderConfidence(area); updateSidebar(); toast("STAR story saved!");
    });
    area.querySelectorAll("[data-cp-st]").forEach((b) => b.addEventListener("click", () => {
      const st = state.starStories[Number(b.dataset.cpSt)];
      copy(`${st.title}\nSituation: ${st.s}\nTask: ${st.t}\nAction: ${st.a}\nResult: ${st.r}`);
    }));
    area.querySelectorAll("[data-del-st]").forEach((b) => b.addEventListener("click", () => { state.starStories.splice(Number(b.dataset.delSt), 1); save(); renderConfidence(area); updateSidebar(); }));
    area.querySelectorAll("[data-cc]").forEach((inp) => inp.addEventListener("change", () => { state.confChecks[inp.dataset.cc] = inp.checked; save(); updateSidebar(); }));
  }

  function evaluateAnswer(text, qObj) {
    const clean = text.trim();
    const lower = clean.toLowerCase();
    const words = clean ? clean.split(/\s+/).length : 0;

    // 1. Structure & Length (ideal 65–200 words)
    const lengthScore = words >= 65 && words <= 220 ? 100 : words >= 35 ? 72 : words >= 15 ? 45 : 15;

    // 2. Metrics / Quantification
    const hasNums = /\d+%|\₹|\$|\bcrore\b|\blakh\b|\bmillion\b|\bpercent\b|\b\d+x\b|\b\d+\b/.test(lower);
    const metricScore = hasNums ? 95 : 42;

    // 3. Domain / Culture Keyword Relevance
    const matched = qObj.keywords.filter((kw) => lower.includes(kw));
    const kwScore = Math.min(100, Math.round((matched.length / Math.max(3, Math.min(5, qObj.keywords.length))) * 100));

    // 4. Conciseness & Low Fillers
    const fillers = (lower.match(/\b(um+|uh+|basically|actually|like|you know|sort of|kind of)\b/g) || []).length;
    const polishScore = Math.max(30, 100 - fillers * 14);

    const overall = Math.round(lengthScore * 0.25 + metricScore * 0.20 + kwScore * 0.35 + polishScore * 0.20);
    const tips = [];
    if (words < 55) tips.push("Expand slightly (target 70–160 words / ~60–90 seconds spoken).");
    if (!hasNums) tips.push("Add at least one quantified metric (%, ₹, time saved, team size) to sound executive.");
    if (matched.length < 3) tips.push(`Weave in stronger role/culture cues (e.g., ${qObj.keywords.slice(0, 4).join(", ")}).`);
    if (fillers > 1) tips.push(`Detected ${fillers} filler words—swap them for a calm 1-second pause.`);
    if (!tips.length) tips.push("Crisp, structured, quantified answer—great interview readiness!");

    return {
      text: clean,
      score: overall,
      words,
      matched,
      fillers,
      breakdown: { lengthScore, metricScore, kwScore, polishScore },
      tips
    };
  }

  function renderInterview(area) {
    document.getElementById("topbar-kicker").textContent = `${state.companyName} · ${state.role}`;
    document.getElementById("topbar-title").textContent = "Mock Interview Room";
    const co = getActiveCompany();
    const tr = state.ivTrack;
    const pool = tr === "role" ? (DATA.roleQuestions[state.track] || DATA.roleQuestions["General Management"]) : DATA.cultureQuestions;
    const idx = Math.min(state.ivIndex[tr] || 0, pool.length - 1);
    const qObj = pool[idx];
    const saved = (state.ivResults[tr] || {})[idx];
    const canVoice = !!(window.SpeechRecognition || window.webkitSpeechRecognition);

    const avg = (obj) => { const arr = Object.values(obj || {}); return arr.length ? Math.round(arr.reduce((a, b) => a + b.score, 0) / arr.length) : 0; };

    area.innerHTML = `
      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="pill-btn${tr === "role" ? " active" : ""}" data-ivt="role">💼 Role &amp; Company Mock (${avg(state.ivResults.role)}%)</button>
            <button class="pill-btn${tr === "culture" ? " active" : ""}" data-ivt="culture">🌱 Cultural-Fit Mock (${avg(state.ivResults.culture)}%)</button>
          </div>
          <span class="tag tag-gold">${tr === "culture" ? (qObj.pillar || "Values") : state.track} · Q${idx + 1}/${pool.length}</span>
        </div>

        ${tr === "culture" ? `<p class="muted" style="font-size:0.84rem;margin-bottom:12px;"><strong>${co.name} Culture Pillars:</strong> ${co.culture.join(" · ")}</p>` : ""}

        <div class="chat-question">
          <span>${tr === "role" ? "Hiring Panel · Technical / Role Question" : `HR & Values Panel · ${qObj.pillar}`}</span>
          <p>${fillTpl(qObj.q)}</p>
        </div>

        <label class="field">Your Spoken / Typed Response
          <textarea id="iv-answer" placeholder="Structure your answer using Headline → STAR / Framework → Quantified Impact...">${saved ? saved.text : ""}</textarea>
        </label>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center;">
          <button class="btn btn-primary" id="iv-eval">Evaluate My Answer</button>
          ${canVoice ? `<button class="btn btn-outline" id="iv-voice" type="button">🎙️ Voice Dictate</button>` : ""}
          <button class="btn btn-outline" id="iv-hint" type="button">Show Strong Answer Hint</button>
          <div style="margin-left:auto;display:flex;gap:8px;">
            <button class="btn-subtle" id="iv-prev" ${idx === 0 ? "disabled" : ""}>← Prev</button>
            <button class="btn-subtle" id="iv-next" ${idx === pool.length - 1 ? "disabled" : ""}>Next →</button>
          </div>
        </div>

        <div id="iv-hint-box" class="notice-box" style="display:none;margin-top:12px;"><strong>Strong Answer Blueprint:</strong> ${qObj.hint}</div>

        ${saved ? `
          <div class="feedback-card">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;">
              <strong style="font-family:var(--font-display);font-size:1.08rem;">Automated Interview Score: ${saved.score}/100</strong>
              <span class="tag ${saved.score >= 75 ? "tag-green" : "tag-gold"}">${saved.words} words · ${saved.fillers} fillers · ${saved.matched.length} keywords</span>
            </div>
            <div class="rubric-bars">
              <div class="meter"><span>Depth &amp; Structure <strong>${saved.breakdown.lengthScore}%</strong></span><div class="progress-track"><div class="progress-fill" style="width:${saved.breakdown.lengthScore}%"></div></div></div>
              <div class="meter"><span>Quantified Metrics <strong>${saved.breakdown.metricScore}%</strong></span><div class="progress-track"><div class="progress-fill" style="width:${saved.breakdown.metricScore}%"></div></div></div>
              <div class="meter"><span>Role / Culture Fit <strong>${saved.breakdown.kwScore}%</strong></span><div class="progress-track"><div class="progress-fill" style="width:${saved.breakdown.kwScore}%"></div></div></div>
              <div class="meter"><span>Concise / Low Fillers <strong>${saved.breakdown.polishScore}%</strong></span><div class="progress-track"><div class="progress-fill" style="width:${saved.breakdown.polishScore}%"></div></div></div>
            </div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:0.86rem;">${saved.tips.map((t) => `<li>${t}</li>`).join("")}</ul>
          </div>` : ""}
      </section>
    `;

    area.querySelectorAll("[data-ivt]").forEach((b) => b.addEventListener("click", () => { state.ivTrack = b.dataset.ivt; save(); renderInterview(area); }));
    document.getElementById("iv-hint").addEventListener("click", () => {
      const box = document.getElementById("iv-hint-box");
      box.style.display = box.style.display === "none" ? "block" : "none";
    });
    document.getElementById("iv-eval").addEventListener("click", () => {
      const txt = document.getElementById("iv-answer").value;
      if (txt.trim().length < 10) return toast("Write or dictate at least a short sentence first!");
      state.ivResults[tr][idx] = evaluateAnswer(txt, qObj);
      save(); renderInterview(area); updateSidebar(); toast(`Scored ${state.ivResults[tr][idx].score}/100!`);
    });
    document.getElementById("iv-prev").addEventListener("click", () => { state.ivIndex[tr] = Math.max(0, idx - 1); save(); renderInterview(area); });
    document.getElementById("iv-next").addEventListener("click", () => { state.ivIndex[tr] = Math.min(pool.length - 1, idx + 1); save(); renderInterview(area); });

    const voiceBtn = document.getElementById("iv-voice");
    if (voiceBtn) {
      voiceBtn.addEventListener("click", () => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return toast("Voice dictation unavailable in this browser");
        if (recording) { recognition.stop(); recording = false; voiceBtn.textContent = "🎙️ Voice Dictate"; return; }
        recognition = new SR(); recognition.lang = "en-IN"; recognition.continuous = true; recognition.interimResults = false;
        recognition.onresult = (e) => {
          const ta = document.getElementById("iv-answer");
          for (let i = e.resultIndex; i < e.results.length; i++) ta.value += (ta.value ? " " : "") + e.results[i][0].transcript;
        };
        recognition.onend = () => { recording = false; const vb = document.getElementById("iv-voice"); if (vb) vb.textContent = "🎙️ Voice Dictate"; };
        recording = true; voiceBtn.textContent = "⏹ Stop Recording"; recognition.start();
      });
    }
  }

  // Global wiring
  document.getElementById("theme-toggle").addEventListener("click", () => { state.theme = state.theme === "dark" ? "light" : "dark"; save(); applyTheme(); });
  document.getElementById("brand-home").addEventListener("click", (e) => { e.preventDefault(); navigate("dashboard"); closeSidebar(); });
  document.getElementById("sidebar-open").addEventListener("click", () => { document.getElementById("sidebar").classList.add("open"); document.getElementById("sidebar-backdrop").classList.add("open"); });
  document.getElementById("sidebar-close").addEventListener("click", closeSidebar);
  document.getElementById("sidebar-backdrop").addEventListener("click", closeSidebar);
  document.getElementById("reset-all-btn").addEventListener("click", () => {
    if (confirm("Reset all placement simulation scores, contacts, STAR stories & mock interviews?")) {
      state = JSON.parse(JSON.stringify(defaultState)); state.theme = document.documentElement.getAttribute("data-theme") || "light";
      save(); navigate("dashboard");
    }
  });

  applyTheme();
  navigate("dashboard");
})();
