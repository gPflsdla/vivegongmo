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
    // 통멸치(국물 내는 멸치 말고)는 뼈째 단단하다: 1단계는 잘게 다지거나 갈아서, 2·3단계는 갈아서
    if (/^(멸치|볶음멸치|잔멸치|지리멸치|중멸치|세멸치)$/.test(n.replace(/\s/g, "")) && !/건져|육수|국물|우려|가루|갈아|곱게/.test(ctx)
      && !(stageNo === 1 && /다져|다지|잘게/.test(ctx))) {
      add(`'${iga(n)}' 뼈째 단단해서 ${stageNo === 1 ? "약한 이로" : "잇몸·혀로"} 씹기 어려워. ${stageNo === 1 ? "불린 뒤 잘게 다지거나" : ""} 곱게 갈아 가루로 넣어 줘.`,
        `${eun(n)} 뼈째 단단하니 ${stageNo === 1 ? "잘게 다지거나 " : ""}곱게 갈아서 드세요.`);
    }
    // 1단계: 오징어·문어처럼 질긴 해산물은 얇게 썰거나 다져야 한다 ('1cm 두께로 썰어요' ✕)
    if (stageNo === 1 && /오징어|문어|낙지|주꾸미|쭈꾸미|소라|골뱅이/.test(n) && !/오징어채|진미채/.test(n) && !/얇게|칼집|다지|다진|잘게|곱게|갈아|0\.\d\s?cm/.test(ctx)) {
      add(`'${iga(n)}' 질겨서 두껍게 썰면 약한 이로 끊기 어려워. 칼집을 넣고 0.3cm 두께로 얇게 썰거나 잘게 다져 줘.`,
        `${eun(n)} 질기니 칼집을 넣고 아주 얇게 썰거나 잘게 다져서 드세요.`);
    }
    // 가시 있는 생선 토막: 단계와 상관없이 가시를 발라야 한다 (어르신은 가시를 느끼기 어렵다)
    if (/코다리|동태|고등어|갈치|조기|삼치|꽁치|가자미|임연수|도미|우럭|명태|생태|병어|민어|굴비|생선/.test(n) && !/살|필렛|순살|가루|다진|액|젓|포$|채$|육수|어묵/.test(n) && !/가시|뼈/.test(ctx)) {
      add(`'${n}' 토막에는 가시가 있어. 익힌 뒤 가시를 꼼꼼히 발라내는 과정을 넣어 줘.`,
        `${eun(n)} 익힌 뒤 가시를 꼼꼼히 발라내고 드세요. 작은 가시도 목에 걸릴 수 있어요.`);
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

  // ---- 먹어도 안전한지 (단계와 상관없이) ----
  // 지금 불에 올리는 말만 ('졸인 소스', '구운 삼치'처럼 이미 해 둔 것은 아님)
  const HEAT = /끓여|끓이며|끓이고|삶아|쪄요|쪄서|찌고|볶아|구워요|구워서|익혀요|익히며|데쳐|졸여|전자레인지|부쳐|튀겨|데워|가열|센불|중불|약불/;
  const ingText = recipe.ingredients.map((i) => `${i.name} ${i.prep || ""}`).join(" ");
  // 날달걀: 어르신은 식중독에 약하다. 달걀이 처음 나온 뒤로 불이 한 번도 없거나, 노른자를 소스에 날로 섞으면
  const EGG = /달걀|계란|노른자|흰자|메추리알/;
  const cookedEgg = /삶은|익힌|구운|완숙|지단|찐\s?달걀|맛달걀/.test(ingText) || /(달걀|계란)[을를]?\s*(삶|익혀|부쳐|쪄)|삶은\s?(달걀|계란)|지단/.test(allSteps);
  const firstEgg = recipe.steps.findIndex((t) => EGG.test(t));
  if (firstEgg >= 0 && !cookedEgg) {
    const neverHeated = !recipe.steps.slice(firstEgg).some((t) => HEAT.test(t));
    // 노른자를 소스·드레싱에 날로 섞는 경우 (반죽에 넣고 끓이는 건 괜찮음)
    const yolkSauce = recipe.steps.findIndex((t) => /노른자|날달걀|생달걀/.test(t) && !HEAT.test(t) && /소스|드레싱|페이스트|마요|레몬|식초|오일|올리브/.test(t) && !/반죽/.test(t));
    const sauceHeated = yolkSauce >= 0 && recipe.steps.slice(yolkSauce + 1).some((t) => HEAT.test(t) && /소스|드레싱|노른자|섞은 것|냄비/.test(t));
    if (neverHeated || (yolkSauce >= 0 && !sauceHeated)) {
      add("달걀(노른자)을 익히지 않고 그대로 먹게 돼. 어르신은 식중독에 약하니 달걀은 완전히 익히거나, 소스라면 노른자를 빼고 만들어 줘.",
        "달걀은 날로 드시지 말고 완전히 익혀서 드세요. 노른자를 날로 넣는 소스는 빼는 게 안전해요.");
    }
  }
  // 뼈: 갈비·닭볶음탕·삼계탕처럼 뼈 있는 고기는 다지거나 갈기 전에 뼈를 발라내야 한다 (떡갈비·갈비살·순살은 괜찮음)
  const boneSrc = `${recipe.title || ""} ${recipe.ingredients.map((i) => i.name).join(" ")}`;
  if (/갈비(?!살)|닭볶음탕|닭도리탕|백숙|삼계탕|감자탕|등뼈|닭다리(?!살)|닭봉|닭날개|생닭|토막\s?닭/.test(boneSrc) && !/떡갈비/.test(boneSrc)
    && !/뼈를|뼈는|뼈와|뼈째|뼈에서|뼈가|발라|살만|순살|갈비살|가슴살|안심/.test(`${ingText} ${allSteps}`)) {
    add("뼈 있는 고기인데 뼈를 발라낸다는 말이 없어. 익힌 뒤(다지거나 갈기 전에) 뼈를 꼼꼼히 발라내는 과정을 넣어 줘.",
      "고기의 뼈를 꼼꼼히 발라내고 드세요. 작은 뼛조각도 목에 걸릴 수 있어요.");
  }
  // 3단계: 곱게 간 뒤에 올리는 고명(생강채·대파채·통깨)은 그대로 씹어야 한다
  if (stageNo === 3) {
    // 가는 단계 ('갈아놓은 삼치를 담고'처럼 간 것을 가리키는 말은 빼고)
    const g = recipe.steps.map((t) => /갈아요|갈아서|갈아 줘|갈아 주|갈고|믹서|블렌더/.test(t.replace(/갈아\s?(놓은|둔|낸)/g, ""))).lastIndexOf(true);
    if (g >= 0) {
      const later = recipe.steps.slice(g + 1).filter((t) => /올려|뿌려|얹어|곁들|토핑|고명/.test(t)).join(" ");
      const top = recipe.ingredients.filter((i) => later.includes(i.name.replace(/\s/g, "").slice(0, 2))
        && !recipe.steps[g].includes(i.name.slice(0, 2))
        && !/물|육수|소스|기름|가루|즙|액|청|시럽|간장|식초|소금|설탕|꿀|응고제|점도|전분|녹말|우유|두유|요거트|크림|된장|고추장|쌈장|잼|버터|마요/.test(i.name)
        // 0.1cm로 곱게 다진 고명은 혀로 으깰 수 있다
        && !recipe.steps.some((t) => t.includes(i.name.slice(0, 2)) && /0\.1\s?cm|곱게 다져|곱게 다지/.test(t)));
      if (top.length) {
        const names = top.map((i) => i.name).join(", ");
        add(`곱게 간 뒤에 '${names}'을(를) 그대로 올려. 혀로 으깨는 단계에선 씹어야 하는 고명이야. 빼거나 함께 갈아 줘.`,
          `${top.length > 1 ? `${names} 같은 고명은` : eun(names)} 올리지 말고 빼거나 함께 곱게 갈아서 드세요.`);
      }
    }
  }

  // 오징어 몸통에 속을 채워 통째로 찌는 것(오징어순대)은 2·3단계에서 몸통이 그대로 남는다
  if (stageNo >= 2 && /오징어|한치/.test(allSteps) && /몸통/.test(allSteps) && !/몸통[^.]*(다져|다지|갈아|곱게)|(다져|다지|갈아)[^.]*몸통/.test(allSteps)) {
    add("오징어 몸통이 통째로 남아. 잇몸·혀로는 끊을 수 없으니 익힌 뒤 몸통까지 0.5cm로 잘게 다져 줘.",
      "오징어 몸통은 질겨요. 익힌 뒤 몸통까지 잘게 다져서 드세요.");
  }
  // 과정 중에 만들어 뿌리는 바삭한 것(크루통·누룽지·튀긴 것)은 재료 이름 검사로는 안 잡힌다
  if (stageNo >= 2 && /크루통|누룽지|바삭하게|바삭한|튀겨|튀긴/.test(allSteps)) {
    const w = allSteps.match(/크루통|누룽지|바삭하게|바삭한|튀겨|튀긴/)[0];
    add(`'${w}'처럼 바삭하게 만든 게 들어가. 잇몸·혀로는 부서진 조각이 목에 걸릴 수 있으니 빼 줘.`,
      "바삭하게 구운 빵·누룽지 같은 조각은 빼고 드세요. 부서진 조각이 목에 걸릴 수 있어요.");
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
