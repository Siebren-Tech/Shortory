import { supabase } from "./lib/supabase.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const state = {
  user: null,
  view: "dashboard",
  videos: [],
  categories: [],
  template: null,
  profile: null,
  authMode: "login",
  search: "",
  filter: "all"
};

const viewNames = {
  dashboard: "Overzicht",
  projects: "Projecten",
  script: "Scriptstudio",
  settings: "Instellingen"
};

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function formatDate(value) {
  if (!value) return "Datum onbekend";
  return new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

function showToast(message, type = "success") {
  const region = $("#toast-region");
  const toast = document.createElement("div");
  toast.className = "toast " + type;
  toast.textContent = message;
  region.append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function setFormMessage(id, message, type = "") {
  const target = $("#" + id);
  if (!target) return;
  target.textContent = message;
  target.className = "form-status" + (type ? " " + type : "");
}

function friendlyError(error) {
  const message = String(error?.message || "");
  if (/invalid login credentials/i.test(message)) return "Dit e-mailadres en wachtwoord komen niet overeen.";
  if (/email not confirmed/i.test(message)) return "Bevestig eerst je e-mailadres via de link in je inbox.";
  if (/password should be at least/i.test(message)) return "Kies een wachtwoord van minimaal 8 tekens.";
  if (/rate limit/i.test(message)) return "Er zijn te veel pogingen gedaan. Probeer het later opnieuw.";
  if (/failed to fetch|network/i.test(message)) return "De verbinding is tijdelijk niet beschikbaar. Controleer je internetverbinding.";
  return message || "Er ging iets mis. Probeer het opnieuw.";
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("shortory-theme", theme); } catch {}
}

function initTheme() {
  let saved = "";
  try { saved = localStorage.getItem("shortory-theme") || ""; } catch {}
  setTheme(saved || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
}

function setAuthMode(mode) {
  state.authMode = mode;
  const signup = mode === "signup";
  $("#auth-eyebrow").textContent = signup ? "BEGIN MET EEN SCHONE LEI" : "JOUW STUDIO WACHT OP JE";
  $("#auth-title").textContent = signup ? "Maak ruimte voor ideeën." : "Welkom terug.";
  $("#auth-description").textContent = signup ? "Maak je account aan en bewaar je eerste project." : "Log in om verder te werken aan je projecten.";
  $("#auth-submit").innerHTML = signup ? "Account aanmaken <span aria-hidden='true'>↗</span>" : "Inloggen <span aria-hidden='true'>↗</span>";
  $("#auth-switch-label").textContent = signup ? "Heb je al een account?" : "Nog geen account?";
  $("#auth-switch").textContent = signup ? "Inloggen" : "Account maken";
  $("#auth-password").setAttribute("autocomplete", signup ? "new-password" : "current-password");
  $("#auth-message").textContent = "";
}

async function submitAuth(event) {
  event.preventDefault();
  const button = $("#auth-submit");
  const email = $("#auth-email").value.trim();
  const password = $("#auth-password").value;
  button.disabled = true;
  button.textContent = state.authMode === "signup" ? "Account aanmaken…" : "Inloggen…";
  $("#auth-message").textContent = "";
  try {
    if (state.authMode === "signup") {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) {
        $("#auth-message").textContent = "Je account is aangemaakt. Controleer je e-mail om je adres te bevestigen.";
      } else {
        $("#auth-message").textContent = "Je account is klaar. Je studio wordt geopend…";
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (error) {
    $("#auth-message").textContent = friendlyError(error);
  } finally {
    button.disabled = false;
    button.innerHTML = state.authMode === "signup" ? "Account aanmaken <span aria-hidden='true'>↗</span>" : "Inloggen <span aria-hidden='true'>↗</span>";
  }
}

async function handleSession(session) {
  state.user = session?.user || null;
  const authenticated = Boolean(state.user);
  $("#auth-screen").classList.toggle("hidden", authenticated);
  $("#app-shell").classList.toggle("hidden", !authenticated);
  if (!authenticated) return;
  const email = state.user.email || "Mijn account";
  $("#account-email").textContent = email;
  $("#account-avatar").textContent = (email[0] || "S").toUpperCase();
  await loadWorkspace();
  renderView();
}

async function loadWorkspace() {
  await Promise.all([loadCategories(), loadVideos(), loadTemplate(), loadProfile()]);
  $("#nav-project-count").textContent = String(state.videos.length);
}

async function loadCategories() {
  const { data, error } = await supabase.from("fact_categories")
    .select("slug,name,description").eq("enabled", true).order("name");
  if (error) {
    state.categories = [];
    showToast("Categorieën konden niet worden geladen: " + friendlyError(error), "error");
    return;
  }
  state.categories = data || [];
}

async function loadVideos() {
  const { data, error } = await supabase.from("videos")
    .select("id,title,format,status,created_at,script,target_duration_seconds")
    .eq("user_id", state.user.id)
    .order("created_at", { ascending: false }).limit(100);
  if (error) {
    state.videos = [];
    showToast("Projecten konden niet worden geladen: " + friendlyError(error), "error");
    return;
  }
  state.videos = data || [];
  $("#nav-project-count").textContent = String(state.videos.length);
}

async function loadProfile() {
  const { data, error } = await supabase.from("profiles").select("id,display_name").eq("id", state.user.id).maybeSingle();
  state.profile = error ? null : (data || null);
}

async function loadTemplate() {
  const { data, error } = await supabase.from("generation_templates")
    .select("id,name,category_slug,language_code,tone,audience,topic_context,duration_seconds,visual_style,videos_per_run,auto_select_topic,enabled,created_at")
    .eq("user_id", state.user.id)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    state.template = null;
    return;
  }
  state.template = data || null;
}

function statusLabel(status) {
  const labels = { draft: "Concept", idea: "Idee", script: "Script", ready: "Klaar voor controle", review: "Te controleren", queued: "In wachtrij", rendering: "Wordt gemaakt", published: "Gepubliceerd" };
  return labels[status] || status || "Concept";
}

function statusClass(status) {
  if (["review", "ready"].includes(status)) return "review";
  if (status === "draft" || status === "idea" || status === "script") return "draft";
  return "";
}

function projectSymbol(format) {
  return format === "long" ? "▤" : "▶";
}

function projectItem(video) {
  return '<article class="recent-item">' +
    '<div class="project-symbol">' + projectSymbol(video.format) + '</div>' +
    '<div class="project-main"><b>' + escapeHTML(video.title) + '</b><div class="project-meta"><span>' + (video.format === "long" ? "Lange video" : "Short") + '</span><span>·</span><span>' + formatDate(video.created_at) + '</span></div></div>' +
    '<span class="status-pill ' + statusClass(video.status) + '">' + escapeHTML(statusLabel(video.status)) + '</span>' +
    '<button class="icon-button" data-open-project="' + video.id + '" aria-label="Project openen">↗</button>' +
    '</article>';
}

function emptyState(title, description, buttonLabel, action) {
  return '<div class="empty-state"><div class="empty-symbol">✳</div><b>' + title + '</b><p>' + description + '</p>' +
    (buttonLabel ? '<button class="button button-secondary button-small" data-nav="' + action + '">' + buttonLabel + '</button>' : '') + '</div>';
}

function pageHeading(eyebrow, title, description, actionHTML = "") {
  return '<div class="page-heading"><div><p class="eyebrow">' + eyebrow + '</p><h1>' + title + '</h1><p>' + description + '</p></div>' +
    (actionHTML ? '<div class="heading-actions">' + actionHTML + '</div>' : '') + '</div>';
}

function renderDashboard() {
  const recent = state.videos.slice(0, 5);
  const recentHTML = recent.length ? recent.map(projectItem).join("") :
    emptyState("Je eerste idee begint hier", "Bewaar een onderwerp en geef het later vorm in de scriptstudio.", "Nieuw script maken", "script");
  const greeting = (state.profile?.display_name || state.user.user_metadata?.full_name || state.user.email?.split("@")[0] || "maker").split(/[ ._-]/)[0];
  return pageHeading("JOUW WERKRUIMTE", "Goedemorgen, " + escapeHTML(greeting) + ".", "Een helder overzicht van waar je aan werkt.") +
    '<div class="stats-grid">' +
      '<article class="stat-card"><span class="stat-label">Projecten in je bibliotheek</span><strong class="stat-value">' + state.videos.length + '</strong><span class="stat-foot">Opgeslagen concepten</span></article>' +
      '<article class="stat-card"><span class="stat-label">Scripts uitgewerkt</span><strong class="stat-value">' + state.videos.filter(v => Boolean(v.script)).length + '</strong><span class="stat-foot">Met een opgeslagen script</span></article>' +
      '<article class="stat-card"><span class="stat-label">Productiestatus</span><strong class="stat-value">Handmatig</strong><span class="stat-foot">Jij houdt de regie over elke stap</span></article>' +
    '</div>' +
    '<div class="dashboard-grid">' +
      '<section class="panel"><div class="panel-head"><div><h2>Nieuw idee vastleggen</h2><p class="panel-subtitle">Zet een onderwerp direct in je bibliotheek.</p></div><span class="eyebrow">SNEL STARTEN</span></div>' +
        '<form id="quick-idea-form" class="quick-form">' +
          '<label class="field"><span>Waar wil je video over gaan?</span><input name="topic" maxlength="1200" placeholder="Bijv. Waarom dromen we?" required></label>' +
          '<label class="field"><span>Formaat</span><select name="format"><option value="short">YouTube Short</option><option value="long">Lange video</option></select></label>' +
          '<button class="button button-primary" type="submit">Idee samenvatten met AI <span>↗</span></button>' +
        '</form><p class="inline-hint">AI maakt een korte titel en zet de rest van je onderwerp in de beschrijving.</p>' +
      '</section>' +
      '<section class="panel"><div class="panel-head"><div><h2>Jouw werkwijze</h2><p class="panel-subtitle">Van idee naar een helder verhaal.</p></div></div>' +
        '<div class="story-notes" style="gap:13px;margin:0">' +
          '<div><span class="note-icon">01</span><span><b>Idee</b><small>Leg je onderwerp vast.</small></span></div>' +
          '<div><span class="note-icon">02</span><span><b>Script</b><small>Werk je verhaal en scènes uit.</small></span></div>' +
          '<div><span class="note-icon">03</span><span><b>Controle</b><small>Controleer inhoud en bronnen zelf.</small></span></div>' +
        '</div>' +
      '</section>' +
    '</div>' +
    '<section class="panel section-gap"><div class="panel-head"><div><h2>Recent bewerkt</h2><p class="panel-subtitle">De laatste projecten in je bibliotheek.</p></div><button class="button button-secondary button-small" data-nav="projects">Alle projecten bekijken</button></div>' +
      '<div class="recent-list">' + recentHTML + '</div></section>' +
    '<div class="tip-card"><p class="eyebrow">GOED OM TE WETEN</p><p>Shortory bewaart je ideeën en scripts. AI-generatie, videorendering en automatisch publiceren zijn nog niet aangesloten. Je ziet daarom steeds duidelijk wat wel en niet is uitgevoerd.</p></div>';
}

function renderProjects() {
  const filtered = state.videos.filter(video => {
    const matchesText = !state.search || video.title.toLowerCase().includes(state.search.toLowerCase());
    const matchesFormat = state.filter === "all" || video.format === state.filter;
    return matchesText && matchesFormat;
  });
  const action = '<button class="button button-primary" data-nav="script">Nieuw script <span>↗</span></button>';
  return pageHeading("JE BIBLIOTHEEK", "Projecten.", "Alle ideeën en scripts die je hebt bewaard.", action) +
    '<section class="panel"><div class="toolbar"><div class="search-field"><span>⌕</span><input id="project-search" type="search" placeholder="Zoek een project…" value="' + escapeHTML(state.search) + '"></div>' +
      '<div class="projects-toolbar"><select class="filter-select" id="project-filter" aria-label="Filter op formaat"><option value="all"' + (state.filter === "all" ? " selected" : "") + '>Alle formaten</option><option value="short"' + (state.filter === "short" ? " selected" : "") + '>Shorts</option><option value="long"' + (state.filter === "long" ? " selected" : "") + '>Lange video’s</option></select></div></div>' +
      (filtered.length ? '<div class="project-grid">' + filtered.map(video => '<article class="project-card"><div class="project-card-top"><div class="project-symbol">' + projectSymbol(video.format) + '</div><span class="status-pill ' + statusClass(video.status) + '">' + escapeHTML(statusLabel(video.status)) + '</span></div><h3>' + escapeHTML(video.title) + '</h3><p>' + (video.format === "long" ? "Lange video" : "YouTube Short") + ' · ' + formatDate(video.created_at) + '</p><div class="project-card-bottom"><span class="muted" style="font-size:10px">' + (video.script ? "Script toegevoegd" : "Idee / concept") + '</span><button class="button button-secondary button-small" data-open-project="' + video.id + '">Openen ↗</button></div></article>').join("") + '</div>' :
        emptyState(state.videos.length ? "Geen projecten gevonden" : "Je bibliotheek is nog leeg", state.videos.length ? "Pas je zoekterm of filter aan." : "Bewaar een eerste idee of begin direct met een script.", state.videos.length ? "" : "Scriptstudio openen", state.videos.length ? "" : "script")) +
    '</section>';
}

function renderScriptStudio() {
  return pageHeading("VAN IDEE NAAR VERHAAL", "Scriptstudio.", "Vul alleen je onderwerp in. Shortory maakt een eerste scriptvoorstel.") +
    '<div class="script-layout">' +
      '<section class="panel"><div class="panel-head"><div><h2>Nieuw script</h2><p class="panel-subtitle">Vul alleen je onderwerp in.</p></div></div>' +
        '<form id="script-form" class="script-form">' +
          '<label class="field"><span>Onderwerp</span><textarea name="topic" maxlength="1200" placeholder="Bijv. Waarom octopussen zo bijzonder intelligent zijn" required></textarea></label>' +
          '<label class="field"><span>Formaat</span><select name="format"><option value="short">YouTube Short</option><option value="long">Lange video</option></select></label>' +
          '<div class="form-actions"><button class="button button-primary" type="submit">Genereer script met AI <span>↗</span></button></div>' +
          '<p class="form-status" id="script-status" role="status"></p>' +
        '</form>' +
      '</section>' +
      '<section class="panel script-output"><div class="script-output-head"><div><h2>Scriptvoorbeeld</h2><p class="panel-subtitle">Hook, scènes, afsluiting en bronzoektermen verschijnen hier.</p></div><button class="button button-secondary button-small" id="copy-script" type="button">Kopiëren</button></div>' +
        '<textarea id="script-preview" readonly placeholder="Je script verschijnt hier…"></textarea>' +
        '<p class="inline-hint">Bronnen zijn zoekvoorstellen, geen geverifieerde feitencontrole. Controleer oorspronkelijke bronnen voordat je publiceert.</p>' +
      '</section>' +
    '</div>';
}

function categoryOptions(selected) {
  return state.categories.map(category => '<option value="' + escapeHTML(category.slug) + '"' + (selected === category.slug ? " selected" : "") + '>' + escapeHTML(category.name) + '</option>').join("");
}

function renderSettings() {
  const template = state.template || {};
  const profile = state.profile || {};
  const category = template.category_slug || (state.categories[0]?.slug || "");
  return pageHeading("JOUW VOORKEUREN", "Instellingen.", "Bepaal hoe je toekomstige concepten wilt voorbereiden.") +
    '<div class="settings-grid">' +
      '<section class="panel"><div class="panel-head"><div><h2>Standaardinstellingen</h2><p class="panel-subtitle">Deze voorkeuren worden bij je account bewaard.</p></div></div>' +
        '<form id="settings-form" class="settings-form">' +
          '<label class="field"><span>Je voornaam</span><input name="display_name" maxlength="60" value="' + escapeHTML(profile.display_name || "") + '" placeholder="Hoe wil je genoemd worden?"></label>' +
          '<label class="field"><span>Waar gaan je video’s over?</span><textarea name="topic_context" maxlength="1000" placeholder="Beschrijf je vaste onderwerpen…">' + escapeHTML(template.topic_context || "") + '</textarea></label>' +
          '<label class="field"><span>Doelgroep</span><input name="audience" maxlength="300" value="' + escapeHTML(template.audience || "") + '" placeholder="Bijv. nieuwsgierige kijkers"></label>' +
          '<label class="field"><span>Toon</span><select name="tone"><option value="enthusiastic"' + ((template.tone || "enthusiastic") === "enthusiastic" ? " selected" : "") + '>Enthousiast</option><option value="calm"' + (template.tone === "calm" ? " selected" : "") + '>Rustig</option><option value="documentary"' + (template.tone === "documentary" ? " selected" : "") + '>Documentair</option><option value="humorous"' + (template.tone === "humorous" ? " selected" : "") + '>Humoristisch</option><option value="educational"' + (template.tone === "educational" ? " selected" : "") + '>Educatief</option></select></label>' +
          '<label class="field"><span>Taal</span><select name="language_code"><option value="nl"' + ((template.language_code || "nl") === "nl" ? " selected" : "") + '>Nederlands</option><option value="en"' + ((template.language_code || "nl") === "en" ? " selected" : "") + '>Engels</option><option value="de"' + ((template.language_code || "nl") === "de" ? " selected" : "") + '>Duits</option><option value="fr"' + ((template.language_code || "nl") === "fr" ? " selected" : "") + '>Frans</option></select></label>' +
          '<label class="field"><span>Naam van je template</span><input name="name" maxlength="100" value="' + escapeHTML(template.name || "Mijn Shortory-format") + '" required></label>' +
          '<label class="field"><span>Onderwerpcategorie</span><select name="category_slug" required>' + categoryOptions(category) + '</select></label>' +
          '<div class="form-row"><label class="field"><span>Gewenste lengte</span><select name="duration_seconds"><option value="30"' + (template.duration_seconds === 30 ? " selected" : "") + '>30 seconden</option><option value="45"' + (!template.duration_seconds || template.duration_seconds === 45 ? " selected" : "") + '>45 seconden</option><option value="60"' + (template.duration_seconds === 60 ? " selected" : "") + '>60 seconden</option><option value="90"' + (template.duration_seconds === 90 ? " selected" : "") + '>90 seconden</option></select></label>' +
          '<label class="field"><span>Concepten per sessie</span><select name="videos_per_run">' + [1,2,3,4,5].map(n => '<option value="' + n + '"' + ((template.videos_per_run || 3) === n ? " selected" : "") + '>' + n + '</option>').join("") + '</select></label></div>' +
          '<label class="field"><span>Beeldrichting</span><select name="visual_style"><option value="ai_images"' + (!template.visual_style || template.visual_style === "ai_images" ? " selected" : "") + '>AI-beelden (later beschikbaar)</option><option value="motion_graphics"' + (template.visual_style === "motion_graphics" ? " selected" : "") + '>Motion graphics (later beschikbaar)</option><option value="stock"' + (template.visual_style === "stock" ? " selected" : "") + '>Stockbeelden (later beschikbaar)</option></select></label>' +
          '<div class="form-actions"><button class="button button-primary" type="submit">Voorkeuren bewaren <span>↗</span></button><span class="form-status" id="settings-status" role="status"></span></div>' +
        '</form>' +
      '</section>' +
      '<aside class="settings-note"><p class="eyebrow">OVER JE STUDIO</p><h3>Een duidelijke basis.</h3><p>Je instellingen helpen je workflow straks sneller op gang. De gekozen beeldstijl en aantallen zijn nu alleen voorkeuren; er wordt nog geen generatieproces gestart.</p><ul><li>Je projecten zijn gekoppeld aan je account.</li><li>Je scripts blijven concepten totdat je ze zelf controleert.</li><li>Er zijn nog geen betaalde functies actief.</li></ul></aside>' +
    '</div>';
}

function renderView() {
  $("#breadcrumb-current").textContent = viewNames[state.view];
  $$(".nav-link[data-nav]").forEach(link => link.classList.toggle("active", link.dataset.nav === state.view));
  const root = $("#view-root");
  if (state.view === "dashboard") root.innerHTML = renderDashboard();
  if (state.view === "projects") root.innerHTML = renderProjects();
  if (state.view === "script") root.innerHTML = renderScriptStudio();
  if (state.view === "settings") root.innerHTML = renderSettings();
}

function navigate(view) {
  if (!viewNames[view]) return;
  state.view = view;
  $("#sidebar").classList.remove("open");
  $("#mobile-overlay").classList.remove("visible");
  renderView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function requestAI(payload) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session?.access_token) throw new Error("Je sessie is verlopen. Log opnieuw in.");
  const response = await fetch("/api/generate-script", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + sessionData.session.access_token },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "AI-generatie is niet gelukt.");
  return result;
}

function currentPreferences() {
  return {
    topic_context: state.template?.topic_context || "",
    audience: state.template?.audience || "",
    tone: state.template?.tone || "enthusiastic",
    language_code: state.template?.language_code || "nl",
    category: state.template?.category_slug || ""
  };
}

async function createIdea(form) {
  const formData = new FormData(form);
  const topic = String(formData.get("topic") || "").trim();
  const format = String(formData.get("format") || "short");
  if (!topic) return;
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  button.textContent = "AI maakt titel…";
  try {
    const generated = await requestAI({ mode: "idea", topic, format, preferences: currentPreferences() });
    const { data: idea, error: ideaError } = await supabase.from("topic_ideas")
      .insert({ user_id: state.user.id, topic, angle: generated.description || null, format, source: "manual", status: "selected" })
      .select("id").single();
    if (ideaError) throw ideaError;
    const { error: videoError } = await supabase.from("videos").insert({
      user_id: state.user.id,
      topic_idea_id: idea.id,
      title: generated.title,
      description: generated.description || null,
      format,
      language_code: currentPreferences().language_code,
      target_duration_seconds: format === "short" ? 45 : 600,
      status: "draft",
      approval_required: true
    });
    if (videoError) throw videoError;
    await loadVideos();
    renderView();
    showToast("Je idee is met AI samengevat en opgeslagen.");
  } catch (error) {
    showToast("Genereren of opslaan is niet gelukt: " + friendlyError(error), "error");
  } finally {
    button.disabled = false;
    button.textContent = "Idee samenvatten met AI ↗";
  }
}

function buildScript(values) {
  return [
    values.title.toUpperCase(), "",
    "OPENING", "[Beeld: een opvallende openingsscène]", values.hook, "",
    "ONDERDEEL 1", "[Beeld: ondersteunende scène]", values.fact1, "",
    "ONDERDEEL 2", "[Beeld: ondersteunende scène]", values.fact2, "",
    "ONDERDEEL 3", "[Beeld: ondersteunende scène]", values.fact3, "",
    "AFSLUITING", values.outro
  ].join("\n");
}

async function createScript(form) {
  const values = Object.fromEntries(new FormData(form).entries());
  const topic = String(values.topic || "").trim();
  const format = String(values.format || "short");
  if (!topic) return;
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  button.textContent = "AI schrijft je script…";
  setFormMessage("script-status", "Je onderwerp wordt uitgewerkt met je opgeslagen voorkeuren…");
  try {
    const generated = await requestAI({ mode: "script", topic, format, preferences: currentPreferences() });
    const scenes = Array.isArray(generated.scenes) ? generated.scenes : [];
    if (!generated.title || !generated.hook || scenes.length < 3 || !generated.outro) {
      throw new Error("De AI gaf geen volledig script terug. Probeer het nog een keer.");
    }
    const script = [
      generated.title.toUpperCase(), "",
      "HOOK", generated.hook, "",
      ...scenes.flatMap((scene, index) => ["SCÈNE " + (index + 1), scene.narration, "Beeld: " + (scene.visual_prompt || "Ondersteunend beeld"), ""]),
      "AFSLUITING", generated.outro, "",
      "BRONNEN OM TE CONTROLEREN", ...(generated.sources || []).map(source => "• " + source),
      "", "Let op: bronvoorstellen zijn niet onafhankelijk geverifieerd."
    ].join("\n");
    $("#script-preview").value = script;
    const { data: video, error } = await supabase.from("videos").insert({
      user_id: state.user.id,
      title: generated.title,
      description: generated.description || null,
      script,
      tags: Array.isArray(generated.tags) ? generated.tags : [],
      format,
      status: "draft",
      language_code: currentPreferences().language_code,
      target_duration_seconds: format === "short" ? 45 : 600,
      approval_required: true
    }).select("id").single();
    if (error) throw error;
    const sceneRows = scenes.map((scene, index) => ({
      video_id: video.id,
      user_id: state.user.id,
      scene_number: index + 1,
      narration: scene.narration,
      visual_prompt: scene.visual_prompt || null,
      caption: scene.narration,
      duration_seconds: Number(scene.duration_seconds) || (format === "short" ? 7 : 20)
    }));
    const { error: sceneError } = await supabase.from("video_scenes").insert(sceneRows);
    if (sceneError) throw sceneError;
    await loadVideos();
    setFormMessage("script-status", "AI-script en " + scenes.length + " scènes opgeslagen als concept. Controleer de feiten en bronverwijzingen.", "success");
    showToast("Je AI-script is opgeslagen.");
  } catch (error) {
    setFormMessage("script-status", friendlyError(error), "error");
  } finally {
    button.disabled = false;
    button.textContent = "Genereer script met AI ↗";
  }
}

async function saveSettings(form) {
  const values = Object.fromEntries(new FormData(form).entries());
  const payload = {
    user_id: state.user.id,
    name: String(values.name).trim(),
    category_slug: values.category_slug,
    language_code: String(values.language_code || "nl"),
    tone: String(values.tone || "enthusiastic"),
    audience: String(values.audience || "").trim(),
    topic_context: String(values.topic_context || "").trim(),
    duration_seconds: Number(values.duration_seconds),
    visual_style: values.visual_style,
    videos_per_run: Number(values.videos_per_run),
    auto_select_topic: true,
    enabled: true
  };
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  setFormMessage("settings-status", "Voorkeuren bewaren…");
  try {
    let result;
    if (state.template?.id) {
      result = await supabase.from("generation_templates").update(payload)
        .eq("id", state.template.id).eq("user_id", state.user.id);
    } else {
      result = await supabase.from("generation_templates").insert(payload);
    }
    if (result.error) throw result.error;
    const profileResult = await supabase.from("profiles").upsert({ id: state.user.id, display_name: String(values.display_name || "").trim() || null }, { onConflict: "id" });
    if (profileResult.error) throw profileResult.error;
    await loadProfile();
    await loadTemplate();
    setFormMessage("settings-status", "Je voorkeuren zijn opgeslagen.", "success");
    showToast("Instellingen bijgewerkt.");
  } catch (error) {
    setFormMessage("settings-status", "Opslaan is niet gelukt: " + friendlyError(error), "error");
  } finally {
    button.disabled = false;
  }
}

function openProject(id) {
  const video = state.videos.find(item => item.id === id);
  if (!video) return;
  $("#dialog-title").textContent = video.title;
  $("#dialog-content").innerHTML =
    '<div class="project-meta" style="margin-bottom:15px"><span>' + (video.format === "long" ? "Lange video" : "YouTube Short") + '</span><span>·</span><span>' + formatDate(video.created_at) + '</span><span>·</span><span class="status-pill ' + statusClass(video.status) + '">' + escapeHTML(statusLabel(video.status)) + '</span></div>' +
    '<p class="eyebrow">SCRIPT / NOTITIES</p>' +
    (video.script ? '<div class="dialog-script">' + escapeHTML(video.script) + '</div>' : '<p class="muted">Er is nog geen script aan dit project toegevoegd.</p>') +
    '<div class="form-actions" style="margin-top:20px"><button class="button button-secondary button-small" id="dialog-copy" type="button">Script kopiëren</button><button class="button button-primary button-small" id="dialog-to-script" type="button">Naar scriptstudio</button></div>';
  $("#project-dialog").showModal();
  $("#dialog-copy").addEventListener("click", async () => {
    if (!video.script) return showToast("Dit project heeft nog geen script.", "error");
    try { await navigator.clipboard.writeText(video.script); showToast("Script gekopieerd."); }
    catch { showToast("Kopiëren is niet beschikbaar in deze browser.", "error"); }
  });
  $("#dialog-to-script").addEventListener("click", () => {
    $("#project-dialog").close();
    navigate("script");
  });
}

async function copyScript() {
  const text = $("#script-preview")?.value || "";
  if (!text) return showToast("Er staat nog geen script klaar om te kopiëren.", "error");
  try {
    await navigator.clipboard.writeText(text);
    showToast("Script gekopieerd.");
  } catch {
    showToast("Kopiëren is niet beschikbaar in deze browser.", "error");
  }
}

function bindEvents() {
  $("#auth-form").addEventListener("submit", submitAuth);
  $("#auth-switch").addEventListener("click", () => setAuthMode(state.authMode === "login" ? "signup" : "login"));
  $("#logout-button").addEventListener("click", async () => {
    const { error } = await supabase.auth.signOut();
    if (error) showToast("Uitloggen is niet gelukt: " + friendlyError(error), "error");
  });
  $("#theme-toggle").addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
  $("#mobile-menu").addEventListener("click", () => {
    $("#sidebar").classList.add("open");
    $("#mobile-overlay").classList.add("visible");
  });
  $("#mobile-overlay").addEventListener("click", () => {
    $("#sidebar").classList.remove("open");
    $("#mobile-overlay").classList.remove("visible");
  });
  $("#dialog-close").addEventListener("click", () => $("#project-dialog").close());
  $("#view-root").addEventListener("click", event => {
    const nav = event.target.closest("[data-nav]");
    if (nav) navigate(nav.dataset.nav);
    const open = event.target.closest("[data-open-project]");
    if (open) openProject(open.dataset.openProject);
    if (event.target.closest("#copy-script")) copyScript();
  });
  $("#view-root").addEventListener("submit", event => {
    event.preventDefault();
    if (event.target.id === "quick-idea-form") createIdea(event.target);
    if (event.target.id === "script-form") createScript(event.target);
    if (event.target.id === "settings-form") saveSettings(event.target);
  });
  $("#view-root").addEventListener("input", event => {
    if (event.target.id === "project-search") {
      state.search = event.target.value;
      const cursor = event.target.selectionStart;
      renderView();
      const input = $("#project-search");
      input?.focus();
      input?.setSelectionRange(cursor, cursor);
    }
  });
  $("#view-root").addEventListener("change", event => {
    if (event.target.id === "project-filter") {
      state.filter = event.target.value;
      renderView();
    }
  });
}

async function init() {
  initTheme();
  $("#footer-year").textContent = String(new Date().getFullYear());
  bindEvents();
  setAuthMode("login");
  supabase.auth.onAuthStateChange((_event, session) => {
    // Defer work out of the auth callback to avoid blocking Supabase's internal lock.
    queueMicrotask(() => handleSession(session));
  });
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    $("#auth-message").textContent = friendlyError(error);
    return;
  }
  await handleSession(data.session);
}

init().catch(error => {
  console.error("Shortory initialisation failed", error);
  showToast("Shortory kon niet volledig starten. Vernieuw de pagina of probeer het later opnieuw.", "error");
});
