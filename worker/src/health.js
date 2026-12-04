// 몸 상태에 맞춰 양념 양을 "코드로" 정한다.
// AI에게 "줄여 줘"라고만 하면 양을 그대로 두는 일이 많아서(2026-12-01 시험),
// 원래 레시피의 무게를 읽어 줄일 양을 미리 계산해 AI에게 주고, 변환 뒤에도 그 양이 지켜졌는지 확인해 맞춘다.
// 일반 식생활 안내 수준이며 치료식이 아니다.
import { household, nice, toMl, spoonGrams } from "./measure.js";
import { same } from "./quality.js";

// [조건, 재료 이름 규칙, 곱할 값, 이유]
export const HEALTH_RULES = [
  ["hypertension", /간장|소금|된장|고추장|쌈장|춘장|청국장|두반장|젓갈|젓$|액젓|피시소스|굴소스|케첩|케찹|스프$|수프$|다시다|조미료|치킨스톡|스톡$|쯔유|장국|데리야끼|우스터/, 0.5, "혈압"],
  ["diabetes", /설탕|물엿|올리고당|꿀|조청|요리당|시럽|청$|매실액|매실엑기스|잼$|쨈$|연유|케첩|케찹/, 0.5, "당뇨"], // 청$: 매실청·유자청·레몬청
  ["dyslipidemia", /기름|식용유|올리브유|버터|마요네즈|생크림/, 0.5, "콜레스테롤"],
  ["indigestion", /고춧가루|고추장|두반장|청양고추|후추|겨자|와사비|고추냉이|고추기름|스리라차|칠리|핫소스|카레가루|커리/, 0.5, "속 편하게"],
  ["sleep", /커피|에스프레소|녹차|홍차|말차|초콜릿|코코아/, 0, "잠"],
];

// "양념장 저염간장(5g)", "저염간장 5g(1작은술)" → [{name:"저염간장", g:5}]
export function parseGrams(text = "") {
  const out = [];
  for (const raw of String(text).split(/[,\n/]|\.\s/)) { // "식초 2g. 소금 1g"처럼 마침표로 이은 것도 나눈다
    const chunk = raw.replace(/[●·•\[\]]/g, " ").replace(/^.*?:/, "").trim();
    const m = chunk.match(/(\d+(?:\.\d+)?)\s*(g|ml|mL|cc)(?![a-zA-Z])/);
    if (!m) continue;
    const head = chunk.split(/[(\d]/)[0].trim();
    const name = head.split(/\s+/).filter(Boolean).pop();
    if (!name || !/[가-힣]/.test(name)) continue;
    out.push({ name, g: Number(m[1]) });
  }
  return out;
}

// 원래 레시피가 몇 인분 양인지 어림한다. 물·육수·기름을 뺀 재료 무게가 550g을 넘으면 350g을 1인분으로 본다.
// (식약처 레시피 중 약 10%가 2~4인분 양으로 적혀 있음. 그대로 두면 간장 2밥숟가락을 한 사람이 먹게 됨)
const NOT_SOLID = /물$|육수|쌀뜨물|국물|다시마물|우유|두유|기름$|식용유/;
// 마른 곡물·마른 면은 익히면 2~2.5배가 되므로 먹는 양으로 바꿔 더한다 (현미 200g = 밥 두 공기 넘게)
const DRY_GRAIN = /^(쌀|현미|찹쌀|멥쌀|보리|잡곡|흑미|귀리|오트밀|불린쌀|백미)$/;
const DRY_NOODLE = /소면|중면|스파게티|파스타|당면|국수|메밀면|쌀국수|마카로니|펜네/;
function solidWeight(recipe) {
  return parseGrams(recipe.ingredientsText)
    .filter((x) => !NOT_SOLID.test(x.name))
    .reduce((a, b) => a + b.g * (DRY_GRAIN.test(b.name) ? 2.5 : DRY_NOODLE.test(b.name) ? 2 : 1), 0);
}
export function servingsOf(recipe) {
  if (!recipe) return 1;
  const solids = solidWeight(recipe);
  return solids > 550 ? Math.max(2, Math.round(solids / 350)) : 1;
}

const round = (v) => (v >= 5 ? Math.round(v) : Math.round(v * 2) / 2);

// 원래 레시피 + 몸 상태 → 줄일(뺄) 재료 목록
export function healthPlan(recipe, profile = {}, today = []) {
  if (!recipe) return [];
  const on = new Set([...(profile.conditions || []), ...today]);
  const plan = [];
  const n = servingsOf(recipe);
  // 식약처 레시피는 소스 재료를 따로 적어 '간장'이 두 번 나오기도 한다 → 같은 이름은 합쳐서 한 번만 줄인다
  const merged = new Map();
  for (const { name, g } of parseGrams(recipe.ingredientsText)) merged.set(name, (merged.get(name) || 0) + g);
  for (const [name, whole] of merged) {
    const g = round(whole / n); // 1인분 양을 기준으로 줄인다
    if (g < 0.5) continue; // 소금 0.2g처럼 이미 아주 적은 양은 그대로
    const hit = HEALTH_RULES.filter(([key, re]) => on.has(key) && re.test(name));
    if (!hit.length) continue;
    const factor = Math.min(...hit.map((h) => h[2]));
    plan.push({ name, from: g, to: round(g * factor), remove: factor === 0, why: [...new Set(hit.map((h) => h[3]))] });
  }
  return plan;
}

// AI에게 줄 지시 줄
export function planLines(plan) {
  return plan.map((p) =>
    p.remove
      ? `${p.name}: 이번에는 빼 (${p.why.join("·")} 때문).`
      : `${p.name}: 원래 ${p.from}g → ${p.to}g로 줄여서 써. 재료 칸과 과정 글 모두 이 양으로 (${p.why.join("·")} 때문).`
  );
}

const gramsOf = (amount = "") => {
  const m = String(amount).match(/\(\s*([\d.]+)\s*(?:g|mL|ml)\s*\)|^([\d.]+)\s*(?:g|mL|ml)$/);
  return m ? Number(m[1] || m[2]) : null;
};
// 끝의 무게 괄호만 뗀다: "주사위 크기(2cm) 4조각 (30g)" → "주사위 크기(2cm) 4조각" (앞 괄호까지 떼면 과정 글에 "(2cm) 4조각"이 남음)
export const shortAmount = (a) => String(a).replace(/\s*\([^()]*\)\s*$/, "").trim();

// 과정 글 속 "재료 이름 + 옛 양"을 새 양으로
export function swapInSteps(recipe, name, oldShort, newShort) {
  if (!oldShort || oldShort === newShort) return;
  // "얇게 썬 5장"은 글에서 "돼지고기 5장"으로 쓰기도 해서 앞의 설명을 뗀 모양도 찾는다
  // "1/4줌(500원 동전 굵기)"은 글에서 "당면 1/4줌"으로만 쓰기도 해서 속 괄호를 뺀 모양도 찾는다
  const bare = oldShort.replace(/\([^()]*\)/g, "").replace(/\s+/g, " ").trim();
  const olds = [...new Set([oldShort, oldShort.replace(/^[^\d]+/, ""), bare, bare.replace(/^[^\d]+/, "")])].filter((o) => o && !/^[^(]*\)/.test(o));
  recipe.steps = recipe.steps.map((s) => {
    // 한 모양만 바꾼다 (바꾼 글을 짧은 모양으로 또 바꾸면 양이 두 번 붙음)
    const o = olds.find((x) => s.text.includes(`${name} ${x}`));
    if (o) return { ...s, text: s.text.split(`${name} ${o}`).join(`${name} ${newShort}`) };
    // "손바닥 크기 1장의 연어를"처럼 양이 이름 앞에 오는 글 (연어 양을 '2토막'으로 바꿨는데 글엔 '손바닥 크기 1장'이 남던 것)
    const r = olds.find((x) => s.text.includes(`${x}의 ${name}`));
    return r ? { ...s, text: s.text.split(`${r}의 ${name}`).join(`${newShort}의 ${name}`) } : s;
  });
}

// "1/2밥숟가락 → 3/4찻숟가락"처럼 단위가 다르면 줄었는지 한눈에 안 보이니, 원래 양을 같은 단위로 바꿔 보여 준다
const num = (t) => {
  const m = String(t).match(/^(?:(\d+)\s*[과와]\s*)?(\d+)(?:\/(\d+))?/);
  if (!m) return null;
  return (m[1] ? Number(m[1]) : 0) + (m[3] ? Number(m[2]) / Number(m[3]) : Number(m[2]));
};
export function sameUnit(from, to) {
  const unit = (t) => (String(t).match(/(밥숟가락|찻숟가락|종이컵)/) || [])[1];
  const uf = unit(from), ut = unit(to);
  if (!uf || !ut || uf === ut) return from;
  const ML = { 밥숟가락: 15, 찻숟가락: 5, 종이컵: 180 };
  const v = num(from);
  if (v == null) return from;
  const n = nice((v * ML[uf]) / ML[ut]);
  return n ? `${n}${ut}` : from;
}

// 원래 레시피가 여러 인분인데 AI가 양을 그대로 옮겼으면, 코드가 1인분으로 나눈다.
// 돌려주는 값: 나눈 배수 (안 나눴으면 1)
export function enforceServing(recipe, original) {
  const n = servingsOf(original);
  if (n < 2) return 1;
  const raw = (list) => list.filter((x) => !NOT_SOLID.test(x.name)).reduce((a, x) => a + (x.g || 0), 0);
  const target = raw(parseGrams(original.ingredientsText)) / n;
  const now = raw(recipe.ingredients.map((i) => ({ name: i.name, g: gramsOf(i.amount) })));
  if (now <= target * 1.5) return 1;
  const factor = target / now;
  for (const ing of recipe.ingredients) {
    const g = gramsOf(ing.amount);
    if (g == null) continue;
    const old = shortAmount(ing.amount);
    ing.amount = household(ing.name, `${round(g * factor)}${/mL|ml/.test(ing.amount) ? "mL" : "g"}`);
    swapInSteps(recipe, ing.name, old, shortAmount(ing.amount));
  }
  return Math.round((1 / factor) * 10) / 10;
}

// 변환 결과에 계획을 지킨다. 덜 줄였으면 재료 칸과 과정 글의 양을 고친다.
// 돌려주는 값: 화면에 보여 줄 "몸 상태에 맞춰 바꾼 것" 목록
export function applyPlan(recipe, plan) {
  const shown = [];
  for (const p of plan) {
    // 이름이 똑같은 재료를 먼저 찾는다 ('저염된장'을 '저염재래된장 콩'과 헷갈리지 않게)
    const flat = (x) => String(x).replace(/\s/g, "");
    let idx = recipe.ingredients.findIndex((i) => flat(i.name) === flat(p.name));
    if (idx < 0) idx = recipe.ingredients.findIndex((i) => same(i.name, p.name) && !/콩$/.test(flat(i.name)));
    const fromText = shortAmount(household(p.name, `${p.from}g`));
    if (idx < 0) {
      if (p.remove) shown.push({ name: p.name, from: fromText, to: "뺐어요", why: p.why });
      continue;
    }
    const ing = recipe.ingredients[idx];
    if (p.remove) {
      recipe.ingredients.splice(idx, 1);
      recipe.steps = recipe.steps.map((s) => ({ ...s, uses: (s.uses || []).filter((u) => !same(u, ing.name)) }));
      shown.push({ name: ing.name, from: fromText, to: "뺐어요", why: p.why });
      continue;
    }
    const now = gramsOf(ing.amount);
    if (now == null || now > p.to * 1.25) {
      const old = shortAmount(ing.amount);
      const next = household(ing.name, `${p.to}g`);
      ing.amount = next;
      const nextShort = shortAmount(next);
      swapInSteps(recipe, ing.name, old, nextShort);
    }
    // 집 계량으로는 같아 보여도(1g·0.5g 모두 '1/2찻숟가락') 무게가 줄었으면 무게를 같이 보여 준다.
    let to = shortAmount(ing.amount);
    let from = sameUnit(fromText, to);
    const nowG = gramsOf(ing.amount);
    if (nowG != null && nowG < p.from) {
      if (from === to) { from = `${from} (${p.from}g)`; to = `${to} (${nowG}g)`; }
      shown.push({ name: ing.name, from, to, why: p.why });
    }
  }
  return shown;
}

// 원래 레시피가 없는 음식(말로 입력한 '김치찌개' 등)은 줄일 기준 무게가 없다.
// 그래서 1인분에 보통 쓰는 양(1/2밥숟가락쯤)의 반, 즉 1/4밥숟가락(약 3.75mL)을 넘지 않게 맞춘다.
// 소금은 1g(2꼬집)까지. 잠 못 잔 날의 카페인 재료는 뺀다. 일반 식생활 안내 수준이며 치료식이 아니다.
const FREE_CAP_ML = 3.75;
export function capForHealth(recipe, profile = {}, today = []) {
  const on = new Set([...(profile.conditions || []), ...today]);
  const shown = [];
  if (!on.size) return shown;
  for (const ing of [...recipe.ingredients]) {
    const hit = HEALTH_RULES.filter(([key, re]) => on.has(key) && re.test(ing.name.replace(/\s/g, "")));
    if (!hit.length) continue;
    const why = [...new Set(hit.map((h) => h[3]))];
    if (hit.some((h) => h[2] === 0)) {
      recipe.ingredients.splice(recipe.ingredients.indexOf(ing), 1);
      recipe.steps = recipe.steps.map((s) => ({ ...s, uses: (s.uses || []).filter((u) => !same(u, ing.name)) }));
      shown.push({ name: ing.name, from: shortAmount(ing.amount), to: "뺐어요", why });
      continue;
    }
    const per = spoonGrams(ing.name) / 15; // 1mL의 무게
    const nowG = gramsOf(ing.amount) ?? (toMl(ing.amount) ? toMl(ing.amount) * per : null);
    if (nowG == null) continue; // '청양고추 1개'처럼 숟가락으로 재지 않는 건 그대로
    // 매운 양념은 '속 편하게'만 해당하면 1/2밥숟가락까지 (카레 가루를 1/4로 줄이면 카레 맛이 안 난다)
    const capMl = hit.every((h) => h[0] === "indigestion") ? FREE_CAP_ML * 2 : FREE_CAP_ML;
    const capG = /소금|죽염|천일염/.test(ing.name) ? 1 : Math.round(capMl * per * 10) / 10;
    if (nowG <= capG * 1.1) continue; // AI가 이미 충분히 줄였으면 그대로
    const old = shortAmount(ing.amount);
    ing.amount = household(ing.name, `${capG}g`);
    swapInSteps(recipe, ing.name, old, shortAmount(ing.amount));
    // 반올림해서 같은 양이 되면 줄였다고 하지 않는다 (고추장 1/2 → 1/2밥숟가락)
    if (sameUnit(old, shortAmount(ing.amount)) !== shortAmount(ing.amount)) shown.push({ name: ing.name, from: sameUnit(old, shortAmount(ing.amount)), to: shortAmount(ing.amount), why });
  }
  return shown;
}

// 줄인 짠 양념으로 1인분 나트륨이 얼마나 줄었는지 (식품성분표 대략값, mg/g). 화면에는 '약'을 붙여 보여 준다
const NA_PER_G = [ // 100g당 나트륨(mg) ÷ 100
  [/새우젓|멸치젓|젓갈/, 200], [/소금|천일염|죽염|꽃소금|구운소금/, 390], [/액젓|피시소스/, 70],
  [/저염\s?간장|저나트륨\s?간장/, 35], [/국간장|조선간장/, 70], [/맛간장|간장소스/, 40], [/간장/, 57],
  [/저염\s?된장/, 28], [/된장|청국장/, 43], [/쌈장/, 26], [/고추장/, 24], [/굴소스/, 45], [/춘장/, 35],
];
export function sodiumCut(plan, shown) {
  let mg = 0;
  for (const p of plan) {
    if (!(p.why || []).includes("혈압") && !/혈압/.test(String(p.why))) continue;
    if (!shown.some((h) => h.name === p.name || h.name.includes(p.name) || p.name.includes(h.name))) continue; // 실제로 줄인 것만
    const na = NA_PER_G.find(([re]) => re.test(p.name.replace(/\s/g, "")))?.[1];
    if (!na) continue;
    mg += (p.remove ? p.from : Math.max(0, p.from - p.to)) * na;
  }
  return Math.round(mg);
}

// 고혈압: 김치·깍두기·장아찌는 양을 반으로 줄이면 음식이 달라지므로 '물에 한 번 헹궈' 짠맛을 뺀다.
// 원래 레시피가 없는 음식(말로 입력)은 1인분 1/2종이컵까지로도 맞춘다 (깍두기 1종이컵 ≈ 나트륨 1,000mg)
const PICKLED = /김치|깍두기|섞박지|장아찌|짠지|단무지|오이지|짱아찌/;
// 어묵·햄·소시지는 그 자체가 짜서(어묵 100g에 나트륨 약 800mg) 끓는 물에 데쳐 짠맛·기름을 뺀다
const PROCESSED = /어묵|오뎅|햄|소시지|비엔나|베이컨|스팸|맛살/;
export function rinseSalty(recipe, profile = {}, free = false) {
  if (!(profile.conditions || []).includes("hypertension")) return [];
  const shown = [];
  for (const ing of recipe.ingredients) {
    const n = ing.name.replace(/\s/g, "");
    if (PROCESSED.test(n) && !/햄버/.test(n) && !/국물|육수/.test(n)) {
      if (!/데쳐|데치/.test(ing.prep || "")) {
        const p = String(ing.prep || "").trim();
        ing.prep = `${p}${p && !/[.!?]$/.test(p) ? "." : ""} 끓는 물에 살짝 데쳐 짠맛을 빼요.`.trim();
      }
      shown.push({ name: ing.name, from: shortAmount(ing.amount), to: "데쳐서", why: ["혈압"] });
      continue;
    }
    if (!PICKLED.test(n) || /국물|육수/.test(n)) continue;
    const before = shortAmount(ing.amount);
    let to = "헹궈서";
    if (free && (toMl(ing.amount) || 0) > 100) {
      ing.amount = "1/2종이컵";
      swapInSteps(recipe, ing.name, before, "1/2종이컵");
      to = "1/2종이컵, 헹궈서";
    }
    if (!/헹궈|헹구/.test(ing.prep || "")) {
      const p = String(ing.prep || "").trim();
      ing.prep = `${p}${p && !/[.!?]$/.test(p) ? "." : ""} 물에 한 번 헹궈 짠맛을 빼요.`.trim();
    }
    shown.push({ name: ing.name, from: before, to, why: ["혈압"] });
  }
  return shown;
}
