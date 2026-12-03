// 단계별 피할 재료·형태 이중 검사
// AI에게 규칙표(rules.js)를 주는 것과 별개로, 돌아온 레시피를 코드로 한 번 더 검사한다.
// 걸리면 { why: AI에게 다시 요청할 때 알려 줄 말, fix: 끝까지 남으면 화면에 띄울 주의 문구 }를 돌려준다.
// 낱말 검사라서 완벽하지 않다. 그래서 "막기"보다 "다시 받기 → 그래도 남으면 주의 문구"로 쓴다.

const NUTS = /땅콩|호두|아몬드|잣|캐슈|피스타치오|피칸|마카다미아|해바라기씨|호박씨|은행|견과/;
const DRY = /오징어채|진미채|쥐포|육포|북어채|황태채|건새우|마른\s?새우|마른\s?오징어|건오징어|김부각|부각|누룽지|뻥튀기|건어물|말린\s?과일|건과일|건포도|곶감/;
const STICKY = /가래떡|떡볶이떡|찹쌀떡|인절미|경단|절편|송편|떡$|곤약|라이스페이퍼|라이스페퍼|월남쌈|만두피|춘권피|찹쌀피/; // 얇고 쫄깃한 피도 목에 붙기 쉽다 // "떡국 떡"처럼 떡으로 끝나는 것 (떡갈비는 아님)
const MEAT = /고기|돼지|소고기|쇠고기|닭|오리|삼겹|목살|갈비|등심|안심|사태|양지|생선|연어|고등어|갈치|조기|명태|동태|대구|삼치|꽁치|새우|오징어|문어|낙지|주꾸미|쭈꾸미|전복|관자|홍합|소시지|햄|베이컨/;
const RAW_FRUIT = /사과|참외|수박|복숭아|딸기|키위|바나나|단감|포도|망고|멜론|파인애플/;
const SOUP = /(국|탕)(?=[\s.,]|$)|국물|찌개|전골|수프|스프|주스|음료|라떼/;

const CRUSHED = /가루|갈아|갈고|간\s|곱게|으깨|으깬|페이스트|버터|퓌레|무스|믹서|블렌더/;
const MINCED = /다지|다진|잘게|0\.\d\s?cm|갈아|갈고|간\s|으깨|으깬|곱게|퓌레|무스|믹서|블렌더/;
const NOT_CHUNK = /젓|액|육수|가루|소스|기름|다시|스톡|국물|양념/; // 새우젓·참치액·닭육수처럼 덩어리가 아닌 것
const SOAKED = /불리|불려|불린|적셔|적신|물에\s?담가|우려/;
const THICK = /걸쭉|되직|전분|녹말|찹쌀|점도|증진제|농도|미음|죽|퓌레|무스/;

// 받침에 따라 은/는, 이/가를 골라 붙인다 (화면에 괄호 조사가 나오지 않게)
function josa(word, withB, withoutB) {
  const c = word.charCodeAt(word.length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
  return word + (has ? withB : withoutB);
}
const eun = (w) => josa(w, "은", "는");
const iga = (w) => josa(w, "이", "가");

// 재료 하나를 두고, 그 재료의 손질 칸과 그 재료가 나오는 조리 단계를 함께 본다.
function context(recipe, ing) {
  const key = ing.name.replace(/\s/g, "").slice(0, 2);
  const steps = recipe.steps.filter((s) => s.replace(/\s/g, "").includes(key));
  return `${ing.name} ${ing.prep} ${steps.join(" ")}`;
}

export function checkStage(recipe, stageNo) {
  const found = [];
  const add = (why, fix) => { if (!found.some((f) => f.fix === fix)) found.push({ why, fix }); };
  const allSteps = recipe.steps.join(" ");

  for (const ing of recipe.ingredients) {
    const n = ing.name;
    const ctx = context(recipe, ing);

    // 견과류: 1단계는 다지기까지 괜찮고, 2·3단계는 가루나 곱게 간 것만
    if (NUTS.test(n)) {
      const ok = stageNo === 1 ? MINCED.test(ctx) : CRUSHED.test(ctx);
      if (!ok) add(`'${iga(n)}' 통째로 남아 있어. ${stageNo === 1 ? "잘게 다지거나" : ""} 곱게 갈아서 쓰거나 빼 줘.`,
        `${eun(n)} ${stageNo === 1 ? "잘게 다지거나 " : ""}곱게 갈아서 넣고, 통째로는 드시지 마세요.`);
    }
    // 마른 음식: 물에 불리고(1단계는 불리거나 다지기), 2·3단계는 불린 뒤 다지거나 갈기
    if (DRY.test(n)) {
      const ok = stageNo === 1 ? SOAKED.test(ctx) || MINCED.test(ctx) : SOAKED.test(ctx) && MINCED.test(ctx);
      if (!ok) add(`'${eun(n)}' 마르고 질긴 재료야. 물에 불린 뒤 ${stageNo === 3 ? "곱게 갈아" : "잘게 다져"} 줘.`,
        `${eun(n)} 물에 충분히 불린 뒤 ${stageNo === 3 ? "곱게 갈아서" : "잘게 다져서"} 드세요.`);
    }
    // 떡·곤약: 쫄깃해서 잇몸·혀로는 으깨기 어렵다 (2·3단계). 라이스페이퍼·만두피 같은 얇은 피는 으깰 수가 없으니 늘 검사
    const WRAPPER = /라이스페이퍼|라이스페퍼|월남쌈|만두피|춘권피|찹쌀피/;
    if (stageNo >= 2 && STICKY.test(n.replace(/\s/g, "")) && (WRAPPER.test(n) || !CRUSHED.test(ctx))) {
      add(`'${eun(n)}' 쫄깃해서 잇몸이나 혀로 으깨기 어려워. 빼거나 다른 재료로 바꿔 줘.`,
        `${eun(n)} 쫄깃해서 목에 걸리기 쉬워요. 빼고 드시는 게 좋아요.`);
    }
    // 김: 마른 김은 입천장·목에 달라붙기 쉽다 (2·3단계). 국물에 불리거나 곱게 다진 것은 괜찮다
    if (stageNo >= 2 && /^(김|구운\s?김|조미\s?김|돌김|파래김|김밥\s?김)$/.test(n.trim()) && !/불려|불린|불리|적셔|적신|국물에|곱게|갈아|믹서/.test(ctx)) {
      add(`'${eun(n)}' 마른 채로 넣으면 입천장과 목에 달라붙어. 국물에 불려 곱게 다지거나 빼 줘.`,
        `${eun(n)} 입천장에 달라붙기 쉬워요. 국물에 충분히 불려 곱게 다지거나 빼고 드세요.`);
    }
    // 1단계: 오징어·문어처럼 질긴 해산물은 얇게 썰거나 다져야 한다 ('1cm 두께로 썰어요' ✕)
    if (stageNo === 1 && /오징어|문어|낙지|주꾸미|쭈꾸미|소라|골뱅이/.test(n) && !/오징어채|진미채/.test(n) && !/얇게|칼집|다지|다진|잘게|곱게|갈아|0\.\d\s?cm/.test(ctx)) {
      add(`'${iga(n)}' 질겨서 두껍게 썰면 약한 이로 끊기 어려워. 칼집을 넣고 0.3cm 두께로 얇게 썰거나 잘게 다져 줘.`,
        `${eun(n)} 질기니 칼집을 넣고 아주 얇게 썰거나 잘게 다져서 드세요.`);
    }
    // 2단계: 고기·생선은 잘게 다져야 한다
    if (stageNo === 2 && MEAT.test(n) && !NOT_CHUNK.test(n) && !MINCED.test(ctx)) {
      add(`'${iga(n)}' 덩어리째 남아 있어. 익힌 뒤 0.5cm로 잘게 다지는 과정을 넣어 줘.`,
        `${eun(n)} 익힌 뒤 0.5cm 크기로 잘게 다져 주세요.`);
    }
    // 1단계: 단단한 생과일은 젤리로, 과일은 찌거나 삶지 않는다
    if (stageNo === 1 && /단감/.test(n) && !/젤리|한천/.test(ctx)) {
      add("단감은 얇게 썰어도 단단해. 젤리로 바꿔 줘.", "단감은 얇게 썰어도 단단해요. 젤리로 만들어 드세요.");
    }
  }

  if (stageNo === 1) {
    const cooked = recipe.steps.find((s) => RAW_FRUIT.test(s) && /찌|쪄|찐|삶|데쳐|데친|데치/.test(s) && !/배추/.test(s.match(RAW_FRUIT)?.[0] || ""));
    if (cooked) add("1단계 과일은 찌거나 삶지 말고 생으로 1mm 두께로 얇게 썰어 줘.", "1단계에서는 과일을 익히지 말고 생으로 얇게 썰어 드세요.");
  }

  // 수제비·칼국수 반죽은 쫄깃해서 떡처럼 목에 걸리기 쉽다 (2단계). 3단계는 어차피 곱게 간다
  if (stageNo === 2 && /수제비|반죽[^.]*(뜯어|떼어)/.test(`${recipe.title} ${allSteps}`) && !/(반죽|수제비)[^.]*(갈아|다져|다지)/.test(allSteps)) {
    add("수제비 반죽은 쫄깃해서 잇몸으로 으깨기 어려워. 익힌 뒤 0.5cm로 잘게 다지거나, 아주 얇고 작게(1cm) 떼어 푹 익혀 줘.",
      "수제비는 쫄깃해서 목에 걸리기 쉬워요. 익힌 뒤 잘게 다져서 드세요.");
  }

  if (stageNo === 3) {
    // 3단계는 곱게 갈아 무스·퓌레·죽으로 만드는 과정이 꼭 있어야 한다
    if (!/갈|믹서|블렌더|퓌레|무스|미음|죽/.test(allSteps)) {
      add("혀로 으깰 수 있게 재료를 익힌 뒤 믹서로 곱게 가는 과정을 넣어 줘.", "건더기가 남지 않게 믹서로 곱게 갈아서 드세요.");
    }
    // 물 같은 국물·주스는 걸쭉하게
    if (SOUP.test(`${recipe.title} ${allSteps}`) && !THICK.test(allSteps)) {
      add("국물·주스가 물처럼 묽어. 전분·찹쌀가루나 점도증진제로 걸쭉하게 만드는 과정을 넣어 줘.",
        "국물은 전분·찹쌀가루나 점도증진제로 걸쭉하게 만들어 드세요.");
    }
  }
  return found;
}
