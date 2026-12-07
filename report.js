/* 일일 보고서 · 리밸런싱 · 세금 계산 엔진
   - 브라우저(앱)와 GitHub Actions(매일 텔레그램 자동 발송) 양쪽에서 같은 계산을 씁니다.
   - 입력: { entries, ops, picks, merchants, settings, today(YYYY-MM-DD) }
   - 세금은 추정치입니다. 실제 신고는 세무사·홈택스로 확인하세요. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LabReport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ───────── 공통 ───────── */
  function num(v) { var n = parseFloat(String(v == null ? "" : v).replace(/[,\s원%]/g, "")); return isFinite(n) ? n : 0; }
  function won(v) { return (v < 0 ? "-" : "") + Math.round(Math.abs(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "원"; }
  function man(v) { var a = Math.abs(v), s = a >= 1e8 ? (Math.round(a / 1e6) / 100) + "억원" : a >= 1e6 ? Math.round(a / 1e4).toLocaleString("en-US") + "만원" : won(a); return (v < 0 ? "-" : "") + s; }
  function pct(v) { return isFinite(v) ? Math.round(v * 100) + "%" : "—"; }
  function normName(s) { return String(s || "").toLowerCase().replace(/[\[\]()·_\-]/g, " ").replace(/\s+/g, " ").trim(); }
  function parse(s) { var p = String(s).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function ymd(d) { var p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function maxCPL(P, a, m, wht) { return P * a * (1 - (wht ? 0.033 : 0) - m); }
  function cfg(S) {
    S = S || {};
    return { vat: S.vat !== false, wht: S.wht !== false, marginMin: +S.marginMin || 30, marginMax: +S.marginMax || 40, slots: +S.slots || 8,
      biz: S.bizType || "free33", deps: +S.taxDeps || 0, extra: +S.taxExtra || 0, fixed: +S.fixedCost || 0, goal: +S.goalProfit || 0 };
  }
  function agg(list, C) {
    var a = { rev: 0, spend: 0, leads: 0, appr: 0, pend: 0 };
    list.forEach(function (e) { a.rev += num(e.rev); a.spend += num(e.spend); a.leads += num(e.leads); a.appr += num(e.appr); a.pend += num(e.pend); });
    a.cost = a.spend * (C.vat ? 1.1 : 1);
    a.cash = a.rev * (1 - (C.wht ? 0.033 : 0)) - a.cost;     // 통장 기준(3.3% 떼인 뒤)
    a.pre = a.rev - a.cost;                                   // 세전 순수익(3.3%는 미리 낸 세금이라 아직 안 뺌)
    a.cpl = a.leads ? a.cost / a.leads : Infinity;
    a.ar = a.leads ? a.appr / a.leads : NaN;
    return a;
  }

  /* ───────── 캠페인별 판정 (리밸런싱) ───────── */
  function matchCamp(o, e) {
    var a = normName(o.name), b = normName(e.camp);
    if (!a || !b) return false;
    if (a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return (!o.ch || !e.ch || o.ch === e.ch || true);
    return false;
  }
  /* 합격선 단계: A 합격(목표 이하) → 증액 → 3일 관찰 → 재증액 / B 경계(목표~한계) → 예산 고정·보완 / C 미달(한계~1.5배) → 1회 수정·예산 −20% / D 크게 미달 → 즉시 중단 */
  var VERDICT = {
    up: ["📈", "합격 · 증액", "하루 예산 +20% → 3일 그대로 두고 다시 판정 (합격선 유지되면 또 +20%)"],
    hold: ["🟢", "증액 후 관찰", "증액 뒤 3일은 손대지 않기. 목표 이하 유지되면 다시 +20%"],
    back: ["↩️", "증액 원복", "증액 뒤 한계를 넘었습니다 → 직전 예산으로 되돌리고 3일 관찰"],
    expand: ["🚀", "합격 · 확장", "7일 연속 합격 · 일 예산 10만 원 이상 → 이긴 메시지로 2순위 매체 새로 셋팅"],
    keep: ["🟡", "경계 · 보완", "예산 고정 + 제목 1~2개 교체 또는 랜딩 5원칙 보완 → 3일 재평가"],
    swap: ["🟠", "미달 · 1회 수정", "소재·타겟·랜딩 중 1가지만 수정 + 예산 −20% → 3일 재평가, 개선 없으면 중단"],
    cut: ["✂️", "소재 끄기", "DB 0건 소재·광고 세트 끄기 (끄기 기준 도달)"],
    stop: ["⛔", "중단 → 교체", "크게 미달 · 승인율 미달 · 수정 후에도 미달 → 종료하고 후보 다음 머천트로"],
    learn: ["⏳", "학습 중", "게시 3일 이내 · 손대지 않기"],
    nodata: ["❔", "기록 없음", "광고비·DB를 가져오기로 넣어야 판단 가능"]
  };
  function judge(o, E, C, todayD) {
    var P = num(o.payout), aExp = (num(o.approve) || 70) / 100;
    var hi = maxCPL(P, aExp, C.marginMin / 100, C.wht), mid = maxCPL(P, aExp, (C.marginMin + C.marginMax) / 200, C.wht);
    var mine = E.filter(function (e) { return matchCamp(o, e); });
    var d3 = addDays(todayD, -3), d7 = addDays(todayD, -7), d14 = addDays(todayD, -14);
    var in3 = mine.filter(function (e) { var d = parse(e.date); return d > d3 && d <= todayD; });
    var in7 = mine.filter(function (e) { var d = parse(e.date); return d > d7 && d <= todayD; });
    var in14 = mine.filter(function (e) { var d = parse(e.date); return d > d14 && d <= todayD; });
    var a3 = agg(in3, C), a7 = agg(in7, C), a14 = agg(in14, C);
    var age = o.launch ? Math.round((todayD - parse(o.launch)) / 864e5) : -1;
    var v = "keep", why = [];
    var arGap = isFinite(a14.ar) && a14.leads >= 15 ? aExp - a14.ar : 0;
    var m14 = a14.rev > 0 ? a14.pre / a14.rev : (a14.cost > 0 ? -1 : NaN);
    if (!mine.length) { v = "nodata"; }
    else if (age >= 0 && age < 3 && a3.spend < hi * 2) { v = "learn"; }
    else if (arGap >= 0.15) { v = "stop"; why.push("승인율 " + pct(a14.ar) + " (예상 " + pct(aExp) + "보다 " + Math.round(arGap * 100) + "%p 낮음)"); }
    else if (a14.cost >= hi * 6 && isFinite(m14) && m14 < 0) { v = "stop"; why.push("2주 순수익률 " + pct(m14) + " 적자"); }
    else if (a3.leads === 0 && a3.cost >= hi * 2) { v = "cut"; why.push("3일 광고비 " + won(a3.cost) + " · DB 0건 (끄기 기준 " + won(hi * 2) + ")"); }
    else {
      var c = a3.leads ? a3.cpl : Infinity, scaled = o.scaledAt ? Math.round((todayD - parse(o.scaledAt)) / 864e5) : 99;
      var fixed = o.fixedAt ? Math.round((todayD - parse(o.fixedAt)) / 864e5) : 99;
      var passDays = 0;
      for (var k = 1; k <= 7; k++) { var dd = ymd(addDays(todayD, -k)), dl = mine.filter(function (e) { return e.date === dd; }), ad = agg(dl, C); if (ad.leads && ad.cpl <= mid) passDays++; else break; }
      if (scaled <= 3 && c > hi) { v = "back"; why.push(scaled + "일 전 증액 후 DB당 " + won(c) + " > 한계 " + won(hi)); }
      else if (scaled < 3 && c <= hi) { v = "hold"; why.push("증액 " + scaled + "일차 · DB당 " + won(c)); }
      else if (c <= mid && a3.leads >= 10 && (!isFinite(a14.ar) || a14.ar >= aExp - 0.05)) {
        v = passDays >= 7 && a3.cost / 3 >= 100000 ? "expand" : "up";
        why.push("3일 DB당 " + won(c) + " ≤ 목표 " + won(mid) + " · DB " + a3.leads + "건" + (passDays ? " · 연속 합격 " + passDays + "일" : ""));
      }
      else if (c <= mid) { v = "keep"; why.push("목표 이하지만 DB " + a3.leads + "건으로 표본이 적음 → 예산 그대로 3일 더"); }
      else if (c <= hi) { v = "keep"; why.push("경계: DB당 " + won(c) + " (목표 " + won(mid) + " ~ 한계 " + won(hi) + ")"); }
      else if (c <= hi * 1.5 && fixed < 3) { v = "hold"; why.push("수정 " + fixed + "일차 관찰 · DB당 " + won(c)); }
      else if (c <= hi * 1.5 && fixed <= 14) { v = "stop"; why.push("수정 후 3일이 지나도 미달 (DB당 " + won(c) + " > 한계 " + won(hi) + ")"); }
      else if (c <= hi * 1.5) { v = "swap"; why.push("미달: DB당 " + won(c) + " > 한계 " + won(hi) + " (1.5배 " + won(hi * 1.5) + " 이내)"); }
      else { v = "stop"; why.push("크게 미달: DB당 " + (isFinite(c) ? won(c) : "DB 없음") + " > 한계의 1.5배 " + won(hi * 1.5)); }
    }
    return { o: o, v: v, V: VERDICT[v], why: why, a3: a3, a7: a7, a14: a14, hi: hi, mid: mid, age: age, ar: a14.ar, aExp: aExp };
  }

  /* 비는 자리를 채울 후보: 이미 돌리는 것 제외, 한계 DB당 광고비가 큰 순 */
  function nextPicks(data, running, C, n) {
    var pool = [].concat(data.picks || [], (data.merchants || []).filter(function (m) { return m.src === "mine"; }));
    var seen = {}, run = running.map(function (o) { return normName(o.name); });
    return pool.filter(function (m) {
      var k = normName(m.name); if (!k || seen[k]) return false; seen[k] = 1;
      return !run.some(function (r) { return r.indexOf(k) >= 0 || k.indexOf(r) >= 0; });
    }).map(function (m) { var a = (num(m.approve) || 70) / 100; return { m: m, hi: maxCPL(num(m.payout), a, C.marginMin / 100, C.wht) }; })
      .filter(function (x) { return x.hi > 0; }).sort(function (a, b) { return b.hi - a.hi; }).slice(0, n);
  }

  /* ───────── 세금 (개인 기준 추정) ─────────
     종합소득세 기본세율(2023년 귀속부터): 과세표준 구간별 누진세율 · 지방소득세 = 소득세의 10% */
  var BRACKETS = [[14e6, 0.06, 0], [50e6, 0.15, 1.26e6], [88e6, 0.24, 5.76e6], [150e6, 0.35, 15.44e6], [300e6, 0.38, 19.94e6], [500e6, 0.40, 25.94e6], [1e9, 0.42, 35.94e6], [Infinity, 0.45, 65.94e6]];
  function incomeTax(base) {
    if (base <= 0) return { tax: 0, rate: 0 };
    for (var i = 0; i < BRACKETS.length; i++) if (base <= BRACKETS[i][0]) return { tax: base * BRACKETS[i][1] - BRACKETS[i][2], rate: BRACKETS[i][1] };
    return { tax: 0, rate: 0 };
  }
  var BIZ = {
    free33: "3.3% 프리랜서(사업소득 원천징수 · 인적용역)",
    simple: "간이과세자",
    general: "일반과세자"
  };
  /* rev·spend는 연간 금액(또는 연환산). 결과도 연간. */
  function tax(rev, spend, C) {
    var vatOn = C.vat, adCost = spend * (vatOn ? 1.1 : 1), fixed = C.fixed * 12;
    var vat = 0, vatNote = "", vatHold = 0;
    if (C.biz === "general") {
      // 일반과세: 정산 시 부가세 10%를 따로 받고(내 돈 아님), 광고비에 낸 부가세는 돌려받음 → 비용은 부가세 빼고
      adCost = spend; vatHold = rev * 0.1; vat = Math.max(0, rev * 0.1 - (vatOn ? spend * 0.1 : 0));
      vatNote = "정산금과 별도로 받은 부가세 " + man(vatHold) + " 중 광고비 매입세액을 빼고 납부(1·7월). 순수익에서 빼지 않는 '맡아 둔 돈'";
    } else if (C.biz === "simple") {
      if (rev < 48e6) { vat = 0; vatNote = "간이과세자 연 매출 4,800만 원 미만 → 부가세 납부 면제"; }
      else { vat = Math.max(0, rev * 0.4 * 0.1 - spend * (vatOn ? 1.1 : 1) * 0.005); vatNote = "간이과세: 매출 × 업종 부가가치율(광고업 등 40% 가정) × 10% − 매입액 0.5% 공제. 연 매출 1억 400만 원 이상이면 일반과세 전환"; }
    } else {
      vatNote = "3.3% 인적용역 사업소득은 보통 부가세 면세(업종 코드에 따라 다를 수 있음)";
    }
    var income = rev - adCost - fixed - (C.biz === "simple" ? vat : 0);
    var deduct = 1.5e6 * (1 + C.deps) + C.extra;
    var base = Math.max(0, income - deduct), it = incomeTax(base), local = it.tax * 0.1, total = it.tax + local;
    var prepaid = C.biz === "free33" ? rev * 0.033 : 0;
    return { rev: rev, adCost: adCost, fixed: fixed, income: income, deduct: deduct, base: base, rate: it.rate, incomeTax: it.tax, local: local, total: total,
      prepaid: prepaid, due: total - prepaid, vat: vat, vatHold: vatHold, vatNote: vatNote,
      after: income - total, eff: income > 0 ? total / income : 0, biz: BIZ[C.biz] || BIZ.free33 };
  }

  /* ───────── 보고서 ───────── */
  function build(data, opt) {
    opt = opt || {};
    var C = cfg(data.settings), E = (data.entries || []).filter(function (e) { return e && e.date; });
    var todayD = parse(data.today || ymd(new Date())), yd = addDays(todayD, -1);
    var ops = (data.ops || []).filter(function (o) { return o && !o.stopped; });
    var live = ops.filter(function (o) { return o.launch; });
    var rows = live.map(function (o) { return judge(o, E, C, todayD); });
    var order = { stop: 0, back: 1, cut: 2, swap: 3, keep: 4, expand: 5, up: 6, hold: 7, learn: 8, nodata: 9 };
    rows.sort(function (a, b) { return order[a.v] - order[b.v]; });
    var free = rows.filter(function (r) { return r.v === "stop"; }).length + Math.max(0, C.slots - live.length);
    var picks = nextPicks(data, live, C, Math.max(free, 0));
    // 기간 합계
    var dayList = E.filter(function (e) { return e.date === ymd(yd); });
    var mFrom = new Date(todayD.getFullYear(), todayD.getMonth(), 1), yFrom = new Date(todayD.getFullYear(), 0, 1);
    var mList = E.filter(function (e) { var d = parse(e.date); return d >= mFrom && d <= todayD; });
    var yList = E.filter(function (e) { var d = parse(e.date); return d >= yFrom && d <= todayD; });
    var day = agg(dayList, C), mon = agg(mList, C), yr = agg(yList, C);
    var dim = new Date(todayD.getFullYear(), todayD.getMonth() + 1, 0).getDate(), passed = Math.max(1, todayD.getDate());
    var doy = Math.max(1, Math.round((todayD - yFrom) / 864e5) + 1);
    // 세금: 올해 누적을 연환산해 실효세율을 구하고, 이번 달 순수익에 적용
    var tYear = tax(yr.rev * 365 / doy, yr.spend * 365 / doy, C);
    var monPre = mon.rev - (C.biz === "general" ? mon.spend : mon.cost) - C.fixed;
    var monTax = Math.max(0, monPre) * tYear.eff + (C.biz === "simple" ? tYear.vat * passed / 365 : 0);
    var monPace = monPre / passed * dim;
    return { C: C, today: ymd(todayD), yday: ymd(yd), rows: rows, picks: picks, free: free, live: live.length, slots: C.slots,
      day: day, mon: mon, yr: yr, monPre: monPre, monTax: monTax, monAfter: monPre - monTax, monPace: monPace, monAfterPace: monPace * (1 - tYear.eff),
      tYear: tYear, VERDICT: VERDICT };
  }

  var CH = { meta: "메타", kakao: "카카오", danggeun: "당근", youtube: "유튜브", tiktok: "틱톡", naver_gfa: "네이버 GFA", naver_sa: "네이버 검색", google_sa: "구글 검색", native: "네이티브", google: "구글", naver: "네이버" };
  function text(R) {
    var L = [];
    L.push("📊 레퍼런스랩 일일 보고서 · " + R.today);
    L.push("");
    L.push("▶ 어제(" + R.yday.slice(5) + ") 광고비 " + man(R.day.cost) + " · 정산 " + man(R.day.rev) + " · DB " + R.day.leads + "건" + (R.day.leads ? " · DB당 " + man(R.day.cpl) : ""));
    L.push("▶ 이번 달 세전 순수익 " + man(R.monPre) + " → 세후 약 " + man(R.monAfter) + (R.C.goal ? " (목표 " + man(R.C.goal) + ")" : ""));
    L.push("   월말 예상 세전 " + man(R.monPace) + " / 세후 " + man(R.monAfterPace));
    L.push("▶ 세금 적립 권장(이번 달) " + man(R.monTax) + " · 실효세율 약 " + pct(R.tYear.eff) + (R.tYear.vatHold ? " · 부가세 맡아 둔 돈 별도" : ""));
    L.push("");
    L.push("▶ 운영 캠페인 " + R.live + "/" + R.slots + "칸");
    if (!R.rows.length) L.push("   게시한 캠페인이 없습니다. 앱 5단계에서 게시일을 저장하세요.");
    R.rows.forEach(function (r) {
      L.push(r.V[0] + " [" + r.V[1] + "] " + r.o.name + (r.o.ch ? " · " + (CH[r.o.ch] || r.o.ch) : ""));
      var s = "   3일 광고비 " + man(r.a3.cost) + " · DB " + r.a3.leads + (r.a3.leads ? " · DB당 " + man(r.a3.cpl) : "") + (isFinite(r.ar) ? " · 승인율 " + pct(r.ar) : "");
      L.push(s);
      if (r.why.length) L.push("   → " + r.why.join(" / "));
      if (r.v !== "learn" && r.v !== "nodata") L.push("   할 일: " + r.V[2]);
    });
    if (R.free > 0) {
      L.push("");
      L.push("▶ 리밸런싱: 빈자리 " + R.free + "칸");
      if (R.picks.length) R.picks.forEach(function (x, i) { L.push("   " + (i + 1) + ". " + x.m.name + " · 단가 " + man(num(x.m.payout)) + " · 한계 DB당 " + man(x.hi)); });
      else L.push("   후보가 없습니다. 1단계에서 네트워크 목록을 넣고 후보를 담으세요.");
    }
    L.push("");
    L.push("※ 세금은 추정치(" + R.tYear.biz + "). 신고 전 세무사 확인.");
    return L.join("\n");
  }

  return { build: build, text: text, tax: tax, incomeTax: incomeTax, judge: judge, agg: agg, cfg: cfg, man: man, won: won, BRACKETS: BRACKETS, BIZ: BIZ, VERDICT: VERDICT };
});
