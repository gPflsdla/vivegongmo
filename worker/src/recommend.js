// 재료 또는 음식 이름으로 식약처 레시피 중 3개를 골라 준다.
// 몸 상태(지병·오늘 증상)는 순서와 주의 표시에만 쓰고, 치료식처럼 말하지 않는다.
import { RECIPES } from "./recipes.js";
import { household } from "./measure.js";
import { mealPercent, energyShare, dailyFor } from "./nutrition.js";

const SYNONYMS = {
  계란: "달걀", 쇠고기: "소고기", 돼지: "돼지고기", 닭: "닭고기", 감자전분: "전분",
  호박: "애호박", 쪽파: "파", 실파: "파", 대파: "파", 버섯: "버섯",
};

// "두부랑 애호박이랑 계란 있어요" → ["두부", "애호박", "달걀"]
export function parseWords(text) {
  return String(text || "")
    .replace(/[.,!?~·]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/(이랑|랑|하고|이나|나|와|과|도|만|은|는|이|가|을|를|에|있어요|있어|있고|있는데|있다|좀|조금)$/u, ""))
    .map((w) => w.replace(/(있어요|있어|있다)$/u, ""))
    .map((w) => SYNONYMS[w] || w)
    .filter((w) => w.length >= 1 && !/^(그리고|또|집에|냉장고에|냉장고|재료|있어요|있어|좀|조금|다|요)$/.test(w));
}

// 한 글자 재료("파", "무")는 이름 끝이 같을 때만 같은 재료로 본다. 단, "양파"는 "파"가 아니다.
const NOT_SAME = { 파: ["양파"], 무: ["열무"] };
function matches(main, word) {
  const m = main.replace(/\s/g, "");
  if (word.length === 1) return m === word || (m.endsWith(word) && !(NOT_SAME[word] || []).includes(m));
  return m.includes(word);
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

const PROCESSED = /스팸|소시지|비엔나|베이컨|^햄$|슬라이스햄|통조림햄/;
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
    } else if (n.sodium_mg <= perMealNa * 0.7) badges.push("싱거운 편");
    // 70~100%는 '보통'이라 따로 표시하지 않는다 (92%를 '싱거운 편'이라 하면 틀린 말이 된다)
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
  if (r.method === "튀기기") penalty += 1; // 어르신 한 끼로는 덜 맞음
  if (r.main.some((m) => PROCESSED.test(m.replace(/\s/g, "")))) penalty += 1.5; // 가공육은 짜고 기름져서 뒤로
  return { penalty, badges, notes: [...new Set(notes)] };
}

function toItem(r, matched, profile, today) {
  const a = assess(r, profile, today);
  const main = r.main.slice(0, 4);
  const missing = r.main.filter((m) => !matched.includes(m)).slice(0, 3);
  const amounts = {};
  for (const n of new Set([...main, ...matched, ...missing])) if (r.amounts?.[n]) amounts[n] = household(n, r.amounts[n]);
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    method: r.method,
    mainIngredients: main,
    matched,
    missing,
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
  const words = parseWords(text);
  if (words.length === 0) return { words, items: [] };

  let scored;
  if (mode === "food") {
    const q = String(text).replace(/\s/g, "");
    const split = splitDish(q); // "시금치나물" → 재료 "시금치" + 종류 "나물"
    scored = RECIPES.map((r) => {
      const name = r.name.replace(/\s/g, "");
      let hit;
      if (name.includes(q)) hit = 10 - Math.min(3, (name.length - q.length) * 0.3); // 이름이 비슷할수록 위로
      else if (split && (name.includes(split.base) || r.main.some((m) => m.includes(split.base))) && split.re.test(name)) hit = 8;
      else hit = words.filter((w) => w.length >= 2 && name.includes(w)).length * 3;
      return { r, score: hit, matched: [] };
    });
  } else {
    scored = RECIPES.map((r) => {
      const matched = r.main.filter((m) => words.some((w) => matches(m, w)));
      const usedWords = words.filter((w) => r.main.some((m) => matches(m, w))).length;
      // 말한 재료를 많이 쓰고, 없는 재료는 적은 메뉴가 위로. 후식보다 식사 메뉴를 먼저.
      const score =
        usedWords * 4 - Math.max(0, r.main.length - matched.length) * 0.5 - (r.category === "후식" ? 3 : 0);
      return { r, score: usedWords ? score : -Infinity, matched };
    });
  }

  const items = scored
    .filter((s) => s.score > 0)
    .map((s) => ({ ...toItem(s.r, s.matched, profile, today), _score: s.score }))
    .sort((a, b) => b._score - b._penalty - (a._score - a._penalty))
    .slice(0, 3)
    .map(({ _score, _penalty, ...rest }) => rest);
  return { words, items };
}

export function findRecipe(id) {
  return RECIPES.find((r) => r.id === String(id)) || null;
}
