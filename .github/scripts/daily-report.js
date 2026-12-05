/* 매일 아침 텔레그램 일일 보고서 (GitHub Actions에서 실행 · PC가 꺼져 있어도 동작)
   - 내 비공개 Gist(reflab-data.json)에서 앱 기록을 읽어 앱과 같은 엔진(report.js)으로 보고서를 만들고 텔레그램으로 보냅니다.
   - 필요한 저장소 Secrets: GIST_TOKEN(Gists 읽기), TG_TOKEN(봇 토큰), TG_CHAT(대화 ID) · 선택: GIST_ID
   - 공개 저장소의 실행 기록(로그)은 누구나 볼 수 있으므로, 보고서 내용·금액은 로그에 절대 출력하지 않습니다. */
"use strict";
const path = require("path");
const Report = require(path.join(__dirname, "..", "..", "report.js"));
const GH = process.env.GITHUB_API || "https://api.github.com";
const TG = process.env.TG_API || "https://api.telegram.org";
const FILE = "reflab-data.json";

function need(k) { const v = (process.env[k] || "").trim(); if (!v) { console.log("::error::저장소 Secrets에 " + k + "가 없습니다."); process.exit(1); } return v; }
async function gh(p, token) {
  const r = await fetch(GH + p, { headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "reflab-daily-report" } });
  if (!r.ok) throw new Error("GitHub API " + r.status + " (GIST_TOKEN 권한·만료를 확인하세요)");
  return r.json();
}
function seoulToday() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return g("year") + "-" + g("month") + "-" + g("day");
}
async function sendTelegram(token, chat, text) {
  const chunks = [];
  let rest = text;
  while (rest.length > 3800) { const cut = rest.lastIndexOf("\n", 3800); chunks.push(rest.slice(0, cut > 0 ? cut : 3800)); rest = rest.slice(cut > 0 ? cut + 1 : 3800); }
  chunks.push(rest);
  for (const c of chunks) {
    const r = await fetch(TG + "/bot" + token + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text: c, disable_web_page_preview: true }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw new Error("텔레그램 전송 실패 " + r.status + " (TG_TOKEN·TG_CHAT 확인, 봇에게 먼저 메시지를 보냈는지 확인)");
  }
  return chunks.length;
}
(async () => {
  const token = need("GIST_TOKEN"), tgToken = need("TG_TOKEN"), tgChat = need("TG_CHAT");
  let id = (process.env.GIST_ID || "").trim();
  if (!id) {
    for (let page = 1; page <= 5 && !id; page++) {
      const list = await gh("/gists?per_page=100&page=" + page, token);
      const hit = list.find((g) => g.files && g.files[FILE]);
      if (hit) id = hit.id;
      if (list.length < 100) break;
    }
  }
  if (!id) throw new Error("reflab-data.json Gist를 찾지 못했습니다. 앱 설정에서 GitHub 연결을 먼저 켜세요.");
  const g = await gh("/gists/" + id, token);
  const f = g.files[FILE];
  let raw = f.content;
  if (f.truncated && f.raw_url) raw = await (await fetch(f.raw_url, { headers: { Authorization: "Bearer " + token } })).text();
  const keys = (JSON.parse(raw) || {}).keys || {};
  const v = (k, d) => (keys[k] && keys[k].v != null ? keys[k].v : d);
  const data = { entries: v("entries", []), ops: v("ops", []), picks: v("picks", []), merchants: v("merchants", []), settings: v("settings", {}), today: seoulToday() };
  const text = Report.text(Report.build(data));
  const n = await sendTelegram(tgToken, tgChat, text);
  console.log("텔레그램 일일 보고서를 보냈습니다 (메시지 " + n + "개).");
})().catch((e) => { console.log("::error::" + e.message); process.exit(1); });
