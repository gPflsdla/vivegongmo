// 재료 또는 음식 이름으로 식약처 레시피 중 3개를 골라 준다.
// 몸 상태(지병·오늘 증상)는 순서와 주의 표시에만 쓰고, 치료식처럼 말하지 않는다.
import { RECIPES } from "./recipes.js";
import { household } from "./measure.js";
import { servingsOf } from "./health.js";
import { mealPercent, energyShare, dailyFor } from "./nutrition.js";

// 데이터의 이름만으로는 무슨 음식인지 알기 어려운 것
const NAME_FIX = { 아삭: "아삭 채소 피클" };
for (const r of RECIPES) if (NAME_FIX[r.name]) r.name = NAME_FIX[r.name];

const SYNONYMS = {
  계란: "달걀", 쇠고기: "소고기", 돼지: "돼지고기", 닭: "닭고기", 감자전분: "전분",
  호박: "애호박", 쪽파: "파", 실파: "파", 대파: "파", 버섯: "버섯",
};

// "두부랑 애호박이랑 계란 있어요" → ["두부", "애호박", "달걀"]
// 조사 떼기: 단, "사과·오이·냉이·바나나"처럼 끝 글자가 조사처럼 보여도 그 자체가 재료 이름이면 떼지 않는다
const JOSA = /(이랑|랑|하고|이나|나|와|과|도|만|은|는|이|가|을|를|에|있어요|있어|있고|있는데|있다|좀|조금)$/u;
let ALL_NAMES = null;
const isKnown = (w) => (ALL_NAMES ||= [...new Set(RECIPES.flatMap((r) => r.all.map((m) => m.replace(/\s/g, ""))))]).some((m) => m === w || (w.length >= 2 && m.includes(w)));
const JOSA_LIST = ["이랑", "랑", "하고", "이나", "나", "와", "과", "도", "만", "은", "는", "이", "가", "을", "를", "에", "좀", "조금"];
function dropJosa(w) {
  const bare = w.replace(/(있어요|있어|있고|있는데|있다)$/u, "");
  if (bare !== w) return bare ? dropJosa(bare) : w;
  // 떼어 볼 수 있는 모든 경우 중 재료 이름으로 아는 가장 긴 것 ("오이랑" → "오이", "사과" → "사과")
  const cands = [w, ...JOSA_LIST.filter((j) => w.endsWith(j) && w.length > j.length).map((j) => w.slice(0, -j.length))];
  isKnown(""); // 이름 목록 준비
  const known = cands.filter((c) => ALL_NAMES.includes(SYNONYMS[c] || c)).sort((a, b) => b.length - a.length); // 이름이 똑같은 것만 ("감자가루"에 끌려 "감자가"가 되지 않게)
  if (known.length) return known[0];
  return w.replace(JOSA, "") || w;
}
export function parseWords(text) {
  const words = String(text || "")
    .replace(/[^\p{Script=Hangul}A-Za-z0-9\s]/gu, " ") // 그림 글자(🥚)·문장부호 빼기
    .replace(/\d+\s*(모|개|알|장|줌|봉지|봉|팩|통|단|쪽|g|kg|그램|키로|근|마리|포기|공기|컵|숟가락)?/g, " ") // "두부 2모" → "두부"
    .split(/\s+/)
    .map(dropJosa)
    .map((w) => w.replace(/(있어요|있어|있다)$/u, ""))
    .map((w) => SYNONYMS[w] || w)
    .filter((w) => w.length >= 1 && !/^(그리고|또|집에|냉장고에|냉장고|재료|있어요|있어|좀|조금|다|요|다진|삶은|데친|썬|말린|익힌|볶은|구운|찐|생|냉동|남은)$/.test(w));
  // "돼지 고기" → "돼지고기"와 "고기"가 함께 남지 않게: 다른 단어에 들어 있는 짧은 단어는 뺀다
  // (단, "파"와 "양파"처럼 다른 재료는 둘 다 둔다)
  return [...new Set(words)].filter((w, i, a) => !a.some((o) => o !== w && o.endsWith(w) && !(NOT_SAME[w] || []).includes(o)));
}

// 한 글자 재료("파", "무")는 이름 끝이 같을 때만 같은 재료로 본다. 단, "양파"는 "파"가 아니다.
const NOT_SAME = { 파: ["양파"], 무: ["열무"], 고구마: ["고구마순", "고구마줄기"], 감자: ["감자전분"] };
function matches(main, word) {
  const m = main.replace(/\s/g, "");
  if (word.length === 1) return m === word || (m.endsWith(word) && !(NOT_SAME[word] || []).includes(m));
  return m.includes(word) && !(NOT_SAME[word] || []).includes(m);
}

// 음식 이름 끝의 요리 종류. 이름이 딱 맞는 레시피가 없을 때 "재료 + 종류"로 찾는다.
const DISH_TYPES = [
  ["나물", /나물|무침|숙채/], ["무침", /무침|나물/], ["찌개", /찌개|전골/], ["국", /국|탕/], ["탕", /탕|국/],
  ["찜", /찜/], ["죽", /죽|미음/], ["전", /전$|부침|지짐/], ["볶음", /볶음/], ["조림", /조림/], ["구이", /구이/], ["밥", /밥/],
];
function splitDish(q) {
  for (const [key, re] of DISH_TYPES) {
    if (q.length > key.length + 1 && q.endsWith(key)) return { base: q.slice(0, -key.length), re };
  }
  return null;
}

// 음식 이름 말투 정리: "김치찌개 먹고 싶어" → "김치찌개", 흔한 맞춤법 실수 바로잡기
const FOOD_TYPOS = [[/찌게/g, "찌개"], [/게란|게랸/g, "계란"], [/돈까스/g, "돈가스"], [/떡볶기/g, "떡볶이"], [/육계장/g, "육개장"], [/김치찜게/g, "김치찌개"], [/설렁탕|설농탕/g, "설렁탕"]];
export function cleanFood(text) {
  let q = String(text || "")
    .replace(/[.,!?~]/g, " ")
    .replace(/(오늘은?|저녁에?|점심에?|아침에?|으로|로)?\s*(먹고\s*싶어요?|먹고\s*싶다|먹을래요?|먹을까|해\s*먹을래요?|만들어\s*(줘|주세요|볼래요?)|해\s*(줘|주세요)|할래요?|레시피|만드는\s*법|요리법)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [re, to] of FOOD_TYPOS) q = q.replace(re, to);
  return q;
}
// "생선구이", "고기볶음"처럼 묶음 말로 말하면 그 묶음의 재료로 찾는다.
const FOOD_GROUPS = {
  생선: /생선|고등어|삼치|갈치|조기|가자미|연어|대구|명태|동태|코다리|임연수|광어|우럭|도미/,
  고기: /고기|돼지|소고기|쇠고기|닭|오리|등심|목살|삼겹/,
  해물: /해물|새우|오징어|조개|바지락|홍합|낙지|문어|굴|전복|게살/,
  채소: /채소|야채|호박|가지|양배추|브로콜리|당근|무|시금치/,
};
const groupHit = (base, text) => (FOOD_GROUPS[base] ? FOOD_GROUPS[base].test(text) : text.includes(base));

const PROCESSED = /스팸|소시지|비엔나|베이컨|^햄$|슬라이스햄|통조림햄/;
const HARD_NAME = /칩|강정|바삭|크런치|튀김|가라아게|커틀릿|까스|가스$|스틱|쿠키|누룽|육포|견과|떡$|떡꼬치|떡볶이|인절미|오징어채|쥐포|김부각|부각|족발/;
const CAFFEINE = /커피|녹차|홍차|말차|초콜릿|코코아/;
const HARSH_METHODS = ["튀기기", "굽기", "볶기"];

// 몸 상태에 따른 감점과 주의 표시. 숫자 근거가 없으면(null) 건드리지 않는다.
function assess(r, profile = {}, today = []) {
  const n = r.nutrition;
  const share = energyShare(n);
  const perMealNa = dailyFor(profile).sodium_mg / 3;
  const cond = new Set(profile.conditions || []);
  const todaySet = new Set(today);
  let penalty = 0;
  const badges = [];
  const notes = [];

  if (cond.has("hypertension") && n.sodium_mg != null) {
    if (n.sodium_mg > perMealNa) {
      penalty += 2;
      badges.push("짠 편이에요");
      notes.push("국물은 조금만 드시고, 간장·소금은 반만 넣어 보세요.");
    } else if (n.sodium_mg <= perMealNa * 0.5) badges.push("싱거운 편");
    // 50~100%는 '보통'이라 따로 표시하지 않는다 (92%를 '싱거운 편'이라 하면 틀린 말이 된다)
  }
  if (cond.has("diabetes") && share.carb != null && share.carb > 65) {
    penalty += 2;
    badges.push("탄수화물이 많아요");
    notes.push("밥이나 면은 평소보다 적게 곁들이세요.");
  }
  if (cond.has("dyslipidemia") && share.fat != null && share.fat > 30) {
    penalty += 2;
    badges.push("기름진 편이에요");
    notes.push("기름은 줄이고 굽기보다 찌거나 삶아 보세요.");
  }
  if (todaySet.has("indigestion")) {
    if (HARSH_METHODS.includes(r.method) || (share.fat != null && share.fat > 30)) {
      penalty += 3;
      badges.push("속이 불편할 땐 피하기");
    }
    notes.push("오늘은 적게 드시고, 찌거나 끓여서 부드럽게 드세요.");
  }
  if (todaySet.has("sleep")) {
    if (r.all.some((a) => CAFFEINE.test(a))) penalty += 10;
    notes.push("저녁이라면 잠들기 몇 시간 전에 가볍게 드세요.");
  }
  if (r.method === "튀기기" || /튀김|가라아게|까스|커틀릿/.test(r.name)) penalty += 2; // 변환하면 찌기·삶기로 바뀌어 원래 맛과 멀고, 어르신 한 끼로 덜 맞음
  if (/절임|피클|장아찌|청$/.test(r.name)) penalty += 1; // 식초·설탕이 많고 한 끼 반찬으로는 약함
  // 씹는 힘: 잇몸·혀 단계면 바삭하거나 쫄깃한 메뉴는 바꿔도 원래 맛과 멀어져서 뒤로, 국·찜·죽은 앞으로
  const stage = Number(profile.stage) || 1;
  if (stage >= 2) {
    if (HARD_NAME.test(r.name.replace(/\s/g, ""))) penalty += 2;
    if (r.method === "튀기기") penalty += 1.5;
    else if (r.method === "굽기") penalty += 0.5;
    else if (r.method === "끓이기" || r.method === "찌기") penalty -= 0.5;
  }
  if (stage === 3 && r.method === "볶기") penalty += 0.5;
  if (r.main.some((m) => PROCESSED.test(m.replace(/\s/g, "")))) penalty += 1.5; // 가공육은 짜고 기름져서 뒤로
  return { penalty, badges, notes: [...new Set(notes)] };
}

function toItem(r, matched, profile, today) {
  const a = assess(r, profile, today);
  // 카드에서 재료를 잘라 보여 주면, 고른 뒤 준비 화면에서 재료가 갑자기 늘어난 것처럼 보인다.
  // 그래서 주재료는 다 보여 주고, 양념·물은 따로 이름만 알려 준다.
  const main = r.main;
  const missing = r.main.filter((m) => !matched.includes(m));
  const seasonings = (r.all || []).filter((n) => !r.main.includes(n));
  const amounts = {};
  // 여러 인분으로 적힌 레시피는 카드에도 1인분 양을 보여 준다 (변환 결과와 같게: 두부 1모 → 1/2모)
  const serv = servingsOf(r);
  for (const n of new Set([...main, ...matched, ...missing])) {
    if (!r.amounts?.[n]) continue;
    const g = String(r.amounts[n]).match(/([\d.]+)\s*(g|ml|mL)\b/);
    amounts[n] = serv > 1 && g ? household(n, `${Math.round((Number(g[1]) / serv) * 2) / 2}${g[2]}`) : household(n, r.amounts[n]);
  }
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    method: r.method,
    mainIngredients: main,
    matched,
    missing,
    seasonings,
    allIngredients: r.all || r.main,
    amounts,
    line: `${r.method === "기타" ? "만드는" : r.method.replace(/기$/, "는")} ${r.category}`,
    nutrition: r.nutrition,
    mealPercent: mealPercent(r.nutrition, profile),
    badges: a.badges,
    notes: a.notes,
    tip: r.tip,
    _score: 0,
    _penalty: a.penalty,
  };
}

export function recommend({ mode, text, profile, today }) {
  if (mode === "food") text = cleanFood(text);
  const words = parseWords(text);
  if (words.length === 0) return { words, items: [], food: mode === "food" ? text : undefined };

  let scored;
  let unknown = [];
  if (mode === "food") {
    const q = String(text).replace(/[\s,.&()·]/g, "");
    // 계란·달걀은 같은 말로 본다
    const qs = [...new Set([q, q.replace(/계란/g, "달걀"), q.replace(/달걀/g, "계란")])];
    const split = splitDish(q); // "시금치나물" → 재료 "시금치" + 종류 "나물"
    scored = RECIPES.map((r) => {
      const name = r.name.replace(/[\s,.&()·]/g, "");
      // 한 글자 음식 종류("전", "죽", "국")는 이름 끝에 올 때만 (전복죽이 '전'으로 잡히지 않게)
      const same = qs.find((x) => (x.length === 1 ? new RegExp(`${x}($|[,&(])`).test(name) : name.includes(x)));
      let hit;
      if (qs.includes(name)) hit = 20; // 이름이 똑같으면 감점이 있어도 1위 ("잡채"는 냉잡채보다 잡채)
      else if (same) hit = 10 - Math.min(3, (name.length - same.length) * 0.3); // 이름이 비슷할수록 위로
      else if (split && (groupHit(split.base, name) || r.main.some((m) => groupHit(split.base, m))) && split.re.test(name)) hit = 8;
      else hit = words.filter((w) => w.length >= 2 && name.includes(w)).length * 3;
      return { r, score: hit, matched: [] };
    });
  } else {
    // 레시피 모음 어디에도 없는 말("ㅁㄴㅇㄹ", "아무거나")은 재료로 보지 않는다
    const known = words.filter((w) => RECIPES.some((r) => r.all.some((m) => matches(m, w))));
    unknown = words.filter((w) => !known.includes(w));
    words.length = 0;
    words.push(...known);
    scored = RECIPES.map((r) => {
      const matched = r.main.filter((m) => words.some((w) => matches(m, w)));
      const usedWords = words.filter((w) => r.main.some((m) => matches(m, w))).length;
      // 말한 재료를 많이 쓰고, 없는 재료는 적은 메뉴가 위로. 후식보다 식사 메뉴를 먼저.
      const score =
        usedWords * 4 - Math.max(0, r.main.length - matched.length) * 0.5 - (r.category === "후식" ? 3 : 0);
      return { r, score, used: usedWords, matched };
    });
  }

  const items = scored
    .filter((s) => (mode === "food" ? s.score > 0 : s.used > 0)) // 재료 하나만 말해도 재료가 많은 메뉴까지 버리지 않게
    .map((s) => ({ ...toItem(s.r, s.matched, profile, today), _score: s.score }))
    .sort((a, b) => b._score - b._penalty - (a._score - a._penalty))
    .slice(0, 3)
    .map(({ _score, _penalty, ...rest }) => rest);
  return { words, items, unknown, food: mode === "food" ? text : undefined };
}

export function findRecipe(id) {
  return RECIPES.find((r) => r.id === String(id)) || null;
}
