// 하루 필요량: 2025 한국인 영양소 섭취기준 요약표 (보건복지부·한국영양학회)
// 에너지 = 에너지필요추정량, 단백질 = 권장섭취량, 나트륨 = 만성질환위험감소섭취량
// 확인(12/1): 한국영양학회 「2025 한국인 영양소 섭취기준」 요약표 원문(kns.or.kr)과 대조.
//  나트륨 만성질환위험감소섭취량 65-74세 1,900mg, 75세 이상 1,800mg (남녀 같음, 2020년엔 2,100·1,700)
//  에너지필요추정량 남 2,000·1,900 / 여 1,600·1,500 kcal, 단백질 권장섭취량 남 60g / 여 50g (75세 이상도 65-74세와 같음)
export const DAILY = {
  "m:65-74": { kcal: 2000, protein_g: 60, sodium_mg: 1900 },
  "m:75+": { kcal: 1900, protein_g: 60, sodium_mg: 1800 },
  "f:65-74": { kcal: 1600, protein_g: 50, sodium_mg: 1900 },
  "f:75+": { kcal: 1500, protein_g: 50, sodium_mg: 1800 },
};

// 에너지 적정비율 (같은 기준): 탄수화물 50~65%, 단백질 10~20%, 지방 15~30%
export const RATIO = { carb: [50, 65], protein: [10, 20], fat: [15, 30] };

export function dailyFor(profile = {}) {
  const sex = profile.sex === "m" ? "m" : "f";
  const age = profile.age === "65-74" ? "65-74" : "75+";
  return DAILY[`${sex}:${age}`];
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
  if (!n.kcal) return { carb: null, fat: null };
  return {
    carb: n.carb_g == null ? null : Math.round(((n.carb_g * 4) / n.kcal) * 100),
    fat: n.fat_g == null ? null : Math.round(((n.fat_g * 9) / n.kcal) * 100),
  };
}
