// Cloudflare Workers 중계 서버
// - Gemini API 키를 화면 코드에 노출하지 않기 위해 이 서버에서만 Gemini를 부른다.
// - POST /api/convert  { food: "돼지고기 김치찜", stage: 1|2|3 }  →  레시피 JSON
import { STAGES } from "./rules.js";

// AI 한 번 부를 때 기다리는 최대 시간. 어르신이 오래 기다리지 않도록.
const TIMEOUT_MS = 25000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });

    const url = new URL(request.url);
    if (url.pathname !== "/api/convert" || request.method !== "POST") {
      return json({ error: "없는 주소예요." }, 404);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "요청 형식이 올바르지 않아요." }, 400);
    }

    const food = String(body.food || "").trim().slice(0, 50);
    const stage = STAGES[body.stage];
    if (!food || !stage) return json({ error: "음식 이름과 단계(1~3)를 보내 주세요." }, 400);

    try {
      const recipe = await convertWithGemini(env, food, Number(body.stage), stage);
      return json({ ...recipe, stage: Number(body.stage), stageLabel: stage.label });
    } catch (err) {
      return json({ error: `AI 변환 중 오류: ${err.message}` }, 502);
    }
  },
};

async function convertWithGemini(env, food, stageNo, stage) {
  // 첫 모델이 바쁘면(503·429) 잠깐 쉬고 다시, 그래도 안 되면 예비 모델로 바꾼다.
  const models = [env.GEMINI_MODEL || "gemini-3.8-flash", env.GEMINI_BACKUP_MODEL || "gemini-3.5-flash-lite"];
  const prompt = buildPrompt(food, stageNo, stage);

  let res;
  let lastError = "";
  outer: for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: "application/json",
                temperature: 0.4,
                // 레시피 변환은 깊은 추론이 필요 없어서, 생각 단계를 줄여 응답 시간을 줄인다.
                thinkingConfig: { thinkingLevel: "low" },
              },
            }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          },
        );
      } catch {
        // 너무 오래 걸리면 기다리지 않고 바로 다음 모델로 넘어간다.
        res = null;
        lastError = `${model} ${TIMEOUT_MS / 1000}초 안에 답이 없음`;
        continue outer;
      }
      if (res.ok) break outer;
      const detail = await res.json().catch(() => ({}));
      lastError = `${model} ${res.status} ${detail.error?.message || ""}`.trim();
      if (res.status !== 503 && res.status !== 429) break; // 바빠서가 아니면 다음 모델로
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  if (!res || !res.ok) throw new Error(`Gemini 응답 ${lastError}`);

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini가 빈 답을 보냈어요.");
  return JSON.parse(text);
}

function buildPrompt(food, stageNo, stage) {
  const rules = stage.rules.length ? stage.rules.map((r) => `- ${r}`).join("\n") : "- (규칙 정리 중)";
  const avoid = stage.avoid.length ? stage.avoid.join(", ") : "(정리 중)";
  return `너는 씹기가 불편한 어르신을 위한 요리 도우미야.
아래 음식을 1인분 레시피로, "${stageNo}단계: ${stage.label}"에 맞게 바꿔 줘.

음식: ${food}

[단계 기준]
${stage.shape}
${rules}
피할 재료/형태: ${avoid}

[지켜야 할 것]
- 이 단계 기준에서 벗어나는 조리법은 쓰지 마.
- 어르신이 읽기 쉬운 짧은 문장으로 써. 전문 용어는 쓰지 마.
- 조리 단계는 7개 이하로.
- 삼킴(연하) 문제나 질병에 대한 의학적 조언은 하지 마.

[답 형식] 아래 JSON만 답해.
{
  "title": "바꾼 메뉴 이름",
  "summary": "원래 음식에서 무엇을 어떻게 바꿨는지 한두 문장",
  "ingredients": [{ "name": "재료", "amount": "양", "prep": "손질법" }],
  "steps": ["조리 순서 문장"],
  "cautions": ["주의할 점"]
}`;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}
