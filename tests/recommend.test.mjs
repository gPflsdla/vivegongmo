// 추천(worker/src/recommend.js) 시험. 실행: npm test
import { recommend, parseWords, cleanFood } from "../worker/src/recommend.js";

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

console.log(bad ? `${bad}개 실패` : "모두 통과");
process.exit(bad ? 1 : 0);
