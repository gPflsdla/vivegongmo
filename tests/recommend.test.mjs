// 추천(worker/src/recommend.js) 시험. 실행: npm test
import { recommend, foodKind, parseWords, cleanFood } from "../worker/src/recommend.js";

let bad = 0;
const t = (name, ok) => { if (!ok) bad++; console.log(ok ? "통과" : "실패", name); };
const P = { sex: "f", age: "75-84", conditions: [], stage: 2 };
const words = (s) => parseWords(s).join(",");
const first = (mode, text, p = P) => recommend({ mode, text, profile: p, today: [] }).items[0]?.name || "";

t("'사과'는 '사'가 아니라 사과", words("사과") === "사과");
t("'오이랑 사과' → 오이,사과", words("오이랑 사과") === "오이,사과");
t("'냉이 있어' → 냉이", words("냉이 있어") === "냉이");
t("'감자가 있어요' → 감자 (감자가루에 끌리지 않음)", words("감자가 있어요") === "감자");
t("'계란이랑 우유' → 달걀,우유", words("계란이랑 우유") === "달걀,우유");
t("재료 하나(사과)만 말해도 추천이 나옴", recommend({ mode: "ingredients", text: "사과", profile: P, today: [] }).items.length > 0);
t("'김치찌개 먹고 싶어' → 김치찌개", cleanFood("김치찌개 먹고 싶어") === "김치찌개");
t("'된장찌게' → 된장찌개", cleanFood("된장찌게") === "된장찌개");
t("'잡채'는 이름이 똑같은 잡채가 1위", first("food", "잡채") === "잡채");
t("'전'으로 찾으면 전복죽이 아님", !first("food", "전").includes("전복"));
t("'생선구이'도 결과가 있음", first("food", "생선구이") !== "");
t("모르는 말(ㅁㄴㅇㄹ)은 재료로 안 봄", recommend({ mode: "ingredients", text: "ㅁㄴㅇㄹ", profile: P, today: [] }).unknown.includes("ㅁㄴㅇㄹ"));

t("'두부 2모' → 두부 (숫자·단위 빼기)", words("두부 2모") === "두부");
t("'두부🥚 계란' → 두부,달걀 (그림 글자 빼기)", words("두부🥚 계란") === "두부,달걀");
t("'다진 마늘' → 마늘", words("다진 마늘") === "마늘");
t("'파 양파'는 둘 다 남음", words("파 양파") === "파,양파");
const { energyShare } = await import("../worker/src/nutrition.js");
t("탄단지 비율은 탄단지끼리 (열량 숫자가 엉터리여도)", energyShare({ kcal: 277, carb_g: 5, protein_g: 5, fat_g: 1 }).carb === 41);

// 변환 검사
const { checkStage } = await import("../worker/src/safety.js");
const { checkRecipe } = await import("../worker/src/quality.js");
const wrap = { title: "꽃밥", summary: "질긴 라이스페이퍼 대신 두부를 썼어요.", ingredients: [{ name: "라이스페이퍼", amount: "2장", prep: "" }, { name: "고구마", amount: "1/4개 (50g)", prep: "" }], steps: ["으깬 고구마를 라이스페이퍼에 올려 말아요."], cautions: [] };
t("잇몸 단계에서 라이스페이퍼는 '으깬' 말이 옆에 있어도 걸림", checkStage(wrap, 2).some((p) => p.why.includes("라이스페이퍼")));
const wrap2 = { ...wrap, steps: [{ text: "으깬 고구마를 라이스페이퍼에 올려 말아요.", action: "담기", heat: "", minutes: null, uses: ["고구마", "라이스페이퍼"] }] };
t("요약에 '라이스페이퍼 대신'인데 재료에 남으면 걸림", checkRecipe(wrap2, null).some((x) => x.includes("요약에는")));
const oven = { ...wrap2, summary: "", steps: [{ text: "오븐에 넣고 중불에서 15분 구워요.", action: "굽기", heat: "중불", minutes: 15, uses: ["고구마"] }] };
t("오븐에 '중불'을 쓰면 걸림", checkRecipe(oven, null).some((x) => x.includes("오븐")));

// 17차: 음식 이름이 아닌 말, 막연한 말, 양념만, 셈말, 이유식, 배추≠양배추
const P2 = { stage: 2, conditions: [] };
t("'ㅁㄴㅇㄹ'은 음식 이름 아님", recommend({ mode: "food", text: "ㅁㄴㅇㄹ", profile: P2, today: [] }).notFood === true);
t("'apple'·'123'도 음식 이름 아님", ["apple", "123", "🍲"].every((x) => recommend({ mode: "food", text: x, profile: P2, today: [] }).notFood));
const vg = recommend({ mode: "food", text: "오늘 뭐 먹을까", profile: P2, today: [] });
t("'오늘 뭐 먹을까' → 막연한 말, 부드러운 메뉴 3개", vg.vague && vg.items.length === 3);
t("'김치찌개 해먹을까'는 음식", foodKind("김치찌개 해먹을까") === "food");
t("'소금 설탕 간장'만 → 주재료를 말해 달라고", recommend({ mode: "ingredients", text: "소금 설탕 간장", profile: P2, today: [] }).onlyBasics === true);
t("'두부랑 간장' → 간장은 빼고 두부로", JSON.stringify(recommend({ mode: "ingredients", text: "두부랑 간장", profile: P2, today: [] }).words) === '["두부"]');
t("'계란 하나랑 파' → '하나'는 모르는 재료로 안 봄", (recommend({ mode: "ingredients", text: "계란 하나랑 파", profile: P2, today: [] }).unknown || []).length === 0);
t("이유식은 추천 안 함", !recommend({ mode: "ingredients", text: "감자 두 개", profile: P2, today: [] }).items.some((x) => /이유식/.test(x.name)));
t("'배추국' 1위에 양배추만 든 메뉴(초계탕) 안 나옴", recommend({ mode: "food", text: "배추국", profile: P2, today: [] }).items[0].name !== "초계탕");
console.log(bad ? `${bad}개 실패` : "모두 통과");
process.exit(bad ? 1 : 0);
