// 변환 결과를 코드로 다듬는다. AI에게 다시 묻지 않고 확실히 고칠 수 있는 것만.
import { household, toMl } from "./measure.js";
import { parseGrams, servingsOf } from "./health.js";
import { same } from "./quality.js";

const VAGUE_AMOUNT = /조금|약간|적당|기호에\s*따라|취향|입맛에\s*맞게|넉넉히|소량/;
const FILLER_PREP = /^(준비해요|준비하기|준비|손질해요|손질하기|그대로|없음|-)$/;

// 앞 낱말 받침에 맞춘 조사 (을/를, 은/는, 이/가)
function josaFix(word, j) {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  const has = c >= 0 && c < 11172 && c % 28 !== 0;
  return { 을: has ? "을" : "를", 를: has ? "을" : "를", 은: has ? "은" : "는", 는: has ? "은" : "는", 이: has ? "이" : "가", 가: has ? "이" : "가" }[j] || j;
}
export function repairRecipe(recipe, original) {
  // 1) 제목에 붙은 단계 설명 떼기: "전복죽 (3단계)", "사과 북엇국 (2단계: 잇몸으로 으깰 수 있어요)"
  recipe.title = recipe.title
    .replace(/\s*[(\[]\s*[^)\]]*(단계|잇몸|혀로|으깰|으깸|으깨|약한 이|씹어|먹어요)[^)\]]*[)\]]\s*/g, " ")
    .replace(/\s*(잇몸식|혀식|잇몸용|[123]단계(용|식)?)$/, "")
    // "감자조림 다지기", "닭볶음탕 다지기 볶음" → "부드러운 감자조림", "부드러운 닭볶음탕" (조리 동작이 이름처럼 붙은 것)
    .replace(/^(.+?)\s+(다지기|다진 것|갈기|간 것)(\s+(볶음|조림|찜))?$/, (m, name) => (/^부드러운/.test(name) ? name : `부드러운 ${name}`))
    .replace(/\s+/g, " ")
    .trim();

  // 1-1) 자주 나오는 말 실수 바로잡기: "만들어여" → "만들어요", "물을 부고" → "물을 붓고"
  const fix = (t) => String(t)
    // 예전 양 바꾸기에서 남은 꼬리: "동전 모양으로 썬 6조각(2cm) 4조각" → "동전 모양으로 썬 6조각"
    .replace(/(\d+(?:\/\d+)?(?:조각|장|개|토막))\(\d+(?:\.\d+)?cm\)\s*\d+(?:\/\d+)?조각/g, "$1")
    .replace(/(잇몸으로|혀로|이로) 으실 수/g, "$1 으깨 드실 수") // AI 오타 "잇몸으로 으실 수"
    .replace(/(\d+)(종이컵|밥숟가락)[과와]\s*(\d+\/\d+)\2/g, "$1과 $3$2") // "물 1종이컵과 1/4종이컵" → "물 1과 1/4종이컵"
    .replace(/밥주자로/g, "주걱으로").replace(/밥주자/g, "주걱")
    .replace(/갈은 (것|재료|고기|죽|팥|콩)/g, "간 $1") // '갈은 것' → '간 것'
    .replace(/([어아해워])여([.!,\s]|$)/g, "$1요$2")
    .replace(/(물|육수|국물|소스)(을|를) 부고/g, "$1$2 붓고")
    .replace(/(\d(?:종이컵|밥숟가락|꼬집|개|모|줌|장|쪽|조각|토막|대|마리|가닥|공기))\s+(을|를|에|으로|로|과|와|이|가|은|는|도|만|의)(?=[\s,.]|$)/g, "$1$2") // "1/4종이컵 에" → "1/4종이컵에"
    .replace(/(\d(?:종이컵|밥숟가락|꼬집|개|모|줌|장|쪽|조각|토막|대|마리|가닥|공기))\s+([,.])/g, "$1$2") // "1/4종이컵 ," → "1/4종이컵,"
    .replace(/(\d+)\s+(\d+\/\d+)\s*(종이컵|밥숟가락|개|모|줌|장|쪽|조각|토막|대|컵|공기)/g, "$1과 $2$3") // "3 1/2종이컵" → "3과 1/2종이컵" (읽기 쉽게, 양 계산도 되게)
    .replace(/(\S+) (?:주사위 크기|동전 모양으로 썬|손바닥 크기|어슷 썬|얇게 썬)(을|를|은|는|이|가)(?=\s)/g, (m, n, j) => (/(을|를|은|는|에|에서|으로|의)$/.test(n) ? m : n + josaFix(n, j))) // "약과 주사위 크기를" → "약과를" (앞말이 이미 조사로 끝나면 그대로)
    .replace(/(을|를) 부고/g, "$1 붓고") // "물 1종이컵을 부고", "재료를 부고"
    // "사방 1cm 크기로", "사방 0.5cm로" → "1cm 크기로" (식약처 원본 요리 말투 '사방'은 어르신께 낯설다)
    .replace(/사방\s*(\d+(?:\.\d+)?)\s*(cm|센티미터|센티)\s*(?:크기로|크기의|크기|로|정도로|정도)?/g, "$1cm 크기로")
    .replace(/사방\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*cm/g, "가로 $1cm, 세로 $2cm")
    .replace(/(기름|식용유|올리브유|버터)([^.]*?)달여요/g, "$1$2달궈요") // 기름을 '달여요'(약 달이기)가 아니라 '달궈요'
    // "1/2봉와", "1장를"처럼 양 뒤 조사가 받침과 안 맞는 것
    .replace(/(\d(?:[\d/]|과 |와 )*\s*)(봉|장|종이컵|밥숟가락|쪽|줌|개|모|조각|토막|꼬집|대|마리|가닥|컵|공기|톨|알)(와|과|을|를|이|가|은|는|으로|로)(?=[\s,.]|$)/g, (m, n, u, j) => {
      const c = u.charCodeAt(u.length - 1) - 0xac00;
      const has = c >= 0 && c < 11172 && c % 28 !== 0;
      const rieul = has && c % 28 === 8; // ㄹ 받침은 '로'
      const pair = { 와: has ? "과" : "와", 과: has ? "과" : "와", 을: has ? "을" : "를", 를: has ? "을" : "를", 이: has ? "이" : "가", 가: has ? "이" : "가", 은: has ? "은" : "는", 는: has ? "은" : "는", 으로: has && !rieul ? "으로" : "로", 로: has && !rieul ? "으로" : "로" };
      return `${n}${u}${pair[j]}`;
    })
    .replace(/(잘게|작게|손으로)\s*부(셔|숴|어)?요/g, "$1 부숴요") // "잘게 부요", "부셔요"
    .replace(/요요([.!]|$)/g, "요$1")
    // "첫 번째 단계에서 끓인 육수에" → "끓인 육수에" (화면엔 한 단계씩 보여서 단계 번호로 가리키면 헷갈림)
    .replace(/(첫|두|세|네|다섯|여섯|일곱|\d+)\s*번째\s*(단계|과정)에서\s*/g, "")
    .replace(/(앞|이전)\s*단계에서\s*/g, "앞에서 ");
  recipe.steps = recipe.steps.map((s) => ({ ...s, text: fix(s.text) }));
  recipe.summary = fix(recipe.summary || "");
  // 주의 문구가 "~만들어서."처럼 끊긴 말로 끝나면 "~만들어요."로
  // '약한 이로 씹을 수 있어요' → '약한 이로 씹어 먹어요' (할 수 있다보다 바로 말하기, 혜린 의견)
  const direct = (t) => t.replace(/씹을 수 있어요/g, "씹어 먹어요").replace(/으깰 수 있어요/g, "으깨 먹어요").replace(/삼킬 수 있어요/g, "삼켜 먹어요");
  recipe.summary = direct(recipe.summary || "");
  recipe.cautions = (recipe.cautions || []).map((c) => direct(fix(c).replace(/(어|아|여|해|워|와|춰|져|쳐|켜|혀|겨)서\.$/, "$1요.")));
  // 끓는 냄비에 마른 전분을 바로 넣으면 덩어리진다 → 물에 풀어 넣게 (코다리조림: '전분가루를 넣고 약불에서 1분 볶아')
  for (const st of recipe.steps) {
    const hot = st.heat || /끓|볶|졸|약불|중불|센불/.test(st.text);
    if (!hot || /풀어|개어|녹여|녹인|섞어 둔|전분물|녹말물|갈아 둔|간 재료|갈은/.test(st.text)) continue;
    st.text = st.text.replace(/(전분가루|감자전분|옥수수전분|전분|녹말가루|녹말)((?:\s*[\d/]+(?:\s*[과와]\s*[\d/]+)?\s*(?:밥숟가락|찻숟가락))?)(을|를)\s*(넣고|넣어|넣은 뒤|뿌려 ?가며|뿌리고|뿌려)/, (m, a, b, c, d) => `${a}${b}${c} 같은 양의 찬물에 풀어 ${/뿌려 ?가며/.test(d) ? "조금씩 넣어 가며" : /뿌/.test(d) ? "넣고" : d}`);
  }
  recipe.cautions = (recipe.cautions || []).map(fix);
  // AI가 우리 지시문을 그대로 옮겨 적은 줄은 뺀다 (계란말이 무스: '설명과 주의할 때는 … 단계 표현만 써요')
  recipe.cautions = recipe.cautions.filter((c) => !/표현만\s*써|단계 표현|설명과 주의|uses|JSON|지시|규칙대로|먹어요 단계에 맞춰/.test(c));

  for (const i of recipe.ingredients) i.prep = fix(i.prep || "");
  // 식약처 원본(산나물된장찌개)의 '저염재래된장 콩(백태, 5g)'은 '저염재래된장' 만들기 묶음 이름 + 재료 '콩(백태)'.
  // AI가 둘을 붙여 '저염재래된장 콩(백태)'로 씀 → 재료는 '콩(백태)' (된장으로 바꾸면 '된장을 삶아요'가 됨)
  const RAWMAT = /\S*(된장|간장|고추장|청국장)\s*콩\s*\(\s*백태\s*\)/g;
  for (const i of recipe.ingredients) i.name = String(i.name).replace(RAWMAT, "콩(백태)");
  for (const st of recipe.steps) { st.text = st.text.replace(RAWMAT, "콩(백태)"); if (Array.isArray(st.uses)) st.uses = st.uses.map((u) => String(u).replace(RAWMAT, "콩(백태)")); }
  // 양 칸에 이름이 또 들어간 것: "대파" + "대파 1대" → 화면에 '대파 대파 1대'
  for (const i of recipe.ingredients) {
    const a = String(i.amount || "");
    if (a.startsWith(`${i.name} `) && /\d/.test(a.slice(i.name.length))) i.amount = a.slice(i.name.length).trim();
  }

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

  // 3-0) 양에 소수가 있으면 분수로 ("1.5밥숟가락" → "1과 1/2밥숟가락")
  for (const i of recipe.ingredients) {
    i.amount = String(i.amount)
      .replace(/(^|[^\d.])0\.5\s*(종이컵|밥숟가락|찻숟가락|개|모|줌|장)/g, "$11/2$2")
      .replace(/([1-9]\d*)\.5\s*(종이컵|밥숟가락|찻숟가락|개|모|줌|장)/g, (m, a, u) => `${a}${/[13678]$/.test(a) ? "과" : "와"} 1/2${u}`);
  }

  // 3-0-1) 1인분 양념 상한: 원래 레시피에 무게가 없거나 여러 인분이면 AI가 '물엿 6밥숟가락, 올리고당 20밥숟가락'처럼 그대로 옮긴다
  //        기름은 모두 합쳐 1밥숟가락, 단 것·짠 장·맛술은 각각 1밥숟가락까지
  const gramsIn = (a) => {
    const g = String(a).match(/\(\s*([\d.]+)\s*(?:g|mL|ml)\s*\)/);
    return g ? Number(g[1]) : toMl(a); // 무게가 없으면 숟가락·종이컵으로 어림 (1밥숟가락 ≈ 15g)
  };
  const setGrams = (i, g) => {
    const old = String(i.amount).replace(/\s*\(.*\)\s*$/, "");
    i.amount = household(i.name, `${Math.max(0.5, Math.round(g * 2) / 2)}g`);
    const now = String(i.amount).replace(/\s*\(.*\)\s*$/, "");
    recipe.steps = recipe.steps.map((s) => ({ ...s, text: s.text.split(`${i.name} ${old}`).join(`${i.name} ${now}`) }));
  };
  const OIL = /기름|식용유|오일|올리브유|포도씨유|카놀라유|현미유|버터/;
  const oils = recipe.ingredients.filter((i) => OIL.test(i.name)).map((i) => [i, gramsIn(i.amount)]).filter(([, g]) => g);
  const oilSum = oils.reduce((a, [, g]) => a + g, 0);
  if (oilSum > 15) for (const [i, g] of oils) setGrams(i, (g * 15) / oilSum);
  for (const i of recipe.ingredients) {
    if (!/설탕|물엿|올리고당|꿀|조청|시럽|청$|간장|고추장|된장|두반장|춘장|굴소스|액젓|맛술|요리술|미림/.test(i.name)) continue;
    const g = gramsIn(i.amount);
    if (g > 15) setGrams(i, 15);
  }

  // 2-9) 원래 레시피가 없는 음식(말로 입력)은 1인분 기준이 없어 주재료가 몇 인분씩 나온다 (콩자반 마른 검정콩 150g, 견과류죽 견과류 50g)
  //      마른 콩·견과·쌀은 1인분으로 줄인다. 원래 레시피가 있으면 enforceServing이 맡는다
  if (!original) {
    const MAIN_CAP = [[/^(마른)?(콩|검정콩|검은콩|서리태|대두|백태|팥|녹두|병아리콩|강낭콩|땅콩)$/, 50], [/견과|호두|아몬드|잣|캐슈넛|피칸|해바라기씨|호박씨/, 30], [/^(불린\s?)?(쌀|찹쌀|멥쌀|현미|백미|잡곡|보리|흑미|귀리|오트밀)$/, 100]];
    for (const i of recipe.ingredients) {
      const n = i.name.replace(/\s/g, "");
      const cap = MAIN_CAP.find(([re]) => re.test(n))?.[1];
      const g = gramsIn(i.amount);
      if (cap && g > cap * 1.2) setGrams(i, cap);
    }
  }

  // 3-0) 소금은 몸 상태와 상관없이 1인분 1.5g(3꼬집)까지. '계란찜 소금 1/2밥숟가락'(약 7.5g = 하루 권장량보다 많음)을 실제로 확인
  for (const i of recipe.ingredients) {
    if (!/^(소금|맛소금|죽염|천일염|구운소금|꽃소금)$/.test(i.name.replace(/\s/g, ""))) continue;
    // 절였다가 헹구는 소금·데치는 물에 넣는 소금은 먹는 양이 아니라서 그대로 (김치·장아찌)
    if (/김치|깍두기|절임|피클|장아찌|섞박지/.test(recipe.title || "")) continue;
    if (recipe.steps.some((st) => /소금/.test(st.text) && /절이|절여|절인|헹구|헹궈/.test(st.text))) continue;
    // 데치는 물에 조금 넣고 나머지는 먹는 데 쓰는 경우(닭가슴살샐러드: 소금 1/3밥숟가락 ≈ 5g)는 데칠 몫까지 3g으로
    const blanch = recipe.steps.some((st) => /소금/.test(st.text) && /소금물|물에 소금|끓는 물/.test(st.text));
    const g = gramsIn(i.amount);
    const cap = blanch ? 3 : 1.5;
    if (g > cap) setGrams(i, cap);
  }

  // 3-1) 기름은 1인분에 1밥숟가락(15g)이면 충분하다. 원래 레시피가 튀김용·여러 인분이라 기름이 너무 많으면 줄인다
  for (const i of recipe.ingredients) {
    if (!/기름|식용유|오일|올리브유|포도씨유|카놀라유|현미유|버터/.test(i.name)) continue;
    const g = Number((String(i.amount).match(/\(\s*([\d.]+)\s*(?:g|mL|ml)\s*\)/) || [])[1]);
    if (!(g > 15)) continue;
    const old = String(i.amount).replace(/\s*\(.*\)\s*$/, "");
    i.amount = household(i.name, "15g");
    const now = String(i.amount).replace(/\s*\(.*\)\s*$/, "");
    recipe.steps = recipe.steps.map((s) => ({ ...s, text: s.text.split(`${i.name} ${old}`).join(`${i.name} ${now}`) }));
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

  // 4-1) 같은 재료를 다른 이름으로 쓴 경우 과정 글을 재료 칸 이름으로 ("전분" ↔ 재료 칸 "녹말가루")
  const SAME_THING = [["전분", "녹말가루", "녹말", "감자전분", "옥수수전분"], ["후추", "후춧가루"], ["간장", "저염간장", "진간장", "양조간장"], ["깨", "참깨", "통깨"], ["달걀", "계란"]];
  const names = recipe.ingredients.map((i) => i.name);
  for (const group of SAME_THING) {
    const inList = group.find((g) => names.includes(g));
    if (!inList) continue;
    for (const other of group) {
      if (other === inList || names.includes(other) || inList.includes(other) && other.length < 2) continue;
      const re = new RegExp(`(^|[^가-힣])${other}(을|를|이|가|과|와|은|는|도)?(?=[,.\\s]|$)`, "g");
      const c = inList.charCodeAt(inList.length - 1) - 0xac00;
      const has = c >= 0 && c < 11172 && c % 28 !== 0;
      const pick = { 을: has ? "을" : "를", 를: has ? "을" : "를", 이: has ? "이" : "가", 가: has ? "이" : "가", 과: has ? "과" : "와", 와: has ? "과" : "와", 은: has ? "은" : "는", 는: has ? "은" : "는", 도: "도" };
      recipe.steps = recipe.steps.map((s) => ({ ...s, text: s.text.replace(re, (m, pre, j) => `${pre}${inList}${j ? pick[j] : ""}`) }));
    }
  }

  // 4-2) 과정 글에는 나오는데 재료 칸에 빠진 원래 레시피 재료를 원래 무게(1인분)로 채운다
  //      (시저 샐러드: 글에는 도미살·식빵·파마산 치즈, 재료 칸엔 없음 → 장 볼 때·준비할 때 빠짐)
  if (original) {
    const n = servingsOf(original);
    const allText = recipe.steps.map((st) => st.text).join(" ").replace(/\s/g, "");
    const merged = new Map();
    for (const { name, g } of parseGrams(original.ingredientsText)) merged.set(name, (merged.get(name) || 0) + g);
    for (const [name, g] of merged) {
      if (name.length < 2 || !allText.includes(name.replace(/\s/g, ""))) continue;
      if (recipe.ingredients.some((i) => same(i.name, name) || i.name.replace(/\s/g, "").includes(name) || name.includes(i.name.replace(/\s/g, "")))) continue;
      if (/^(물|육수|소스|양념|반죽|국물)$/.test(name)) continue;
      recipe.ingredients.push({ name, amount: household(name, `${Math.max(0.5, Math.round((g / n) * 2) / 2)}g`), prep: "" });
    }
  }

  // 5) 그 단계 '쓰는 재료'를 과정 글에 맞춘다 (요리 화면에 그 단계 재료와 양이 보이므로)
  //    AI가 앞 단계 목록을 그대로 복사해 엉뚱한 재료를 보여 주는 일이 잦았다(66개 중 20건).
  //    글에 재료 이름이 하나라도 나오면 글에 나온 재료만 남기고, 이름이 하나도 없으면("익힌 재료를 담아요") AI 목록을 둔다.
  const appearsIn = (text, ingName) => {
    const t = text.replace(/\s/g, "");
    const name = ingName.replace(/\s/g, "");
    if (name.length >= 2 && t.includes(name)) return true;
    const last = ingName.trim().split(/\s+/).pop(); // "소고기 불고기감" → 글에는 "소고기"
    const base = ingName.replace(/^(다진|간|불린|삶은|데친|저염|국|양조|진)\s*/, "");
    const plain = ingName.replace(/\s*\(.*?\)\s*/g, ""); // "소고기(양지)" → 글에는 "소고기"
    for (const w of [last, base, plain]) if (w && w.length >= 2 && w !== name && t.includes(w.replace(/\s/g, ""))) return true;
    return name.length < 2 && new RegExp(`(^|[\\s,])${name}(\\s|을|를|이|과|와|에|,|\\.|\\d|$)`).test(text);
  };
  for (const s of recipe.steps) {
    const named = recipe.ingredients.filter((ing) => appearsIn(s.text, ing.name)).map((i) => i.name);
    s.uses = named.length ? named : (s.uses || []).filter((u) => recipe.ingredients.some((i) => i.name === u));
  }
  // 6-0) 요약에 '설탕을 줄이고'라 했는데 설탕은 없고 꿀·올리고당만 있으면 실제 재료 이름으로 (고구마맛탕)
  const SWEET = /^(설탕|꿀|올리고당|물엿|조청|요리당|시럽)$/;
  const SALTY = /^(간장|저염간장|국간장|진간장|된장|고추장|소금|액젓|굴소스)$/;
  for (const [group, word] of [[SWEET, "설탕"], [SALTY, "간장"]]) {
    if (!new RegExp(`${word}(을|를|은|는|과|와)?\\s*(양을\\s*)?줄`).test(recipe.summary || "")) continue;
    if (recipe.ingredients.some((i) => i.name.includes(word))) continue;
    const real = recipe.ingredients.filter((i) => group.test(i.name.replace(/\s/g, "")));
    if (real.length !== 1) continue;
    const r = real[0].name;
    const c = r.charCodeAt(r.length - 1) - 0xac00;
    const has = c >= 0 && c < 11172 && c % 28 !== 0;
    recipe.summary = recipe.summary.replace(new RegExp(`${word}(을|를|은|는|과|와)?`), (m, j) => r + (j ? { 을: has ? "을" : "를", 를: has ? "을" : "를", 은: has ? "은" : "는", 는: has ? "은" : "는", 과: has ? "과" : "와", 와: has ? "과" : "와" }[j] : ""));
  }

  // 6-1) 기름만 두르고 '1분 볶아요'(빈 팬 볶기) → '달궈요'
  const PAN_OIL = /기름|식용유|올리브유|버터|현미유|포도씨유/;
  recipe.steps = recipe.steps.map((st) => (st.action === "볶기" && (st.uses || []).length && st.uses.every((u) => PAN_OIL.test(u)) && /볶아요/.test(st.text)
    ? { ...st, text: st.text.replace(/볶아요/, "달궈요") } : st));

  // 6-2) 전분을 넣은 뒤로 불이 없으면(날전분, 걸쭉해지지도 않음) 그 뒤에 '약불에서 끓이기' 단계를 넣는다
  //      (3단계 무스 7개에서 실제로 확인: '전분을 넣고 30초 더 갈아요' → 그대로 담기)
  {
    const HEATED = /끓여|끓이며|끓이고|졸여|졸이며|데워|익혀요|익히며|삶아|쪄요|쪄서|볶아|구워요|구워서|부쳐|튀겨|오븐|에어프라이어|가열|전자레인지|센불|중불|약불/;
    const k = recipe.steps.map((st) => /전분|녹말|밀가루|찹쌀가루/.test(st.text)).lastIndexOf(true);
    if (k >= 0 && !recipe.steps.slice(k).some((st) => (st.heat && st.action !== "갈기") || HEATED.test(st.text))) {
      const starch = recipe.ingredients.find((i) => /전분|녹말|밀가루|찹쌀가루/.test(i.name))?.name || "전분";
      recipe.steps.splice(k + 1, 0, {
        text: "냄비에 옮겨 약불에서 2분 동안 저어 가며 끓여요. 걸쭉해지면 불을 꺼요.",
        action: "끓이기", heat: "약불", minutes: 2, uses: [starch],
      });
    }
  }

  // 6-3) 타이머(시간 칸)와 불 그림(불 칸)이 글과 맞게: AI가 한 동작을 두 단계로 나누면서 시간·불을 앞 단계에도 복사한다
  //      (연어 찜: 1단계 '찜기에 올리고 뚜껑을 덮어요'에도 10분 → 1단계에서 켜고 2단계에서 또 켜면 20분)
  {
    const HEATW = /센불|중불|약불|중약불|불을|불에서|전자레인지|오븐|에어프라이어|밥솥/;
    const NOTIME = new Set(["담기", "섞기", "간하기", "다지기", "썰기", "갈기", "거르기", "으깨기", "씻기"]);
    recipe.steps = recipe.steps.map((st, k) => {
      const mins = [...st.text.matchAll(/(\d+)\s*분/g)].map((m) => Number(m[1]));
      const next = recipe.steps[k + 1];
      let out = st;
      if (st.minutes && !mins.length) {
        const movedOn = next && new RegExp(`(^|[^\\d])${st.minutes}\\s*분`).test(next.text);
        if (movedOn || NOTIME.has(st.action) || !/끓|졸|쪄|찌|삶|볶|구워|익혀|데쳐|부쳐|부치|튀겨|데워|불려|담가|식혀|굳혀|두어|재워/.test(st.text)) {
          out = { ...out, minutes: null };
          if (out.heat && !HEATW.test(st.text) && (movedOn || NOTIME.has(st.action))) out = { ...out, heat: "" };
        }
      } else if (st.minutes && mins.length === 1 && mins[0] !== Number(st.minutes)) {
        out = { ...out, minutes: mins[0] }; // 글에 적힌 시간이 하나면 그 시간으로
      }
      return out;
    });
  }

  // 7) 물·육수를 여러 단계에 나눠 쓰는데 합이 재료 칸보다 많으면, 재료 칸을 합에 맞춘다
  //    (재료 칸 '물 1종이컵'인데 글에는 1종이컵 + 1/2종이컵 → 장 볼 때·준비할 때 모자람)
  for (const i of recipe.ingredients) {
    const n = i.name.replace(/\s/g, "");
    if (!/^(물|육수|다시마물|멸치육수|닭육수|채수|우유|두유)$/.test(n)) continue;
    const total = toMl(i.amount);
    if (!total) continue;
    let sum = 0, parts = 0;
    const re = new RegExp(`${n}\\s*((?:\\d+(?:\\s*[과와]\\s*)?)?\\d*\\/?\\d+\\s*(?:종이컵|밥숟가락))`, "g");
    for (const st of recipe.steps) for (const m of st.text.matchAll(re)) { const v = toMl(m[1]); if (v) { sum += v; parts++; } }
    if (parts >= 2 && sum > total * 1.15) i.amount = household(i.name, `${Math.round(sum)}mL`);
  }
  return recipe;
}
