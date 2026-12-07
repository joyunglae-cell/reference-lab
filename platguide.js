/* 4단계 광고 제작: 플랫폼별 셋팅 체크리스트 (광고 관리자에서 누르는 순서대로)
   숫자({daily}{cap}{cpc})는 단가·승인율로 계산한 값, 타겟({age}{gender}{region})은 3단계 타겟팅 값으로 채움.
   메뉴 이름은 매체 업데이트로 조금씩 바뀔 수 있습니다. */
(function () {
  "use strict";
  var L = window.Lab, $ = L.$, esc = L.esc;
  var G = {
    meta: ["메타 광고 관리자", [
      "비즈니스 설정에서 광고 계정 · 결제 수단 · 데이터세트(픽셀)가 연결됐는지 확인",
      "이벤트 관리자 → 픽셀 + 전환 API를 브릿지 페이지에 연결 → '테스트 이벤트'에서 Lead 이벤트가 찍히는지 확인",
      "광고 관리자 → 만들기 → 캠페인 목표 '판매'(브릿지 Lead 전환) → 수동 캠페인",
      "캠페인 예산은 끄고 광고 세트 예산(ABO) · 광고 세트 2개로 테스트",
      "광고 세트: 전환 위치 '웹사이트' · 성과 목표 '전환수 최대화' · 이벤트 Lead · 일 예산 {daily}",
      "타겟: 연령 {age} · 성별 {gender} · 지역 {region} · Advantage+ 타겟(관심사는 '제안'으로만) · 기존 신청자 제외",
      "게재 위치 Advantage+(자동) · 무효 DB가 많으면 오디언스 네트워크 제외",
      "광고: 같은 이미지·영상 + 첫 문장(제목)만 다른 소재 3개 · 헤드라인 '{title}' · URL에 UTM(utm_source=meta)",
      "CTA '더 알아보기' · 6단계 '게시 전 검토' 통과 후 게시 → 5단계에 게시일 저장",
      "게시 후 3일은 예산·타겟·소재 수정 금지 (학습)"
    ]],
    kakao: ["카카오모먼트", [
      "카카오비즈니스 → 광고 계정 · 비즈니스 인증 · 광고 캐시 충전 확인",
      "카카오 픽셀&SDK 만들기 → 브릿지 페이지에 설치 → 전환 이벤트 수집 확인",
      "캠페인 만들기 → 디스플레이 → 목표 '전환'",
      "광고그룹: 연령 {age} · 성별 {gender} · 지역 {region} · 일 예산 {daily}",
      "입찰: 전환 최적화 (데이터가 쌓이기 전엔 CPC 수동 {cpc} 이하)",
      "소재: 이미지 네이티브 1:1·2:1 · 문구 2~3안(제목 '{title}')",
      "디스플레이에서 이긴 카피만 비즈보드 캠페인으로 따로 셋팅 (오브젝트 이미지 + 2줄 카피)",
      "심사 1~2영업일 고려해 게시 → 5단계에 게시일 저장"
    ]],
    danggeun: ["당근 광고(전문가 모드)", [
      "당근 비즈프로필 → 광고 → 전문가 모드 선택",
      "광고 목표: 웹사이트 방문(전환) · 연결 주소는 브릿지 페이지 + UTM(utm_source=daangn)",
      "지역: 동네 2~3곳을 광고 그룹별로 나눠 비교 ({region})",
      "예산: 그룹당 일 {daily} · 기간 7일",
      "소재: 폰으로 찍은 실사 사진 1장 · 제목 28자 이내 '{title}' · 광고 티 덜 나게",
      "3일 뒤 동네별 DB당 광고비 비교 → 진 동네 끄고 이긴 동네 예산 이동"
    ]],
    youtube: ["구글 애즈 (유튜브 디맨드젠)", [
      "구글 애즈 → 목표 → 전환 액션(리드·양식 제출) 만들기 → GTM으로 브릿지에 태그 설치",
      "새 캠페인 → 목표 '리드' → 캠페인 유형 '디맨드젠'",
      "예산 일 {daily} · 입찰 '전환수 최대화' → 안정되면 타겟 CPA {cap}",
      "타겟: 연령 {age} · 성별 {gender} · 지역 {region} + 맞춤 세그먼트(검색어 '{keyword}') 1개",
      "소재: 쇼츠 9:16 영상 + 이미지 · 광고 제목 5개(첫 번째 '{title}') · 설명 5개",
      "최소 2주는 학습 · 그 전에 끄거나 크게 바꾸지 않기"
    ]],
    tiktok: ["틱톡 광고 관리자", [
      "이벤트 → 웹 이벤트 → 틱톡 픽셀을 브릿지에 설치 → '양식 제출' 이벤트 확인",
      "캠페인 목표 '웹사이트 전환'(또는 리드 생성)",
      "광고그룹: 자동 타겟팅 + 연령 {age} · 일 예산 {daily} · 최저 비용 → 안정 후 비용 상한 {cap}",
      "광고: 폰으로 찍은 UGC 9:16 영상 3~5개 · 첫 2초 큰 자막 · 음성 내레이션",
      "7일마다 새 소재 1~2개 추가(피로 빠름)"
    ]],
    naver_gfa: ["네이버 성과형 디스플레이(GFA)", [
      "GFA 광고 계정 → 전환 추적 스크립트를 브릿지에 설치",
      "캠페인 목적 '웹사이트 전환'",
      "광고그룹: 지면(스마트채널 · 피드)별로 나눠 만들기 · 연령 {age} · 성별 {gender} · 일 예산 {daily}",
      "소재: 정보성 배너 · 숫자 강조 · 제목 '{title}'",
      "5~7일 뒤 지면별 DB당 광고비 비교"
    ]],
    naver_sa: ["네이버 검색광고", [
      "검색광고 계정 → 파워링크 캠페인 만들기",
      "광고그룹: 세부 키워드 20~30개('{keyword}' 중심 롱테일) · 입찰 CPC {cpc} 이하 · 지역 {region}",
      "광고 문안: 제목에 키워드 + 혜택 숫자 · 확장 소재(전화·추가 제목) 등록",
      "전환 추적(프리미엄 로그분석) 스크립트 설치",
      "매일 검색어 보고서 → 관련 없는 검색어는 제외 키워드로"
    ]],
    google_sa: ["구글 검색 광고", [
      "새 캠페인 → 목표 '리드' → 검색 · 디스플레이 네트워크 확장 끄기",
      "키워드 20~30개(구문·일치) · CPC {cpc} 이하 · 지역 {region}",
      "반응형 검색 광고: 제목 15개(첫 번째 '{title}') · 설명 4개",
      "전환 태그 설치 · 검색어 보고서로 제외 키워드 매일 정리"
    ]]
  };
  G.native = ["네이티브(기사형) 매체", [
    "매체사 광고 계정 · 전환 스크립트(또는 UTM 기준 집계) 준비",
    "기사형 제목 '{title}' · 썸네일은 실사 사진",
    "일 예산 {daily} · CPC {cpc} 이하",
    "[광고] 표기 · 과장 표현 금지"
  ]];
  var GEN = { all: "전체", f: "여성", m: "남성" };
  function key(id) { var w = L.flow && L.flow.work ? L.flow.work() : null; return ((w && w.name) || "기본") + "|" + id; }
  function render(id, ctx) {
    var box = $("stGuide"); if (!box) return;
    var g = G[id]; if (!g) { box.hidden = true; return; }
    box.hidden = false;
    var w = L.flow && L.flow.work ? L.flow.work() : null, tg = (w && w.tgt) || {};
    var f = L.studio && L.studio.filler ? L.studio.filler(id, ctx) : function (s) { return s; };
    var title = ($("mkTitle") && $("mkTitle").value) || "";
    var fill = function (s) {
      s = s.replace(/\{gender\}/g, GEN[tg.gender] || "전체").replace(/\{region\}/g, tg.region || "전국").replace(/\{title\}/g, title || "고른 제목");
      if (tg.ageMin && tg.ageMax) s = s.replace(/\{age\}/g, tg.ageMin + "~" + tg.ageMax + "세");
      return f(s);
    };
    var done = (L.store.get("pguide", {}) || {})[key(id)] || [], n = g[1].filter(function (_, i) { return done[i]; }).length;
    box.innerHTML = '<div class="row between"><h3 class="sub">' + esc(g[0]) + ' 셋팅 체크리스트 <small class="muted">광고 관리자에서 누르는 순서대로 · 숫자·타겟은 내 캠페인 값</small></h3><span class="pill ' + (n === g[1].length ? "good" : "none") + '">' + n + "/" + g[1].length + "</span></div>" +
      '<ol class="pglist">' + g[1].map(function (s, i) {
        return '<li><label><input type="checkbox" data-pg="' + i + '"' + (done[i] ? " checked" : "") + "> <span>" + esc(fill(s)) + "</span></label></li>";
      }).join("") + "</ol>" +
      '<p class="note">메뉴 이름은 매체 업데이트로 조금씩 바뀔 수 있습니다. 타겟 값은 3단계 \'타겟팅 설정\'에서 바꿀 수 있습니다.' + (tg.ageMin ? "" : ' <a href="#" data-view="landing">타겟팅 설정하기 →</a>') + "</p>";
  }
  /* 전략 가이드 → 채널 셋팅: 모든 플랫폼 순서 (숫자는 일반 표기) */
  function renderAll() {
    var box = $("pgAll"); if (!box) return;
    var gen = function (s) { return s.replace(/\{daily\}/g, "셋팅 카드의 일 예산").replace(/\{cap\}/g, "목표 DB당 광고비").replace(/\{cpc\}/g, "셋팅 카드의 최대 CPC").replace(/\{age\}/g, "인정 연령").replace(/\{gender\}/g, "조건대로").replace(/\{region\}/g, "타겟 지역").replace(/\{keyword\}/g, "핵심 키워드").replace(/\{title\}/g, "고른 제목"); };
    box.innerHTML = '<h3 class="sub"><span class="gno">✓</span>플랫폼별 셋팅 순서 <small class="muted">4단계에서는 내 숫자·타겟으로 채워진 체크리스트로 나옵니다</small></h3>' +
      Object.keys(G).map(function (k) { return '<details class="rowsbox"><summary><b>' + esc(G[k][0]) + "</b> · " + G[k][1].length + "단계</summary><ol class=\"steps\">" + G[k][1].map(function (s) { return "<li>" + esc(gen(s)) + "</li>"; }).join("") + "</ol></details>"; }).join("");
  }
  function init() {
    renderAll();
    document.addEventListener("change", function (e) {
      var i = e.target && e.target.dataset && e.target.dataset.pg; if (i == null) return;
      var id = L.studio && L.studio.current ? L.studio.current() : ""; if (!id) return;
      var all = Object.assign({}, L.store.get("pguide", {}) || {}), k = key(id), arr = (all[k] || []).slice();
      arr[+i] = e.target.checked; all[k] = arr; L.store.set("pguide", all);
      var p = $("stGuide").querySelector(".pill"), g = G[id], n = g[1].filter(function (_, j) { return arr[j]; }).length;
      if (p) { p.textContent = n + "/" + g[1].length; p.className = "pill " + (n === g[1].length ? "good" : "none"); }
    });
  }
  L.platguide = { render: render, G: G };
  (L.extraInits = L.extraInits || []).push(init);
})();
