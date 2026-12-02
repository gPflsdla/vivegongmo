// 하루 필요량: 2025 한국인 영양소 섭취기준 요약표 (보건복지부·한국영양학회)
// 에너지 = 에너지필요추정량, 단백질 = 권장섭취량, 나트륨 = 만성질환위험감소섭취량
// 확인(12/1): 한국영양학회 「2025 한국인 영양소 섭취기준」 요약표 원문(kns.or.kr)과 대조.
//  나트륨 만성질환위험감소섭취량 65-74세 1,900mg, 75세 이상 1,800mg (남녀 같음, 2020년엔 2,100·1,700)
//  에너지필요추정량 남 2,000·1,900 / 여 1,600·1,500 kcal, 단백질 권장섭취량 남 60g / 여 50g (75세 이상도 65-74세와 같음)
//  50~64세: 나트륨 2,300mg은 2025 대비표 기준. 에너지(남 2,200·여 1,700)와 단백질(60·50)은 2020 기준값으로 넣었고 2025 원문 대조가 남아 있음.
//  75~84세·85세 이상은 기준표가 '75세 이상' 하나라 같은 값을 쓴다.
export const DAILY = {
  "m:50-64": { kcal: 2200, protein_g: 60, sodium_mg: 2300 },
  "f:50-64": { kcal: 1700, protein_g: 50, sodium_mg: 2300 },
  "m:65-74": { kcal: 2000, protein_g: 60, sodium_mg: 1900 },
  "m:75+": { kcal: 1900, protein_g: 60, sodium_mg: 1800 },
  "f:65-74": { kcal: 1600, protein_g: 50, sodium_mg: 1900 },
  "f:75+": { kcal: 1500, protein_g: 50, sodium_mg: 1800 },
};

// 에너지 적정비율 (같은 기준): 탄수화물 50~65%, 단백질 10~20%, 지방 15~30%
export const RATIO = { carb: [50, 65], protein: [10, 20], fat: [15, 30] };

export function dailyFor(profile = {}) {
  const sex = profile.sex === "m" ? "m" : "f";
  return DAILY[`${sex}:${ageGroup(profile.age)}`];
}

// 한 끼 = 하루의 1/3로 보고, 이 메뉴가 한 끼 목표의 몇 %인지 계산한다.
export function mealPercent(n, profile) {
  const d = dailyFor(profile);
  const pct = (v, daily) => (v == null ? null : Math.round((v / (daily / 3)) * 100));
  return {
    kcal: pct(n.kcal, d.kcal),
    protein: pct(n.protein_g, d.protein_g),
    sodium: pct(n.sodium_mg, d.sodium_mg),
  };
}

// 열량 중 탄수화물·지방이 차지하는 비율(%)
export function energyShare(n) {
  // 식약처 데이터 중 82개는 열량과 탄단지 숫자의 단위가 달라(열량 277kcal인데 탄단지로 계산하면 55kcal)
  // 열량으로 나누면 비율이 엉터리가 된다. 그래서 탄단지끼리의 비율로 계산한다.
  const c = (n.carb_g || 0) * 4, p = (n.protein_g || 0) * 4, f = (n.fat_g || 0) * 9;
  const sum = c + p + f;
  if (!sum) return { carb: null, fat: null };
  return {
    carb: n.carb_g == null ? null : Math.round((c / sum) * 100),
    fat: n.fat_g == null ? null : Math.round((f / sum) * 100),
  };
}

// 화면에서 고르는 나이대 → 기준표 나이대
export const AGE_KEYS = ["50-64", "65-74", "75-84", "85+"];
export function ageGroup(age) {
  if (age === "50-64" || age === "65-74") return age;
  return "75+"; // "75-84", "85+", 예전에 저장한 "75+"
}
