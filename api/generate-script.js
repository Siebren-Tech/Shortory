const ALLOWED_MODES = new Set(["idea", "script"]);

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function safeText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { error: "Deze actie ondersteunt alleen POST." });
  }

  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return send(res, 403, { error: "Ongeldige aanvraagbron." });
    } catch {
      return send(res, 403, { error: "Ongeldige aanvraagbron." });
    }
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!supabaseUrl || !supabaseAnonKey || !openaiKey) {
    return send(res, 503, { error: "AI is nog niet geconfigureerd. Voeg de drie Shortory-serveromgevingsvariabelen toe in Vercel." });
  }

  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || token.length > 5000) return send(res, 401, { error: "Log in om AI-generatie te gebruiken." });

  try {
    const userResponse = await fetch(supabaseUrl.replace(/\/$/, "") + "/auth/v1/user", {
      headers: { apikey: supabaseAnonKey, Authorization: "Bearer " + token }
    });
    if (!userResponse.ok) return send(res, 401, { error: "Je sessie is verlopen. Log opnieuw in." });
    const user = await userResponse.json();
    if (!user?.id) return send(res, 401, { error: "Je sessie kon niet worden gecontroleerd." });

    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const mode = safeText(body.mode, 20);
    const topic = safeText(body.topic, 1200);
    const format = body.format === "long" ? "long" : "short";
    const preferences = body.preferences && typeof body.preferences === "object" ? body.preferences : {};
    if (!ALLOWED_MODES.has(mode) || topic.length < 3) return send(res, 400, { error: "Vul een onderwerp van minimaal 3 tekens in." });

    const today = new Date().toISOString().slice(0, 10);
    const runsUrl = supabaseUrl.replace(/\/$/, "") + "/rest/v1/daily_generation_runs?select=id&user_id=eq." + encodeURIComponent(user.id) + "&run_date=eq." + today + "&limit=10";
    const runsResponse = await fetch(runsUrl, {
      headers: { apikey: supabaseAnonKey, Authorization: "Bearer " + token }
    });
    if (!runsResponse.ok) return send(res, 503, { error: "Je dagelijkse AI-gebruik kon niet worden gecontroleerd. Probeer het later opnieuw." });
    const dailyRuns = await runsResponse.json();
    if (Array.isArray(dailyRuns) && dailyRuns.length >= 10) {
      return send(res, 429, { error: "Je hebt de dagelijkse AI-limiet van 10 generaties bereikt. Probeer het morgen opnieuw." });
    }

    const context = {
      subjectArea: safeText(preferences.topic_context, 1000),
      audience: safeText(preferences.audience, 300),
      tone: safeText(preferences.tone, 40) || "enthusiastic",
      language: safeText(preferences.language_code, 8) || "nl",
      category: safeText(preferences.category, 100),
      format
    };

    const system = [
      "Je bent de Nederlandse scriptschrijver van Shortory.",
      "Maak originele, heldere scripts. Kopieer nooit bestaande merken, bekende fictieve personages of herkenbare franchises.",
      "Verzin geen bronnen, URL's, citaten, statistieken of exacte feiten. Geef bij bronnen alleen concrete zoektermen of namen van gezaghebbende publicatie-instellingen die de gebruiker zelf moet controleren.",
      "Maak onderscheid tussen algemeen bekende informatie en claims die nader onderzoek vereisen. Zet onzekere claims niet als feit neer.",
      "Gebruik de opgegeven taal, doelgroep en toon. Antwoord uitsluitend met geldige JSON, zonder markdown."
    ].join(" ");

    const schema = mode === "idea"
      ? {
          title: "Korte, aantrekkelijke titel van maximaal 70 tekens",
          description: "Beknopte beschrijving van het volledige oorspronkelijke onderwerp",
          tags: ["3 tot 6 relevante tags"]
        }
      : {
          title: "Videotitel van maximaal 90 tekens",
          description: "Korte videobeschrijving, 2 tot 4 zinnen",
          hook: "Sterke originele openingshook",
          scenes: [
            { narration: "Gesproken tekst voor scène", visual_prompt: "Originele beschrijving van passend beeld zonder bestaande IP", duration_seconds: 7 }
          ],
          outro: "Natuurlijke afsluiting met passende kijkersvraag",
          sources: ["Zoekterm of naam van een betrouwbare bron om zelf te controleren"],
          tags: ["3 tot 6 relevante tags"]
        };

    const userPrompt = mode === "idea"
      ? "Maak een korte videotitel en beschrijving op basis van dit onderwerp. De volledige inhoud hoort in de beschrijving, niet in de titel. Onderwerp: " + topic + ". Voorkeuren: " + JSON.stringify(context) + ". JSON-structuur: " + JSON.stringify(schema)
      : "Schrijf een volledig script op basis van uitsluitend dit onderwerp: " + topic + ". Voorkeuren: " + JSON.stringify(context) + ". Maak voor een Short 4 tot 6 scènes; voor een lange video 7 tot 10 scènes. Elke scène moet een eigen gesproken tekst en een originele visuele aanwijzing hebben. Hook, logische opbouw en duidelijke afsluiting zijn verplicht. Voeg 3 tot 5 bronzoektermen toe die de gebruiker kan controleren; doe niet alsof je ze al hebt geraadpleegd. JSON-structuur: " + JSON.stringify(schema);

    const aiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + openaiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        temperature: 0.7,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, { role: "user", content: userPrompt }]
      })
    });

    const aiData = await aiResponse.json().catch(() => ({}));
    if (!aiResponse.ok) {
      const providerMessage = aiData?.error?.message || "De AI-provider heeft de aanvraag geweigerd.";
      console.error("OpenAI generation error", aiResponse.status, providerMessage);
      return send(res, 502, { error: "AI-generatie is niet gelukt. Controleer je API-billing en probeer het opnieuw." });
    }

    const content = aiData?.choices?.[0]?.message?.content;
    if (!content) return send(res, 502, { error: "De AI gaf geen bruikbaar antwoord terug." });
    let result;
    try { result = JSON.parse(content); }
    catch { return send(res, 502, { error: "De AI-uitvoer kon niet worden verwerkt. Probeer het opnieuw." }); }

    if (mode === "idea") {
      result.title = safeText(result.title, 90);
      result.description = safeText(result.description, 2500);
      result.tags = Array.isArray(result.tags) ? result.tags.slice(0, 8).map(tag => safeText(tag, 40)).filter(Boolean) : [];
      if (!result.title || !result.description) return send(res, 502, { error: "De AI leverde geen volledige titel en beschrijving." });
    } else {
      result.title = safeText(result.title, 120);
      result.description = safeText(result.description, 3000);
      result.hook = safeText(result.hook, 800);
      result.outro = safeText(result.outro, 1000);
      result.scenes = Array.isArray(result.scenes) ? result.scenes.slice(0, 10).map(scene => ({
        narration: safeText(scene?.narration, 2200),
        visual_prompt: safeText(scene?.visual_prompt, 1000),
        duration_seconds: Math.min(60, Math.max(3, Number(scene?.duration_seconds) || 7))
      })).filter(scene => scene.narration) : [];
      result.sources = Array.isArray(result.sources) ? result.sources.slice(0, 8).map(source => safeText(source, 200)).filter(Boolean) : [];
      result.tags = Array.isArray(result.tags) ? result.tags.slice(0, 8).map(tag => safeText(tag, 40)).filter(Boolean) : [];
      if (!result.title || !result.hook || result.scenes.length < 3 || !result.outro) {
        return send(res, 502, { error: "De AI leverde geen volledig script. Probeer het opnieuw." });
      }
    }

    const logResponse = await fetch(supabaseUrl.replace(/\/$/, "") + "/rest/v1/daily_generation_runs", {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        user_id: user.id,
        status: "completed",
        requested_count: 1,
        completed_count: 1,
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString()
      })
    });
    if (!logResponse.ok) {
      console.error("Could not record daily AI generation usage", logResponse.status);
      return send(res, 503, { error: "De AI-uitvoer is gemaakt, maar het gebruik kon niet veilig worden geregistreerd. Probeer het later opnieuw." });
    }

    return send(res, 200, result);
  } catch (error) {
    console.error("Shortory AI endpoint error", error);
    return send(res, 500, { error: "Er ging iets mis bij het maken van je AI-resultaat." });
  }
};
