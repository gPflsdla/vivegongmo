// 식약처 조리식품의 레시피 DB(COOKRCP01)를 한 번 받아서 data/recipes.json 으로 저장한다.
// 서비스에서는 이 파일만 읽어서, API 호출 제한(하루 1000회)과 접속 장애를 피한다.
// 실행: npm run fetch-recipes   (.env 에 FOODSAFETY_API_KEY 필요)
import { writeFile, mkdir } from "node:fs/promises";

const KEY = process.env.FOODSAFETY_API_KEY;
if (!KEY) {
  console.error(".env 에 FOODSAFETY_API_KEY 를 넣어 주세요.");
  process.exit(1);
}

const PAGE = 1000; // 한 번에 받을 개수 (최대 1000)
const base = `http://openapi.foodsafetykorea.go.kr/api/${KEY}/COOKRCP01/json`;

async function page(start, end) {
  const res = await fetch(`${base}/${start}/${end}`);
  const data = await res.json();
  const body = data.COOKRCP01;
  if (!body || body.RESULT?.CODE !== "INFO-000") {
    throw new Error(`API 오류: ${JSON.stringify(body?.RESULT ?? data)}`);
  }
  return { total: Number(body.total_count), rows: body.row ?? [] };
}

// 필요한 칸만 남긴다: 메뉴명, 종류, 조리방법, 재료, 조리 순서(MANUAL01~20)
function slim(r) {
  const steps = [];
  for (let i = 1; i <= 20; i++) {
    const s = r[`MANUAL${String(i).padStart(2, "0")}`]?.trim();
    if (s) steps.push(s.replace(/[a-z]$/, "").trim());
  }
  return {
    id: r.RCP_SEQ,
    name: r.RCP_NM,
    category: r.RCP_PAT2,
    method: r.RCP_WAY2,
    ingredients: r.RCP_PARTS_DTLS,
    steps,
  };
}

const first = await page(1, PAGE);
const all = [...first.rows];
for (let start = PAGE + 1; start <= first.total; start += PAGE) {
  const { rows } = await page(start, start + PAGE - 1);
  all.push(...rows);
}

await mkdir("data", { recursive: true });
await writeFile("data/recipes.json", JSON.stringify(all.map(slim), null, 2));
console.log(`레시피 ${all.length}개를 data/recipes.json 에 저장했어요.`);
