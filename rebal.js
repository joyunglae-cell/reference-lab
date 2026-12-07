/* 매출 현황: 일일 보고서 · 리밸런싱 · 세금(세후 순수익)
   계산은 report.js(LabReport) — GitHub 자동 보고서와 같은 엔진 */
(function () {
  "use strict";
  var L = window.Lab, $ = L.$, esc = L.esc, won = L.won;
  var R = window.LabReport;

  function data() {
    return { entries: L.store.get("entries", []) || [], ops: L.store.get("ops", []) || [], picks: L.store.get("picks", []) || [],
      merchants: L.store.get("merchants", []) || [], settings: L.settings(), today: L.dash.ymd(L.dash.today()) };
  }
  function current() { return R.build(data()); }
  function text() { return R.text(current()); }

  function renderReport() {
    var box = $("rbBox"); if (!box || !R) return;
    var r = current();
    var cnt = {}; r.rows.forEach(function (x) { cnt[x.v] = (cnt[x.v] || 0) + 1; });
    var chips = ["stop", "back", "cut", "swap", "keep", "expand", "up", "hold", "learn", "nodata"].filter(function (k) { return cnt[k]; })
      .map(function (k) { return '<span class="tag">' + r.VERDICT[k][0] + " " + r.VERDICT[k][1] + " " + cnt[k] + "</span>"; }).join(" ");
    box.innerHTML =
      '<div class="row between"><h3 class="sub">일일 보고서 · 리밸런싱 <small class="muted">운영 ' + r.live + "/" + r.slots + "칸 · 최근 3일·14일 기준</small></h3>" +
      '<div class="row"><button class="btn blue sm" type="button" id="rbTg">텔레그램으로 보내기</button><button class="btn ghost sm" type="button" id="rbCopy">보고서 복사</button></div></div>' +
      (chips ? '<div class="row">' + chips + "</div>" : "") +
      (r.rows.length ? '<div class="tablewrap"><table class="data rbtbl"><thead><tr><th>판정</th><th>캠페인</th><th class="n">3일 광고비</th><th class="n">DB</th><th class="n">DB당</th><th class="n">승인율</th><th>이유 · 할 일</th><th></th></tr></thead><tbody>' +
        r.rows.map(function (x) {
          var cls = { stop: "bad", back: "bad", cut: "bad", swap: "warn", keep: "warn", up: "good", expand: "good", hold: "good", learn: "none", nodata: "none" }[x.v];
          return '<tr><td><span class="pill ' + cls + '">' + x.V[0] + " " + esc(x.V[1]) + "</span></td><td><b>" + esc(x.o.name) + '</b><br><small class="muted">' + esc(L.chName[x.o.ch] || x.o.ch || "") + (x.age >= 0 ? " · " + x.age + "일차" : "") + "</small></td>" +
            '<td class="n">' + won(x.a3.cost) + '</td><td class="n">' + x.a3.leads + '</td><td class="n">' + (x.a3.leads ? won(x.a3.cpl) : "—") + '</td><td class="n">' + (isFinite(x.ar) ? Math.round(x.ar * 100) + "%" : "—") + "</td>" +
            "<td>" + esc(x.why.join(" / ")) + (x.v !== "learn" && x.v !== "nodata" ? '<br><small>→ ' + esc(x.V[2]) + "</small>" : "") + "</td>" +
            "<td>" + (x.v === "stop" ? '<button class="btn ghost sm" type="button" data-rbstop="' + esc(x.o.id) + '">종료 처리</button>'
              : x.v === "up" || x.v === "expand" ? '<button class="btn ghost sm" type="button" data-rbmark="scaled" data-id="' + esc(x.o.id) + '">증액 완료</button>'
              : x.v === "swap" || x.v === "keep" ? '<button class="btn ghost sm" type="button" data-rbmark="fixed" data-id="' + esc(x.o.id) + '">수정 완료</button>'
              : x.v === "back" ? '<button class="btn ghost sm" type="button" data-rbmark="back" data-id="' + esc(x.o.id) + '">원복 완료</button>'
              : '<button class="btn ghost sm" type="button" data-ckgo="' + esc(x.o.id) + '">점검</button>') + "</td></tr>";
        }).join("") + "</tbody></table></div>"
        : '<p class="empty">게시한 캠페인이 없습니다. 5단계 캠페인 운영에서 게시일을 저장하면 매일 판정합니다.</p>') +
      (r.free > 0 ? '<h4>빈자리 ' + r.free + "칸 채우기 (한계 DB당 광고비가 큰 후보 순)</h4>" +
        (r.picks.length ? '<div class="rbpicks">' + r.picks.map(function (p, i) {
          return '<div class="rbpick"><b>' + (i + 1) + ". " + esc(p.m.name) + '</b><small>' + esc(L.netName[p.m.net] || p.m.net || "") + " · 단가 " + won(+p.m.payout || 0) + " · 한계 DB당 " + won(p.hi) + '</small><button class="btn ghost sm" type="button" data-rbstart="' + esc(p.m.id || p.m.name) + '">분석 시작</button></div>';
        }).join("") + "</div>" : '<p class="note">채울 후보가 없습니다. 1단계에서 네트워크 목록을 넣고 후보를 담으세요.</p>') : "") +
      '<p class="note">판정 기준: 학습 중(게시 3일 이내) 손대지 않기 · 3일 DB 0건이고 광고비가 끄기 기준(한계×2) 이상이면 소재 끄기 · 3일 DB당 광고비가 한계 초과면 소재 교체 · 2주 승인율이 예상보다 15%p 이상 낮거나 2주 적자면 종료 → 후보로 교체 · 3일 DB 10건 이상에 목표 이하면 증액 20%.</p>';
    $("rbTg").addEventListener("click", function () {
      var b = $("rbTg"); b.disabled = true;
      L.sendTelegram(text()).then(function (m) { L.toast(m); }, function (e) { L.toast(e.message); }).then(function () { b.disabled = false; });
    });
    $("rbCopy").addEventListener("click", function () { L.copyText(text(), "일일 보고서를 복사했습니다"); });
    renderTax(r);
  }

  function renderTax(r) {
    var box = $("taxBox"); if (!box) return;
    var t = r.tYear, C = r.C, row = function (k, v, note, cls) { return "<tr" + (cls ? ' class="' + cls + '"' : "") + "><th>" + k + '</th><td class="num"><b>' + v + "</b></td><td>" + (note || "") + "</td></tr>"; };
    var y = r.yr, preY = y.rev - (C.biz === "general" ? y.spend : y.cost) - C.fixed * (new Date().getMonth() + 1);
    box.innerHTML =
      '<div class="row between"><h3 class="sub">세금 · 세후 순수익 <small class="muted">' + esc(t.biz) + ' · 추정치</small></h3><button class="btn ghost sm" type="button" data-goto="settings">세금 설정</button></div>' +
      '<div class="facts">' +
        '<div class="fact"><small>이번 달 세전 순수익</small><b class="num">' + won(r.monPre) + "</b></div>" +
        '<div class="fact"><small>이번 달 세금 적립 권장</small><b class="num">' + won(r.monTax) + "</b></div>" +
        '<div class="fact good"><small>이번 달 세후 순수익</small><b class="num">' + won(r.monAfter) + "</b></div>" +
        '<div class="fact"><small>월말 예상 세후</small><b class="num">' + won(r.monAfterPace) + "</b></div>" +
      "</div>" +
      '<h4>올해 예상 (지금 페이스로 연환산)</h4>' +
      '<div class="tablewrap"><table class="data pgtbl"><tbody>' +
        row("연 매출(정산)", won(t.rev), "올해 누적 " + won(y.rev)) +
        row("광고비 등 경비", won(t.adCost + t.fixed), C.biz === "general" ? "일반과세: 광고비 부가세는 돌려받아 비용에서 제외" : "광고비 부가세 포함 실제 지출 + 고정비") +
        (C.biz === "simple" && t.vat ? row("간이 부가세", won(t.vat), "") : "") +
        row("사업소득(세전 순수익)", won(t.income), "") +
        row("소득공제", won(t.deduct), "기본공제 150만 원 × " + (1 + C.deps) + "명" + (C.extra ? " + 기타 " + won(C.extra) : "")) +
        row("과세표준", won(t.base), "세율 구간 " + Math.round(t.rate * 100) + "%") +
        row("종합소득세 + 지방소득세", won(t.total), "소득세 " + won(t.incomeTax) + " + 지방세 " + won(t.local) + " · 실효세율 " + Math.round(t.eff * 100) + "%") +
        (t.prepaid ? row("이미 떼인 3.3%", won(t.prepaid), "네트워크가 정산 때 미리 낸 세금") : "") +
        row(t.due >= 0 ? "5월 추가 납부 예상" : "5월 환급 예상", won(Math.abs(t.due)), t.due >= 0 ? "미리 적립해 두세요" : "광고비 경비 반영으로 돌려받는 금액", t.due >= 0 ? "" : "goodrow") +
        row("연 세후 순수익", won(t.after), "") +
        (t.vatHold ? row("부가세 맡아 둔 돈", won(t.vatHold), "정산 때 별도로 받은 부가세(내 돈 아님) · 납부 예상 " + won(t.vat)) : "") +
      "</tbody></table></div>" +
      '<ul class="checks"><li class="tip2">' + esc(t.vatNote) + "</li>" +
      '<li class="tip2">간이과세 기준은 연 매출 <b>1억 400만 원</b>(2024년 7월부터, 8,000만 원에서 상향)이고, 간이과세자도 연 매출 4,800만 원 미만일 때만 부가세가 면제됩니다. 3.3% 프리랜서(인적용역)는 보통 부가세가 없습니다.</li>' +
      '<li class="tip2">건강보험료(지역가입자)·국민연금은 이 계산에 넣지 않았습니다. 사업소득이 생기면 별도로 늘어날 수 있습니다.</li>' +
      '<li class="no">추정치입니다. 세율·공제는 해마다 바뀔 수 있으니 5월 신고 전 세무사 또는 홈택스(126)로 확인하세요.</li></ul>';
  }

  function stopCamp(id) {
    var list = (L.store.get("ops", []) || []).map(function (o) { if (o.id !== id) return o; var c = JSON.parse(JSON.stringify(o)); c.stopped = L.dash.ymd(L.dash.today()); c.updated = Date.now(); return c; });
    L.store.set("ops", list); L.emit("ops"); renderReport(); L.toast("종료 처리했습니다. 빈자리에 후보를 넣으세요");
  }
  /* 증액·수정·원복을 했다고 기록 → 다음 판정에서 '3일 관찰'로 이어짐 */
  function mark(id, kind) {
    var t = L.dash.ymd(L.dash.today());
    var list = (L.store.get("ops", []) || []).map(function (o) {
      if (o.id !== id) return o; var c = JSON.parse(JSON.stringify(o));
      if (kind === "scaled") { c.scaledAt = t; c.scaleSteps = (c.scaleSteps || 0) + 1; }
      else if (kind === "fixed") c.fixedAt = t;
      else if (kind === "back") { c.scaledAt = ""; c.fixedAt = t; }
      c.log = (c.log || []).concat([[t, kind]]).slice(-30); c.updated = Date.now(); return c;
    });
    L.store.set("ops", list); L.emit("ops"); renderReport();
    L.toast({ scaled: "증액을 기록했습니다 · 3일 동안 손대지 마세요", fixed: "수정을 기록했습니다 · 3일 뒤 다시 판정합니다", back: "원복을 기록했습니다 · 3일 관찰합니다" }[kind]);
  }
  function startPick(id) {
    var pool = [].concat(L.store.get("picks", []) || [], L.store.get("merchants", []) || []);
    var m = pool.filter(function (x) { return (x.id || x.name) === id; })[0];
    if (m && L.flow && L.flow.start) L.flow.start(m);
  }
  function init() {
    if (!R) return;
    document.addEventListener("click", function (e) {
      var s = e.target.closest && e.target.closest("[data-rbstop]"); if (s) { stopCamp(s.dataset.rbstop); return; }
      var p = e.target.closest && e.target.closest("[data-rbstart]"); if (p) { startPick(p.dataset.rbstart); return; }
      var mk = e.target.closest && e.target.closest("[data-rbmark]"); if (mk) mark(mk.dataset.id, mk.dataset.rbmark);
    });
    var prev = L.onShow.dashboard; L.onShow.dashboard = function () { if (prev) prev(); renderReport(); };
    L.on("ops", function () { if ($("dashboard") && !$("dashboard").hidden) renderReport(); });
    renderReport();
  }
  L.report = { build: current, text: text, render: renderReport };
  (L.extraInits = L.extraInits || []).push(init);
})();
