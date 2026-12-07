/* 3단계 광고·랜딩 분석: 타겟팅 설정 + 자동 최적 타겟팅
   - 규칙 기반이라 AI 한도와 상관없이 언제나 바로 됩니다.
   - 저장한 타겟팅은 4단계(인정 연령·셋팅 카드)와 5~6단계(게시 전 검토 기본값)로 이어집니다. */
(function () {
  "use strict";
  var L = window.Lab, D = L.D, $ = L.$, esc = L.esc;
  /* 업종별 출발점: 전환이 가장 많이 나는 핵심 연령대 · 관심사 · 메모 */
  var BASE = {
    insurance: [30, 59, "all", "보험, 재테크, 육아", "보험 가입 여력이 있는 30~50대 중심. 메타는 어드밴티지+ 넓게, 연령만 제한"],
    rental: [28, 55, "all", "인테리어, 주방가전, 신혼", "신혼·이사 수요. 렌탈료 비교 관심층. 카카오·메타"],
    legal: [30, 59, "all", "대출, 신용, 재테크", "민감 업종: 관심사 타깃이 제한될 수 있어 넓게. 검색 광고 키워드 중심 권장"],
    startup: [30, 55, "all", "창업, 프랜차이즈, 자영업", "자본 여력 있는 30~50대. 상권(지역) 관심 높음"],
    education: [25, 49, "all", "자격증, 취업, 이직", "이직·재취업 준비층. 저녁·주말 반응 높음"],
    telecom: [25, 59, "all", "인터넷, IPTV, 이사", "이사·약정 만료 시점. 지역 제한 없는 전국"],
    home: [28, 55, "all", "인테리어, 이사, 리모델링", "지역 기반: 시공 가능 지역만. 당근 동네 2~3곳"],
    health: [30, 59, "f", "건강, 다이어트, 영양제", "여성 비중 높은 편이지만 남녀 테스트 후 결정"],
    local: [20, 49, "all", "운동, 필라테스, 헬스", "매장 반경 3~5km. 당근 동네 광고가 가장 효율적"],
    medical: [25, 54, "all", "건강, 미용, 병원", "의료광고 심의 필수. 넓게, 표현 보수적으로"]
  };
  var PLAT = {
    meta: "메타: 어드밴티지+ 타겟(넓게)에서 연령·지역만 지정 → 관심사는 '제안'으로만. 전환 맞춤 타겟(기존 신청자) 제외",
    kakao: "카카오: 연령·성별 + 관심사 카테고리 1~2개. 비즈보드는 넓게 시작",
    danggeun: "당근: 지역(동네) 2~3곳을 광고 그룹별로 나눠 비교 · 반경 좁게",
    youtube: "유튜브(디맨드젠): 연령 + 맞춤 세그먼트(검색 키워드 기반) 1개",
    tiktok: "틱톡: 자동 타겟팅 + 연령만. 관심사 겹치지 않기",
    naver_gfa: "네이버 GFA: 연령·성별 + 관심사 1~2개, 지면별 그룹 분리",
    naver_sa: "네이버 검색: 키워드가 타겟. 세부 키워드 20~30개, 지역 제한",
    google_sa: "구글 검색: 키워드 + 지역. 디스플레이 확장 끄기"
  };
  function work() { return L.flow && L.flow.work ? L.flow.work() : null; }
  function ageFrom(text) {
    var m = String(text || "").match(/(?:만\s*)?(\d{2})\s*(?:세)?\s*[~\-]\s*(\d{2})\s*세/);
    if (m) return [+m[1], +m[2]];
    var lo = String(text || "").match(/(?:만\s*)?(\d{2})\s*세\s*이상/), hi = String(text || "").match(/(\d{2})\s*세\s*(?:이하|미만)/);
    return lo || hi ? [lo ? +lo[1] : 0, hi ? +hi[1] : 0] : null;
  }
  function regionFrom(text) {
    var m = String(text || "").match(/(서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주|수도권)[^\n,.]{0,12}(?:한정|만|지역|거주)/);
    return m ? m[0].replace(/\s+/g, " ") : "";
  }
  /* 자동 최적 타겟팅 */
  function auto() {
    var w = work() || {}, catId = ($("lpCat") && $("lpCat").value) || w.cat || "", cat = L.catById(catId);
    var text = [w.media, w.page, $("lpTerms") && $("lpTerms").value, $("lpText") && $("lpText").value].join("\n");
    var b = BASE[catId] || [25, 59, "all", cat ? cat.keywords.slice(0, 4).join(", ") : "", "넓게 시작해 데이터로 좁히기"];
    var ok = ageFrom(text), lo = b[0], hi = b[1], why = [];
    if (ok) {
      if (ok[0]) lo = Math.max(lo, ok[0]); if (ok[1]) hi = Math.min(hi, ok[1]);
      if (lo > hi) { lo = ok[0] || lo; hi = ok[1] || hi; }
      why.push("캠페인 인정 연령 " + (ok[0] || "?") + "~" + (ok[1] || "?") + "세 안에서 전환이 많은 구간으로 좁힘");
    } else why.push("업종 기준 핵심 연령대(인정 연령을 확인하면 자동으로 맞춤)");
    var region = regionFrom(text) || (catId === "local" || catId === "home" ? "매장·시공 가능 지역 반경 3~5km" : "전국");
    var excl = ["기존 신청자(전환 맞춤 타겟)", "인정 연령 밖"];
    if (/중복/.test(text)) excl.push("중복 신청 가능성(최근 30일 방문자)");
    var t = { ageMin: lo, ageMax: hi, gender: b[2], region: region, interest: b[3], exclude: excl.join(", "),
      time: catId === "legal" || catId === "insurance" ? "전체 (학습 후 성과 낮은 심야만 제외)" : "전체", mode: "broad", note: b[4], why: why, auto: true };
    fill(t); save(t, true);
  }
  function fill(t) {
    if (!$("tgAgeMin")) return;
    $("tgAgeMin").value = t.ageMin || ""; $("tgAgeMax").value = t.ageMax || ""; $("tgGender").value = t.gender || "all"; $("tgMode").value = t.mode || "broad";
    $("tgRegion").value = t.region || ""; $("tgInterest").value = t.interest || ""; $("tgExclude").value = t.exclude || ""; $("tgTime").value = t.time || "";
    renderTips(t);
  }
  function read() {
    return { ageMin: +$("tgAgeMin").value || 0, ageMax: +$("tgAgeMax").value || 0, gender: $("tgGender").value, mode: $("tgMode").value, region: $("tgRegion").value.trim(),
      interest: $("tgInterest").value.trim(), exclude: $("tgExclude").value.trim(), time: $("tgTime").value.trim() };
  }
  function save(t, isAuto) {
    t = t || read();
    if (L.flow && L.flow.patch && work()) L.flow.patch({ tgt: t });
    else L.store.set("tgtDraft", t);
    if ($("stAge") && t.ageMin && t.ageMax) $("stAge").value = t.ageMin + "~" + t.ageMax;
    renderTips(t);
    L.toast(isAuto ? "최적 타겟팅을 채웠습니다 · 4단계 셋팅과 게시 전 검토에 이어집니다" : "타겟팅을 저장했습니다");
  }
  function renderTips(t) {
    var box = $("tgTips"); if (!box) return;
    var w = work() || {}, best = w.platform || w.best || "meta", ok = ageFrom([w.media, $("lpTerms") && $("lpTerms").value].join(" "));
    var warn = ok && t.ageMin && t.ageMax && ((ok[0] && t.ageMin < ok[0]) || (ok[1] && t.ageMax > ok[1])) ? '<li class="no">타겟 연령이 캠페인 인정 연령(' + ok[0] + "~" + ok[1] + "세)을 벗어납니다. 벗어난 DB는 무효 처리될 수 있습니다.</li>" : "";
    var many = String(t.interest || "").split(/[,·]/).filter(function (x) { return x.trim(); }).length > 4 && t.mode === "interest" ? '<li class="tip2">관심사를 5개 이상 겹치면 너무 좁아집니다. 3개 이하 또는 넓게(광범위)와 비교하세요.</li>' : "";
    box.innerHTML = '<ul class="checks">' + warn + many +
      (t.note ? '<li class="tip2">' + esc(t.note) + "</li>" : "") +
      (t.why ? t.why.map(function (x) { return '<li class="ok">' + esc(x) + "</li>"; }).join("") : "") +
      '<li class="tip2"><b>' + esc(L.chName[best] || best) + "</b> — " + esc(PLAT[best] || PLAT.meta) + "</li>" +
      '<li class="tip2">원칙: 처음엔 <b>넓게(연령·지역만)</b> 시작 → 7일 뒤 성과 좋은 연령·성별로 좁히기. 처음부터 관심사를 쌓으면 학습이 느려집니다.</li></ul>';
  }
  function init() {
    if (!$("tgBox")) return;
    $("tgAuto").addEventListener("click", auto);
    $("tgSave").addEventListener("click", function () { save(null, false); });
    var w = work(); if (w && w.tgt) fill(w.tgt); else renderTips(read());
    L.on("work", function () { var x = work(); if (x && x.tgt) fill(x.tgt); });
  }
  L.target = { auto: auto, read: read, PLAT: PLAT, BASE: BASE, ageFrom: ageFrom };
  (L.extraInits = L.extraInits || []).push(init);
})();
