// 이로운 밥상 — 화면 흐름
// 첫 화면 → 처음 설정(3단계) → 홈 → 말한 내용 확인 → 추천 3개 → 재료 준비 → 요리 모드 (+ 기다림·오류)
// 건강 정보(지병)는 서버에 저장하지 않고 이 기기(localStorage)에만 둔다.
import { dishIcon, ingIcon, iconUrl } from "/food-icons.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
// 예전 결과에 남은 "으깰 수 있어요" 말투 → "으깨 먹어요"
const direct = (t) => String(t).replace(/씹을 수 있어요/g, "씹어 먹어요").replace(/으깰 수 있어요/g, "으깨 먹어요");

// ---------- 상태 ----------
const STAGES = [
  { no: 1, label: "약한 이로 씹어 먹어요", short: "약한 이 단계", hint: "나물·조림은 괜찮아요" },
  { no: 2, label: "잇몸으로 으깨 먹어요", short: "잇몸 단계", hint: "두부·계란찜이 편해요" },
  { no: 3, label: "혀로 으깨 먹어요", short: "혀 단계", hint: "죽·미음이 편해요" },
];
const AGES = [["50-64", "50~64세"], ["65-74", "65~74세"], ["75-84", "75~84세"], ["85+", "85세 이상"]];
// 나이는 '몇 년생'으로 고른다 (연령대보다 바로 떠올리기 쉬움). 영양 기준표는 나이대로 되어 있어 연도로 나이대를 계산한다
const THIS_YEAR = new Date().getFullYear();
const BIRTHS = Array.from({ length: THIS_YEAR - 40 - 1925 + 1 }, (_, k) => THIS_YEAR - 40 - k); // 40세 ~ 1925년생
const ageOf = (birth) => THIS_YEAR - Number(birth);
const bandOf = (birth) => { const a = ageOf(birth); return a >= 85 ? "85+" : a >= 75 ? "75-84" : a >= 65 ? "65-74" : "50-64"; };
const SEXES = [["f", "여자"], ["m", "남자"]];
const CONDS = [
  ["hypertension", "고혈압", "cond_고혈압", "pink"],
  ["diabetes", "당뇨", "cond_당뇨", "sky"],
  ["dyslipidemia", "고지혈증", "cond_고지혈증", "butter"],
  ["none", "없어요", "cond_없어요", "mint"],
];
const TODAYS = [["ok", "괜찮아요"], ["indigestion", "소화 안 돼요"], ["sleep", "잠 못 잤어요"]];
const MENUS = [["된장찌개", "butter"], ["계란찜", "peach"], ["시금치나물", "mint"]];
const TILE_COLORS = ["mint", "peach", "butter", "sky", "pink"];
const TIPS = [
  "찹쌀가루를 넣으면 국물이 걸쭉해져요.",
  "시금치는 1분 데치면 잇몸으로도 으깨져요.",
  "고기는 결 반대로 썰면 더 부드러워요.",
  "국물은 건더기 위주로 드시면 덜 짜요.",
];

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 못 해도 이번엔 계속 쓴다 */ } },
};

// 글자 크기: 이 폰에 기억 (보통 1 · 크게 1.15 · 아주 크게 1.3)
const FS_KEY = "vg-font";
function setFont(v, save) {
  const ok = ["1", "1.15", "1.3"].includes(String(v)) ? String(v) : "1";
  document.documentElement.style.setProperty("--fs", ok);
  $$("#fs-btns button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fs === ok)));
  if (save) store.set(FS_KEY, ok);
  const t = $("#intro-fs-text");
  if (t) t.textContent = ok === "1" ? "글자 크게 보기" : ok === "1.15" ? "글자 더 크게 보기" : "글자 보통으로";
}
setFont(store.get(FS_KEY, "1"), false);
$$("#fs-btns button").forEach((b) => b.addEventListener("click", () => setFont(b.dataset.fs, true)));
$("#intro-fs").addEventListener("click", () => {
  const now = String(store.get(FS_KEY, "1"));
  setFont(now === "1" ? "1.15" : now === "1.15" ? "1.3" : "1", true);
});

const state = {
  profile: (() => { // { stage, age, sex, conditions[] }
    // 저장된 값이 깨졌거나 예전 형식이면 앱이 빈 화면으로 멈추므로, 고칠 수 있는 건 고치고 안 되면 처음 설정부터
    const p = store.get("vg-profile", null);
    if (!p || typeof p !== "object" || ![1, 2, 3].includes(Number(p.stage))) return null;
    p.stage = Number(p.stage);
    if (p.age === "75+") p.age = "75-84"; // 나이대를 넷으로 나누기 전에 저장한 값
    if (p.birth && !BIRTHS.includes(Number(p.birth))) p.birth = null;
    if (p.birth) p.age = bandOf(p.birth); // 연도가 있으면 나이대는 늘 연도에서
    if (!AGES.some(([k]) => k === p.age)) p.age = null;
    if (!SEXES.some(([k]) => k === p.sex)) p.sex = null;
    const conds = Array.isArray(p.conditions) ? p.conditions : typeof p.conditions === "string" ? [p.conditions] : [];
    p.conditions = conds.filter((c) => CONDS.some(([k]) => k === c));
    return p;
  })(),
  draft: null,
  page: 1,
  today: "ok",
  mode: "food",
  text: "",
  words: [],
  items: [],
  recipe: null,
  step: 0,
  voice: true,
  lastAction: null,
  abort: null,
};

// ---------- 공통 ----------
// 휴대폰 '뒤로' 버튼: 앱 밖으로 나가 버리지 않고 앱 안의 앞 화면으로 (요리 중 → 준비, 준비 → 고르기 …)
let fromBack = false;
const current = () => document.querySelector("[data-screen]:not([hidden])")?.dataset.screen;
function show(name) {
  if (name !== "wait") clearInterval(waitTimer);
  const prev = current();
  document.querySelectorAll("[data-screen]").forEach((s) => (s.hidden = s.dataset.screen !== name));
  window.scrollTo(0, 0);
  if (name !== "cook") stopSpeaking();
  window.dispatchEvent(new CustomEvent("screen", { detail: name })); // 배경 음악 바 옮기기·말하기 화면에서 멈추기
  if (!fromBack && prev !== name) {
    if (name === "intro" || name === "home") history.replaceState({ s: name }, "");
    else history.pushState({ s: name }, "");
  }
}
window.addEventListener("popstate", () => {
  fromBack = true;
  try {
    const cur = current();
    if (cur === "cook") { closeCook(); show("prep"); }
    else if (cur === "prep") prepBack();
    else if (cur === "my") openHome();
    else if (cur === "wait") { state.abort?.abort(); openHome(); }
    else if (cur === "setup") (state.edit ? openHome() : openIntro());
    else if (cur === "intro" || cur === "home") history.back();
    else openHome();
  } finally {
    fromBack = false;
  }
});
document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (!go) return;
  if (go.dataset.go === "home") openHome();
  else show(go.dataset.go);
});

// 받침에 맞는 조사: josa("된장국", "을/를") → "된장국을". "으로/로"는 ㄹ받침이면 "로".
function josa(word, pair) {
  const w = String(word).replace(/[\s)’'"]+$/, "");
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  const has = c >= 0 && c < 11172 && c % 28 !== 0;
  const [a, b] = pair.split("/");
  if (pair === "으로/로") return `${word}${has && c % 28 !== 8 ? "으로" : "로"}`;
  return `${word}${has ? a : b}`;
}
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return n;
}
// "저염간장"과 "간장", "다진 마늘"과 "마늘"을 같은 재료로 본다
const flatName = (n) => String(n).replace(/\s|\(.*?\)/g, "").replace(/^(저염|다진|으깬|국물용|볶은|삶은|생|건|말린)/, "");
const sameIng = (a, b) => { const x = flatName(a), y = flatName(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
const SEASON = /^(찬|따뜻한|끓는)?물$|육수|소금|간장|된장|고추장|설탕|식초|기름|참깨|깨$|후추|후춧가루|고춧가루|마늘|생강|맛술|청주|꿀|물엿|올리고당|요리당|액젓|매실|레몬즙|전분|녹말|찹쌀가루|쌀가루|가루$|소스|케첩|마요네즈|머스터드|버터|점도|응고제/;
const img = (icon, alt = "") => el("img", { src: iconUrl(icon), alt, loading: "lazy", draggable: "false" });
const artBox = (icon, color, cls = "") => el("div", { class: `art-box ${color} ${cls}` }, el("div", { class: "art" }, img(icon)));

// 고른 버튼을 다시 그리면 키보드 초점이 사라진다 → 다시 그린 뒤 같은 자리의 버튼으로 초점을 돌려준다
function keepFocus(render) {
  const a = document.activeElement;
  const host = a && a !== document.body ? a.parentElement : null;
  const idx = host ? [...host.children].indexOf(a) : -1;
  const hostId = host?.id;
  render();
  if (hostId && !document.body.contains(a)) document.getElementById(hostId)?.children[idx]?.focus({ preventScroll: true });
}
function chipGroup(box, options, isOn, onPick, cls = "chip") {
  box.replaceChildren(
    ...options.map(([value, label]) =>
      el("button", { type: "button", class: cls + (isOn(value) ? " on" : ""), "aria-pressed": String(isOn(value)), onclick: () => keepFocus(() => onPick(value)) }, label),
    ),
  );
}

// 마스코트 그림 채우기 (첫 화면·기다림·오류)
function fillMascots() {
  document.querySelectorAll(".art[data-mood]").forEach((a) => {
    if (!a.firstChild) a.append(img(`mascot_${a.dataset.mood}`));
  });
}

// ---------- 0. 첫 화면 ----------
// 이미 설정을 마친 분은 첫 화면에서 '시작하기'를 누르면 바로 홈으로
$("#intro-start").addEventListener("click", () => (state.profile ? openHome() : openSetup(1, false)));
// 로고를 누르면 첫 화면으로
document.querySelectorAll("[data-home-logo]").forEach((a) => a.addEventListener("click", (e) => {
  e.preventDefault();
  closeCook?.();
  openIntro();
}));
// 처음 화면: 이미 설정한 분에게는 '내 정보 처음부터 다시 정하기'도 보여 준다
function openIntro() {
  $("#intro-reset").hidden = !state.profile;
  show("intro");
}
$("#intro-reset").addEventListener("click", () => openSetup(1, false, true));

// ---------- 1. 처음 설정 (씹는 힘 → 나이·성별 → 지병) ----------
function renderSetup() {
  const d = state.draft;
  const p = state.page;
  document.querySelectorAll(".setup-page").forEach((x) => (x.hidden = Number(x.dataset.page) !== p));
  // 고치기 모드: 홈의 '내 정보'에서 한 항목만 바꾸러 온 경우. 단계 표시 없이 바로 저장
  document.querySelector(".steps-bar").hidden = state.edit;
  $("#setup-bar").style.width = `${(p / 3) * 100}%`;
  $("#setup-count").textContent = `${p} / 3`;
  $("#setup-back").hidden = p === 1 && !state.profile;
  $("#setup-back").textContent = state.edit ? "바꾸지 않고 돌아가기" : "이전";

  $("#stage-list").replaceChildren(
    ...STAGES.map((s) =>
      el("button", { type: "button", class: "stage" + (d.stage === s.no ? " on" : ""), "aria-pressed": String(d.stage === s.no),
        onclick: () => { d.stage = s.no; keepFocus(renderSetup); } },
        el("span", { class: "ic-wrap" }, img(`mouth_${s.no}`)), // 입 상태 그림: 약한 이 · 틀니(잇몸) · 혀
        el("span", {}, el("strong", {}, s.label), el("small", {}, s.hint))),
    ),
  );
  // 몇 년생: 휴대폰의 돌려서 고르는 목록(익숙함). 예전에 나이대만 저장했으면 그 가운데 연도를 먼저 보여 줌
  const sel = $("#birth-select");
  if (!sel.options.length) {
    sel.append(el("option", { value: "" }, "눌러서 고르기"), ...BIRTHS.map((y) => el("option", { value: String(y) }, `${y}년생`)));
    sel.addEventListener("change", () => {
      d.birth = sel.value ? Number(sel.value) : null;
      d.age = d.birth ? bandOf(d.birth) : null;
      renderSetup();
    });
  }
  sel.value = d.birth ? String(d.birth) : "";
  $("#birth-age").textContent = d.birth ? `만 ${ageOf(d.birth)}세 즈음이시네요` : "";
  chipGroup($("#sex-chips"), SEXES, (v) => d.sex === v, (v) => { d.sex = v; renderSetup(); });
  const condOn = (v) => (v === "none" ? d.conditions.length === 0 && d.noneChosen : d.conditions.includes(v));
  $("#cond-chips").replaceChildren(
    ...CONDS.map(([v, label, icon, color]) =>
      el("button", { type: "button", class: "cond" + (condOn(v) ? " on" : ""), "aria-pressed": String(condOn(v)),
        onclick: () => {
          if (v === "none") { d.conditions = []; d.noneChosen = true; }
          else {
            d.noneChosen = false;
            d.conditions = d.conditions.includes(v) ? d.conditions.filter((c) => c !== v) : [...d.conditions, v];
          }
          renderSetup();
        } },
        artBox(icon, color), label)),
  );

  const ready = p === 1 ? !!d.stage : p === 2 ? !!(d.birth && d.sex) : d.conditions.length > 0 || d.noneChosen;
  $("#setup-next").disabled = !ready;
  $("#setup-next").textContent = state.edit ? "저장하기" : p === 3 ? "다 됐어요" : "다음";
}
// fresh: 처음 화면의 '다시 정하기'. 빈 칸에서 시작하고, 끝까지 마쳐야 저장된다 (중간에 나가면 예전 정보 그대로)
function openSetup(page = 1, edit = false, fresh = false) {
  state.draft = state.profile && !fresh
    ? { ...state.profile, noneChosen: state.profile.conditions.length === 0 }
    : { stage: 2, birth: null, age: null, sex: null, conditions: [], noneChosen: false };
  state.page = page;
  state.edit = edit && !!state.profile;
  renderSetup();
  show("setup");
}
function saveProfile() {
  const { noneChosen, ...p } = state.draft;
  state.profile = p;
  store.set("vg-profile", p);
}
$("#setup-next").addEventListener("click", () => {
  if (!state.edit && state.page < 3) { state.page++; renderSetup(); window.scrollTo(0, 0); focusTitle(document.querySelector(`.setup-page[data-page="${state.page}"]`)); return; }
  saveProfile();
  openHome(state.edit ? "saved" : "");
});
$("#setup-back").addEventListener("click", () => {
  if (!state.edit && state.page > 1) { state.page--; renderSetup(); focusTitle(document.querySelector(`.setup-page[data-page="${state.page}"]`)); }
  else if (!state.edit) openIntro();
  else openHome();
});

// ---------- 2. 홈 ----------
function greeting() {
  const h = new Date().getHours();
  return h < 11 ? "좋은 아침이에요" : h < 17 ? "좋은 오후예요" : "좋은 저녁이에요";
}
function renderToday() {
  chipGroup($("#today-chips"), TODAYS, (v) => state.today === v, (v) => { state.today = v; renderToday(); });
}
function renderMe() {
  const p = state.profile;
  const st = STAGES.find((s) => s.no === p.stage);
  $("#me-stage-ic").replaceChildren(img(`mouth_${p.stage}`));
  $("#me-stage").textContent = st.label;
  $("#me-age").textContent = `${p.birth ? `${p.birth}년생` : AGES.find((a) => a[0] === p.age)?.[1] ?? "-"} · ${SEXES.find((x) => x[0] === p.sex)?.[1] ?? "-"}`;
  const conds = CONDS.filter((c) => p.conditions.includes(c[0]));
  $("#me-cond-ic").replaceChildren(img(conds[0]?.[2] ?? "cond_없어요"));
  $("#me-cond").textContent = conds.length ? conds.map((c) => c[1]).join(", ") : "없어요";
}
function openHome(from = "") {
  if (!state.profile) { openIntro(); return; }
  $("#hello").textContent = greeting();
  renderToday();
  renderMe();
  renderMadeMenus();
  show("home");
  if (from === "saved") {
    // 바꾼 내용을 바로 확인할 수 있게 '내 정보'로 내려가서 잠깐 반짝인다
    const me = document.querySelector(".me");
    me.scrollIntoView({ block: "center" });
    me.classList.add("flash");
    setTimeout(() => me.classList.remove("flash"), 1600);
    speak("저장했어요.");
  }
}
// 오른쪽 위 '내 정보' 버튼과 홈 아래 '내 정보' 칸: 바꾸고 싶은 항목으로 바로 간다
$("#stage-badge").addEventListener("click", () => document.querySelector(".me").scrollIntoView({ behavior: "smooth", block: "center" }));
document.querySelectorAll(".me-row").forEach((b) => b.addEventListener("click", () => openSetup(Number(b.dataset.page), true)));
// 한 번 말하기를 써 본 분에게는 '누르고 말씀만 하세요' 안내를 더 띄우지 않는다
const voiceUsed = () => { try { return localStorage.getItem("vg-voice-used") === "1"; } catch { return false; } };
function markVoiceUsed() { try { localStorage.setItem("vg-voice-used", "1"); } catch {} $("#say-hint").hidden = true; }
$("#say-hint").hidden = voiceUsed();
$("#say-food").addEventListener("click", () => { markVoiceUsed(); startListening("food"); });
$("#say-ing").addEventListener("click", () => { markVoiceUsed(); startListening("ingredients"); });
$("#type-mode").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (!b) return;
  state.mode = b.dataset.mode;
  $("#type-mode").querySelectorAll("[data-mode]").forEach((x) => {
    const on = x.dataset.mode === state.mode;
    x.classList.toggle("on", on);
    x.setAttribute("aria-pressed", String(on));
  });
  $("#type-input").placeholder = state.mode === "food" ? "글자로 찾기 (예: 김치찜)" : "글자로 찾기 (예: 두부, 애호박)";
});
$("#type-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const t = $("#type-input").value.trim();
  if (t) findRecipes(state.mode, t);
});

// ---------- 3. 음성 입력 ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recog = null;

// append: 이미 고른 재료는 두고, 새로 말한 재료를 더한다
function startListening(mode, append = false) {
  state.mode = mode;
  if (!append) {
    state.words = [];
    $("#confirm-words-wrap").hidden = true;
    $("#confirm-add").hidden = true;
    $("#confirm-ok").hidden = true;
  }
  $("#confirm-quote").textContent = "";
  $("#confirm-title").textContent = append ? "더 넣을 재료를 말씀해 주세요"
    : mode === "food" ? "드시고 싶은 음식을 말씀해 주세요" : "집에 있는 재료를 말씀해 주세요";
  show("confirm");
  if (!SR) {
    $("#confirm-title").textContent = "이 휴대폰에서는 말하기가 안 돼요";
    $("#confirm-quote").textContent = "처음 화면에서 글자로 써 주세요.";
    return;
  }
  recog?.abort();
  recog = new SR();
  recog.lang = "ko-KR";
  recog.interimResults = true;
  recog.maxAlternatives = 1;
  $("#listen-visual").classList.add("on");
  let finalText = "";
  recog.onresult = (ev) => {
    const t = [...ev.results].map((r) => r[0].transcript).join(" ");
    $("#confirm-quote").textContent = `“${t}”`;
    if (ev.results[ev.results.length - 1].isFinal) finalText = t;
  };
  recog.onerror = (ev) => {
    musicHold("listen", false);
    $("#listen-visual").classList.remove("on");
    $("#confirm-title").textContent = ev.error === "not-allowed" ? "마이크를 쓸 수 있게 허용해 주세요" : "잘 못 들었어요. 다시 말씀해 주세요";
  };
  recog.onend = () => {
    musicHold("listen", false);
    $("#listen-visual").classList.remove("on");
    if (!finalText.trim()) {
      if (!$("#confirm-quote").textContent) $("#confirm-title").textContent = "잘 못 들었어요. 다시 말씀해 주세요";
      return;
    }
    if (append) addWords(finalText.trim());
    else previewWords(mode, finalText.trim());
  };
  musicHold("listen", true); // 음악 소리가 마이크에 들어가 말을 잘못 알아듣지 않게
  try { recog.start(); } catch { musicHold("listen", false); }
}
$("#confirm-retry").addEventListener("click", () => startListening(state.mode));
$("#confirm-add-say").addEventListener("click", () => startListening("ingredients", true));
$("#confirm-add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const t = $("#confirm-add-input").value.trim();
  if (!t) return;
  $("#confirm-add-input").value = "";
  addWords(t);
});

// 이어 말하기: "고추" → 두부, 고추 / "고추 빼 줘" → 고추를 뺀다
function addWords(said) {
  if (/빼|지워|없애|말고/.test(said)) {
    const drop = state.words.filter((w) => said.replace(/\s/g, "").includes(w));
    if (drop.length) {
      state.words = state.words.filter((w) => !drop.includes(w));
      state.items = null;
      state.text = state.words.join(" ");
      $("#confirm-title").textContent = "재료를 뺐어요";
      $("#confirm-quote").textContent = `－ ${drop.join(", ")}`;
      renderWordChips();
      return;
    }
  }
  const clean = said.replace(/(추가해\s*줘|추가해|추가|더\s*넣어\s*줘|넣어\s*줘|넣어|도\s*있어|도)(?=\s|$)/g, " ");
  previewWords("ingredients", `${state.words.join(" ")} ${clean}`, true);
}

// 말한 내용을 확인받는다. 재료는 서버가 알아들은 재료를 그림과 함께 보여 준다.
async function previewWords(mode, text, added = false) {
  const before = new Set(state.words);
  state.text = text.trim();
  $("#confirm-title").textContent = added ? "재료를 더했어요" : "이렇게 들었어요";
  if (!added) $("#confirm-quote").textContent = `“${state.text}”`;
  $("#confirm-ok").hidden = false;
  if (mode !== "ingredients") return;
  $("#confirm-add").hidden = false;
  try {
    const data = await api("/api/recommend", { mode, text: state.text, profile: profileForApi(), today: todayForApi() });
    state.words = data.words;
    state.items = data.items;
    const fresh = state.words.filter((w) => !before.has(w));
    if (added) $("#confirm-quote").textContent = fresh.length ? `＋ ${fresh.join(", ")}` : "이미 있는 재료예요";
    renderWordChips(added ? fresh : []);
  } catch { /* 확인 버튼에서 다시 시도한다 */ }
}
function renderWordChips(fresh = []) {
  $("#confirm-words-wrap").hidden = state.words.length === 0;
  $("#confirm-words").replaceChildren(
    ...state.words.map((w) =>
      el("button", { type: "button", class: "word" + (fresh.includes(w) ? " new" : ""), "aria-label": `${w} 빼기`, onclick: () => {
        state.words = state.words.filter((x) => x !== w);
        state.items = null; // 재료가 바뀌었으니 다시 찾는다
        state.text = state.words.join(" ");
        renderWordChips();
      } }, img(ingIcon(w)), w, el("span", { class: "x", "aria-hidden": "true" }, "✕"))),
  );
}
$("#confirm-ok").addEventListener("click", () => {
  const text = state.mode === "ingredients" && state.words.length ? state.words.join(" ") : state.text;
  if (state.mode === "ingredients" && state.items && state.items.length) renderPick();
  else findRecipes(state.mode, text);
});

// ---------- 4. 추천 3개 ----------
async function findRecipes(mode, text) {
  state.mode = mode;
  state.text = text;
  state.lastAction = () => findRecipes(mode, text);
  openWait("맞는 메뉴를 찾고 있어요");
  try {
    const data = await api("/api/recommend", { mode, text, profile: profileForApi(), today: todayForApi() }, true);
    state.words = data.words;
    state.items = data.items;
    state.unknown = data.unknown || [];
    state.notFood = !!data.notFood; // "ㅁㄴㅇㄹ", "apple": 음식 이름이 아님
    state.vague = !!data.vague; // "아무거나", "뭐 먹지": 부드럽게 바꾸기 좋은 메뉴를 대신 보여 줌
    state.onlyBasics = !!data.onlyBasics; // "소금 설탕 간장": 양념만 말함
    if (mode === "food" && data.food) state.text = data.food; // "김치찌개 먹고 싶어" → "김치찌개"
    renderPick();
  } catch (err) {
    showError(err);
  }
}

// n: 1인분 실제 양(열량 kcal·단백질 g·나트륨 mg). 있으면 % 옆에 숫자로도 보여 준다
function bars(p, n = null) {
  const row = (label, v, amount) => [
    el("span", {}, label),
    el("span", { class: "bar" }, el("span", { style: `width:${Math.max(4, Math.min(100, v ?? 0))}%` })),
    el("span", { class: "bar-num" }, el("b", {}, v == null ? "-" : `${v}%`), amount ? el("small", {}, amount) : null),
  ];
  return el("div", { class: "bars", role: "img", "aria-label": `한 끼 기준 열량 ${p.kcal ?? "정보 없음"}%, 단백질 ${p.protein ?? "정보 없음"}%, 나트륨 ${p.sodium ?? "정보 없음"}%`.replace(/정보 없음%/g, "정보 없음") },
    ...row("열량", p.kcal, n?.kcal != null ? `${Math.round(n.kcal)}kcal` : null),
    ...row("단백질", p.protein, n?.protein_g != null ? `${Math.round(n.protein_g * 10) / 10}g` : null),
    ...row("나트륨", p.sodium, n?.sodium_mg != null ? `${Math.round(n.sodium_mg)}mg` : null));
}
// 재료 칩: 그림 + 이름 + 1인분 양을 바로 보여 준다 (누르지 않아도 보이게)
function miniIngs(names, amounts = {}, need = false) {
  return el("div", { class: "mini-ings" }, ...names.map((n) =>
    el("span", { class: "mini" + (need ? " need" : "") }, img(ingIcon(n)),
      el("span", { class: "mini-txt" }, el("b", {}, n), amounts[n] && /\d/.test(amounts[n]) ? el("small", {}, amounts[n]) : null))));
}

function renderPick() {
  const none = state.items.length === 0;
  $("#pick-title").innerHTML = state.vague ? "이런 메뉴는<br />어떠세요?" : state.notFood ? "음식 이름을<br />못 알아들었어요" : none ? "맞는 메뉴를<br />못 찾았어요" : "이 중에서<br />골라 주세요";
  const unknown = state.unknown || [];
  $("#pick-sub").textContent = state.vague ? "부드럽게 바꾸기 좋은 메뉴예요. 드시고 싶은 음식 이름을 말씀하셔도 돼요."
    : state.notFood ? "‘김치찌개’, ‘계란찜’처럼 음식 이름을 말씀해 주세요."
    : state.onlyBasics ? "물·소금·간장 같은 양념 말고, 두부·감자·달걀처럼 주재료를 말씀해 주세요."
    : state.mode === "ingredients"
    ? (none
      ? (unknown.length ? `${josa(`‘${unknown.join(", ")}’`, "은/는")} 레시피 모음에 없는 재료예요.` : "")
      : `${josa(state.words.join("·"), "으로/로")} 만들어요`)
    : `${josa(`‘${state.text}’`, "과/와")} 비슷한 메뉴예요`;
  const cards = state.items.map((it, k) => {
    const mp = it.mealPercent || {};
    const salty = it.badges.some((b) => /짠/.test(b));
    // 카드 어디를 눌러도 고르기 ('이걸로 할래요' 버튼까지 내려가지 않아도)
    const pick = () => convert({ recipeId: it.id, name: it.name, icon: dishIcon(it.name, it.category, it.method) });
    return el("article", { class: "card rec tappable", onclick: (e) => { if (!e.target.closest("button, a")) { tap("go"); pick(); } } },
      el("div", { class: `art-box ${TILE_COLORS[k % TILE_COLORS.length]}` },
        el("div", { class: "badges" }, ...it.badges.map((b) => el("span", { class: "badge" + (/많아요|짠|기름|피하기/.test(b) ? " warn" : "") }, b))),
        el("div", { class: "art" }, img(dishIcon(it.name, it.category, it.method), it.name))),
      el("div", { class: "rec-body" },
        el("div", { class: "rec-head" }, el("h2", { class: "rec-name" }, it.name), el("p", { class: "rec-line" }, it.line)),
        el("div", { class: "stats", "aria-label": "한 끼 기준 영양" },
          it.nutrition?.kcal != null ? el("span", { class: "stat" }, `🔥 ${Math.round(it.nutrition.kcal)}kcal`) : null,
          mp.protein != null ? el("span", { class: "stat" }, `단백질 한 끼 ${mp.protein}%`) : null,
          mp.sodium != null ? el("span", { class: "stat" + (salty ? " warn" : "") }, `나트륨 한 끼 ${mp.sodium}%`) : null),
        it.matched.length
          ? el("div", { class: "ing-row" }, el("span", {}, "집에 있어요"), miniIngs(it.matched, it.amounts))
          : el("div", { class: "ing-row" }, el("span", {}, "주재료"), miniIngs(it.mainIngredients, it.amounts)),
        it.matched.length && it.missing.length ? el("div", { class: "ing-row" }, el("span", {}, "장 볼 재료"), miniIngs(it.missing, it.amounts, true)) : null,
        it.seasonings?.length ? el("p", { class: "season-line" }, el("b", {}, "양념·물 "), it.seasonings.join(", ")) : null,
        el("button", { class: "btn primary", onclick: pick }, "이걸로 할래요")));
  });
  if (state.notFood || state.vague) {
    // 음식 이름이 아닌 말을 '그대로 바꾸기'로 AI에 보내지 않는다
    cards.push(el("article", { class: "empty" },
      state.notFood ? el("p", { class: "sub" }, "다시 말하거나 아래 칸에 글자로 써 주세요.") : null,
      el("button", { class: state.notFood ? "btn primary" : "btn outline", onclick: () => show("home") }, "다시 말하기")));
  } else if (state.mode === "food") {
    cards.push(el("article", { class: "empty" },
      el("p", { class: "sub" }, cards.length ? "찾는 메뉴가 없으면" : "레시피 모음에 딱 맞는 메뉴가 없어요."),
      el("button", { class: "btn outline", onclick: () => convert({ food: state.text, name: state.text, icon: dishIcon(state.text) }) }, `‘${state.text}’ 그대로 바꾸기`)));
  } else if (cards.length === 0) {
    cards.push(el("article", { class: "empty" },
      el("p", { class: "sub" }, "두부, 감자, 달걀처럼 집에 있는 재료를 하나씩 말씀해 주세요."),
      el("button", { class: "btn primary", onclick: () => show("home") }, "다시 말하기")));
  }
  $("#pick-hint").hidden = !state.items.some((i) => i.amounts && Object.keys(i.amounts).length);
  $("#pick-list").replaceChildren(...cards);
  const notes = [...new Set(state.items.flatMap((i) => i.notes))];
  $("#pick-note").textContent = notes.join(" ");
  show("pick");
}

// ---------- 5. 재료 준비 ----------
async function convert({ recipeId, food, name, icon }) {
  if (state.converting) return; // '이걸로 할래요'를 두 번 눌러도 한 번만
  state.converting = true;
  state.lastAction = () => convert({ recipeId, food, name, icon });
  const st = STAGES.find((s) => s.no === state.profile.stage);
  // 기다리는 동안 '무엇을 고려해서' 만드는지 보여 준다 (예: "고혈압·소화를 고려한 레시피를 만들고 있어요")
  const care = careWords();
  const mouth = st.label.replace(/ 먹어요$/, "");
  openWait(care.length ? `${josa(care.join("·"), "을/를")} 고려한 레시피를 만들고 있어요` : `${josa(name, "을/를")} ${mouth} 먹게 바꾸고 있어요`, [
    ...(care.length ? [`${mouth} 먹게 바꾸고 있어요`] : []),
    ...careSteps(),
    "불 세기와 시간을 확인하고 있어요",
    "한 번 더 꼼꼼히 살펴보고 있어요",
  ]);
  $("#wait-bubble").textContent = care.length ? "맞춤 중" : "보글보글";
  try {
    const r = await api("/api/convert", { recipeId, food, stage: state.profile.stage, profile: profileForApi(), today: todayForApi() }, true);
    state.recipe = { ...r, icon: icon || dishIcon(r.title) };
    state.fromMy = false;
    saveMine(state.recipe);
    renderPrep();
  } catch (err) {
    showError(err);
  } finally {
    state.converting = false;
  }
}

function renderPrep() {
  const r = state.recipe;
  const hero = document.querySelector(".prep-hero .art");
  hero.replaceChildren(img(r.icon, r.title));
  $("#prep-stage").textContent = `${r.stage}단계 · ${direct(r.stageLabel || "")}`;
  $("#prep-title").textContent = r.title;
  $("#prep-summary").textContent = r.summary;
  // 카드에서 본 재료와 같게 보이도록 주재료와 양념·물을 나눈다.
  // 씹기 단계에 맞추느라 새로 넣은 재료(찹쌀가루·물 등)는 '새로 넣었어요'로 알려 준다.
  const pickItem = state.items?.find((i) => r.source && i.id === r.source.id);
  const known = pickItem?.allIngredients || r.known || null;
  const seasonOf = (n) => (pickItem?.seasonings?.length ? pickItem.seasonings.some((x) => sameIng(x, n)) : SEASON.test(n.replace(/\s/g, "")));
  const added = (n) => !!known && !known.some((x) => sameIng(x, n));
  const row = (i, k) => el("li", {},
    el("span", { class: `ic-wrap ${TILE_COLORS[k % TILE_COLORS.length]}` }, img(ingIcon(i.name))),
    el("span", {}, el("b", {}, i.name, added(i.name) ? el("em", { class: "new-tag" }, "새로 넣었어요") : null),
      el("span", { class: "amt" }, i.amount), i.prep ? el("small", {}, i.prep) : null));
  const mains = r.ingredients.filter((i) => !seasonOf(i.name));
  const seasons = r.ingredients.filter((i) => seasonOf(i.name));
  $("#prep-ings").replaceChildren(
    ...(seasons.length && mains.length ? [el("li", { class: "ing-group" }, `주재료 ${mains.length}가지`)] : []),
    ...mains.map(row),
    ...(seasons.length && mains.length ? [el("li", { class: "ing-group" }, `양념·물 ${seasons.length}가지`)] : []),
    ...seasons.map((i, k) => row(i, k + mains.length)),
  );
  const fit = r.health || [];
  // AI가 이 분 상태에 맞춰 무엇을 바꿨는지 맨 위에 크게 (씹기 단계 + 지병 + 오늘 몸 상태)
  const st0 = STAGES.find((s) => s.no === r.stage) || STAGES[1];
  const lines = [[st0.short, `${st0.label.replace(/ 먹어요$/, "")} 먹게 부드럽게`]];
  for (const k of state.fromMy ? [] : state.profile?.conditions || []) {
    const lab = CONDS.find((x) => x[0] === k)?.[1];
    const why = { hypertension: "혈압", diabetes: "당뇨", dyslipidemia: "콜레스테롤" }[k];
    const changed = fit.filter((h) => h.why.includes(why));
    if (lab) lines.push([lab, changed.length ? didLine(changed) : "원래 싱거워서 그대로예요"]);
  }
  if (!state.fromMy && state.today === "indigestion") {
    // 실제로 줄인 매운 양념이 있을 때만 '줄였어요' (조리법은 변환할 때 튀기기·볶기를 피하도록 검사함)
    const spicy = fit.filter((h) => h.why.includes("속 편하게")).map((h) => h.name);
    lines.push(["소화", spicy.length ? `${spicy.slice(0, 2).join("·")} 줄이고, 튀기지 않았어요` : "튀기지 않고, 매운 양념은 조금만 넣었어요"]);
  }
  if (!state.fromMy && state.today === "sleep") lines.push(["잠", "카페인 재료를 뺐어요"]);
  $("#prep-ai").replaceChildren(
    el("b", { class: "prep-ai-title" }, el("span", { "aria-hidden": "true" }, "✨ "), "AI가 맞춰 바꿨어요"),
    el("ul", {}, ...lines.map(([k, v]) => el("li", {}, el("span", { class: "tag" }, k), el("span", {}, v)))));
  $("#prep-health-wrap").hidden = fit.length === 0;
  $("#prep-health").replaceChildren(...fit.map((h) =>
    el("li", {}, el("b", { class: "inline" }, h.name), ` ${h.from} → `, el("b", { class: "inline" }, h.to), el("small", {}, ` (${h.why.join("·")})`))));
  $("#prep-cautions-wrap").hidden = r.cautions.length === 0;
  $("#prep-cautions").replaceChildren(...r.cautions.map((c) => el("li", {}, c)));
  let meal = pickItem?.mealPercent || r.mealPercent;
  let nut = pickItem?.nutrition || r.nutrition || r.source?.nutrition;
  // 고혈압으로 짠 양념을 줄였으면 나트륨도 줄인 만큼 낮춰 보여 준다 (원래 숫자 그대로면 '줄였어요'와 앞뒤가 안 맞음)
  const cut = Number(r.sodiumCut) || 0;
  $("#prep-nutri-note").hidden = true;
  // 원래 나트륨 숫자가 지나치게 작은 레시피(식약처 자료 103개, 예: 소금 든 빵이 1.83mg)는 줄인 양이 원래보다 커지므로 손대지 않는다
  if (meal && nut?.sodium_mg && cut > 0 && meal.sodium != null && cut <= nut.sodium_mg * 0.6) {
    const before = nut.sodium_mg;
    const after = before - cut;
    meal = { ...meal, sodium: Math.round((meal.sodium * after) / before) };
    nut = { ...nut, sodium_mg: after };
    $("#prep-nutri-note").textContent = `간을 줄여서 나트륨이 약 ${Math.round(before - after)}mg 줄었어요.`;
    $("#prep-nutri-note").hidden = false;
  }
  $("#prep-nutri-wrap").hidden = !meal;
  if (meal) $("#prep-nutri").replaceChildren(bars(meal, nut));
  $("#prep-start").textContent = `요리 시작하기 (${r.steps.length}단계)`;
  $("#prep-source").textContent = r.source
    ? `식품의약품안전처 레시피 ‘${r.source.name}’를 농촌진흥청 안내서 기준으로 바꿨어요.`
    : "농촌진흥청 「씹고, 삼키기 쉬운 채소 조리 안내서」 기준으로 바꿨어요.";
  show("prep");
}
$("#prep-read").addEventListener("click", () => {
  const r = state.recipe;
  const fit = (r.health || []).map((h) => {
    const v = didOf(h);
    return `${josa(h.name, "은/는")} ${v === "줄였어요" ? `${josa(h.to.replace(/\s*\(.*\)$/, ""), "으로/로")} 줄였어요` : v}`;
  }).join(", ");
  speak(`${r.title}. ${r.summary} ${fit ? `몸 상태에 맞춰 ${fit}. ` : ""}재료는 ${r.ingredients.map((i) => `${i.name} ${i.amount}`).join(", ")}입니다.`);
});
$("#prep-start").addEventListener("click", () => { state.step = 0; openCook(); });
// 준비 화면의 '뒤로': 내 레시피에서 왔으면 내 레시피로, 아니면 고르기 화면(없으면 홈)으로
function prepBack() {
  if (state.fromMy === "my") openMy();
  else if (state.fromMy === "home") openHome();
  else if (state.items?.length) show("pick");
  else openHome();
}
$("#prep-back").addEventListener("click", prepBack);

// ---------- 4b. 내가 만든 레시피 ----------
// 바꾼 레시피를 이 기기(localStorage)에만 저장한다. 서버로 보내지 않는다.
const MY_KEY = "vg-my-recipes";
const MY_MAX = 30;
const myKey = (r) => `${r.stage}:${r.source?.id || r.title}`;
// 저장된 레시피 목록이 깨졌으면(글자가 아니거나 단계가 빠진 것) 걸러서 다시 저장
{
  const raw = store.get(MY_KEY, []);
  const ok = (Array.isArray(raw) ? raw : []).filter((x) => x && x.recipe && typeof x.recipe.title === "string"
    && Array.isArray(x.recipe.steps) && x.recipe.steps.length && Array.isArray(x.recipe.ingredients));
  if (!Array.isArray(raw) || ok.length !== raw.length) store.set(MY_KEY, ok);
}
function saveMine(r) {
  const pickItem = state.items?.find((i) => r.source && i.id === r.source.id);
  const saved = { ...r, mealPercent: pickItem?.mealPercent || r.mealPercent || null, known: pickItem?.allIngredients || r.known || null };
  const list = store.get(MY_KEY, []).filter((x) => myKey(x.recipe) !== myKey(r));
  const old = store.get(MY_KEY, []).find((x) => myKey(x.recipe) === myKey(r));
  list.unshift({ at: Date.now(), cooked: old?.cooked || false, recipe: saved });
  store.set(MY_KEY, list.slice(0, MY_MAX));
}
function markCooked(r) {
  const list = store.get(MY_KEY, []);
  const hit = list.find((x) => myKey(x.recipe) === myKey(r));
  if (!hit) return;
  hit.cooked = true;
  hit.at = Date.now();
  store.set(MY_KEY, [hit, ...list.filter((x) => x !== hit)]);
}
// 홈의 '내가 만든 메뉴': 최근 6개. 아직 없으면 예시 메뉴를 보여 준다
function renderMadeMenus() {
  const list = store.get(MY_KEY, []);
  $("#menu-empty").hidden = list.length > 0;
  $("#my-all").hidden = list.length <= 6;
  $("#menu-row").replaceChildren(...(list.length
    ? list.slice(0, 6).map((x, k) =>
      el("button", { type: "button", class: "menu", onclick: () => openSaved(x, "home") },
        artBox(x.recipe.icon || dishIcon(x.recipe.title), TILE_COLORS[k % TILE_COLORS.length]),
        el("span", { class: "menu-name" }, x.recipe.title),
        el("small", { class: "menu-sub" }, `${x.recipe.stage}단계 · ${whenText(x.at)}`)))
    : MENUS.map(([name, color]) =>
      el("button", { type: "button", class: "menu", onclick: () => findRecipes("food", name) }, artBox(dishIcon(name), color), name))));
}
function openSaved(x, from) {
  state.recipe = x.recipe;
  state.fromMy = from;
  renderPrep();
}
$("#my-all").addEventListener("click", openMy);
function whenText(at) {
  const d = new Date(at);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 86400000);
  return days === 0 ? "오늘" : days === 1 ? "어제" : days < 7 ? `${days}일 전` : `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
function openMy() {
  const list = store.get(MY_KEY, []);
  $("#my-empty").hidden = list.length > 0;
  $("#my-sub").hidden = list.length === 0;
  $("#my-list").replaceChildren(...list.map((x, k) =>
    el("div", { class: "my-item card" },
      el("button", { type: "button", class: "my-open", onclick: () => openSaved(x, "my") },
        el("span", { class: `art-box ${TILE_COLORS[k % TILE_COLORS.length]} my-art` }, el("span", { class: "art" }, img(x.recipe.icon || dishIcon(x.recipe.title)))),
        el("span", { class: "my-txt" },
          el("b", {}, x.recipe.title),
          el("small", {}, `${x.recipe.stage}단계 · ${direct(x.recipe.stageLabel || "")}`),
          el("small", {}, `${whenText(x.at)} · ${x.cooked ? "다 만들었어요" : "바꿔 두었어요"}`))),
      el("button", { type: "button", class: "my-del", "aria-label": `${x.recipe.title} 지우기`, onclick: () => {
        store.set(MY_KEY, store.get(MY_KEY, []).filter((y) => myKey(y.recipe) !== myKey(x.recipe)));
        openMy();
      } }, "지우기"))));
  fillMascots();
  show("my");
}

// ---------- 6. 요리 모드 ----------
let wakeLock = null;

async function openCook() {
  // 새로 요리를 시작하면 지난번 타이머는 모두 지운다
  clearTimer(); tm.step = null; bg.clear(); clearInterval(bgId); bgId = null;
  show("cook");
  unlockAudio();
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch { /* 지원하지 않으면 넘어간다 */ }
  renderStep();
}
// 단계: { text, action, heat, minutes, uses } (예전 저장 결과처럼 글만 있으면 글에서 찾는다)
function stepOf(i) {
  const s = state.recipe.steps[i];
  if (typeof s !== "string") return s;
  return { text: s, action: "", heat: "", minutes: Number((s.match(/(\d+)\s*분/) || [])[1]) || null, uses: [] };
}
const ACTION_LABEL = { 씻기: "씻어요", 불리기: "불려요", 썰기: "썰어요", 다지기: "다져요", 으깨기: "으깨요", 갈기: "갈아요", 섞기: "섞어요",
  끓이기: "끓여요", 데치기: "데쳐요", 찌기: "쪄요", 볶기: "볶아요", 굽기: "구워요", 졸이기: "졸여요", 식히기: "식혀요", 굳히기: "굳혀요",
  거르기: "걸러요", 간하기: "간해요", 담기: "담아요" };

function renderStep() {
  const steps = state.recipe.steps;
  const i = state.step;
  const st = stepOf(i);
  $("#cook-title").textContent = state.recipe.title;
  $("#cook-now").textContent = i + 1;
  $("#cook-total").textContent = `/ ${steps.length}단계`;
  $("#cook-progress").replaceChildren(...steps.map((_, k) => el("span", { class: k <= i ? "done" : "" })));
  $("#cook-art").replaceChildren(img(st.action ? `act_${st.action}` : "mascot_happy"));
  $("#cook-action").textContent = st.action ? ACTION_LABEL[st.action] || st.action : `${i + 1}단계`;
  $("#cook-heat").hidden = !st.heat;
  if (st.heat) $("#cook-heat").replaceChildren(img(`heat_${st.heat}`), st.heat.replace("불", " 불"));
  $("#cook-time").hidden = !st.minutes;
  if (st.minutes) $("#cook-time").textContent = `⏱ ${st.minutes}분`;
  $("#cook-step").textContent = st.text;
  // 이 단계에서 쓰는 재료와 양
  const ings = state.recipe.ingredients;
  const used = (st.uses.length ? st.uses : ings.map((x) => x.name).filter((n) => st.text.replace(/\s/g, "").includes(n.replace(/\s/g, ""))))
    .map((u) => ings.find((x) => x.name.replace(/\s/g, "") === u.replace(/\s/g, "")) || ings.find((x) => x.name.includes(u) || u.includes(x.name)) || { name: u, amount: "" });
  $("#cook-uses-wrap").hidden = used.length === 0;
  const stepAmount = (x) => {
    const n = x.name.replace(/\s/g, "");
    // 재료 이름에 괄호 같은 특수 문자가 있어도 깨지지 않게 (예: "소고기(양지)")
    const pat = x.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s?");
    const m = st.text.replace(/\s+/g, " ").match(new RegExp(`${pat}\\s*((?:\\d+(?:\\s*[과와]\\s*)?)?\\d*\\/?\\d+\\s*(?:종이컵|밥숟가락|찻숟가락|꼬집|개|모|줌|쪽))`));
    if (m) return m[1];
    const usedAt = steps.map((_, k) => { const t = stepOf(k); return t.uses.some((u) => u.replace(/\s/g, "") === n) || t.text.replace(/\s/g, "").includes(n); });
    const times = usedAt.filter(Boolean).length;
    // 물·양념처럼 조금씩 나눠 붓는 것만 '나눠 써요'
    const splittable = /물|육수|우유|두유|소금|간장|설탕|기름|식초|가루|장$/.test(n);
    if (times > 1 && splittable) return `${x.amount ? x.amount.replace(/\s*\(.*\)$/, "") + " 중 " : ""}나눠 써요`;
    // 양파처럼 한 번 손질해 뒤에서 또 쓰는 재료는 처음 나올 때만 양을 보이고, 뒤에서는 '손질해 둔 것' (양을 또 넣으라는 걸로 오해하지 않게)
    if (times > 1 && usedAt.indexOf(true) < i) return "손질해 둔 것";
    return x.amount;
  };
  $("#cook-uses").replaceChildren(...used.map((x) => {
    const a = stepAmount(x);
    return el("span", { class: "mini" }, img(ingIcon(x.name)), el("span", { class: "mini-txt" }, el("b", {}, x.name), a ? el("small", {}, a) : null));
  }));
  $("#cook-prev").disabled = i === 0;
  $("#cook-next").textContent = i === steps.length - 1 ? "다 했어요" : "다음";
  // 아래 막대에 들어가서 짧게: 켜짐 '읽는 중' / 꺼짐 '읽기' (화면 읽기용 이름은 길게)
  $("#cook-voice").textContent = state.voice ? "읽는 중" : "읽기";
  $("#cook-voice").setAttribute("aria-label", state.voice ? "읽어 주는 중, 누르면 꺼요" : "읽어 주기 켜기");
  $("#cook-voice").classList.toggle("on", !!state.voice);
  setupTimer(st.minutes);
  if (state.voice) speak(st.text);
}
$("#cook-prev").addEventListener("click", () => { if (state.step > 0) { state.step--; renderStep(); } });
$("#cook-next").addEventListener("click", () => {
  if (state.step < state.recipe.steps.length - 1) { state.step++; renderStep(); }
  else {
    // 아직 도는 타이머가 있으면 불 위에 냄비가 남아 있을 수 있다 → 한 번 묻는다
    const running = tm.id || [...bg.values()].some((b) => !b.done);
    if (running && !confirm("아직 타이머가 돌고 있어요.\n불을 끄셨나요? 요리를 끝낼까요?")) return;
    openDone();
  }
});
$("#cook-voice").addEventListener("click", () => {
  state.voice = !state.voice;
  if (!state.voice) stopSpeaking();
  renderStep();
});
$("#cook-stop").addEventListener("click", () => { closeCook(); show("prep"); });

// ---------- 타이머: 시작 · 멈춤 · 계속 · +1분 · 처음부터 ----------
// base: 레시피에 적힌 시간(바뀌지 않음), total: +1분을 더한 지금의 목표 시간, left: 남은 시간
const tm = { base: 0, total: 0, left: 0, id: null, done: false, started: false, step: null };
// 다른 단계로 넘어가도 돌던 타이머는 꺼지지 않게 따로 돌린다 (15분 끓이는 동안 다음 단계 양념을 보는 경우)
const bg = new Map(); // 단계 번호 → { end, total, done }
let bgId = null;
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
function setupTimer(minutes) {
  // 같은 단계를 다시 그릴 때('읽어 주기' 켜고 끄기)는 돌던 타이머를 그대로 둔다
  if (tm.step === state.step && (tm.id || tm.started || tm.done)) {
    $("#cook-timer").hidden = !minutes;
    drawTimer();
    return;
  }
  // 다른 단계로 넘어가면 돌던 타이머는 뒤에서 계속 돈다
  if (tm.id && tm.step != null && tm.step !== state.step) {
    tm.left = Math.max(0, Math.ceil((tm.end - Date.now()) / 1000));
    bg.set(tm.step, { end: tm.end, total: tm.total, done: false });
    if (!bgId) bgId = setInterval(bgTick, 500);
  }
  clearTimer();
  tm.step = state.step;
  $("#cook-timer").hidden = !minutes;
  if (!minutes) { drawBg(); return; }
  tm.base = tm.total = tm.left = minutes * 60;
  tm.done = false;
  tm.started = false;
  // 뒤에서 돌던 이 단계 타이머로 돌아오면 이어서
  const back = bg.get(state.step);
  if (back) {
    bg.delete(state.step);
    tm.total = back.total;
    tm.started = true;
    if (back.done) { tm.left = 0; tm.done = true; }
    else { tm.end = back.end; tm.left = Math.max(0, Math.ceil((back.end - Date.now()) / 1000)); tm.id = setInterval(tick, 500); }
  }
  drawTimer();
  drawBg();
}
function bgTick() {
  for (const [k, b] of bg) {
    if (!b.done && Date.now() >= b.end) {
      b.done = true;
      chime("timer");
      speak(`${k + 1}단계 시간이 다 됐어요.`);
      navigator.vibrate?.([200, 120, 200]);
    }
  }
  if (![...bg.values()].some((b) => !b.done)) { clearInterval(bgId); bgId = null; }
  drawBg();
}
// 요리 화면 위쪽: "⏱ 1단계 타이머 3:12 남음 [보기]" / "🔔 1단계 시간이 다 됐어요 [보기]"
function drawBg() {
  const box = $("#bg-timers");
  if (!box) return;
  box.hidden = bg.size === 0;
  box.replaceChildren(...[...bg].sort((a, b) => a[0] - b[0]).map(([k, b]) => {
    const left = Math.max(0, Math.ceil((b.end - Date.now()) / 1000));
    return el("div", { class: "bg-timer" + (b.done ? " done" : "") },
      el("span", {}, b.done ? `🔔 ${k + 1}단계 시간이 다 됐어요` : `⏱ ${k + 1}단계 타이머 ${fmt(left)} 남음`),
      el("button", { type: "button", class: "btn outline", onclick: () => { state.step = k; renderStep(); } }, "보기"));
  }));
}
function drawTimer() {
  $("#timer-left").textContent = fmt(Math.max(0, tm.left));
  const running = !!tm.id;
  const added = Math.round((tm.total - tm.base) / 60);
  $("#timer-state").textContent = tm.done ? "시간이 다 됐어요" : running ? (added ? `돌아가는 중 · ${added}분 더함` : "돌아가는 중") : tm.started ? "멈춤" : `${Math.round(tm.total / 60)}분 타이머`;
  $("#timer-main").textContent = tm.done ? "알림 끄기" : running ? "멈춤" : tm.started ? "계속" : "시작";
  $("#cook-timer").classList.toggle("running", running);
  $("#cook-timer").classList.toggle("finished", tm.done);
}
// 화면이 꺼지거나 다른 앱을 보면 휴대폰이 1초 간격을 늦춰서, 숫자를 1씩 빼면 타이머가 느려진다.
// 그래서 '끝나는 시각'을 기억해 두고 매번 남은 시간을 다시 계산한다.
function runTimer() {
  tm.end = Date.now() + tm.left * 1000;
  tm.started = true;
  tm.id = setInterval(tick, 500);
}
function tick() {
  if (!tm.id) return;
  tm.left = Math.max(0, Math.ceil((tm.end - Date.now()) / 1000));
  if (tm.left <= 0) {
    clearInterval(tm.id);
    tm.id = null;
    tm.left = 0;
    tm.done = true;
    chime("timer");
    speak("시간이 다 됐어요.");
    navigator.vibrate?.([200, 120, 200]);
  }
  drawTimer();
}
$("#timer-main").addEventListener("click", () => {
  unlockAudio();
  if (tm.done) { tm.done = false; tm.started = false; tm.left = tm.total; drawTimer(); return; }
  if (tm.id) { tick(); clearInterval(tm.id); tm.id = null; }
  else runTimer();
  drawTimer();
});
// +1분: 남은 시간과 목표 시간을 함께 1분 늘린다. 다 끝난 뒤에 누르면 1분을 바로 이어서 센다.
$("#timer-plus").addEventListener("click", () => {
  unlockAudio();
  const wasDone = tm.done;
  if (tm.id) tm.left = Math.max(0, Math.ceil((tm.end - Date.now()) / 1000));
  tm.left = Math.max(0, tm.left) + 60;
  tm.total += 60;
  tm.done = false;
  if (tm.id) tm.end += 60000;
  else if (wasDone) runTimer();
  drawTimer();
  speak(`1분 더했어요. ${Math.floor(tm.left / 60)}분 ${tm.left % 60 ? `${tm.left % 60}초 ` : ""}남았어요.`);
});
// 처음부터: 더한 시간까지 모두 지우고 레시피에 적힌 시간으로 되돌린다
$("#timer-reset").addEventListener("click", () => { clearTimer(); tm.total = tm.left = tm.base; tm.done = false; tm.started = false; drawTimer(); });
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible") return;
  if (tm.id) tick();
  if (bgId) bgTick();
  // 다른 앱을 봤다 오면 '화면 꺼짐 방지'가 풀리므로 요리 중이면 다시 켠다
  if (current() === "cook") { try { wakeLock = await navigator.wakeLock?.request("screen"); } catch { /* 넘어감 */ } }
});
function clearTimer() {
  if (tm.id) clearInterval(tm.id);
  tm.id = null;
}
function closeCook() {
  clearTimer();
  tm.step = null;
  bg.clear();
  clearInterval(bgId);
  bgId = null;
  drawBg();
  stopSpeaking();
  wakeLock?.release?.().catch(() => {});
  wakeLock = null;
}

// ---------- 부드러운 알림음 (Web Audio로 직접 만든 '띵동') ----------
let audio = null;
// 첫 터치 전에 오디오를 만들면 브라우저가 경고를 띄우고 어차피 소리가 안 난다 → 첫 터치 뒤에만 만든다
let touched = false;
document.addEventListener("pointerdown", () => { touched = true; }, { capture: true, once: true });
document.addEventListener("keydown", () => { touched = true; }, { capture: true, once: true });
function unlockAudio() {
  if (!touched) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
  } catch { audio = null; }
}
function chime(kind) {
  unlockAudio();
  if (!audio) return;
  // 타이머: 도-미-솔 두 번, 완성: 도-미-솔-높은 도 한 번. 사인파에 천천히 줄어드는 소리로 귀가 편하게.
  const notes = kind === "done" ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99, 0, 523.25, 659.25, 783.99];
  const t0 = audio.currentTime + 0.05;
  notes.forEach((f, k) => {
    if (!f) return;
    const t = t0 + k * 0.32;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 1.2);
  });
}
document.addEventListener("pointerdown", unlockAudio, { once: true });

// ---------- 배경 음악 · 버튼 소리 ----------
// 음악은 이 앱을 위해 직접 합성한 곡(scripts/make-bgm.py)이라 저작권 문제가 없다.
// <audio>가 아니라 Web Audio로 트는 이유: 아이폰은 <audio> 소리 크기를 코드로 못 바꾸고, 반복할 때 끊김이 생긴다.
const LOOP = 53.3333; // 곡 길이(초): 72BPM 16마디
const VOLS = { 1: 0.16, 2: 0.3, 3: 0.48 };
const music = {
  buf: null, loading: null, src: null, gain: null, startAt: 0, offset: 0, loopStart: 0,
  want: store.get("vg-music", "on") === "on", // 사용자가 '끄기'를 누르면 다음에 와도 안 튼다
  paused: false,                               // '잠깐 멈추기' (이번에만)
  holds: new Set(),                            // 말하기 듣는 중 · 다른 앱 보는 중
  ducked: false,                               // 읽어 주는 중이면 작게
  vol: store.get("vg-music-vol", "2"),
};
let sfxOn = store.get("vg-sfx", "on") === "on";
function musicLevel() { return (VOLS[music.vol] || VOLS[2]) * (music.ducked ? 0.35 : 1); }
async function musicLoad() {
  if (music.buf) return music.buf;
  if (!music.loading) {
    music.loading = fetch("/sounds/bgm.mp3").then((r) => r.arrayBuffer())
      .then((data) => new Promise((ok, bad) => audio.decodeAudioData(data, ok, bad)))
      .then((buf) => {
        // mp3는 앞뒤에 아주 짧은 빈 소리가 붙는다. 기기가 안 지웠으면 앞쪽(보통 1105샘플)을 건너뛰고 곡 길이만 반복
        const extra = buf.duration - LOOP;
        music.loopStart = extra > 0.005 ? Math.min(extra, 1105 / 44100) : 0;
        music.buf = buf;
        return buf;
      })
      .catch(() => { music.loading = null; return null; });
  }
  return music.loading;
}
async function musicSync() {
  const should = music.want && !music.paused && music.holds.size === 0;
  if (should && !music.src) {
    unlockAudio();
    if (!audio) return drawMusic(); // 첫 터치 전: '화면을 누르면 음악이 나와요'
    const buf = await musicLoad();
    if (!buf || music.src || !(music.want && !music.paused && music.holds.size === 0)) return drawMusic();
    music.gain = music.gain || audio.createGain();
    music.gain.connect(audio.destination);
    const src = audio.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = music.loopStart;
    src.loopEnd = Math.min(buf.duration, music.loopStart + LOOP);
    src.connect(music.gain);
    const now = audio.currentTime;
    music.gain.gain.cancelScheduledValues(now);
    music.gain.gain.setValueAtTime(0.0001, now);
    music.gain.gain.linearRampToValueAtTime(musicLevel(), now + 1.2); // 천천히 커지게
    src.start(now, music.loopStart + music.offset);
    music.startAt = now - music.offset;
    music.src = src;
  } else if (!should && music.src) {
    const now = audio.currentTime;
    music.offset = (now - music.startAt) % LOOP;
    music.gain.gain.cancelScheduledValues(now);
    music.gain.gain.setValueAtTime(music.gain.gain.value, now);
    music.gain.gain.linearRampToValueAtTime(0.0001, now + 0.3);
    music.src.stop(now + 0.32);
    music.src = null;
  }
  drawMusic();
}
function musicLevelNow() {
  if (!music.src || !audio) return;
  const now = audio.currentTime;
  music.gain.gain.cancelScheduledValues(now);
  music.gain.gain.setTargetAtTime(musicLevel(), now, 0.15);
}
function musicHold(why, on) { on ? music.holds.add(why) : music.holds.delete(why); musicSync(); }
function musicDuck(on) { if (music.ducked !== on) { music.ducked = on; musicLevelNow(); } }
const VOL_NAME = { 0: "끔", 1: "작게", 2: "보통", 3: "크게" };
// 스피커 버튼 한 개로: 끔 → 작게 → 보통 → 크게 → 끔. '끔'이면 음악도 버튼 소리도 끄고 다음에도 꺼진 채로
const volNow = () => (music.want ? music.vol : "0");
function drawMusic() {
  // 휴대폰은 첫 터치 전엔 소리가 안 난다(오디오가 잠겨 있음) → 그땐 '나오는 중'이라 하지 않는다
  const playing = !!music.src && audio?.state === "running";
  if (audio && !audio.__watched) { audio.__watched = true; audio.addEventListener?.("statechange", drawMusic); }
  const bar = $("#player");
  bar.classList.toggle("on", playing);
  const state = playing ? "음악 나오는 중" : music.holds.has("voice") || music.holds.has("listen") ? "말하는 동안 음악 멈춤" : music.want && music.paused ? "음악 잠깐 멈춤" : music.want ? "화면을 누르면 음악이 나와요" : "음악 꺼짐";
  $("#music-state").textContent = state;
  const tg = $("#music-toggle");
  tg.classList.toggle("is-playing", !!music.src); // 잠겨 있어도 틀기로 한 상태면 멈추기 버튼
  tg.setAttribute("aria-label", music.src ? "음악 잠깐 멈추기" : "음악 틀기");
  tg.title = state;
  const v = volNow();
  $("#music-vol-text").textContent = VOL_NAME[v];
  $("#music-vol").dataset.vol = v;
  $("#music-vol").setAttribute("aria-label", `소리 ${VOL_NAME[v]} (누르면 바뀌어요)`);
}
$("#music-toggle").addEventListener("click", () => {
  if (music.src) music.paused = true;
  else { music.want = true; music.paused = false; store.set("vg-music", "on"); }
  musicSync();
});
$("#music-vol").addEventListener("click", () => {
  const next = (Number(volNow()) + 1) % 4;
  if (next === 0) {
    music.want = false; music.paused = false; sfxOn = false;
    store.set("vg-music", "off"); store.set("vg-sfx", "off");
    musicSync().then(() => { music.offset = 0; });
  } else {
    if (!music.want) { music.want = true; music.paused = false; sfxOn = true; store.set("vg-music", "on"); store.set("vg-sfx", "on"); }
    music.vol = String(next);
    store.set("vg-music-vol", music.vol);
    musicLevelNow();
    musicSync();
  }
  drawMusic();
});
// 화면이 바뀌면 플레이어를 그 화면 머리줄 오른쪽으로 (홈은 '내 정보' 왼쪽). 머리줄이 없는 화면은 숨김.
// 말하기 화면에 있는 동안은 음악을 멈춘다
const NO_PLAYER = new Set(["intro", "setup", "wait", "error", "done"]);
function placePlayer(name) {
  const scr = document.querySelector(`[data-screen="${name}"]`);
  const p = $("#player");
  if (!scr) return;
  // '처음으로'·'다시 말하기'·'돌아가기' 버튼만 있는 화면은 그 버튼과 같은 줄로 묶어 머리줄을 만든다
  let top = scr.querySelector(":scope > header.top");
  if (!top && scr.firstElementChild?.matches("button.back")) {
    top = document.createElement("header");
    top.className = "top";
    const back = scr.firstElementChild;
    scr.insertBefore(top, back);
    top.append(back);
  }
  p.classList.toggle("in-hero", name === "prep");
  if (name === "prep") { // 준비 화면은 그림 칸 위쪽 가운데 (뒤로·읽어 주기 버튼 사이)
    scr.querySelector(".prep-hero").append(p);
    p.hidden = false;
  } else p.hidden = NO_PLAYER.has(name) || !top;
  if (top && name !== "prep") {
    let right = top.querySelector(".top-right");
    if (!right) { right = document.createElement("span"); right.className = "top-right"; top.append(right); }
    right.prepend(p);
  }
  musicHold("voice", name === "confirm");
}
window.addEventListener("screen", (e) => placePlayer(e.detail));
// 화면이 바뀌면 그 화면 제목으로 초점을 옮긴다: 화면 읽기 프로그램이 새 화면을 읽어 주고, 키보드는 그 자리부터 이어진다
function focusTitle(scope) {
  const h = scope?.querySelector("h1, h2, [data-focus]"); // 요리 화면은 제목 대신 단계 글
  if (!h) return;
  h.tabIndex = -1;
  requestAnimationFrame(() => h.focus({ preventScroll: true }));
}
let firstScreen = true;
window.addEventListener("screen", (e) => {
  if (firstScreen) { firstScreen = false; return; } // 처음 열 때는 그대로 (첫 화면부터 읽음)
  // 화면을 다 그린 뒤에 찾는다 (설정 화면은 보이는 쪽 제목)
  requestAnimationFrame(() => {
    const scr = document.querySelector(`[data-screen="${e.detail}"]`);
    if (scr && !scr.hidden) focusTitle(e.detail === "setup" ? scr.querySelector(".setup-page:not([hidden])") : scr);
  });
});
placePlayer(current() || "intro");
// 휴대폰은 첫 터치 전에는 소리를 못 낸다 → 첫 터치에 음악 시작 (꺼 두지 않았으면)
document.addEventListener("pointerdown", () => { if (music.want) musicSync(); }, { once: true });
document.addEventListener("keydown", () => { if (music.want) musicSync(); }, { once: true }); // 키보드로 쓰는 분
// 다른 앱을 보면 멈추고, 돌아오면 이어서
document.addEventListener("visibilitychange", () => musicHold("hidden", document.visibilityState !== "visible"));

// 버튼 소리: 짧고 작은 '톡' (귀에 거슬리지 않게 낮은 음에서 살짝 내려감)
function tap(kind = "tap") {
  if (!sfxOn) return;
  unlockAudio();
  if (!audio) return;
  const t = audio.currentTime + 0.005;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(kind === "go" ? 740 : 620, t);
  o.frequency.exponentialRampToValueAtTime(kind === "go" ? 988 : 480, t + 0.08);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.09, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + 0.16);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button, a.logo-link, .rec, [role=button]");
  if (!b || b.disabled) return;
  if (b.id === "say-food" || b.id === "say-ing" || b.id === "confirm-retry" || b.id === "confirm-add-say") return; // 말하기 직전엔 소리 내지 않음 (마이크에 들어감)
  tap(b.classList.contains("primary") ? "go" : "tap");
}, true);

// ---------- 6b. 완성 ----------
function openDone() {
  closeCook();
  markCooked(state.recipe);
  $("#done-name").textContent = state.recipe.title;
  const colors = ["#E07A3F", "#F6C445", "#86C57A", "#7FB8F2", "#F7A9A0", "#B48FE0"];
  $("#confetti").replaceChildren(...Array.from({ length: 46 }, (_, k) =>
    el("i", { style: `left:${Math.random() * 100}%;background:${colors[k % colors.length]};animation-delay:${(Math.random() * 0.9).toFixed(2)}s;animation-duration:${(2.4 + Math.random() * 1.6).toFixed(2)}s;transform:rotate(${Math.round(Math.random() * 360)}deg);${k % 3 ? "" : "border-radius:50%;"}` })));
  show("done");
  chime("done");
  speak(`다 만들었어요! ${state.recipe.title}, 맛있게 드세요.`);
}
$("#done-again").addEventListener("click", () => { state.step = 0; openCook(); });
$("#done-other").addEventListener("click", () => { if (state.items && state.items.length) renderPick(); else openHome(); });

// ---------- 읽어 주기 ----------
// 소리로 읽을 때는 괄호 속 무게(50g)·크기(2cm)는 빼고, 분수는 말로 ("1/2" → "반")
function forEar(text) {
  return String(text)
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/(\d+)[과와]\s*1\/2\s*([가-힣]+)/g, "$1$2 반")
    .replace(/(^|[^\d])1\/2/g, "$1반 ")
    .replace(/(\d+)\/(\d+)/g, (m, a, b) => `${b}분의 ${a} `)
    .replace(/0\.5\s*(cm|센티미터)(\s*크기)?/g, "새끼손톱 반만 한 크기")
    .replace(/(\d+(?:\.\d+)?)\s*cm/g, "$1센티미터")
    .replace(/(\d+(?:\.\d+)?)\s*mm/g, "$1밀리미터")
    .replace(/(\d+(?:\.\d+)?)\s*(mL|ml)\b/g, "$1밀리리터")
    .replace(/(\d+(?:\.\d+)?)\s*kg\b/g, "$1킬로그램")
    .replace(/(\d+(?:\.\d+)?)\s*g\b/g, "$1그램")
    .replace(/(\d+)\s*(도|℃|°C)/g, "$1도")
    .replace(/\s+/g, " ")
    .trim();
}
let koVoice = null;
function pickVoice() {
  try { koVoice = speechSynthesis.getVoices().find((v) => /^ko(-|_|$)/i.test(v.lang)) || null; } catch { koVoice = null; }
}
if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.addEventListener?.("voiceschanged", pickVoice); }
let speakToken = 0;
function speak(text) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const my = ++speakToken;
  // 긴 글은 한 번에 읽히면 중간에 끊기는 휴대폰이 있어 문장 단위로 나눠 차례로 읽는다
  const parts = forEar(text).split(/(?<=[.!?요다])\s+/).reduce((a, p) => {
    if (a.length && (a[a.length - 1] + " " + p).length < 120) a[a.length - 1] += " " + p; else a.push(p);
    return a;
  }, []).filter(Boolean);
  // 멈춘 바로 뒤에 말하면 첫 말이 묻히는 휴대폰이 있어 아주 잠깐 쉬고 시작
  setTimeout(() => {
    if (my !== speakToken) return; // 그 사이 '그만'을 눌렀거나 다른 말을 시작했으면 읽지 않음
    musicDuck(true);
    parts.forEach((p, k) => {
      const u = new SpeechSynthesisUtterance(p);
      if (k === parts.length - 1) { u.onend = () => { if (my === speakToken) musicDuck(false); }; u.onerror = u.onend; }
      u.lang = "ko-KR";
      if (koVoice) u.voice = koVoice; // 한국어 목소리가 있으면 그걸로 (영어 목소리로 읽는 것 막기)
      u.rate = 0.9;
      speechSynthesis.speak(u);
    });
  }, 60);
}
function stopSpeaking() {
  speakToken++;
  musicDuck(false);
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}

// ---------- 기다림 · 오류 ----------
let waitTimer = null;
function openWait(title, steps = []) {
  $("#wait-title").textContent = title;
  // 오래 걸리는 변환은 지금 무엇을 하는지 차례로 알려 준다
  clearInterval(waitTimer);
  let k = 0;
  if (steps.length) waitTimer = setInterval(() => { if (k < steps.length) $("#wait-title").textContent = steps[k++]; else clearInterval(waitTimer); }, 4500);
  $("#wait-tip").textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  show("wait");
}
$("#wait-cancel").addEventListener("click", () => { state.abort?.abort(); openHome(); });
$("#error-retry").addEventListener("click", () => state.lastAction?.());

function showError(err) {
  if (err.name === "AbortError") return;
  const busy = /429|503|많아요|시간 안에/.test(err.message);
  const offline = err.offline || !navigator.onLine;
  $("#error-title").textContent = offline ? "인터넷이 연결되지 않았어요" : busy ? "지금 쓰는 분이 많아요" : "잠깐 문제가 생겼어요";
  $("#error-text").textContent = offline ? "인터넷 연결을 확인해 주세요." : "잠시 후에 다시 눌러 주세요.";
  show("error");
}

// 몸 상태로 바꾼 재료를 실제로 한 일대로 말한다 (김치는 줄인 게 아니라 헹군 것, 어묵은 데친 것)
function didOf(h) {
  if (h.to === "뺐어요") return "뺐어요";
  if (/헹궈서/.test(h.to)) return /종이컵/.test(h.to) ? "줄이고 헹궜어요" : "헹궜어요";
  if (/데쳐서/.test(h.to)) return "데쳤어요";
  return "줄였어요";
}
function didLine(list) {
  const groups = new Map();
  for (const h of list) { const v = didOf(h); if (!groups.has(v)) groups.set(v, []); groups.get(v).push(h.name); }
  const join = { 줄였어요: "줄이고", 헹궜어요: "헹구고", "줄이고 헹궜어요": "줄이고 헹구고", 데쳤어요: "데치고", 뺐어요: "빼고" };
  const parts = [...groups].map(([v, names]) => [names.slice(0, 3).join("·"), v]);
  return parts.map(([n, v], i) => `${n} ${i < parts.length - 1 ? join[v] : v}`).join(", ");
}

// ---------- 서버 ----------
function profileForApi() {
  const p = state.profile;
  return { sex: p.sex, age: p.age, conditions: p.conditions, stage: p.stage };
}
// 지병·오늘 몸 상태를 사람 말로: ["고혈압", "당뇨", "소화"]
function careWords() {
  const c = (state.profile?.conditions || []).map((k) => CONDS.find((x) => x[0] === k)?.[1]).filter(Boolean);
  const t = { indigestion: "소화", sleep: "잠 못 잔 날" }[state.today];
  return t ? [...c, t] : c;
}
function careSteps() {
  const m = { hypertension: "간장·소금을 줄이고 있어요", diabetes: "설탕·꿀을 줄이고 있어요", dyslipidemia: "기름을 줄이고 있어요" };
  const out = (state.profile?.conditions || []).map((k) => m[k]).filter(Boolean);
  if (state.today === "indigestion") out.push("맵고 기름진 조리법을 바꾸고 있어요");
  if (state.today === "sleep") out.push("카페인이 든 재료를 빼고 있어요");
  return out;
}
function todayForApi() {
  return state.today === "ok" ? [] : [state.today];
}
async function api(path, body, cancellable = false) {
  const ctrl = new AbortController();
  if (cancellable) state.abort = ctrl;
  // 서버가 답을 안 주면 하염없이 기다리지 않게 (변환은 보통 5~20초, 넉넉히 90초)
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, path.includes("convert") ? 90000 : 20000);
  let res;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal });
  } catch (e) {
    if (timedOut) throw new Error("시간 안에 답을 받지 못했어요");
    if (e.name === "AbortError") throw e;
    const err = new Error("network");
    err.offline = true;
    throw err;
  }
  finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ---------- 시작 ----------
fillMascots();
if (state.profile) openHome();
else openIntro();
