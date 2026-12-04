// 몸 상태별 양 조절(worker/src/health.js) 시험. 실행: npm test
import { healthPlan, applyPlan, capForHealth, sodiumCut, rinseSalty, parseGrams, servingsOf, enforceServing, shortAmount, swapInSteps } from "../worker/src/health.js";
import { repairRecipe } from "../worker/src/repair.js";
import { findRecipe } from "../worker/src/recommend.js";
import { toMl, household } from "../worker/src/measure.js";

let bad = 0;
const t = (name, ok) => { if (!ok) bad++; console.log(ok ? "통과" : "실패", name); };
const names = (plan) => plan.map((p) => `${p.name} ${p.from}→${p.to}`).join(", ");

const jeyuk = findRecipe("250"); // 단호박제육볶음
t("무게 읽기: '양념장 저염간장(5g)' → 저염간장 5g", parseGrams(jeyuk.ingredientsText).some((x) => x.name === "저염간장" && x.g === 5));
t("조건 없음 → 바꿀 것 없음", healthPlan(jeyuk, { conditions: [] }, []).length === 0);
t("고혈압 → 간장·고추장·된장 반으로", names(healthPlan(jeyuk, { conditions: ["hypertension"] }, [])) === "저염간장 5→2.5, 고추장 10→5, 된장 5→2.5");
t("고지혈증 → 참기름 반으로", names(healthPlan(jeyuk, { conditions: ["dyslipidemia"] }, [])) === "참기름 1→0.5");
t("소화 안 됨 → 고추장·고춧가루 반으로", names(healthPlan(jeyuk, { conditions: [] }, ["indigestion"])) === "고추장 10→5, 고춧가루 5→2.5");
t("고혈압+소화 → 고추장은 한 번만 반으로(1/4 아님)", healthPlan(jeyuk, { conditions: ["hypertension"] }, ["indigestion"]).find((p) => p.name === "고추장").to === 5);
t("당뇨 → 설탕 반으로 (새우 두부 계란찜)", names(healthPlan(findRecipe("28"), { conditions: ["diabetes"] }, [])) === "설탕 5→2.5");
t("'저염재래된장 콩'은 콩이라 된장으로 안 봄", !healthPlan(findRecipe("292"), { conditions: ["hypertension"] }, []).some((p) => p.name.includes("콩")));

// AI가 양을 안 줄였을 때 코드가 맞춘다
const recipe = {
  ingredients: [{ name: "저염간장", amount: "1찻숟가락 (5g)", prep: "" }, { name: "두부", amount: "1/2모 (150g)", prep: "" }],
  steps: [{ text: "저염간장 1찻숟가락을 넣고 섞어요.", action: "섞기", heat: "", minutes: null, uses: ["저염간장", "두부"] }],
};
const shown = applyPlan(recipe, [{ name: "저염간장", from: 5, to: 2.5, remove: false, why: ["혈압"] }]);
t("안 줄인 간장 → 재료 칸 반으로", /2\.5g/.test(recipe.ingredients[0].amount));
t("과정 글의 양도 같이 바뀜", !recipe.steps[0].text.includes("1찻숟가락") && shown.length === 1);
t("'1종이컵과 1/2종이컵'은 270mL", toMl("1종이컵과 1/2종이컵 (270g)") === 270);

// 이름이 비슷한 재료와 헷갈리지 않기
const soup = { ingredients: [{ name: "저염재래된장 콩", amount: "3/4찻숟가락 (5g)", prep: "" }, { name: "저염된장", amount: "1/2밥숟가락 (10g)", prep: "" }], steps: [] };
applyPlan(soup, [{ name: "저염된장", from: 10, to: 5, remove: false, why: ["혈압"] }]);
t("저염된장만 줄이고 콩은 그대로", /\(5g\)/.test(soup.ingredients[1].amount) && /\(5g\)/.test(soup.ingredients[0].amount));
// 집 계량이 같아 보여도 무게가 줄면 표시
const oil = { ingredients: [{ name: "참기름", amount: "1/2찻숟가락 (0.5g)", prep: "" }], steps: [] };
t("참기름 1g→0.5g도 바꾼 것으로 표시", applyPlan(oil, [{ name: "참기름", from: 1, to: 0.5, remove: false, why: ["콜레스테롤"] }]).length === 1);

// 여러 인분 레시피
t("된장 두부찌개(두부 1모·돼지고기 100g)는 2인분", servingsOf(findRecipe("137")) === 2);
t("된장국(1인분)은 1인분", servingsOf(findRecipe("37")) === 1);
const stew = { ingredients: [{ name: "두부", amount: "1모 (320g)", prep: "" }, { name: "된장", amount: "1밥숟가락 (20g)", prep: "" }, { name: "돼지고기", amount: "손바닥 크기 1장 (100g)", prep: "" }, { name: "김치", amount: "1/2줌 (140g)", prep: "" }],
  steps: [{ text: "된장 1밥숟가락을 풀어요.", action: "끓이기", heat: "중불", minutes: 3, uses: ["된장"] }] };
t("AI가 2인분 양을 그대로 쓰면 코드가 1인분으로 나눔", enforceServing(stew, findRecipe("137")) >= 1.5 && /\(1[01]g\)/.test(stew.ingredients[1].amount));
t("과정 글의 된장 양도 같이 바뀜", !stew.steps[0].text.includes("된장 1밥숟가락"));
t("고혈압 계획도 1인분 기준 (된장 20g→1인분 10g→5g)", healthPlan(findRecipe("137"), { conditions: ["hypertension"] }, []).find((p) => p.name === "된장").to === 5);
// 다듬기
const rr = { title: "전복죽 (3단계)", ingredients: [{ name: "설탕", amount: "기호에 따라 적당한 숟가락", prep: "준비해요" }], steps: [{ text: "설탕을 넣어요.", uses: [] }] };
repairRecipe(rr, findRecipe("793"));
t("제목의 '(3단계)' 떼기", rr.title === "전복죽");
t("'기호에 따라 적당한' 양 채우기", /\d/.test(rr.ingredients[0].amount));
t("'준비해요' 같은 손질 문구 지우기", rr.ingredients[0].prep === "");
t("과정 글에 나온 재료를 쓰는 재료에 넣기", rr.steps[0].uses.includes("설탕"));

const mis = { title: "x", ingredients: [{ name: "두부", amount: "1/2모 (160g)", prep: "" }, { name: "물", amount: "1종이컵", prep: "" }], steps: [{ text: "두부 1모 와 물 1/2종이컵을 갈아요.", uses: [] }] };
repairRecipe(mis, null);
t("한 번만 쓰는 재료(두부)의 과정 글 양을 재료 칸에 맞춤", mis.steps[0].text.startsWith("두부 1/2모"));

// 쓰는 재료(uses)를 과정 글에 맞추기, 같은 재료 다른 이름, 기름 상한
const u = { title: "x", ingredients: [{ name: "소고기", amount: "손바닥 크기 1장 (100g)", prep: "" }, { name: "녹말가루", amount: "1찻숟가락 (3g)", prep: "" }, { name: "식용유", amount: "4밥숟가락 (60g)", prep: "" }],
  steps: [{ text: "전분과 물을 섞어요.", uses: ["소고기"] }, { text: "팬에 식용유 4밥숟가락을 둘러요.", uses: [] }, { text: "익힌 재료를 그릇에 담아요.", uses: ["소고기"] }] };
repairRecipe(u, null);
t("글에 '전분'이면 재료 칸 이름 '녹말가루'로", u.steps[0].text.startsWith("녹말가루와"));
t("글에 나온 재료만 쓰는 재료로 (복사된 '소고기' 빠짐)", u.steps[0].uses.join() === "녹말가루");
t("글에 재료 이름이 없으면 AI 목록 그대로", u.steps.find((x) => x.text.startsWith("익힌 재료")).uses.join() === "소고기");
t("기름 60g → 1밥숟가락(15g), 과정 글도", /15g/.test(u.ingredients[2].amount) && u.steps.some((x) => x.text.includes("식용유 1밥숟가락")));
t("전분물만 만들고 끝나면 끓이는 단계가 들어감", u.steps.some((x) => x.action === "끓이기" && x.heat === "약불"));

// 1인분 양념 상한, 소수 → 분수
const cap = { title: "x", ingredients: [{ name: "올리고당", amount: "20밥숟가락", prep: "" }, { name: "올리브유", amount: "2밥숟가락", prep: "" }, { name: "참기름", amount: "1밥숟가락", prep: "" }, { name: "다진 마늘", amount: "1.5밥숟가락", prep: "" }], steps: [{ text: "올리고당 20밥숟가락을 넣어요.", uses: [] }] };
repairRecipe(cap, null);
t("올리고당 20밥숟가락 → 1밥숟가락, 과정 글도", /^1밥숟가락/.test(cap.ingredients[0].amount) && cap.steps[0].text.includes("올리고당 1밥숟가락"));
t("기름은 모두 합쳐 1밥숟가락 (올리브유+참기름)", Math.abs(parseFloat(cap.ingredients[1].amount.match(/\(([\d.]+)g/)[1]) + parseFloat(cap.ingredients[2].amount.match(/\(([\d.]+)g/)[1]) - 15) <= 1);
t("'1.5밥숟가락' → '1과 1/2밥숟가락'", cap.ingredients[3].amount.startsWith("1과 1/2밥숟가락"));

// 9차: 소스에 같은 양념이 또 나오는 레시피(잡채)는 합쳐서 한 번만 줄인다 (두 번 줄여 1/4이 되지 않게)
const japchae = healthPlan(findRecipe("825"), { conditions: ["hypertension"] }, []);
t("잡채 고혈압: 간장 2g+소스 1g → 3g을 한 번만 반으로", japchae.filter((p) => p.name === "간장").length === 1 && japchae.find((p) => p.name === "간장").to === 1.5);
// 아주 적은 간장·기름을 모두 '1/4밥숟가락'(약 4mL)으로 올리지 않는다
t("간장 1.5g → '1/4밥숟가락의 반'", household("간장", "1.5g").startsWith("1/4밥숟가락의 반"));
t("참기름 1g → '숟가락 끝에 묻힐 만큼' (애매한 말 '조금' 안 씀)", household("참기름", "1g").startsWith("숟가락 끝에 묻힐 만큼"));
t("마늘 1g → '1/4쪽' (1쪽 아님)", household("마늘", "1g").startsWith("1/4쪽"));
t("간장 3g은 그대로 1/4밥숟가락", household("간장", "3g").startsWith("1/4밥숟가락 ("));

// 10차: 젖은 양념·물은 '꼬집'이 아니게, 나눠 쓴 물의 합에 재료 칸 맞추기
t("다진 마늘 2g → 꼬집 아님", !household("다진 마늘", "2g").includes("꼬집"));
t("물 2mL → 꼬집 아님", !household("물", "2mL").includes("꼬집"));
const water = { title: "x", ingredients: [{ name: "물", amount: "1종이컵 (180mL)", prep: "" }], steps: [{ text: "물 1종이컵을 끓여요.", uses: ["물"] }, { text: "물 1/2종이컵을 붓고 갈아요.", uses: ["물"] }] };
repairRecipe(water, null);
t("물 1종이컵 + 1/2종이컵 → 재료 칸 1과 1/2종이컵", water.ingredients[0].amount.startsWith("1과 1/2종이컵"));

// 11차: 원래 레시피가 없는 음식(말로 입력)도 몸 상태에 맞춰 1인분 상한
const jeyukFree = { title: "제육볶음", ingredients: [{ name: "간장", amount: "1밥숟가락" }, { name: "설탕", amount: "1/2밥숟가락" }, { name: "청양고추", amount: "1개" }], steps: [{ text: "간장 1밥숟가락, 설탕 1/2밥숟가락을 섞어요.", uses: ["간장", "설탕"] }] };
const capped = capForHealth(jeyukFree, { conditions: ["hypertension"] }, []);
t("말로 입력한 제육볶음 + 고혈압 → 간장 1밥숟가락이 1/4밥숟가락으로, 과정 글도", capped.length === 1 && jeyukFree.ingredients[0].amount.startsWith("1/4밥숟가락") && jeyukFree.steps[0].text.includes("간장 1/4밥숟가락"));
t("고혈압만이면 설탕은 그대로", jeyukFree.ingredients[1].amount === "1/2밥숟가락");
t("몸 상태 없으면 아무것도 안 바꿈", capForHealth({ ingredients: [{ name: "간장", amount: "1밥숟가락" }], steps: [] }, { conditions: [] }, []).length === 0);
const curry = { ingredients: [{ name: "카레 가루", amount: "1밥숟가락" }], steps: [] };
capForHealth(curry, { conditions: [] }, ["indigestion"]);
t("소화 안 되는 날 카레 가루는 1/2밥숟가락까지 (1/4로 줄이면 카레가 안 됨)", curry.ingredients[0].amount.startsWith("1/2밥숟가락"));
const coffee = { ingredients: [{ name: "커피", amount: "1밥숟가락" }], steps: [{ text: "커피를 넣어요.", uses: ["커피"] }] };
t("잠 못 잔 날 커피는 뺌", capForHealth(coffee, {}, ["sleep"])[0].to === "뺐어요" && coffee.ingredients.length === 0);

// 12차: 소금은 몸 상태와 상관없이 1인분 1.5g까지
const egg = { title: "계란찜", ingredients: [{ name: "달걀", amount: "2개" }, { name: "소금", amount: "1/2밥숟가락" }], steps: [{ text: "달걀 2개, 소금 1/2밥숟가락을 섞어요.", uses: ["달걀", "소금"] }] };
repairRecipe(egg, null);
t("계란찜 소금 1/2밥숟가락(약 7.5g) → 3꼬집(1.5g), 과정 글도", egg.ingredients[1].amount.startsWith("3꼬집") && egg.steps[0].text.includes("소금 3꼬집"));

const brine = { title: "오이무침", ingredients: [{ name: "오이", amount: "1/2개" }, { name: "소금", amount: "1/2밥숟가락" }], steps: [{ text: "오이에 소금 1/2밥숟가락을 뿌려 10분 절인 뒤 물에 헹궈요.", uses: ["오이", "소금"] }] };
repairRecipe(brine, null);
t("절였다 헹구는 소금은 그대로", brine.ingredients[1].amount.startsWith("1/2밥숟가락"));

// 14차: 과정 글에 나오는데 재료 칸에 빠진 원래 재료는 원래 무게로 채움, 단위 뒤 띄어쓰기
const miss = { title: "잡채", ingredients: [{ name: "당면", amount: "1/4줌 (20g)" }], steps: [{ text: "당면과 당근을 볶아요.", uses: [] }, { text: "물 1/4종이컵 , 간장을 넣어요.", uses: [] }] };
repairRecipe(miss, findRecipe("825"));
t("글에 나온 '당근'이 재료 칸에 없으면 원래 무게(5g)로 채움", miss.ingredients.some((i) => i.name === "당근" && /5g/.test(i.amount)));
t("'1/4종이컵 ,' → '1/4종이컵,'", miss.steps[1].text.includes("1/4종이컵,"));

// 16차: "3 1/2종이컵", 양 설명이 이름 자리에 끼어든 말, 끊긴 주의 문구
const mixed = { title: "수정과", cautions: ["포크로 부드럽게 눌리는 정도로 만들어서."], ingredients: [{ name: "물", amount: "4종이컵 (720mL)" }, { name: "약과", amount: "7조각" }], steps: [{ text: "남은 물 3 1/2종이컵을 넣어요.", uses: ["물"] }, { text: "물 1/2종이컵에 불려요.", uses: ["물"] }, { text: "약과 주사위 크기를 잘게 다져요.", uses: ["약과"] }] };
repairRecipe(mixed, null);
t("'3 1/2종이컵' → '3과 1/2종이컵'", mixed.steps[0].text.includes("3과 1/2종이컵"));
t("'약과 주사위 크기를' → '약과를'", mixed.steps[2].text.startsWith("약과를"));
t("주의 문구 '만들어서.' → '만들어요.'", mixed.cautions[0].endsWith("만들어요."));

// 20차: 날전분 → 끓이는 단계 넣기, 동작 이름 제목, '5장 의'
const rawStarch = { title: "부드러운 불고기 무스", cautions: [], ingredients: [{ name: "소고기", amount: "100g" }, { name: "전분", amount: "1밥숟가락" }], steps: [{ text: "소고기를 중불에서 5분 볶아요.", action: "볶기", heat: "중불", minutes: 5, uses: ["소고기"] }, { text: "전분을 넣고 믹서로 30초 더 갈아요.", action: "갈기", uses: ["전분"] }, { text: "그릇에 담아 5분 두어 굳혀요.", action: "굳히기", uses: [] }] };
repairRecipe(rawStarch, null);
t("전분 넣고 갈기만 → 바로 뒤에 '약불에서 2분 끓이기' 단계", rawStarch.steps.length === 4 && rawStarch.steps[2].action === "끓이기" && rawStarch.steps[2].heat === "약불");
const titled = { title: "닭볶음탕 다지기 볶음", cautions: [], ingredients: [], steps: [{ text: "팬에 얇게 썬 5장 의 소고기를 넣어요.", uses: [] }] };
repairRecipe(titled, null);
t("'닭볶음탕 다지기 볶음' → '부드러운 닭볶음탕'", titled.title === "부드러운 닭볶음탕");
t("'5장 의' → '5장의'", titled.steps[0].text.includes("5장의"));

// 21차: 타이머·불 칸이 글과 맞게 (AI가 한 동작을 두 단계로 나누며 시간을 앞 단계에도 복사)
const salmon = { title: "x", cautions: [], ingredients: [{ name: "연어", amount: "100g" }], steps: [
  { text: "찜기에 연어를 올리고 뚜껑을 덮어요.", action: "찌기", heat: "중불", minutes: 10, uses: ["연어"] },
  { text: "중불에서 10분 동안 쪄요.", action: "찌기", heat: "중불", minutes: 10, uses: ["연어"] },
  { text: "팬에 부쳐 지단을 만들어요.", action: "굽기", heat: "약불", minutes: 3, uses: [] },
  { text: "믹서에 넣고 1분 이상 갈아요.", action: "갈기", minutes: 2, uses: [] }] };
repairRecipe(salmon, null);
t("'올리고 덮어요'에 붙은 10분·중불은 지움 (다음 단계에 10분)", salmon.steps[0].minutes == null && !salmon.steps[0].heat);
t("'10분 동안 쪄요'는 그대로", salmon.steps[1].minutes === 10 && salmon.steps[1].heat === "중불");
t("'부쳐요'는 시간이 글에 없어도 타이머 유지", salmon.steps[2].minutes === 3);
t("글에 '1분'이면 시간 칸도 1분", salmon.steps[3].minutes === 1);

// 21차: 간을 줄인 만큼 나트륨 (된장 1g ≈ 43mg)
const dplan = healthPlan(findRecipe("37"), { conditions: ["hypertension"] }, []);
t("된장국 고혈압: 된장 5g→2.5g → 나트륨 약 108mg 줄어듦", sodiumCut(dplan, dplan.map((p) => ({ name: p.name }))) === 108);
t("당뇨만이면 나트륨은 안 줄어듦", sodiumCut(healthPlan(findRecipe("37"), { conditions: ["diabetes"] }, []), [{ name: "된장" }]) === 0);

// 22차: 고혈압 김치는 헹궈서(말로 입력한 음식은 1/2종이컵까지), 말로 입력한 음식 주재료 1인분
const kk = { ingredients: [{ name: "깍두기", amount: "1종이컵", prep: "국물을 짜요" }], steps: [{ text: "깍두기 1종이컵을 넣어요.", uses: ["깍두기"] }] };
const kh = rinseSalty(kk, { conditions: ["hypertension"] }, true);
t("고혈압 깍두기 1종이컵 → 1/2종이컵, 헹궈서, 과정 글도", kh[0].to.includes("헹궈서") && kk.ingredients[0].amount === "1/2종이컵" && kk.steps[0].text.includes("깍두기 1/2종이컵") && kk.ingredients[0].prep.includes("헹궈"));
t("고혈압 아니면 그대로", rinseSalty({ ingredients: [{ name: "김치", amount: "1종이컵" }], steps: [] }, { conditions: [] }, true).length === 0);
const beans = { title: "콩자반", cautions: [], ingredients: [{ name: "검정콩", amount: "3/4종이컵 (150g)" }], steps: [{ text: "검정콩을 불려요.", uses: ["검정콩"] }] };
repairRecipe(beans, null);
t("말로 입력한 콩자반 마른 콩 150g → 50g", /50g/.test(beans.ingredients[0].amount));

// 23차: '사방 1cm' 요리 용어 → '1cm 크기로'
const sb = { title: "x", cautions: [], ingredients: [{ name: "두부", amount: "1/4모", prep: "사방 1cm 크기로 썰어요" }], steps: [{ text: "애호박은 사방 0.5cm로 얇게 썰어요.", uses: [] }] };
repairRecipe(sb, null);
t("'사방 0.5cm로' → '0.5cm 크기로' (과정 글·손질 모두)", sb.steps[0].text.includes("0.5cm 크기로") && !sb.steps[0].text.includes("사방") && !sb.ingredients[0].prep.includes("사방"));

// 25차: 양 바꿀 때 앞 괄호까지 떼서 "(2cm) 4조각"이 남음, 어묵 데치기, 지시문 새는 주의
t("shortAmount는 끝 무게 괄호만 뗌", shortAmount("주사위 크기(2cm) 4조각 (30g)") === "주사위 크기(2cm) 4조각");
const mu = { steps: [{ text: "쇠고기와 무 주사위 크기(2cm) 4조각을 넣어요." }] };
swapInSteps(mu, "무", shortAmount("주사위 크기(2cm) 4조각 (30g)"), "동전 모양으로 썬 6조각");
t("과정 글 양 바꾸기에 '(2cm) 4조각' 안 남음", mu.steps[0].text === "쇠고기와 무 동전 모양으로 썬 6조각을 넣어요.");
const ob = { ingredients: [{ name: "어묵", amount: "3장 (100g)", prep: "1cm 크기로 썰어요" }, { name: "햄버그스테이크", amount: "1개", prep: "" }], steps: [] };
const obs = rinseSalty(ob, { conditions: ["hypertension"] });
t("고혈압 어묵 → 끓는 물에 데쳐 짠맛 빼기", ob.ingredients[0].prep.includes("데쳐") && obs.some((h) => h.name === "어묵" && h.to === "데쳐서") && !obs.some((h) => h.name === "햄버그스테이크"));
const meta = { title: "계란말이 무스", summary: "", cautions: ["곱게 갈아요.", "설명과 주의할 때는 혀로 으깨 먹어요 단계 표현만 써요."], ingredients: [], steps: [] };
repairRecipe(meta, null);
t("지시문을 옮겨 적은 주의 문구는 뺌", meta.cautions.length === 1);
// 25차(2): 끓는 냄비에 마른 전분 → 물에 풀어, 만두·면 단위, 당뇨 케첩
const ko = { title: "x", summary: "", cautions: [], ingredients: [], steps: [{ text: "전분가루 1/2밥숟가락을 넣고 약불에서 1분 볶아 걸쭉하게 만들어요.", heat: "약불", uses: [] }] };
repairRecipe(ko, null);
t("끓는 데 마른 전분 → '찬물에 풀어 넣고'", ko.steps[0].text.includes("찬물에 풀어 넣고"));
t("만두 60g → 2개, 냉면 면 50g → 1/2줌", household("만두", "60g").startsWith("2개") && household("냉면 면", "50g").startsWith("1/2줌"));
t("당뇨: 케첩도 반으로", capForHealth({ ingredients: [{ name: "케첩", amount: "1밥숟가락" }], steps: [] }, { conditions: ["diabetes"] }, []).some((h) => h.name === "케첩"));
// 26차: 제목 끝 '(약한 이로 씹어 먹어요)', 데칠 소금 몫 포함 3g까지
const sal = { title: "닭가슴살샐러드 (약한 이로 씹어 먹어요)", summary: "", cautions: [], ingredients: [{ name: "소금", amount: "1/3밥숟가락", prep: "" }], steps: [{ text: "끓는 소금물에 시금치를 데쳐요.", uses: ["소금"] }, { text: "남은 소금으로 드레싱을 만들어요.", uses: ["소금"] }] };
repairRecipe(sal, null);
t("제목 끝 단계 설명 떼기", sal.title === "닭가슴살샐러드");
t("데치는 소금물 + 드레싱 소금 1/3밥숟가락 → 3g까지", /\(3g\)/.test(sal.ingredients[0].amount));
t("'밥주자로' → '주걱으로'", (() => { const r = { title: "x", summary: "", cautions: [], ingredients: [], steps: [{ text: "밥주자로 섞어요.", uses: [] }] }; repairRecipe(r, null); return r.steps[0].text === "주걱으로 섞어요."; })());
t("반올림해서 같은 양이면 '줄였어요'에 안 넣음", !capForHealth({ ingredients: [{ name: "고추장", amount: "1/2밥숟가락 (9g)" }], steps: [] }, { conditions: [] }, ["indigestion"]).some((h) => h.from === h.to));
// 27차
t("'손바닥 크기 1장의 연어' → 바뀐 양으로", (() => { const q = { steps: [{ text: "손바닥 크기 1장의 연어를 썰어요." }] }; swapInSteps(q, "연어", "손바닥 크기 1장", "2토막"); return q.steps[0].text === "2토막의 연어를 썰어요."; })());
t("볶으며 전분을 뿌려 → 물에 풀어 조금씩", (() => { const r = { title: "x", summary: "", cautions: [], ingredients: [], steps: [{ text: "전분가루를 뿌려가며 중약불에서 3분 볶아요.", heat: "중약불", uses: [] }] }; repairRecipe(r, null); return r.steps[0].text.includes("찬물에 풀어 조금씩 넣어 가며"); })());
t("'갈은 것' → '간 것'", (() => { const r = { title: "x", summary: "", cautions: [], ingredients: [], steps: [{ text: "갈은 것을 담아요.", uses: [] }] }; repairRecipe(r, null); return r.steps[0].text === "간 것을 담아요."; })());
console.log(bad ? `${bad}개 실패` : "모두 통과");
process.exit(bad ? 1 : 0);
