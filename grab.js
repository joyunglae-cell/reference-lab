/* 1단계 한번에 넣기: 여러 네트워크의 광고(머천트)를 한 번에 모읍니다.
   ① 링크 붙여넣기(한 줄에 하나)  ② 표·목록 드래그해서 놓기/붙여넣기
   ③ '레퍼런스랩 수집' 즐겨찾기 버튼: 내가 로그인한 네트워크 화면에서 누르면 보이는 목록(또는 드래그한 부분)을 읽어 앱으로 보냄
   비밀번호를 저장하거나 대신 로그인하지 않습니다. 내가 보고 있는 화면만 읽습니다. */
(function () {
  "use strict";
  var L = window.Lab, D = L.D, $ = L.$, esc = L.esc, won = L.won;
  var COLS = [["name", /(캠페인|상품|머천트|광고명|광고 ?이름|이름|name|offer|title)/i], ["payout", /(단가|cpa|수익|금액|커미션|지급|payout|적립)/i], ["approve", /(승인율|승인\s?률|approval)/i],
    ["media", /(매체|허용|채널|가능|media)/i], ["end", /(마감|종료|기한|end)/i], ["pop", /(참여|인기|진행\s?수|매체사|pop)/i], ["url", /(링크|url|주소|랜딩)/i]];
  var items = [];
  // 앱이 시작하면서 주소의 #을 화면 이름으로 바꾸기 전에, 수집 버튼이 보낸 내용을 먼저 잡아 둠
  var pendingHash = (location.hash || "").indexOf("grab=") >= 0 ? location.hash : "";

  function n(v) { var x = parseFloat(String(v == null ? "" : v).replace(/[,\s원%]/g, "")); return isFinite(x) ? x : 0; }
  function netOfHost(h) {
    h = String(h || "").toLowerCase(); var hit = "";
    Object.keys(D.networkDomains || {}).some(function (k) { if (D.networkDomains[k].some(function (w) { return h.indexOf(w) >= 0; })) { hit = k; return true; } return false; });
    return hit;
  }
  function hostOf(u) { try { return new URL(u).hostname; } catch (e) { return ""; } }
  function urlsIn(s) { return String(s || "").match(/https?:\/\/[^\s"'<>\t]+/g) || []; }
  function nameFromUrl(u) {
    try {
      var x = new URL(u), seg = decodeURIComponent(x.pathname).split("/").filter(Boolean).pop() || "";
      seg = seg.replace(/\.(html?|php|aspx?)$/i, "").replace(/[-_+]/g, " ");
      return (/[가-힣a-z]{2,}/i.test(seg) && !/^\d+$/.test(seg) ? seg + " · " : "") + x.hostname.replace(/^www\./, "");
    } catch (e) { return u; }
  }

  /* 텍스트(표·목록·링크)를 항목 목록으로 */
  function parse(text, links, host) {
    text = String(text || "").replace(/\r/g, "");
    var defNet = netOfHost(host) || (L.merchant && L.merchant.net()) || "";
    var rows = L.importer.parseText(text), out = [];
    // 1) 머리글이 있는 표
    if (rows.length >= 2) {
      var h = rows[0], idx = {};
      COLS.forEach(function (c) { for (var i = 0; i < h.length; i++) if (idx[c[0]] == null && c[1].test(h[i]) && Object.values(idx).indexOf(i) < 0) { idx[c[0]] = i; break; } });
      if (idx.name != null && (idx.payout != null || idx.approve != null)) {
        rows.slice(1).forEach(function (r, i) {
          var name = String(r[idx.name] || "").trim(); if (!name || /(합계|총계)/.test(name)) return;
          var u = idx.url != null ? String(r[idx.url] || "").trim() : (urlsIn(r.join(" "))[0] || (links && links[i]) || "");
          out.push({ name: name.slice(0, 80), payout: idx.payout != null ? n(r[idx.payout]) : 0, approve: idx.approve != null ? n(r[idx.approve]) : 0,
            media: idx.media != null ? String(r[idx.media] || "") : "", end: idx.end != null ? L.importer.toDate(r[idx.end]) : "", pop: idx.pop != null ? n(r[idx.pop]) : 0,
            url: /^https?:\/\//i.test(u) ? u : "", net: netOfHost(hostOf(u)) || defNet });
        });
        if (out.length) return out;
      }
    }
    // 2) 줄 단위(카드형 목록 · 링크 목록)
    text.split("\n").map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (line, i) {
      var us = urlsIn(line), rest = line.replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim();
      var pay = rest.match(/([\d,]{3,})\s*원/) || rest.match(/(?:단가|CPA|수익)\s*[:：]?\s*([\d,]{3,})/i);
      var ap = rest.match(/(?:승인율?\s*[:：]?\s*)?(\d{1,3}(?:\.\d)?)\s*%/);
      var name = rest.split(/\t|\s{2,}|\|/).map(function (x) { return x.trim(); }).filter(function (x) { return /[가-힣A-Za-z]{2,}/.test(x) && !/^[\d,.\s원%]+$/.test(x); })[0] || "";
      name = name.replace(/([\d,]{3,})\s*원.*$/, "").replace(/(단가|승인율?).*$/, "").trim();
      var u = us[0] || (links && links[i]) || "";
      if (!name && !u) return;
      if (!name && u) name = nameFromUrl(u);
      if (!/[가-힣A-Za-z]{2,}/.test(name)) return;
      out.push({ name: name.slice(0, 80), payout: pay ? n(pay[1]) : 0, approve: ap && n(ap[1]) <= 100 ? n(ap[1]) : 0, media: "", end: "", pop: 0, url: u, net: netOfHost(hostOf(u)) || defNet });
    });
    // 같은 이름 합치기
    var seen = {};
    return out.filter(function (x) { var k = x.net + "|" + x.name; if (seen[k]) return false; seen[k] = 1; return true; });
  }

  function render() {
    var box = $("grabOut"); if (!box) return;
    if (!items.length) { box.innerHTML = ""; return; }
    var nets = [["", "네트워크 모름"]].concat(D.networks.map(function (x) { return [x.id, x.name]; }));
    box.innerHTML = '<p class="note"><b>' + items.length + "개</b>를 읽었습니다. 네트워크·단가·승인율이 비어 있으면 채운 뒤 추가하세요. 단가는 보통 네트워크 화면에만 있고 광고 랜딩에는 없습니다.</p>" +
      '<div class="tablewrap"><table class="data grabtbl"><thead><tr><th><input type="checkbox" id="grabAll" checked aria-label="전체 선택"></th><th>광고(머천트)</th><th>네트워크</th><th class="n">단가</th><th class="n">승인율</th><th>링크</th></tr></thead><tbody>' +
      items.map(function (x, i) {
        return '<tr><td><input type="checkbox" data-gi="' + i + '"' + (x.off ? "" : " checked") + ' aria-label="선택"></td>' +
          '<td><input type="text" data-gk="name" data-gi="' + i + '" value="' + esc(x.name) + '">' + (x.cat ? ' <span class="tag">' + esc(L.catName[x.cat] || x.cat) + "</span>" : "") + "</td>" +
          '<td><select data-gk="net" data-gi="' + i + '">' + nets.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === x.net ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></td>" +
          '<td class="n"><input type="number" data-gk="payout" data-gi="' + i + '" value="' + (x.payout || "") + '" placeholder="단가"></td>' +
          '<td class="n"><input type="number" data-gk="approve" data-gi="' + i + '" value="' + (x.approve || "") + '" placeholder="%"></td>' +
          "<td>" + (x.url ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">열기</a>' : "—") + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      '<div class="row"><button class="btn blue" type="button" id="grabAdd">선택 항목 내 목록에 추가</button><button class="btn ghost" type="button" id="grabPick">내 목록 + 후보에 담기</button><button class="btn ghost sm" type="button" id="grabAi">AI로 링크 내용 채우기</button><button class="btn ghost sm" type="button" id="grabClear">비우기</button></div>';
  }
  function chosen() { return items.filter(function (x) { return !x.off && x.name; }); }
  function add(toPicks) {
    var list = chosen(); if (!list.length) { L.toast("추가할 항목을 고르세요"); return; }
    var mine = L.merchant.mine().slice(), added = [], fallback = L.merchant.net();
    list.forEach(function (x) {
      var net = x.net || fallback, k = net + "|" + x.name.toLowerCase();
      var m = mine.filter(function (y) { return (y.net + "|" + String(y.name).toLowerCase()) === k; })[0];
      if (m) { if (x.payout) m.payout = x.payout; if (x.approve) m.approve = x.approve; if (x.url) m.url = x.url; if (x.cat) m.cat = x.cat; added.push(m); return; }
      m = { id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), src: "mine", name: x.name, net: net, payout: x.payout || 0, approve: x.approve || 0,
        media: x.media || "", end: x.end || "", pop: x.pop || 0, url: x.url || "", cat: x.cat || "", page: x.page || "" };
      mine.push(m); added.push(m);
    });
    L.merchant.saveMine(mine);
    if (toPicks) {
      var p = L.merchant.picks().slice(), have = {}; p.forEach(function (y) { have[y.id] = 1; });
      added.forEach(function (m) { if (!have[m.id]) p.push(Object.assign({}, m)); });
      L.merchant.savePicks(p);
    }
    L.merchant.query();
    L.toast(added.length + "개를 내 목록에 넣었습니다" + (toPicks ? " · 후보에도 담았습니다" : "") + (list.some(function (x) { return !x.payout; }) ? " · 단가가 빈 항목은 점수가 낮게 나옵니다" : ""));
    items = []; render();
  }
  function load(text, links, host) {
    items = parse(text, links, host);
    render();
    if (!items.length) L.toast("광고를 찾지 못했습니다. 표를 머리글까지 복사하거나 링크를 한 줄에 하나씩 넣으세요");
    else L.toast(items.length + "개를 읽었습니다 · 확인 후 추가하세요");
  }

  /* AI: 링크(광고 랜딩)를 열어 상품명·업종·대상을 채움 */
  function aiFill() {
    var S = L.settings(), list = items.filter(function (x) { return x.url && !x.off; }).slice(0, 15);
    if (!list.length) { L.toast("링크가 있는 항목이 없습니다"); return; }
    if (!L.aiReady() || S.provider === "local") { L.toast("설정에서 AI(Gemini 권장 · 링크 열람 가능)를 켜세요"); return; }
    var b = $("grabAi"); b.disabled = true; b.textContent = "AI가 링크를 읽는 중…";
    var cats = D.categories.map(function (c) { return c.id + "=" + c.name; }).join(", ");
    var prompt = ["아래 광고 랜딩 링크를 각각 열어 확인된 내용만 JSON 배열로 답하세요. 모르면 null. 지어내지 마세요.",
      "업종 id는 다음 중 하나: " + cats,
      '형식: [{"url":"…","name":"상품·서비스 이름(30자 이내)","cat":"업종 id","target":"대상","payout":null,"form":"입력 항목"}]',
      list.map(function (x) { return x.url; }).join("\n")].join("\n");
    window.LabAI.run({ provider: S.provider, settings: Object.assign({}, S, { web: true }), prompt: prompt, onText: function () {} }).then(function (t) {
      var m = String(t).match(/\[[\s\S]*\]/), arr = []; try { arr = JSON.parse(m ? m[0] : "[]"); } catch (e) {}
      var hit = 0;
      arr.forEach(function (a) {
        if (!a || !a.url) return;
        var x = items.filter(function (y) { return y.url === a.url; })[0]; if (!x) return;
        if (a.name && (!x.name || /·/.test(x.name))) x.name = String(a.name).slice(0, 60);
        if (a.cat && L.catById(a.cat)) x.cat = a.cat;
        if (a.payout && !x.payout) x.payout = n(a.payout);
        x.page = [a.target ? "대상: " + a.target : "", a.form ? "폼: " + a.form : ""].filter(Boolean).join("\n");
        hit++;
      });
      render(); L.toast(hit ? hit + "개 링크 내용을 채웠습니다" : "AI가 링크 내용을 확인하지 못했습니다");
    }).catch(function (e) { L.toast((e && e.message) || "AI 호출 실패"); }).then(function () { if ($("grabAi")) { $("grabAi").disabled = false; $("grabAi").textContent = "AI로 링크 내용 채우기"; } });
  }

  /* 즐겨찾기 '수집 버튼' 코드 */
  function bookmarklet() {
    var app = L.appUrl ? L.appUrl() : "https://joyunglae-cell.github.io/reference-lab/";
    var code = "(function(){var A=" + JSON.stringify(app + "index.html") + ";" +
      "var T=function(e){return (e.innerText||e.textContent||'').replace(/[ \\t\\u00a0]+/g,' ').trim()};var out=[],links=[];" +
      "var sel=window.getSelection&&window.getSelection();var st=sel?String(sel):'';" +
      "if(st.replace(/\\s/g,'').length>5){out=[st];try{var f=sel.getRangeAt(0).cloneContents();f.querySelectorAll&&f.querySelectorAll('a[href]').forEach(function(a){links.push(a.href)})}catch(e){}}" +
      "else{var tb=[].slice.call(document.querySelectorAll('table')).filter(function(t){return t.querySelectorAll('tr').length>=3});" +
      "if(tb.length){tb.forEach(function(t){t.querySelectorAll('tr').forEach(function(tr){var c=[].map.call(tr.querySelectorAll('th,td'),T);var a=tr.querySelector('a[href^=\"http\"]');if(c.join('').length>3){out.push(c.join('\\t')+(a?'\\t'+a.href:''))}})})}" +
      "else{var seen={};document.querySelectorAll('a[href]').forEach(function(a){var b=a.closest('li,article,tr,[class*=card],[class*=item],[class*=list]')||a;var t=T(b);if(t.length>3&&t.length<400&&/[0-9][0-9,]*\\s*원|%|단가|CPA/i.test(t)&&!seen[t]){seen[t]=1;out.push(t.replace(/\\n+/g,'  ')+'\\t'+a.href)}})}}" +
      "if(!out.length){alert('레퍼런스랩: 읽을 목록을 찾지 못했습니다. 목록을 드래그해서 선택한 뒤 다시 누르세요.');return}" +
      "var d=JSON.stringify({h:location.hostname,t:out.join('\\n'),l:links.slice(0,300)});" +
      "window.open(A+'#grab='+encodeURIComponent(d),'_blank')})()";
    return "javascript:" + encodeURI(code).replace(/#/g, "%23");
  }
  function fromHash() {
    var h = pendingHash || location.hash || "", i = h.indexOf("grab=");
    pendingHash = "";
    if (i < 0) return false;
    var raw = h.slice(i + 5), d = null;
    try { d = JSON.parse(decodeURIComponent(raw)); } catch (e) { try { d = JSON.parse(raw); } catch (x) {} }
    try { history.replaceState(null, "", location.pathname + location.search + "#merchant"); } catch (e) {}
    if (!d || !d.t) return false;
    L.show("merchant");
    if ($("grabText")) $("grabText").value = String(d.t).slice(0, 20000);
    load(d.t, d.l || [], d.h || "");
    if (d.h && netOfHost(d.h)) L.toast((L.netName[netOfHost(d.h)] || d.h) + "에서 " + items.length + "개를 가져왔습니다 · 확인 후 추가하세요");
    return true;
  }

  /* 에이전트(Claude in Chrome 등 내 브라우저에서 일하는 AI)에게 줄 작업 지시문 */
  var AGENT = [
    ["진행 중 캠페인 모으기", "내가 로그인해 둔 크롬에서 {net} 캠페인(광고) 목록 페이지를 열어 줘. 지금 진행 중인 캠페인을 모두 훑어서 '캠페인명, 단가, 승인율, 허용 매체, 마감일, 랜딩 링크'를 탭으로 구분한 표(첫 줄 머리글)로 정리해 줘. 로그인·결제·신청 버튼은 누르지 말고 읽기만 해. 마지막에 그 표를 레퍼런스랩({app}) 1단계 '한번에 넣기' 칸에 붙여넣고 '읽기'를 눌러 줘."],
    ["정산 리포트 모으기", "내가 로그인해 둔 크롬에서 {net} 마이페이지의 정산(리포트) 화면을 열고, 최근 7일 일자별·캠페인별 '날짜, 캠페인, 접수, 승인, 정산금액'을 탭 구분 표로 만들어 줘. 읽기만 하고 다른 버튼은 누르지 마. 표를 레퍼런스랩({app}) 매출 현황 '기록 가져오기'에 붙여넣고 가져올 종류를 '정산'으로 둬 줘. 가져오기 버튼은 내가 확인하고 누를게."],
    ["광고비 모으기", "내가 로그인해 둔 크롬에서 메타 광고 관리자(또는 카카오 모먼트·당근 광고)를 열고, 어제와 최근 7일의 '날짜, 캠페인, 지출, 노출, 클릭, 결과(리드)'를 탭 구분 표로 만들어 줘. 설정은 바꾸지 말고 읽기만 해. 표를 레퍼런스랩({app}) 매출 현황 '기록 가져오기'에 붙여넣고 종류를 '광고비'로 둬 줘. 가져오기 버튼은 내가 확인하고 누를게."]
  ];
  function renderAgent() {
    var box = $("agentList"); if (!box) return;
    var net = L.netName[L.merchant && L.merchant.net()] || "텐핑", app = L.appUrl ? L.appUrl() : "";
    box.innerHTML = AGENT.map(function (a, i) {
      var t = a[1].replace(/\{net\}/g, net).replace(/\{app\}/g, app);
      return '<div class="agent"><div class="row between"><b>' + (i + 1) + ". " + esc(a[0]) + '</b><button class="btn ghost sm" type="button" data-agent="' + i + '">지시문 복사</button></div><p>' + esc(t) + "</p></div>";
    }).join("");
  }

  function init() {
    if (!$("grabBox")) return;
    $("grabBm").setAttribute("href", bookmarklet());
    $("grabBm").addEventListener("click", function (e) { e.preventDefault(); L.toast("이 버튼을 즐겨찾기 막대로 끌어다 놓으세요 (누르는 게 아니라 끌기)"); });
    $("grabRun").addEventListener("click", function () { load($("grabText").value, [], ""); });
    var dz = $("grabDrop");
    ["dragenter", "dragover"].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("on"); }); });
    ["dragleave", "drop"].forEach(function (ev) { dz.addEventListener(ev, function () { dz.classList.remove("on"); }); });
    dz.addEventListener("drop", function (e) {
      e.preventDefault();
      var dt = e.dataTransfer, html = dt.getData("text/html"), uri = dt.getData("text/uri-list"), txt = dt.getData("text/plain"), links = [];
      if (html) {
        try {
          var doc = new DOMParser().parseFromString(html, "text/html");
          doc.querySelectorAll("a[href]").forEach(function (a) { if (/^https?:/i.test(a.getAttribute("href"))) links.push(a.getAttribute("href")); });
          var trs = doc.querySelectorAll("tr");
          if (trs.length >= 2) txt = [].map.call(trs, function (tr) { return [].map.call(tr.querySelectorAll("th,td"), function (c) { return c.textContent.replace(/\s+/g, " ").trim(); }).join("\t"); }).join("\n");
          else if (!txt) txt = doc.body.innerText || doc.body.textContent;
        } catch (x) {}
      }
      if (!txt && uri) txt = uri.split("\n").filter(function (l) { return l && l.charAt(0) !== "#"; }).join("\n");
      $("grabText").value = ($("grabText").value ? $("grabText").value + "\n" : "") + (txt || "");
      load($("grabText").value, links, "");
    });
    $("grabText").addEventListener("paste", function () { setTimeout(function () { load($("grabText").value, [], ""); }, 0); });
    $("grabOut").addEventListener("change", function (e) {
      var i = e.target.dataset.gi; if (i == null) return; var x = items[+i]; if (!x) return;
      if (e.target.type === "checkbox") x.off = !e.target.checked;
      else { var k = e.target.dataset.gk; x[k] = k === "payout" || k === "approve" ? n(e.target.value) : e.target.value; }
    });
    $("grabOut").addEventListener("click", function (e) {
      var id = e.target.id;
      if (id === "grabAll") { items.forEach(function (x) { x.off = !e.target.checked; }); render(); }
      else if (id === "grabAdd") add(false);
      else if (id === "grabPick") add(true);
      else if (id === "grabAi") aiFill();
      else if (id === "grabClear") { items = []; $("grabText").value = ""; render(); }
    });
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("[data-agent]"); if (!a) return;
      var net = L.netName[L.merchant.net()] || "텐핑";
      L.copyText(AGENT[+a.dataset.agent][1].replace(/\{net\}/g, net).replace(/\{app\}/g, L.appUrl()), "에이전트 지시문을 복사했습니다 · Claude in Chrome에 붙여넣으세요");
    });
    renderAgent();
    L.on("view", renderAgent);
    window.addEventListener("hashchange", fromHash);
    setTimeout(fromHash, 0);
  }
  L.grab = { parse: parse, load: load, bookmarklet: bookmarklet, fromHash: fromHash, items: function () { return items; } };
  (L.extraInits = L.extraInits || []).push(init);
})();
