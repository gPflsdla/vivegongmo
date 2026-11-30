// data/recipes.json(식약처 레시피 DB 저장본) → worker/src/recipes.js (추천용 색인)
// 실행: npm run build-index
import { readFile, writeFile } from "node:fs/promises";

// 양념·기본 재료: 재료 추천 점수에서 뺀다. (있다고 말하지 않아도 집에 있다고 본다)
const SEASONINGS = [
  "소금", "설탕", "간장", "저염간장", "국간장", "진간장", "된장", "고추장", "고춧가루", "참기름", "들기름", "식용유",
  "올리브유", "포도씨유", "카놀라유", "후추", "후춧가루", "깨", "참깨", "통깨", "깨소금", "식초", "물엿", "올리고당",
  "요리당", "매실액", "맛술", "청주", "미림", "다진 마늘", "마늘", "다진마늘", "생강", "다진 생강", "물", "육수",
  "멸치육수", "다시마육수", "녹말가루", "전분", "전분가루", "밀가루", "부침가루", "꿀", "액젓", "멸치액젓",
  "까나리액젓", "새우젓", "버터", "무염버터", "마요네즈", "케첩", "머스터드", "레몬즙", "통후추", "월계수잎",
  "천일염", "꽃소금", "정종", "올리브오일", "고추냉이", "튀김가루", "빵가루", "소금물", "다진 대파", "다진 파",
  "흑후추", "백후추", "조청", "사과식초", "현미식초", "발사믹식초", "굴소스", "다시마", "멸치",
];
const SEASONING_SET = new Set(SEASONINGS.map((s) => s.replace(/\s/g, "")));

// 식약처 DB 일부 값은 1인분이라기엔 너무 크다(입력 오류로 보임). 이런 값은 "모름"으로 둔다.
const LIMITS = { kcal: 1500, carb_g: 250, protein_g: 120, fat_g: 120, sodium_mg: 5000 };

function parseIngredients(text) {
  const out = [];
  for (let line of String(text || "").split(/\n/)) {
    line = line.replace(/\[[^\]]*\]/g, " ").replace(/^[●•·\-\s]+/, "").trim();
    // 쉼표·숫자가 없는 짧은 줄은 메뉴 이름이나 소제목("고명", "두유 소스")
    if (!line || (!/[,\d]/.test(line) && line.length <= 15)) continue;
    line = line.replace(/<br\s*\/?>/gi, ",").replace(/[>＞]/g, ",");
    for (let part of line.split(/,|，/)) {
      part = part.split(/[:：]/).pop(); // "양념장 : 간장 3g" → "간장 3g"
      part = part.replace(/[①-⑳]/g, "").trim();
      // "재료 돼지고기", "고기 삶는 재료 양파"처럼 앞에 붙은 소제목 떼기
      part = part.replace(/^.*?(주재료|부재료|재료|양념|고명|육수|소스|곁들임)\s+/, "");
      const bare = part.replace(/\([^)]*\)?/g, "").trim();
      const name = bare.split(/\s*\d/)[0].replace(/약간|조금|적당량|소량|적당히/g, "").trim();
      if (!name || name.length > 15 || !/[가-힣a-zA-Z]/.test(name)) continue;
      const at = part.indexOf(name);
      out.push({ name, amount: formatAmount(at < 0 ? "" : part.slice(at + name.length)), seasoning: SEASONING_SET.has(name.replace(/\s/g, "")) });
    }
  }
  return out;
}

// "75g(3/4모)" → "3/4모 (75g)": 어르신이 알아보기 쉬운 단위(모·개·큰술)를 앞에, 무게는 괄호에
function formatAmount(raw) {
  let t = raw.replace(/\s+/g, " ").trim();
  t = t.replace(/^\(([^)\d]*)\)\s*/, ""); // "(건면)(5g)"처럼 앞의 설명 괄호 떼기
  t = t.replace(/^\((.*)\)$/, "$1");
  if (t.length > 20) t = (t.match(/[\d.\/~]+\s*[가-힣a-zA-Z]{0,3}/) || [""])[0]; // 설명이 길게 붙은 경우 숫자+단위만
  if (!t.includes("(")) t = t.replace(/\)+$/, "").trim(); // 짝 없는 닫는 괄호
  if (!t) return "";
  const m = t.match(/^([^()]*?)\s*\(([^)]*)\)?\s*$/);
  if (!m) return t;
  const main = m[1].trim();
  const alt = m[2].trim();
  if (!alt) return main;
  if (!main) return alt;
  const isWeight = (x) => /^[\d.\/~\s]+(g|kg|ml|mL|L|cc)$/i.test(x);
  return isWeight(main) && !isWeight(alt) ? `${alt} (${main})` : `${main} (${alt})`;
}

const clean = (v, max) => (v == null || v <= 0 || v > max ? null : v);

const recipes = JSON.parse(await readFile("data/recipes.json", "utf-8"));
const index = recipes.map((r) => {
  const ings = parseIngredients(r.ingredients);
  const main = [...new Set(ings.filter((i) => !i.seasoning).map((i) => i.name))];
  const all = [...new Set(ings.map((i) => i.name))];
  // 재료 이름 → 양 (1인분, 식약처 레시피 그대로). 같은 재료가 두 번 나오면 처음 것
  const amounts = {};
  for (const i of ings) if (i.amount && !(i.name in amounts)) amounts[i.name] = i.amount;
  const n = r.nutrition || {};
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    method: r.method,
    main,
    all,
    amounts,
    nutrition: {
      kcal: clean(n.kcal, LIMITS.kcal),
      carb_g: clean(n.carb_g, LIMITS.carb_g),
      protein_g: clean(n.protein_g, LIMITS.protein_g),
      fat_g: clean(n.fat_g, LIMITS.fat_g),
      sodium_mg: clean(n.sodium_mg, LIMITS.sodium_mg),
    },
    tip: r.tip || "",
    ingredientsText: r.ingredients,
    steps: r.steps,
  };
});

const noMain = index.filter((r) => r.main.length === 0).length;
await writeFile(
  "worker/src/recipes.js",
  "// 자동 생성 파일 (scripts/build-index.mjs). 출처: 식품의약품안전처 조리식품의 레시피 DB(COOKRCP01)\n" +
    `export const RECIPES = ${JSON.stringify(index)};\n`,
);
console.log(`레시피 ${index.length}개 색인 완료 (주재료를 못 찾은 레시피 ${noMain}개)`);
