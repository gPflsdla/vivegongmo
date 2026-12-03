// 레시피 품질 검사(worker/src/quality.js)와 계량 바꾸기(measure.js) 시험. 실행: npm test
import { checkRecipe } from "../worker/src/quality.js";
import { household, normalizeUnits } from "../worker/src/measure.js";
import { findRecipe } from "../worker/src/recommend.js";

const S = (text, action = "섞기", heat = "", minutes = null, uses = []) => ({ text, action, heat, minutes, uses });
const I = (name, amount) => ({ name, amount, prep: "" });
const has = (list, word) => list.some((p) => p.includes(word));
const orig = findRecipe("932"); // 흑임자 두부국
let bad = 0;
const t = (name, ok) => { if (!ok) bad++; console.log(ok ? "통과" : "실패", name); };

// 1) 깨가 쌀로 바뀐 경우
let r = { ingredients: [I("불린 쌀", "1/5종이컵"), I("검은깨", "1밥숟가락"), I("물", "1/2종이컵"), I("소금", "1꼬집")],
  steps: [S("쌀과 물 1/2종이컵을 갈아요.", "갈기", "", null, ["불린 쌀", "물"]), S("갈아 둔 쌀을 넣고 약불에서 2분 끓여요.", "끓이기", "약불", 2, ["검은깨"]), S("소금 1꼬집으로 간해요.", "간하기", "", null, ["소금"])] };
t("재료가 다른 재료로 바뀜(깨→쌀)", has(checkRecipe(r, orig), "잘못 쓴"));
// 2) 물을 나눠 썼는데 합이 다름
r = { ingredients: [I("불린 쌀", "1/5종이컵"), I("검은깨", "1밥숟가락"), I("물", "1/2종이컵"), I("소금", "1꼬집")],
  steps: [S("불린 쌀과 물 1/2종이컵을 갈아요.", "갈기", "", null, ["불린 쌀", "물"]), S("검은깨와 물 1/2종이컵을 갈아요.", "갈기", "", null, ["검은깨", "물"]), S("소금 1꼬집으로 간해요.", "간하기", "", null, ["소금"])] };
t("나눠 쓴 물의 합이 재료 칸과 다름", has(checkRecipe(r, orig), "합이"));
// 3) 목록에 없는 재료가 과정에 나옴
r = { ingredients: [I("두부", "1/2모"), I("물", "1/2종이컵")], steps: [S("두부와 물 1/2종이컵에 대파를 넣고 중불에서 3분 끓여요.", "끓이기", "중불", 3, ["두부", "물"])] };
t("목록에 없는 재료(대파)", has(checkRecipe(r, null), "대파"));
// 4) 불 세기·시간 빠짐, 모호한 양, 돌 고르기, 단계 번호
r = { ingredients: [I("검은깨", "적당량"), I("물", "1/2종이컵")], steps: [S("검은깨를 물에 씻어 돌을 골라요.", "씻기", "", null, ["검은깨"]), S("2의 검은깨에 물을 조금 넣고 끓여요.", "끓이기", "", null, ["검은깨", "물"])] };
const p4 = checkRecipe(r, null);
t("불 세기 빠짐", has(p4, "불 세기"));
t("시간 빠짐", has(p4, "시간"));
t("모호한 양(적당량·조금)", has(p4, "적당량") && has(p4, "조금"));
t("돌 고르기", has(p4, "돌 고르기"));
t("단계 번호 참조", has(p4, "번호"));
// 5) 잘 된 레시피는 문제 없음 (이어서 끓이는 단계는 재료 이름이 없어도 됨)
r = { ingredients: [I("불린 쌀", "1/5종이컵"), I("검은깨", "1밥숟가락"), I("물", "1/2종이컵"), I("두부", "1/8모"), I("소금", "1꼬집")],
  steps: [S("불린 쌀과 물 1/4종이컵을 믹서에 넣고 1분 갈아요.", "갈기", "", 1, ["불린 쌀", "물"]),
    S("볶은 검은깨와 남은 물 1/4종이컵을 넣고 곱게 갈아요.", "갈기", "", null, ["검은깨", "물"]),
    S("냄비에 간 쌀과 으깬 두부를 넣고 센불에서 3분 끓여요.", "끓이기", "센불", 3, ["불린 쌀", "두부"]),
    S("약불로 줄여 5분 더 끓여요. 걸쭉해지면 다 된 거예요.", "끓이기", "약불", 5, ["불린 쌀", "두부"]),
    S("간 검은깨를 넣고 소금 1꼬집으로 간해요.", "간하기", "", null, ["검은깨", "소금"])] };
const p5 = checkRecipe(r, orig);
t("잘 된 레시피는 문제 없음", p5.length === 0 || (console.log("   ", p5), false));
// 6) 계량 바꾸기
t("물 90g → 1/2종이컵", household("물", "90g").startsWith("1/2종이컵"));
t("두부 150g → 1/2모", household("두부", "150g").startsWith("1/2모"));
t("소금 1g → 2꼬집 (1꼬집은 약 0.5g)", household("소금", "1g").startsWith("2꼬집"));
t("새우 45g → 5마리", household("생새우", "45g").startsWith("5마리"));
t("두부 20g → 주사위 크기 조각 (숟가락 아님)", household("두부", "20g").startsWith("주사위 크기(2cm) 2조각"));
t("우삼겹 50g → 얇게 썬 5장", household("우삼겹", "50g").startsWith("얇게 썬 5장"));
t("깻잎 7.5g → 5장", household("깻잎", "7.5g").startsWith("5장"));
t("느타리 20g → 4가닥", household("애느타리버섯", "20g").startsWith("4가닥"));
t("콩나물은 액체가 아님", !household("콩나물", "30g").includes("숟가락"));
t("다진 돼지고기 30g → 2밥숟가락", household("다진 돼지고기", "30g").startsWith("2밥숟가락"));
t("'종이컵 1/4컵' → '1/4종이컵'", normalizeUnits("물 종이컵 1/4컵") === "물 1/4종이컵");
t("'밥숟가락 크게 3숟가락' → '3밥숟가락'", normalizeUnits("밥숟가락 크게 3숟가락") === "3밥숟가락");
// 10차: 물 2밥숟가락에 데치기, 물이 적은 죽
const blanch = { title: "x", summary: "", ingredients: [{ name: "두부", amount: "1/4모 (40g)" }, { name: "물", amount: "2밥숟가락 (30mL)" }], steps: [{ text: "냄비에 물 2밥숟가락을 붓고 두부를 넣어 중불에서 2분 동안 데쳐요.", action: "데치기", heat: "중불", minutes: 2, uses: ["두부", "물"] }] };
t("물 2밥숟가락에 '데쳐요' → 지적", checkRecipe(blanch, null).some((x) => x.includes("데치거나 삶으라고")));
const juk = { title: "홍합죽", summary: "", ingredients: [{ name: "쌀", amount: "2/3종이컵 (100g)" }, { name: "물", amount: "2종이컵 (360mL)" }], steps: [{ text: "쌀과 물 2종이컵을 중불에서 15분 동안 끓여요.", action: "끓이기", heat: "중불", minutes: 15, uses: ["쌀", "물"] }] };
t("죽인데 쌀 100g에 물 360mL → 지적", checkRecipe(juk, null).some((x) => x.includes("죽인데")));
// 13차: 국물 요리 물, 마른 팥, 맛탕은 국 아님
const sujebi = { title: "수제비", summary: "", ingredients: [{ name: "밀가루", amount: "1종이컵" }, { name: "물", amount: "1종이컵 (180mL)" }], steps: [{ text: "밀가루와 물 1/2종이컵으로 반죽해요.", action: "섞기", uses: ["밀가루", "물"] }, { text: "물 1/2종이컵을 중불에서 5분 동안 끓여요.", action: "끓이기", heat: "중불", minutes: 5, uses: ["물"] }] };
t("수제비 물 180mL → 끓일 물 모자람 지적", checkRecipe(sujebi, null).some((x) => x.includes("국물 요리인데")));
t("고구마맛탕은 국물 요리로 안 봄", !checkRecipe({ ...sujebi, title: "고구마맛탕" }, null).some((x) => x.includes("국물 요리인데")));
const pat = { title: "팥죽", summary: "", ingredients: [{ name: "팥", amount: "50g" }, { name: "물", amount: "2종이컵 (360mL)" }], steps: [{ text: "팥과 물 2종이컵을 중불에서 30분 동안 끓여요.", action: "끓이기", heat: "중불", minutes: 30, uses: ["팥", "물"] }] };
t("마른 팥을 불리지 않고 30분 → 지적", checkRecipe(pat, null).some((x) => x.includes("불리지 않고")));
// 14차: 전분은 끓여야 걸쭉해짐
const raw = { title: "x", summary: "", ingredients: [{ name: "전분", amount: "1밥숟가락" }], steps: [{ text: "갈은 건더기에 전분을 넣고 섞어 걸쭉하게 만들어요.", action: "섞기", uses: ["전분"] }] };
t("전분을 섞기만 하고 걸쭉하게 → 지적", checkRecipe(raw, null).some((x) => x.includes("끓여야 걸쭉")));
const hot = { ...raw, steps: [{ text: "전분물을 넣고 약불에서 1분 동안 섞어 걸쭉하게 만들어요.", action: "섞기", heat: "약불", uses: ["전분"] }] };
t("약불에서 섞으면 괜찮음", !checkRecipe(hot, null).some((x) => x.includes("끓여야 걸쭉")));
// 25차: 면 삶는 물이 너무 적음, 물만 넣고 간 무스
const kal = { title: "칼국수 무스", summary: "", ingredients: [{ name: "칼국수 면", amount: "50g" }, { name: "물", amount: "1종이컵 (180mL)" }], steps: [{ text: "냄비에 물 1/2종이컵을 붓고 끓으면 칼국수 면을 넣고 중불에서 8분 동안 끓여 익혀요.", action: "끓이기", heat: "중불", minutes: 8, uses: ["칼국수 면", "물"] }, { text: "익힌 면을 건져내어 곱게 다져요.", action: "다지기", uses: ["칼국수 면"] }] };
t("면을 물 1/2종이컵에 삶아 건짐 → 지적", checkRecipe(kal, null).some((x) => x.includes("면을 물")));
t("물 3종이컵이면 괜찮음", !checkRecipe({ ...kal, steps: [{ ...kal.steps[0], text: kal.steps[0].text.replace("1/2종이컵", "3종이컵") }, kal.steps[1]] }, null).some((x) => x.includes("면을 물")));
const egg = { title: "계란말이 무스", summary: "", ingredients: [{ name: "달걀", amount: "2개" }, { name: "물", amount: "1/2종이컵 (90mL)" }], steps: [{ text: "달걀을 약불에서 익혀요.", action: "볶기", heat: "약불", minutes: 2, uses: ["달걀"] }, { text: "익힌 달걀과 물 1/2종이컵을 믹서에 넣고 곱게 갈아요.", action: "갈기", uses: ["달걀", "물"] }, { text: "그릇에 담아 5분 두어요.", action: "담기", uses: ["달걀"] }] };
t("물 넣고 갈기만 한 무스 → 지적", checkRecipe(egg, null).some((x) => x.includes("묽은 물")));
t("간 뒤 전분 넣고 끓이면 괜찮음", !checkRecipe({ ...egg, steps: [...egg.steps.slice(0, 2), { text: "전분을 넣고 약불에서 1분 동안 저어 가며 끓여요.", action: "끓이기", heat: "약불", minutes: 1, uses: ["달걀"] }] }, null).some((x) => x.includes("묽은 물")));
// 25차(3): 날것이 불에 안 들어감
const dg = { title: "동그랑땡", summary: "", ingredients: [{ name: "돼지고기", amount: "30g" }, { name: "달걀", amount: "1/2개" }, { name: "식용유", amount: "1밥숟가락" }, { name: "물", amount: "1종이컵" }], steps: [{ text: "그릇에 돼지고기와 달걀을 넣고 섞어요.", action: "섞기", uses: ["돼지고기", "달걀"] }, { text: "팬에 식용유를 두르고 중불에서 5분 달궈요.", action: "볶기", heat: "중불", minutes: 5, uses: ["식용유"] }, { text: "팬에 물 1종이컵을 붓고 2분 끓여요.", action: "끓이기", heat: "중불", minutes: 2, uses: ["물"] }] };
t("섞은 고기 반죽이 팬에 안 들어감 → 지적", checkRecipe(dg, null).some((x) => x.includes("불에 익히는 단계가 없어")));
const dg2 = { ...dg, steps: [dg.steps[0], { text: "팬에 식용유를 두르고 반죽을 올려 중불에서 5분 부쳐요.", action: "굽기", heat: "중불", minutes: 5, uses: ["식용유"] }] };
t("반죽을 팬에 올려 부치면 괜찮음", !checkRecipe(dg2, null).some((x) => x.includes("불에 익히는 단계가 없어")));
console.log(bad ? `${bad}개 실패` : "모두 통과");
if (bad) process.exit(1);
