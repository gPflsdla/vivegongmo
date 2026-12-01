// 몸 상태에 맞춰 양념 양을 "코드로" 정한다.
// AI에게 "줄여 줘"라고만 하면 양을 그대로 두는 일이 많아서(2026-12-01 시험),
// 원래 레시피의 무게를 읽어 줄일 양을 미리 계산해 AI에게 주고, 변환 뒤에도 그 양이 지켜졌는지 확인해 맞춘다.
// 일반 식생활 안내 수준이며 치료식이 아니다.
import { household } from "./measure.js";
import { same } from "./quality.js";

// [조건, 재료 이름 규칙, 곱할 값, 이유]
export const HEALTH_RULES = [
  ["hypertension", /간장|소금|된장|고추장|쌈장|춘장|청국장|젓갈|젓$|액젓|굴소스|케첩/, 0.5, "혈압"],
  ["diabetes", /설탕|물엿|올리고당|꿀|조청|요리당|시럽|매실청|매실액|잼$/, 0.5, "당뇨"],
  ["dyslipidemia", /기름|식용유|올리브유|버터|마요네즈|생크림/, 0.5, "콜레스테롤"],
  ["indigestion", /고춧가루|고추장|청양고추|후추|겨자|와사비|고추기름/, 0.5, "속 편하게"],
  ["sleep", /커피|에스프레소|녹차|홍차|말차|초콜릿|코코아/, 0, "잠"],
];

// "양념장 저염간장(5g)", "저염간장 5g(1작은술)" → [{name:"저염간장", g:5}]
export function parseGrams(text = "") {
  const out = [];
  for (const raw of String(text).split(/[,\n]/)) {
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

const round = (v) => (v >= 5 ? Math.round(v) : Math.round(v * 2) / 2);

// 원래 레시피 + 몸 상태 → 줄일(뺄) 재료 목록
export function healthPlan(recipe, profile = {}, today = []) {
  if (!recipe) return [];
  const on = new Set([...(profile.conditions || []), ...today]);
  const plan = [];
  for (const { name, g } of parseGrams(recipe.ingredientsText)) {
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
const shortAmount = (a) => String(a).replace(/\s*\(.*\)\s*$/, "").trim();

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
      if (old && old !== nextShort) {
        recipe.steps = recipe.steps.map((s) => ({ ...s, text: s.text.split(`${ing.name} ${old}`).join(`${ing.name} ${nextShort}`) }));
      }
    }
    // 집 계량으로는 같아 보여도(1g·0.5g 모두 '1/2찻숟가락') 무게가 줄었으면 무게를 같이 보여 준다.
    let from = fromText;
    let to = shortAmount(ing.amount);
    const nowG = gramsOf(ing.amount);
    if (nowG != null && nowG < p.from) {
      if (from === to) { from = `${from} (${p.from}g)`; to = `${to} (${nowG}g)`; }
      shown.push({ name: ing.name, from, to, why: p.why });
    }
  }
  return shown;
}
