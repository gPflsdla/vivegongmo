// 변환 결과를 코드로 다듬는다. AI에게 다시 묻지 않고 확실히 고칠 수 있는 것만.
import { household } from "./measure.js";
import { parseGrams, servingsOf } from "./health.js";
import { same } from "./quality.js";

const VAGUE_AMOUNT = /조금|약간|적당|기호에\s*따라|취향|입맛에\s*맞게|넉넉히|소량/;
const FILLER_PREP = /^(준비해요|준비하기|준비|손질해요|손질하기|그대로|없음|-)$/;

export function repairRecipe(recipe, original) {
  // 1) 제목에 붙은 단계 설명 떼기: "전복죽 (3단계)", "사과 북엇국 (2단계: 잇몸으로 으깰 수 있어요)"
  recipe.title = recipe.title
    .replace(/\s*[(\[]\s*[^)\]]*(단계|잇몸|혀로|으깰|으깸)[^)\]]*[)\]]\s*/g, " ")
    .replace(/\s*(잇몸식|혀식|잇몸용|[123]단계(용|식)?)$/, "")
    .replace(/\s+/g, " ")
    .trim();

  // 1-1) 자주 나오는 말 실수 바로잡기: "만들어여" → "만들어요", "물을 부고" → "물을 붓고"
  const fix = (t) => String(t)
    .replace(/([어아해워])여([.!,\s]|$)/g, "$1요$2")
    .replace(/(물|육수|국물|소스)(을|를) 부고/g, "$1$2 붓고")
    .replace(/요요([.!]|$)/g, "요$1");
  recipe.steps = recipe.steps.map((s) => ({ ...s, text: fix(s.text) }));
  recipe.summary = fix(recipe.summary || "");
  recipe.cautions = (recipe.cautions || []).map(fix);

  // 2) 하나 마나 한 손질 문구 지우기
  for (const i of recipe.ingredients) if (FILLER_PREP.test(String(i.prep || "").trim())) i.prep = "";

  // 3) "적당히·기호에 따라" 같은 양은 원래 레시피 무게로 채운다
  const orig = original ? parseGrams(original.ingredientsText) : [];
  const n = servingsOf(original);
  for (const i of recipe.ingredients) {
    const outside = String(i.amount).replace(/\(.*?\)/g, "");
    if (!VAGUE_AMOUNT.test(i.amount) && outside.trim()) continue; // 양이 비었거나 모호할 때만
    if (/\d/.test(outside) && !VAGUE_AMOUNT.test(outside)) continue;
    const hit = orig.find((o) => same(o.name, i.name));
    if (hit) i.amount = household(i.name, `${Math.round((hit.g / n) * 2) / 2}g`);
    else if (/소금/.test(i.name)) i.amount = "1꼬집";
    else if (/설탕|꿀|물엿|올리고당/.test(i.name)) i.amount = "1/2찻숟가락";
    else if (/후추|후춧가루|깨/.test(i.name)) i.amount = "1꼬집";
  }

  // 4) 한 번만 쓰는 재료인데 과정 글의 양이 재료 칸과 다르면 재료 칸 양으로 맞춘다 (물·양념처럼 나눠 쓰는 건 제외)
  const AMT = "(\\d+(?:\\s*[과와]\\s*\\d+\\/\\d+)?(?:\\/\\d+)?\\s*(?:모|개|줌|장|종이컵|밥숟가락|찻숟가락|조각|토막|꼬집|대|쪽|마리|가닥|공기))";
  for (const ing of recipe.ingredients) {
    if (/물$|육수|국물|간장|소금|설탕|기름|식용유/.test(ing.name)) continue;
    const want = String(ing.amount).replace(/\s*\(.*\)\s*$/, "").replace(/^[^\d]+/, "");
    if (!/^\d/.test(want)) continue;
    const esc = ing.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`${esc}\\s+${AMT}`, "g");
    const where = recipe.steps.filter((s) => re.test(s.text) && ((re.lastIndex = 0), true));
    if (where.length !== 1) continue;
    where[0].text = where[0].text.replace(re, (m, a) => (a.replace(/\s/g, "") === want.replace(/\s/g, "") ? m : `${ing.name} ${want}`));
  }

  // 5) 과정 글에 나오는 재료가 그 단계 '쓰는 재료'에 빠져 있으면 넣는다 (요리 화면에 그 단계 양이 보이도록)
  for (const s of recipe.steps) {
    const t = s.text.replace(/\s/g, "");
    const uses = new Set(s.uses || []);
    for (const ing of recipe.ingredients) {
      const name = ing.name.replace(/\s/g, "");
      if ([...uses].some((u) => u === ing.name)) continue;
      const appears = name.length >= 2 ? t.includes(name) : new RegExp(`(^|[\\s,])${name}(\\s|을|를|이|과|와|에|\\d|$)`).test(s.text);
      if (appears) uses.add(ing.name);
    }
    s.uses = [...uses];
  }
  return recipe;
}
