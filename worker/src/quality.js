// 바꾼 레시피 품질 검사 — "따라 할 수 있는 레시피인가"
// safety.js가 씹기 단계(안전)를 본다면, 여기서는 재료와 과정이 맞는지, 양·불·시간이 분명한지를 본다.
// 걸린 내용(why)은 AI 검수 단계에 "고칠 점"으로 넘긴다.
import { RECIPES } from "./recipes.js";
import { toMl } from "./measure.js";

export const ACTIONS = ["씻기", "불리기", "썰기", "다지기", "으깨기", "갈기", "섞기", "끓이기", "데치기", "찌기", "볶기", "굽기", "졸이기", "식히기", "굳히기", "거르기", "간하기", "담기"];
export const HEAT_ACTIONS = new Set(["끓이기", "데치기", "찌기", "볶기", "굽기", "졸이기"]);
export const HEATS = ["센불", "중불", "중약불", "약불"];

// 같은 재료를 다르게 부르는 말
const SYN = { 계란: "달걀", 흑임자: "검은깨", 검정깨: "검은깨", 쇠고기: "소고기", 녹말: "전분", 녹말가루: "전분", 감자전분: "전분", 전분가루: "전분", 옥수수전분: "전분", 물전분: "전분", 전분물: "전분", 브로컬리: "브로콜리", 샐러리: "셀러리", 올리브오일: "올리브유", 후춧가루: "후추", 흰후추: "후추", 정종: "청주", 진간장: "간장" };
// 손질 상태를 나타내는 앞말은 띄어 쓴 경우에만 뗀다 ("간 깨"의 '간'은 떼지만 "간장"의 '간'은 그대로)
const PREFIX = /^(다진|으깬|불린|삶은|데친|곱게\s*간|간|채\s*썬|썬|볶은|익힌|국산|생|부순|마른)\s+/;
export function norm(s) {
  const n = String(s).replace(/\(.*?\)/g, "").trim().replace(PREFIX, "").replace(/^저염/, "").replace(/\s/g, "");
  return SYN[n] || n;
}
export function same(a, b) {
  const ra = String(a).replace(/\s/g, "");
  const rb = String(b).replace(/\s/g, "");
  if (ra && ra === rb) return true;
  if (Math.min(ra.length, rb.length) >= 2 && (ra.includes(rb) || rb.includes(ra))) return true;
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 2 && l.includes(s);
}

// 원래 레시피에 없어도 되는 재료: 물, 걸쭉하게·굳히는 재료, 저염 양념 바꾸기 등
const ALLOWED_NEW = /^(물|정수|생수|전분|찹쌀가루|쌀가루|점도증진제|응고제|젤라틴|판젤라틴|한천|우유|두유|소금|간장|국간장|참기름|들기름|육수|다시마물|멸치육수|식용유|레몬즙)$/;
const GENERIC = new Set(["주재료", "육수", "소스", "양념", "양념장", "국물", "고명", "재료", "반죽", "토핑", "드레싱"]);

// 레시피 데이터에서 재료 이름 사전을 만든다 (3번 이상 나온 2~6글자 이름)
const LEXICON = (() => {
  const count = {};
  for (const r of RECIPES) for (const n of r.all) { const k = n.replace(/\s/g, ""); count[k] = (count[k] || 0) + 1; }
  return Object.entries(count)
    .filter(([k, v]) => v >= 3 && k.length >= 2 && k.length <= 6 && /^[가-힣]+$/.test(k) && !GENERIC.has(k))
    .map(([k]) => k)
    .sort((a, b) => b.length - a.length);
})();

const VAGUE = /조금|약간|적당량|적당히|적당한|알맞게|넉넉히|적당|소량|기호에\s*따라|취향껏|입맛에\s*맞게/;
const STEP_REF = /\d+\s*(의|번)(\s|[가-힣])/; // "2의 검은깨", "3번 재료"

function textHas(text, name) {
  const t = text.replace(/\s/g, "");
  const n = norm(name);
  if (t.includes(n)) return true;
  // "검은깨" → 글에 "깨"만 있어도 같은 재료로 본다 (끝 글자)
  const tail = n.slice(-1);
  return n.length >= 2 && new RegExp(`${tail}(을|를|이|가|은|는|와|과|에|도|의|로|만|\\s|$)`).test(text);
}

export function checkRecipe(recipe, original = null) {
  const found = [];
  const add = (why) => { if (!found.includes(why)) found.push(why); };
  const ings = recipe.ingredients;
  const findIng = (u) => ings.find((i) => same(i.name, u));

  // 재료 양
  for (const i of ings) {
    if (!i.amount) add(`재료 '${i.name}'의 양이 비어 있어. 밥숟가락·찻숟가락·종이컵·개·모처럼 집에서 재는 단위로 적어.`);
    else if (VAGUE.test(i.amount) && !/\d\s*(?:과\s*\d\/\d)?\s*(꼬집|밥숟가락|찻숟가락|종이컵|개|모)/.test(i.amount)) {
      add(`재료 '${i.name}'의 양이 '${i.amount}'라서 얼마인지 몰라. ${/소금|후추/.test(i.name) ? "'1꼬집'처럼" : "밥숟가락·종이컵·개처럼"} 정확히 적어.`);
    }
    // 덩어리 재료를 숟가락으로 재라고 한 경우 (두부 2밥숟가락 ✕)
    if (/숟가락/.test(i.amount) && /두부|고기|돼지|소고기|쇠고기|닭|오리|감자|양파|당근|애호박|오이|^무$|버섯|생선|배추|우삼겹|차돌|가지|단호박/.test(i.name) && !/다진|으깬|간\s|가루|순두부|연두부/.test(i.name) && !/다진|으깬|간 것/.test(i.prep || "")) {
      add(`'${i.name}'은(는) 숟가락으로 재기 어려운 재료야. '1/2모', '1/4개', '주사위 크기(2cm) 2조각', '얇게 썬 5장', '손바닥 크기 1장'처럼 재료에 맞는 단위로 적어.`);
    }
    // 원래 레시피에 없는 재료
    if (original && !ALLOWED_NEW.test(norm(i.name)) && !original.all.some((o) => same(o, i.name))) {
      add(`'${i.name}'은(는) 원래 레시피에 없는 재료야. 이 단계에 꼭 필요한 게 아니면 빼고, 원래 재료를 써.`);
    }
  }

  recipe.steps.forEach((s, k) => {
    const no = k + 1;
    // 쓰는 재료가 재료 목록에 있는지, 글에 그 재료가 실제로 나오는지
    for (const u of s.uses) {
      if (!findIng(u)) add(`${no}단계에서 쓰는 '${u}'가 재료 목록에 없어. 재료 목록에 넣거나 과정에서 빼.`);
    }
    // 재료가 바뀐 경우 찾기: 글에 나온 재료와 uses가 서로 엇갈릴 때 (글에 재료 이름이 없으면 '이어서 끓이기'라 괜찮다)
    const inText = ings.filter((i) => textHas(s.text, i.name)).map((i) => i.name);
    if (inText.length && s.uses.length) {
      const missingInText = s.uses.filter((u) => !inText.some((n) => same(n, u)));
      const missingInUses = inText.filter((n) => !s.uses.some((u) => same(n, u)));
      if (missingInText.length && missingInUses.length) {
        add(`${no}단계 글에는 '${missingInUses.join(", ")}'가 나오는데 uses에는 '${missingInText.join(", ")}'가 있어. 재료를 다른 재료로 잘못 쓴 게 아닌지 확인하고 글과 uses를 맞춰.`);
      }
    }
    // 글에 재료 이름이 나오는데 목록에 없는 경우 (엉뚱한 재료가 튀어나옴)
    const t = s.text.replace(/\s/g, "");
    for (const w of LEXICON) {
      const bare = w.replace(/^(불린|삶은|데친|다진|볶은|익힌|간|썬|구운|찐)/, "");
      if (t.includes(w) && !ings.some((i) => same(i.name, w) || (bare !== w && bare && same(i.name, bare)))) {
        add(`${no}단계 글에 '${w}'가 나오는데 재료 목록에 없어. 재료를 잘못 쓴 거면 고치고, 필요하면 재료 목록에 양과 함께 넣어.`);
        break;
      }
    }
    if (/돌(멩이|맹이)?\s*(을|를)?\s*(골라|고르|거르|걸러|가려)/.test(s.text)) add(`${no}단계의 돌 고르기는 옛날식 손질이야. 시판 재료는 씻어서 나오니 빼.`);
    if (STEP_REF.test(s.text)) add(`${no}단계에 '${s.text.match(STEP_REF)[0].trim()}'처럼 단계 번호로 재료를 가리켜. 번호 대신 재료 이름을 써.`);
    if (VAGUE.test(s.text)) add(`${no}단계 '${s.text}'에 '조금·적당히' 같은 말이 있어. 물이나 양념을 나눠 쓰면 그 단계에서 쓸 양을 밥숟가락·종이컵으로 적어.`);
    // 오븐·에어프라이어·전자레인지·밥솥은 불 세기가 없으니 온도나 버튼으로 쓴다
    const machine = /오븐|에어\s*프라이어|전자레인지|밥솥/.test(s.text);
    if (machine && /(센불|중불|중약불|약불)/.test(s.text)) add(`${no}단계 '${s.text.slice(0, 30)}…'에서 오븐·에어프라이어·전자레인지·밥솥에 불 세기를 썼어. 오븐·에어프라이어는 '160도에서 15분'처럼 온도로, 전자레인지는 '2분 돌려요', 밥솥은 '취사 버튼'으로 쓰고 heat는 비워.`);
    if (HEAT_ACTIONS.has(s.action) && !machine) {
      if (!s.heat) add(`${no}단계(${s.action})에 불 세기가 없어. 센불·중불·약불 중 하나를 글과 heat에 적어.`);
      if (!s.minutes) add(`${no}단계(${s.action})에 시간이 없어. 몇 분인지 글과 minutes에 적어.`);
      else if (!new RegExp(`${s.minutes}\\s*분`).test(s.text)) add(`${no}단계 minutes는 ${s.minutes}인데 글에는 '${s.minutes}분'이 없어. 글에도 시간을 적어.`);
    }
    if (HEAT_ACTIONS.has(s.action) && machine && !s.minutes && !/밥솥/.test(s.text)) add(`${no}단계(${s.action})에 시간이 없어. 몇 분인지 글과 minutes에 적어.`);
  });

  // 요약에 "라이스페이퍼 대신"이라 했는데 라이스페이퍼가 그대로 남아 있으면 말과 실제가 다르다
  for (const m of String(recipe.summary || "").matchAll(/([가-힣]+?)(?:은|는|을|를)?\s*(?:대신|빼고|뺐)/g)) {
    const w = m[1].replace(/^(질긴|딱딱한|단단한|쫄깃한|매운|짠)/, "");
    if (w.length >= 2 && recipe.ingredients.some((i) => same(i.name, w))) add(`요약에는 '${m[0]}'라고 했는데 '${w}'이(가) 재료에 그대로 있어. 정말 바꿨으면 재료와 과정에서 빼고, 아니면 요약을 고쳐.`);
  }

  // 요약에 "간장을 줄이고"라고 했는데 간장이 재료에 아예 없으면 사실과 다른 말
  for (const m of String(recipe.summary || "").matchAll(/(간장|소금|설탕|기름|참기름|된장|고추장|물엿|꿀)(?:과|와|을|를|은|는|도)?\s*(?:[가-힣]+(?:과|와)\s*)?(?:양을\s*)?줄/g)) {
    if (!recipe.ingredients.some((i) => i.name.includes(m[1]))) add(`요약에 '${m[1]}'을(를) 줄였다고 했는데 재료에 '${m[1]}'이(가) 없어. 실제로 줄인 재료 이름으로 요약을 고쳐.`);
  }

  // 물·육수·우유를 나눠 쓸 때, 단계마다 적은 양의 합이 재료 칸의 양과 맞는지
  for (const i of ings) {
    if (!/^(물|육수|우유|두유|다시마물|멸치육수|간장|저염간장|국간장|진간장|양조간장|맛술|식초|참기름|들기름|올리고당|물엿|꿀|설탕)$/.test(norm(i.name))) continue; // 양념도 나눠 쓴 합이 재료 칸과 맞는지 (잡채: 재료 칸 간장 1/2찻숟가락, 글에는 1밥숟가락 + 1밥숟가락)
    const total = toMl(i.amount);
    if (!total) continue;
    let sum = 0;
    let parts = 0;
    for (const s of recipe.steps) {
      const re = new RegExp(`${norm(i.name)}\\s*((?:\\d+(?:\\s*[과와]\\s*)?)?\\d*\\/?\\d+\\s*(?:종이컵|밥숟가락|찻숟가락))`, "g");
      let m;
      while ((m = re.exec(s.text))) { const v = toMl(m[1]); if (v) { sum += v; parts++; } }
    }
    if (parts && Math.abs(sum - total) > total * 0.15) {
      add(`${i.name}을(를) 단계마다 나눠 쓴 양을 더하면 약 ${Math.round(sum)}mL인데 재료 칸에는 '${i.amount}'(약 ${Math.round(total)}mL)야. 합이 재료 칸의 양과 같도록 맞춰.`);
    }
  }

  // 데치기·삶기를 물 2밥숟가락처럼 아주 적은 물로 하라고 하면 따라 할 수 없다 (달래두부김치무침: '물 2밥숟가락에 두부를 데쳐요')
  recipe.steps.forEach((s, k) => {
    if (!/데치|데쳐|삶/.test(s.text)) return;
    const m = s.text.match(/(?:물|육수)\s*((?:\d+(?:\s*[과와]\s*)?)?\d*\/?\d+\s*(?:종이컵|밥숟가락|찻숟가락))/);
    const ml = m ? toMl(m[1]) : null;
    if (ml && ml < 90) add(`${k + 1}단계에서 물 ${m[1]}로 데치거나 삶으라고 했어. 그 양으로는 잠기지 않아. 데칠 물은 '재료가 잠길 만큼(2종이컵 정도)'으로 쓰고, 재료 칸의 물은 소스용 양과 따로 적어.`);
  });

  // 죽은 쌀보다 물이 훨씬 많아야 퍼진다 (쌀 100g에 물 2종이컵이면 죽이 아니라 된밥)
  if (/죽$/.test(String(recipe.title || "").trim())) {
    const rice = ings.filter((i) => /^(불린)?(쌀|찹쌀|멥쌀|백미|현미)$/.test(norm(i.name))).reduce((a, i) => a + (Number((String(i.amount).match(/\(([\d.]+)g\)/) || [])[1]) || 0), 0);
    const water = ings.filter((i) => /^(물|육수|다시마물|멸치육수|닭육수|채수)$/.test(norm(i.name))).reduce((a, i) => a + (toMl(i.amount) || 0), 0);
    if (rice && water && water < rice * 4) add(`죽인데 쌀 ${rice}g에 물(육수)이 약 ${Math.round(water)}mL뿐이야. 이러면 죽이 안 되고 된밥처럼 돼. 쌀 무게의 6배쯤(쌀 100g이면 물 3과 1/3종이컵, 600mL) 물을 잡고 과정 글의 물 양도 맞춰.`);
  }

  // 국·수제비·국수는 끓일 물이 1인분 1과 1/2종이컵(270mL)은 있어야 한다 (수제비: 밀가루 1종이컵에 끓일 물 1/2종이컵)
  // (찌개는 원래 국물이 적어서 빼고, 국·탕은 1종이컵 안팎이면 괜찮다. 면·반죽은 물을 먹어서 더 필요)
  const title = String(recipe.title || "").trim();
  const need = /수제비|칼국수|국수|우동|라면/.test(title) && !/볶음|비빔|무침|무스|퓌레/.test(title) ? 270 : /(국|탕)$/.test(title) && !/맛탕|탕수|사탕/.test(title) ? 150 : 0;
  if (need) {
    const liquid = ings.filter((i) => /^(물|육수|다시마물|멸치육수|닭육수|사골육수|채수|멸치다시마육수)$/.test(norm(i.name))).reduce((a, i) => a + (toMl(i.amount) || 0), 0);
    if (liquid && liquid < need) add(`국물 요리인데 물(육수)이 모두 약 ${Math.round(liquid)}mL뿐이야. 1인분 끓일 물은 1과 1/2~2종이컵(270~360mL)으로 잡고, 반죽용 물은 따로 적어.`);
  }

  // 마른 팥·콩은 불리지 않으면 30분 끓여도 안 익는다
  const bean = ings.find((i) => /^(팥|콩|대두|서리태|강낭콩|병아리콩|검은콩|흰강낭콩|녹두)$/.test(norm(i.name)) && !/불린|삶은|통조림|캔/.test(i.name + (i.prep || "")));
  if (bean) {
    const soaked = recipe.steps.some((s) => s.action === "불리기" || /불려|불린|불리|물에\s*담가/.test(s.text));
    const boil = recipe.steps.filter((s) => ["끓이기", "삶기"].includes(s.action) || /삶아|끓여/.test(s.text)).reduce((a, s) => a + (Number(s.minutes) || 0), 0);
    if (!soaked && boil < 50) add(`마른 '${bean.name}'을(를) 불리지 않고 ${boil}분만 끓여. 그러면 덜 익어 딱딱해. 물에 6시간 이상 불리는 단계를 넣거나, 삶은 ${bean.name}(시판)을 쓰거나, 50분 이상 푹 삶아.`);
  }

  // 전분·밀가루로 걸쭉하게 하려면 끓여야 한다 (섞기만 하면 묽은 채로)
  // (불고기 무스: '전분과 응고제를 넣고 30초 더 갈아요' 뒤로 불이 없음 → '걸쭉'이라는 말이 없어도 잡는다)
  const starchIdx = recipe.steps.map((s) => /전분|녹말|밀가루|찹쌀가루/.test(s.text)).lastIndexOf(true);
  if (starchIdx >= 0) {
    // '졸인 소스', '끓인 육수'처럼 이미 해 둔 것을 가리키는 말은 불로 보지 않는다 (지금 불에 올리는 말만)
    const heated = recipe.steps.slice(starchIdx).some((s) => (s.heat && s.action !== "갈기") || /끓여|끓이며|끓이고|졸여|졸이며|데워|익혀요|익히며|삶아|쪄요|쪄서|볶아|구워요|구워서|부쳐|튀겨|오븐|에어프라이어|가열|전자레인지|센불|중불|약불/.test(s.text));
    if (!heated) add(`${starchIdx + 1}단계에서 넣은 전분(밀가루)을 끓이지 않아. 전분은 날로 먹으면 안 되고 끓여야 걸쭉해져. 냄비에 넣고 약불에서 1~2분 저어 가며 끓이는 단계로 고치거나, 차갑게 쓰는 시판 점도증진제로 바꿔.`);
  }

  // 면을 삶아 건지는데 물이 1/2종이컵뿐 (칼국수 무스: '물 1/2종이컵에 면을 8분 끓여 건져요' → 물이 졸아 눌어붙음)
  recipe.steps.forEach((s, k) => {
    // 재료 칸의 면을 이 단계 글에서 쓸 때만 ('끓으면'의 '면'은 면이 아님)
    const nd = ings.find((i) => /국수|당면|소면|중면|파스타|스파게티|우동|라면|냉면|쫄면|메밀면|사리|누들|^면$|\s면$/.test(norm(i.name).replace(/(?<=\S)면$/, " 면")) && !/육수|국물|스프|소스/.test(i.name) && textHas(s.text, i.name));
    if (!nd || !/삶|끓여|끓이/.test(s.text)) return;
    const next = recipe.steps[k + 1]?.text || "";
    if (!/건져|건지/.test(s.text + next)) return;
    const m = s.text.match(/물\s*((?:\d+(?:\s*[과와]\s*)?)?\d*\/?\d+\s*(?:종이컵|밥숟가락))/);
    const ml = m ? toMl(m[1]) : null;
    if (ml && ml < 300) add(`${k + 1}단계에서 면을 물 ${m[1]}에 삶아 건지라고 했어. 그 물로는 면이 잠기지 않고 졸아서 눌어붙어. 면은 '넉넉한 물(3종이컵 정도)'에 따로 삶아 건지게 쓰고, 재료 칸의 물은 국물·갈기용 양만 적어.`);
  });

  // '무스'인데 물을 넣고 갈기만 하고 굳히지 않음 (계란말이 무스: 익힌 달걀 + 물 1/2종이컵을 갈아 5분 두기 → 묽은 물)
  if (/무스|푸딩/.test(title)) {
    const g = recipe.steps.map((s) => s.action === "갈기" || /갈아요/.test(s.text)).lastIndexOf(true);
    // 갈기 전에 이미 끓여 걸쭉하게 만든 것(들깨 곤약 무스)은 괜찮다
    if (g >= 0 && /물|육수|우유|두유/.test(recipe.steps[g].text) && !recipe.steps.slice(0, g).some((s) => /걸쭉/.test(s.text))) {
      const set = recipe.steps.slice(g).some((s) => (s.heat && s.action !== "갈기") || /전분|녹말|젤라틴|한천|점도|굳혀|굳힌|굳어|쪄|끓여|순두부|연두부|으깬 감자|단호박/.test(s.text));
      if (!set) add(`${g + 1}단계에서 물을 넣고 갈기만 해서 무스가 아니라 묽은 물이 돼. 물을 줄이고, 간 뒤에 전분을 넣어 약불에서 1~2분 끓여 걸쭉하게 하거나 찜기에 쪄서 굳히는 단계를 넣어.`);
    }
  }

  // 날로 먹으면 안 되는 재료가 불에 익히는 단계에 한 번도 안 들어감 (동그랑땡: 반죽을 섞고 빈 팬만 달군 뒤 물·전분만 끓임 → 돼지고기·달걀이 날것)
  const RAW = /고기|돼지|소고기|쇠고기|닭|오리|달걀|계란|생선|새우|오징어|낙지|조개|홍합|굴$|게살|명태|동태|대구|고등어|삼치|갈치|코다리|연어|만두/;
  const cooked = (s) => (s.heat && !["갈기", "섞기", "담기"].includes(s.action)) || /끓여|끓이|볶아|볶으|구워|구우|쪄|찌|삶아|삶|데쳐|익혀|부쳐|튀겨|졸여|전자레인지|오븐|에어프라이어/.test(s.text);
  const CARRY = /반죽|섞은|섞어 둔|섞어둔|빚은|만든|건더기|모든 재료|재료를|재료가|속을|소를|냄비째|그대로/;
  const mentions = (s, n) => s.uses.some((u) => same(u, n)) || textHas(s.text, n);
  for (const i of ings) {
    if (!RAW.test(norm(i.name)) || /삶은|익힌|구운|훈제|통조림|캔|햄|맛살|어묵|가루|액젓|젓$|육수|국물|소스/.test(i.name + (i.prep || ""))) continue;
    const first = recipe.steps.findIndex((s) => mentions(s, i.name));
    if (first < 0) continue;
    // 같이 섞인 재료 묶음: 한 재료라도 같이 들어간 뒤 단계(또는 '섞어 둔 속을'처럼 가리키는 단계)의 재료를 더해 간다
    const group = new Set([i.name]);
    let ok = false;
    for (const s of recipe.steps.slice(first)) {
      const inGroup = [...group].some((n) => mentions(s, n)) || CARRY.test(s.text) || (!s.uses.length && !ings.some((x) => textHas(s.text, x.name)));
      if (!inGroup) continue;
      if (cooked(s)) { ok = true; break; }
      for (const u of s.uses) group.add(u);
    }
    if (!ok) add(`'${i.name}'을(를) 불에 익히는 단계가 없어. ${first + 1}단계에서 섞은 뒤 팬·냄비에 넣어 익히는 말이 빠졌어. 날로 먹으면 안 되니 반죽(재료)을 팬에 올려 익히는 단계를 분명히 써.`);
  }

  // 찜기 물이 1/2종이컵뿐인데 15분 찌기 → 물이 졸아 냄비가 탐 (동그랑땡 찜)
  const steamMin = recipe.steps.filter((s) => s.action === "찌기" || /쪄요|쪄서|찌세요/.test(s.text)).reduce((a, s) => a + (Number(s.minutes) || 0), 0);
  recipe.steps.forEach((s, k) => {
    const m = s.text.match(/찜기[^.]*?물\s*((?:\d+(?:\s*[과와]\s*)?)?\d*\/?\d+\s*(?:종이컵|밥숟가락))/);
    const ml = m ? toMl(m[1]) : null;
    if (ml && ml < 360 && steamMin >= 8) add(`${k + 1}단계에서 찜기에 물 ${m[1]}만 붓고 ${steamMin}분 쪄. 그 물은 금방 졸아서 냄비가 타. 찜기 아래 물은 '넉넉히(3종이컵쯤)'로 쓰고, 재료 칸의 물에는 넣지 마.`);
  });

  // 재료가 과정 어디에도 안 쓰임
  for (const i of ings) {
    const used = recipe.steps.some((s) => s.uses.some((u) => same(u, i.name)) || textHas(s.text, i.name));
    if (!used) add(`재료 '${i.name}'을(를) 과정 어디에서 쓰는지 안 나와. 쓰는 단계에 넣거나 재료 목록에서 빼.`);
  }
  return found;
}
