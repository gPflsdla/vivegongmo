// 몸 상태별 양 조절(worker/src/health.js) 시험. 실행: npm test
import { healthPlan, applyPlan, parseGrams } from "../worker/src/health.js";
import { findRecipe } from "../worker/src/recommend.js";
import { toMl } from "../worker/src/measure.js";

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

console.log(bad ? `${bad}개 실패` : "모두 통과");
process.exit(bad ? 1 : 0);
