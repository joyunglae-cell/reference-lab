/* AI 분석 연결부
   - builtin : claude.ai 아티팩트 안에서 열었을 때 쓰는 내장 Claude (API 키 불필요, 링크 직접 열람 불가)
   - claude  : Claude API (내 API 키). 웹 검색·웹 페이지 열람 도구 사용
   - gemini  : Gemini API (내 API 키). URL 컨텍스트·구글 검색·유튜브 영상 이해 사용
   API 키는 이 브라우저의 localStorage에만 저장되고 각 AI 회사 서버로만 전송됩니다. */
window.LabAI = (function () {
  "use strict";

  var SDK_URL = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@0.128.0/+esm";
  // 동적 필터링 웹 도구(_20260209)를 지원하는 모델. 그 외 모델은 기본 버전 도구를 씁니다.
  var NEW_WEB_TOOLS = /^claude-(fable-5|opus-5|sonnet-5|opus-4-[678]|sonnet-4-6)/;
  var FALLBACK_MODELS = /^claude-(opus-5|fable-5)/;

  var builtinPromise = null;
  function builtin() {
    if (!builtinPromise) {
      builtinPromise = (window.claude && typeof window.claude.use === "function")
        ? Promise.resolve(window.claude.use("sample")).catch(function () { return null; })
        : Promise.resolve(null);
    }
    return builtinPromise;
  }

  function fileToBase64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { reject(new Error("이미지를 읽지 못했습니다.")); };
      r.readAsDataURL(file);
    });
  }

  function isYouTube(url) {
    return /^https?:\/\/(www\.|m\.)?(youtube\.com\/(watch|shorts\/)|youtu\.be\/)/i.test(url || "");
  }

  /* ───── Claude API (공식 SDK, 브라우저 직접 호출) ───── */
  var sdkPromise = null;
  async function runClaude(o) {
    var s = o.settings;
    if (!s.claudeKey) throw new Error("설정에서 Claude API 키를 입력하세요.");
    if (!sdkPromise) sdkPromise = import(SDK_URL);
    var Anthropic;
    try { Anthropic = (await sdkPromise).default; }
    catch (e) { sdkPromise = null; throw new Error("Claude SDK를 불러오지 못했습니다. 인터넷 연결을 확인하세요. (claude.ai 미리보기 안에서는 외부 API 호출이 막혀 있습니다)"); }

    var client = new Anthropic({ apiKey: s.claudeKey, dangerouslyAllowBrowser: true });
    var model = s.claudeModel || "claude-opus-5";
    var content = [];
    for (var i = 0; i < o.images.length; i++) {
      var f = o.images[i];
      content.push({ type: "image", source: { type: "base64", media_type: f.type || "image/png", data: await fileToBase64(f) } });
    }
    var msgs;
    if (o.messages && o.messages.length) {
      // 대화형(비서): 마지막 사용자 턴에만 이미지를 붙입니다
      msgs = o.messages.map(function (m, i) {
        return { role: m.role, content: i === o.messages.length - 1 ? content.concat([{ type: "text", text: m.content }]) : m.content };
      });
    } else {
      content.push({ type: "text", text: o.prompt });
      msgs = [{ role: "user", content: content }];
    }
    var params = { model: model, max_tokens: 16000, messages: msgs };
    if (s.web !== false) {
      var fresh = NEW_WEB_TOOLS.test(model);
      params.tools = [
        { type: fresh ? "web_search_20260209" : "web_search_20250305", name: "web_search", max_uses: 5 },
        { type: fresh ? "web_fetch_20260209" : "web_fetch_20250910", name: "web_fetch", max_uses: 5 }
      ];
    }
    var useBeta = FALLBACK_MODELS.test(model);
    if (useBeta) {
      // 안전 분류기가 요청을 거절하면 서버가 권장 모델로 자동 재시도
      params.betas = ["server-side-fallback-2026-07-01"];
      params.fallbacks = "default";
    }
    var api = useBeta ? client.beta.messages : client.messages;

    var shown = "";
    for (var round = 0; round < 5; round++) {
      var stream = api.stream(params);
      if (o.signal) o.signal.addEventListener("abort", function () { try { stream.abort(); } catch (e) {} }, { once: true });
      stream.on("text", function (delta) { shown += delta; o.onText(shown); });
      var msg;
      try { msg = await stream.finalMessage(); }
      catch (e) {
        if (o.signal && o.signal.aborted) throw { code: "cancelled" };
        var status = e && e.status;
        if (status === 401) throw new Error("Claude API 키가 올바르지 않습니다.");
        if (status === 429) throw new Error("Claude API 사용 한도에 걸렸습니다. 잠시 후 다시 시도하세요.");
        if (status === 404) throw new Error("모델 이름을 찾을 수 없습니다: " + model);
        throw new Error("Claude API 오류: " + (e && e.message ? e.message : e));
      }
      if (msg.stop_reason === "refusal") throw new Error("Claude가 이 요청을 거절했습니다. 입력 내용을 바꿔 다시 시도하세요.");
      if (msg.stop_reason !== "pause_turn") break;
      // 웹 도구가 긴 작업 중 멈춘 경우: 지금까지의 응답을 붙여 이어서 요청
      params.messages = params.messages.concat([{ role: "assistant", content: msg.content }]);
      shown += "\n\n";
    }
    return shown;
  }

  /* ───── Gemini 최신 모델 자동 찾기 ─────
     내 API 키로 쓸 수 있는 모델 목록(ListModels)을 받아 가장 새 버전을 고릅니다.
     모델 이름이 바뀌거나 예전 모델이 종료돼도(404) 자동으로 최신 모델로 바꿔 다시 시도합니다. */
  var GEM_TEXT = "gemini-3.5-flash", GEM_IMG = "gemini-3.1-flash-image";
  function verOf(id) { var m = String(id).match(/gemini-(\d+)(?:\.(\d+))?/); return m ? +m[1] + (m[2] ? +m[2] / Math.pow(10, m[2].length) : 0) : 0; }
  async function listModels(key) {
    var out = [], token = "";
    for (var i = 0; i < 5; i++) {
      var res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200" + (token ? "&pageToken=" + encodeURIComponent(token) : ""), { headers: { "x-goog-api-key": key } });
      var j = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error((j.error && j.error.message) || ("HTTP " + res.status));
      (j.models || []).forEach(function (m) {
        if ((m.supportedGenerationMethods || []).indexOf("generateContent") < 0) return;
        out.push({ id: String(m.name || "").replace(/^models\//, ""), label: m.displayName || "" });
      });
      token = j.nextPageToken; if (!token) break;
    }
    return out;
  }
  function pickBest(list, kind) {
    var ids = list.map(function (m) { return m.id; }).filter(function (id) {
      if (!/^gemini-/.test(id)) return false;
      var img = /image/.test(id);
      if (kind === "image") return img;
      return !img && /flash/.test(id) && !/(lite|tts|live|audio|transcribe|embedding|thinking|robotics|computer)/.test(id);
    });
    var rank = function (id) {
      return verOf(id) * 100 - (/preview|exp/.test(id) ? 5 : 0) - (/lite/.test(id) ? 3 : 0) - (/-\d{2}-\d{2}|-\d{3,}$/.test(id) ? 1 : 0) + (kind === "image" && /flash/.test(id) ? 1 : 0);
    };
    ids.sort(function (a, b) { return rank(b) - rank(a); });
    return ids[0] || "";
  }
  async function latestModels(key) {
    var list = await listModels(key);
    return { list: list, text: pickBest(list, "text"), image: pickBest(list, "image") };
  }
  /* 모델을 못 찾으면(404) 최신 모델로 바꿔 저장 */
  async function healModel(s, kind) {
    var best = await latestModels(s.geminiKey).catch(function () { return null; });
    var id = best && best[kind === "image" ? "image" : "text"];
    if (!id) return "";
    if (kind === "image") s.imgModel = id; else s.geminiModel = id;
    try {
      var st = window.LabStore && window.LabStore.get("settings", null);
      if (st) { st = Object.assign({}, st); if (kind === "image") st.imgModel = id; else st.geminiModel = id; window.LabStore.set("settings", st); }
    } catch (e) {}
    return id;
  }

  /* ───── Gemini 사용 한도 초과(429) 처리 ─────
     무료 등급은 분당·일일 호출 수와 웹 검색 연동 횟수에 한도가 있고, 이미지 모델은 무료 한도가 0인 경우가 많습니다. */
  function quota(r) {
    var e = (r && r.json && r.json.error) || {}, msg = String(e.message || ""), det = e.details || [];
    var is = r && (r.status === 429 || e.status === "RESOURCE_EXHAUSTED" || /quota|rate.?limit|exhausted/i.test(msg));
    if (!is) return null;
    var delay = 0, ids = [];
    det.forEach(function (d) {
      if (d.retryDelay) delay = parseFloat(d.retryDelay) || 0;
      (d.violations || []).forEach(function (v) { ids.push(String(v.quotaId || v.quotaMetric || "")); });
    });
    var all = msg + " " + ids.join(" ");
    return { delay: delay, day: /PerDay|per day|daily/i.test(all), zero: /limit:\s*0\b/i.test(all), free: /free.?tier/i.test(all), msg: msg };
  }
  function wait(ms, signal) { return new Promise(function (res) { var t = setTimeout(res, ms); if (signal) signal.addEventListener("abort", function () { clearTimeout(t); res(); }); }); }
  function quotaText(kind, model, q, tried) {
    var lines = [];
    if (kind === "image") {
      lines.push("Gemini 이미지 생성 한도를 넘었습니다 (모델 " + model + ").");
      lines.push(q.zero || q.free ? "이미지 모델(나노바나나)은 무료 등급에서 쓸 수 있는 양이 0이거나 매우 적습니다. → AI Studio(aistudio.google.com)에서 이 API 키의 프로젝트에 결제(Billing)를 연결해 유료 등급으로 올리면 바로 됩니다. 비용은 이미지 1장에 수십 원 수준입니다(모델마다 다름)."
        : q.day ? "오늘 쓸 수 있는 양을 다 썼습니다. 내일 다시 하거나, AI Studio에서 결제를 연결해 한도를 늘리세요."
        : "짧은 시간에 너무 많이 요청했습니다. 1분 뒤 다시 누르세요.");
      lines.push("지금 바로 필요하면: ① '이미지 생성 지시문 보기 → 지시문 복사' → Gemini 앱(gemini.google.com)에 붙여넣어 이미지를 만들고 저장 → ② '내 사진으로 만들기'로 올리면 제목·소제목을 합성해 PNG로 저장할 수 있습니다. (내 실제 사진도 됩니다)");
    } else {
      lines.push("Gemini 분석 한도를 넘었습니다 (모델 " + model + (tried && tried.length ? ", 자동으로 " + tried.join(" → ") + "까지 시도" : "") + ").");
      lines.push(q.day ? "오늘 무료로 쓸 수 있는 양을 다 썼습니다. 내일 다시 하거나, AI Studio(aistudio.google.com)에서 결제를 연결해 유료 등급으로 올리세요."
        : q.zero ? "이 모델은 무료 등급에서 쓸 수 없습니다. 설정에서 Gemini 모델을 Flash(또는 Flash-Lite)로 바꾸거나 결제를 연결하세요."
        : "짧은 시간에 너무 많이 요청했습니다. 1분 뒤 다시 시도하세요.");
      lines.push("대안: 설정에서 'AI가 웹 검색 사용'을 끄면 한도를 덜 씁니다 · Claude API 키를 함께 넣어 두면 Gemini 한도 초과 때 자동으로 Claude로 분석합니다.");
    }
    lines.push("참고: Gemini 앱 구독(Google AI Pro·Ultra)은 gemini.google.com 앱용이고, API 키 한도에는 포함되지 않습니다. API는 AI Studio에서 결제를 따로 연결해야 늘어납니다.");
    lines.push("사용량 확인: https://ai.dev/rate-limit");
    var err = new Error(lines.join("\n"));
    err.code = "quota";
    return err;
  }
  var LIGHT = ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash"];

  /* ───── Gemini API (REST) ───── */
  async function runGemini(o) {
    var s = o.settings;
    if (!s.geminiKey) throw new Error("설정에서 Gemini API 키를 입력하세요.");
    var model = s.geminiModel || GEM_TEXT;
    var parts = [];
    (o.urls || []).forEach(function (u) { if (isYouTube(u)) parts.push({ file_data: { file_uri: u } }); });
    for (var i = 0; i < o.images.length; i++) {
      parts.push({ inline_data: { mime_type: o.images[i].type || "image/png", data: await fileToBase64(o.images[i]) } });
    }
    var contents;
    if (o.messages && o.messages.length) {
      contents = o.messages.map(function (m, i) {
        var p = i === o.messages.length - 1 ? parts.concat([{ text: m.content }]) : [{ text: m.content }];
        return { role: m.role === "assistant" ? "model" : "user", parts: p };
      });
    } else {
      parts.push({ text: o.prompt });
      contents = [{ role: "user", parts: parts }];
    }
    var body = { contents: contents };
    if (s.web !== false) body.tools = [{ url_context: {} }, { google_search: {} }];

    async function call(b) {
      var res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": s.geminiKey },
        body: JSON.stringify(b),
        signal: o.signal
      });
      var json = await res.json().catch(function () { return {}; });
      return { ok: res.ok, status: res.status, json: json };
    }
    var r;
    try {
      r = await call(body);
      // 모델이 종료·이름 변경됐으면 최신 모델로 바꿔 한 번 더
      if (!r.ok && r.status === 404) { var nm = await healModel(s, "text"); if (nm && nm !== model) { model = nm; r = await call(body); } }
      // 도구 조합을 지원하지 않는 모델이면 도구 없이 한 번 더
      if (!r.ok && r.status === 400 && body.tools) { delete body.tools; r = await call(body); }
      // 한도 초과(429): ① 웹 검색 연동 빼고 ② 잠깐 기다렸다가 ③ 가벼운 모델로
      var q = quota(r), tried = [], first = model;
      if (q && body.tools) { delete body.tools; r = await call(body); q = quota(r); }
      if (q && !q.day && q.delay > 0 && q.delay <= 20) { await wait(q.delay * 1000 + 500, o.signal); r = await call(body); q = quota(r); }
      for (var li = 0; q && li < LIGHT.length; li++) {
        if (LIGHT[li] === model) continue;
        model = LIGHT[li]; tried.push(model);
        r = await call(body);
        if (!r.ok && r.status === 404) { q = { delay: 0, day: false }; continue; }
        q = quota(r);
        if (r.ok) o.note = "Gemini " + first + " 한도 초과로 " + model + "(으)로 분석했습니다.";
      }
      if (q) throw quotaText("text", first, q, tried);
    } catch (e) {
      if (o.signal && o.signal.aborted) throw { code: "cancelled" };
      if (e && e.code === "quota") throw e;
      throw new Error("Gemini API에 연결하지 못했습니다. (claude.ai 미리보기 안에서는 외부 API 호출이 막혀 있습니다)");
    }
    if (!r.ok) {
      var m = (r.json.error && r.json.error.message) || ("HTTP " + r.status);
      if (r.status === 400 && /API key/i.test(m)) m = "Gemini API 키가 올바르지 않습니다.";
      throw new Error("Gemini API 오류: " + m);
    }
    var cand = (r.json.candidates || [])[0];
    var text = cand && cand.content && cand.content.parts
      ? cand.content.parts.map(function (p) { return p.text || ""; }).join("") : "";
    if (!text) throw new Error("Gemini가 빈 응답을 보냈습니다" + (cand && cand.finishReason ? " (" + cand.finishReason + ")" : "") + ".");
    if (o.note) text = "> ℹ️ " + o.note + "\n\n" + text;
    var src = cand.groundingMetadata && cand.groundingMetadata.groundingChunks;
    if (src && src.length) {
      text += "\n\n### 참고한 출처\n" + src.filter(function (c) { return c.web; }).slice(0, 8)
        .map(function (c) { return "- [" + (c.web.title || c.web.uri) + "](" + c.web.uri + ")"; }).join("\n");
    }
    o.onText(text);
    return text;
  }

  /* ───── 내장 Claude (claude.ai 아티팩트 안) ───── */
  async function runBuiltin(o) {
    var sample = await builtin();
    if (!sample) throw new Error("내장 Claude는 claude.ai에서 이 페이지를 열었을 때만 쓸 수 있습니다. 설정에서 Claude API 또는 Gemini를 선택하세요.");
    var opts = { onText: function (u) { o.onText(u.text); }, signal: o.signal, modelTier: "complex" };
    if (o.images.length) {
      var lim = await sample.limits().catch(function () { return null; });
      if (lim && lim.images) opts.images = o.images.slice(0, lim.images.maxCount);
    }
    try {
      if (o.messages && o.messages.length) opts.cache = false;
      var r = await sample(o.messages && o.messages.length ? o.messages.map(function (m) { return { role: m.role, content: m.content }; }) : o.prompt, opts);
      return r.text + (r.truncated ? "\n\n(답변이 길어 중간에 끊겼습니다. 입력을 줄여 다시 시도하세요.)" : "");
    } catch (e) {
      if (e && e.code === "cancelled") throw e;
      var copy = {
        not_granted: "이 페이지의 Claude 사용이 허용되지 않았습니다.",
        sampling_disabled: "이 계정에서는 내장 Claude를 쓸 수 없습니다.",
        rate_limited: "사용량 한도에 걸렸습니다. 잠시 후 다시 시도하세요.",
        session_expired: "claude.ai에 다시 로그인하세요.",
        prompt_too_large: "입력이 너무 깁니다. 붙여넣은 텍스트를 줄이세요.",
        image_rejected: "이미지를 받지 못했습니다. JPG·PNG로 다시 올려 주세요.",
        refused: "Claude가 이 요청을 거절했습니다. 입력 내용을 바꿔 다시 시도하세요."
      };
      var be = new Error(copy[e && e.code] || "내장 Claude 호출이 실패했습니다. 다시 시도하세요.");
      be.code = e && e.code === "rate_limited" ? "quota" : (e && e.code) || "builtin";
      throw be;
    }
  }

  /* 월 사용량 집계와 한도 (설정의 aiLimit, 0 = 제한 없음) */
  function month() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1); }
  function usage() {
    var st = window.LabStore, u = st ? st.get("aiUsage", null) : null;
    return u && u.month === month() ? u : { month: month(), calls: 0 };
  }
  async function run(o) {
    o.images = o.images || [];
    var lim = +(o.settings && o.settings.aiLimit) || 0, u = usage();
    if (o.provider !== "local" && lim > 0 && u.calls >= lim) throw new Error("이번 달 AI 호출 한도(" + lim + "회)에 도달했습니다. 설정에서 한도를 늘릴 수 있습니다.");
    // 자동: 추가 결제 없이 쓸 수 있는 순서대로 시도 (claude.ai 내장 Claude → Gemini 무료 등급 → Claude API)
    if (o.provider === "auto") {
      var s0 = o.settings || {}, order = [], errs = [];
      if (await builtin()) order.push("builtin");
      if (s0.geminiKey) order.push("gemini");
      if (s0.claudeKey) order.push("claude");
      if (!order.length) throw new Error("쓸 수 있는 AI가 없습니다. claude.ai 앱에서 이 페이지를 열거나(내장 Claude, 키 불필요) 설정에서 Gemini 키(무료)를 넣으세요. 그동안은 규칙 기반 기본 분석 결과를 쓰면 됩니다.");
      for (var oi = 0; oi < order.length; oi++) {
        try {
          var first = oi === 0, name = order[oi], on0 = o.onText;
          var sub = Object.assign({}, o, { provider: name, onText: function (t) { on0((first ? "" : "> ℹ️ 앞 엔진 한도로 " + ({ builtin: "Claude(내장)", gemini: "Gemini", claude: "Claude API" })[name] + "로 분석했습니다.\n\n") + t); } });
          var out = await run(sub);
          return out;
        } catch (e) {
          if (e && e.code === "cancelled") throw e;
          errs.push(e && e.message ? e.message.split("\n")[0] : String(e));
        }
      }
      throw new Error("모든 AI 엔진이 지금 한도에 걸렸습니다.\n" + errs.map(function (m, i) { return "· " + order[i] + ": " + m; }).join("\n") + "\n잠시 뒤 다시 시도하세요. 규칙 기반 기본 분석은 계속 쓸 수 있습니다.");
    }
    var p;
    if (o.provider === "claude") p = runClaude(o);
    else if (o.provider === "gemini") p = runGemini(o);
    else if (o.provider === "builtin") p = runBuiltin(o);
    else throw new Error("AI가 꺼져 있습니다.");
    var res;
    try { res = await p; }
    catch (e) {
      // Gemini 한도 초과 + Claude 키가 있으면 Claude로 자동 전환
      if (e && e.code === "quota" && o.provider === "gemini" && o.settings && o.settings.claudeKey) {
        var on = o.onText, said = false;
        o.onText = function (t) { on((said ? "" : "> ℹ️ Gemini 한도 초과로 Claude로 분석했습니다.\n\n") + t); };
        res = await runClaude(o); said = true;
      } else throw e;
    }
    if (window.LabStore) { var nu = usage(); nu.calls += 1; window.LabStore.set("aiUsage", nu); }
    return res;
  }

  /* ───── 이미지 생성: Gemini 이미지 모델(나노바나나) ─────
     결과는 data: URL 배열. 엔진 선택과 관계없이 Gemini 키로 호출합니다. */
  async function image(o) {
    var s = o.settings || {};
    if (!s.geminiKey) throw new Error("설정에서 Gemini API 키를 입력하세요. (이미지 생성은 Gemini 키로 동작합니다)");
    var lim = +s.aiLimit || 0, u = usage();
    if (lim > 0 && u.calls >= lim) throw new Error("이번 달 AI 호출 한도(" + lim + "회)에 도달했습니다. 설정에서 한도를 늘릴 수 있습니다.");
    var model = s.imgModel || GEM_IMG, parts = [];
    var refs = o.refs || [];
    for (var i = 0; i < refs.length && i < 3; i++) parts.push({ inline_data: { mime_type: refs[i].type || "image/png", data: await fileToBase64(refs[i]) } });
    parts.push({ text: o.prompt });
    var body = { contents: [{ role: "user", parts: parts }], generationConfig: { responseModalities: ["IMAGE", "TEXT"] } };
    if (o.aspect) body.generationConfig.imageConfig = { aspectRatio: o.aspect };
    async function call(b) {
      var res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": s.geminiKey }, body: JSON.stringify(b), signal: o.signal
      });
      return { ok: res.ok, status: res.status, json: await res.json().catch(function () { return {}; }) };
    }
    var r;
    try {
      r = await call(body);
      if (!r.ok && r.status === 404) { var nm = await healModel(s, "image"); if (nm && nm !== model) { model = nm; r = await call(body); } }
      // 비율 지정을 모르는 모델이면 비율 없이 한 번 더
      if (!r.ok && r.status === 400 && body.generationConfig.imageConfig) { delete body.generationConfig.imageConfig; r = await call(body); }
      var q = quota(r), first = model;
      if (q && !q.day && !q.zero && q.delay > 0 && q.delay <= 20) { await wait(q.delay * 1000 + 500, o.signal); r = await call(body); q = quota(r); }
      if (q) {
        // 다른 이미지 모델로 한 번 (모델마다 한도가 따로인 경우)
        var alt = ["gemini-2.5-flash-image", "gemini-3.1-flash-image", "gemini-3.1-flash-lite-image"].filter(function (x) { return x !== model; })[0];
        model = alt; var r2 = await call(body);
        if (r2.ok) r = r2; else { model = first; if (!(r2.status === 404)) q = quota(r2) || q; }
        q = r.ok ? null : q;
      }
      if (q) throw quotaText("image", first, q);
    } catch (e) {
      if (o.signal && o.signal.aborted) throw { code: "cancelled" };
      if (e && e.code === "quota") throw e;
      throw new Error("Gemini API에 연결하지 못했습니다. (claude.ai 미리보기 안에서는 외부 API 호출이 막혀 있습니다. PC 파일 버전이나 Netlify 등 내 사이트에서 쓰세요)");
    }
    if (!r.ok) {
      var m = (r.json.error && r.json.error.message) || ("HTTP " + r.status);
      if (r.status === 404) m = "이미지 모델 '" + model + "'을 찾지 못했습니다. 설정에서 '최신 모델 자동 불러오기'를 눌러 주세요.";
      throw new Error("이미지 생성 오류: " + m);
    }
    var out = [], note = "";
    (r.json.candidates || []).forEach(function (c) {
      ((c.content && c.content.parts) || []).forEach(function (p) {
        var d = p.inlineData || p.inline_data;
        if (d && d.data) out.push("data:" + (d.mimeType || d.mime_type || "image/png") + ";base64," + d.data);
        else if (p.text) note += p.text;
      });
    });
    if (window.LabStore) { var nu = usage(); nu.calls += 1; window.LabStore.set("aiUsage", nu); }
    if (!out.length) {
      var fr = r.json.candidates && r.json.candidates[0] && r.json.candidates[0].finishReason;
      throw new Error("이미지를 받지 못했습니다" + (fr ? " (" + fr + ")" : "") + (note ? ": " + note.slice(0, 120) : ". 지시문에서 민감한 표현을 빼고 다시 시도하세요."));
    }
    return out;
  }

  /* ───── 무료 이미지 엔진(키·결제 불필요) ─────
     Pollinations(공개 무료 이미지 생성, Flux 계열 모델). 나노바나나는 아니지만 결제 없이 앱 안에서 바로 만듭니다. */
  var FREE_SIZE = { "9:16": [768, 1365], "4:5": [896, 1120], "1:1": [1024, 1024], "16:9": [1365, 768], "21:9": [1536, 658] };
  async function freeImage(o) {
    var sz = FREE_SIZE[o.aspect] || FREE_SIZE["1:1"], seed = Math.floor(Math.random() * 1e6);
    var prompt = String(o.prompt || "").replace(/\s+/g, " ").slice(0, 900);
    var url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?width=" + sz[0] + "&height=" + sz[1] + "&seed=" + seed + "&nologo=true&model=flux";
    var res;
    try { res = await fetch(url, { signal: o.signal }); }
    catch (e) {
      if (o.signal && o.signal.aborted) throw { code: "cancelled" };
      // fetch가 막히면 이미지로 직접 불러와 캔버스로 옮김
      var viaImg = await new Promise(function (ok) {
        var im = new Image(); im.crossOrigin = "anonymous";
        var t = setTimeout(function () { ok(null); }, 60000);
        im.onload = function () { clearTimeout(t); try { var c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext("2d").drawImage(im, 0, 0); ok(c.toDataURL("image/jpeg", 0.92)); } catch (x) { ok(null); } };
        im.onerror = function () { clearTimeout(t); ok(null); };
        im.src = url;
      });
      if (viaImg) return [viaImg];
      throw new Error("무료 이미지 엔진에 연결하지 못했습니다. 잠시 뒤 다시 누르거나 'Ultra 나노바나나로 만들기'를 쓰세요. (claude.ai 미리보기 안에서는 외부 연결이 막혀 있어 내 사이트 주소·PC 파일 버전에서 쓰세요)");
    }
    if (!res.ok) throw new Error("무료 이미지 엔진이 지금 바쁩니다(HTTP " + res.status + "). 잠시 뒤 다시 누르세요.");
    var blob = await res.blob();
    if (!/^image\//.test(blob.type || "image/")) throw new Error("무료 이미지 엔진이 이미지를 보내지 않았습니다.");
    return await new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok([r.result]); }; r.onerror = no; r.readAsDataURL(blob); });
  }
  /* 엔진 선택: auto = Gemini 나노바나나(가능하면) → 막히면 무료 엔진 */
  async function imageAuto(o) {
    var s = o.settings || {}, eng = s.imgEngine || "auto";
    if (eng === "free" || (eng === "auto" && !s.geminiKey)) { var f = await freeImage(o); o.used = "free"; return f; }
    try { var g = await image(o); o.used = "gemini"; return g; }
    catch (e) {
      if (eng === "auto" && e && e.code !== "cancelled" && (e.code === "quota" || /한도|quota|결제/i.test(e.message || ""))) {
        var f2 = await freeImage(o); o.used = "free"; o.note = "나노바나나 한도로 무료 엔진으로 만들었습니다"; return f2;
      }
      throw e;
    }
  }

  /* ───── 안전한 간이 마크다운 렌더러 ───── */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function inline(s) {
    return esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }
  function md(src) {
    var lines = String(src || "").replace(/\r/g, "").split("\n");
    var out = [], list = null, table = null;
    function close() {
      if (list) { out.push("</" + list + ">"); list = null; }
      if (table) { out.push("</tbody></table></div>"); table = null; }
    }
    lines.forEach(function (raw) {
      var line = raw.trimEnd();
      var m;
      if (/^\s*\|.*\|\s*$/.test(line)) {
        if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) return;
        var cells = line.trim().slice(1, -1).split("|").map(function (c) { return inline(c.trim()); });
        if (!table) { close(); table = true; out.push('<div class="tablewrap"><table class="mdt"><thead><tr><th>' + cells.join("</th><th>") + "</th></tr></thead><tbody>"); return; }
        out.push("<tr><td>" + cells.join("</td><td>") + "</td></tr>");
        return;
      }
      if (table) { out.push("</tbody></table></div>"); table = null; }
      if (!line.trim()) { close(); return; }
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { close(); var lv = Math.min(m[1].length + 2, 5); out.push("<h" + lv + ">" + inline(m[2]) + "</h" + lv + ">"); return; }
      if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { if (list !== "ul") { close(); list = "ul"; out.push("<ul>"); } out.push("<li>" + inline(m[1]) + "</li>"); return; }
      if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { if (list !== "ol") { close(); list = "ol"; out.push("<ol>"); } out.push("<li>" + inline(m[1]) + "</li>"); return; }
      if (/^\s*>\s?/.test(line)) { close(); out.push("<blockquote>" + inline(line.replace(/^\s*>\s?/, "")) + "</blockquote>"); return; }
      if (/^\s*(---|\*\*\*)\s*$/.test(line)) { close(); out.push("<hr>"); return; }
      close(); out.push("<p>" + inline(line) + "</p>");
    });
    close();
    return out.join("");
  }

  return { run: run, image: image, imageAuto: imageAuto, freeImage: freeImage, builtin: builtin, md: md, isYouTube: isYouTube, usage: usage, latestModels: latestModels, pickBest: pickBest, GEM_TEXT: GEM_TEXT, GEM_IMG: GEM_IMG };
})();
