// Cloudflare Workers 중계 서버
// - Gemini API 키를 화면 코드에 노출하지 않기 위해 이 서버에서만 Gemini를 부른다.
// - POST /api/recommend { mode: "ingredients"|"food", text, profile, today } → 식약처 레시피 3개
// - POST /api/convert   { recipeId 또는 food, stage: 1|2|3, profile, today } → 바뀐 레시피 JSON
import { STAGES } from "./rules.js";
import { checkStage } from "./safety.js";
import { recommend, findRecipe } from "./recommend.js";

// 프롬프트·규칙을 바꾸면 이 값을 올려서 예전 저장 결과를 쓰지 않게 한다.
const CACHE_VERSION = "v4-2026-12-01"; // v4: 피할 재료 이중 검사 추가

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
    if (request.method !== "POST" || !["/api/convert", "/api/recommend"].includes(url.pathname)) {
      return json({ error: "없는 주소예요." }, 404);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "요청 형식이 올바르지 않아요." }, 400);
    }
    const profile = cleanProfile(body.profile);
    const today = cleanToday(body.today);

    // 재료·음식 이름으로 식약처 레시피 3개 추천 (AI 없이 데이터로)
    if (url.pathname === "/api/recommend") {
      const mode = body.mode === "food" ? "food" : "ingredients";
      const text = String(body.text || "").trim().slice(0, 100);
      if (!text) return json({ error: "재료나 음식 이름을 말씀해 주세요." }, 400);
      return json(recommend({ mode, text, profile, today }));
    }

    const recipe = body.recipeId ? findRecipe(body.recipeId) : null;
    const food = recipe ? recipe.name : String(body.food || "").trim().slice(0, 50);
    const stage = STAGES[body.stage];
    if (!food || !stage) return json({ error: "음식 이름과 단계(1~3)를 보내 주세요." }, 400);

    try {
      // 같은 음식·단계·몸 상태는 저장해 둔 결과를 바로 돌려준다. (#9 무료 한도·속도)
      const who = [...profile.conditions, ...today].sort().join(",") || "-";
      const what = recipe ? `r${recipe.id}` : food.replace(/\s+/g, "");
      const cacheKey = `${CACHE_VERSION}:${Number(body.stage)}:${what}:${who}`;
      const cached = env.CACHE ? await env.CACHE.get(cacheKey, "json") : null;
      if (cached) return json({ ...cached, cached: true });

      const stageNo = Number(body.stage);
      const extra = { recipe, health: healthLines(profile, today) };
      // 형식이 어긋난 답이 오면 한 번만 다시 받는다. (#2)
      let result;
      try {
        result = await convertWithGemini(env, food, stageNo, stage, extra);
      } catch (err) {
        if (!(err instanceof FormatError)) throw err;
        result = await convertWithGemini(env, food, stageNo, stage, extra);
      }
      // 단계별 피할 재료·형태 이중 검사: 걸리면 고칠 점을 알려 주고 한 번 더 받는다.
      // 그래도 남으면 레시피는 보여 주되, 맨 앞 주의 문구로 알려 준다.
      let problems = checkStage(result.recipe, stageNo);
      let safetyRetried = false;
      if (problems.length) {
        safetyRetried = true;
        try {
          const again = await convertWithGemini(env, food, stageNo, stage, { ...extra, fixes: problems.map((p) => p.why) });
          const left = checkStage(again.recipe, stageNo);
          if (left.length <= problems.length) { result = again; problems = left; }
        } catch { /* 다시 받기에 실패하면 첫 결과 + 주의 문구로 */ }
      }
      if (problems.length) {
        result.recipe.cautions = [...problems.map((p) => p.fix), ...result.recipe.cautions];
      }
      const out = {
        ...result.recipe,
        safety: { retried: safetyRetried, remaining: problems.length },
        stage: Number(body.stage),
        stageLabel: stage.label,
        model: result.model,
        source: recipe ? { id: recipe.id, name: recipe.name, nutrition: recipe.nutrition, tip: recipe.tip } : null,
      };
      if (env.CACHE) await env.CACHE.put(cacheKey, JSON.stringify(out), { expirationTtl: 60 * 60 * 24 * 30 });
      return json({ ...out, cached: false });
    } catch (err) {
      return json({ error: `AI 변환 중 오류: ${err.message}` }, 502);
    }
  },
};

const CONDITIONS = ["hypertension", "diabetes", "dyslipidemia"];
const TODAY = ["indigestion", "sleep"];
function cleanProfile(p = {}) {
  return {
    sex: p.sex === "m" ? "m" : "f",
    age: p.age === "65-74" ? "65-74" : "75+",
    conditions: (Array.isArray(p.conditions) ? p.conditions : []).filter((c) => CONDITIONS.includes(c)),
  };
}
function cleanToday(t) {
  return (Array.isArray(t) ? t : []).filter((x) => TODAY.includes(x));
}

// 몸 상태에 맞춘 조리 지시 (일반 식생활 안내 수준, 치료식 아님)
function healthLines(profile, today) {
  const lines = [];
  const c = new Set(profile.conditions);
  if (c.has("hypertension")) lines.push("혈압이 높으신 분: 간장·소금·된장·젓갈은 원래보다 줄이고, 국물은 적게 드시도록 해.");
  if (c.has("diabetes")) lines.push("당뇨가 있으신 분: 설탕·물엿·꿀은 줄이고, 밥·면·떡은 적게 곁들이도록 해.");
  if (c.has("dyslipidemia")) lines.push("콜레스테롤이 높으신 분: 기름을 줄이고 튀기기 대신 찌기·삶기·끓이기를 써.");
  if (today.includes("indigestion")) lines.push("오늘 소화가 잘 안 되는 분: 튀기기·볶기 대신 찌기·데치기·끓이기를 쓰고, 맵고 자극적인 양념은 줄이고, 양은 조금 적게.");
  if (today.includes("sleep")) lines.push("오늘 잠을 잘 못 잔 분: 커피·녹차처럼 카페인이 든 재료는 쓰지 마.");
  return lines;
}

async function convertWithGemini(env, food, stageNo, stage, extra = {}) {
  // 첫 모델이 바쁘면(503·429) 잠깐 쉬고 다시, 그래도 안 되면 예비 모델로 바꾼다.
  const models = [env.GEMINI_MODEL || "gemini-3.5-flash-lite", env.GEMINI_BACKUP_MODEL || "gemini-3.8-flash"];
  const prompt = buildPrompt(food, stageNo, stage, extra);

  let res;
  let usedModel = "";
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
        lastError = [lastError, `${model} ${TIMEOUT_MS / 1000}초 안에 답이 없음`].filter(Boolean).join(" / ");
        continue outer;
      }
      if (res.ok) {
        usedModel = model;
        break outer;
      }
      const detail = await res.json().catch(() => ({}));
      lastError = [lastError, `${model} ${res.status} ${(detail.error?.message || "").slice(0, 80)}`.trim()].filter(Boolean).join(" / ");
      if (res.status !== 503 && res.status !== 429) break; // 바빠서가 아니면 다음 모델로
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  if (!res || !res.ok) throw new Error(`Gemini 응답 ${lastError}`);

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new FormatError("Gemini가 빈 답을 보냈어요.");
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FormatError("Gemini 답이 JSON 형식이 아니에요.");
  }
  return { recipe: cleanRecipe(raw), model: usedModel };
}

class FormatError extends Error {}

// AI 답을 화면에 그대로 쓰기 전에 형식을 검사하고 다듬는다. (#2)
function cleanRecipe(r) {
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const EMPTY = /^\(?\s*(없음|없다|해당 ?없음|-|n\/a)\s*\)?$/i;
  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : [])
    .map((i) => ({ name: str(i?.name), amount: str(i?.amount), prep: str(i?.prep) }))
    .map((i) => ({ ...i, prep: EMPTY.test(i.prep) ? "" : i.prep }))
    .filter((i) => i.name);
  const steps = (Array.isArray(r.steps) ? r.steps : []).map(str).filter(Boolean);
  const cautions = (Array.isArray(r.cautions) ? r.cautions : []).map(str).filter(Boolean);

  // 재료 이름 칸에 손질법 문장이 들어온 경우(예: "얇게 썰기")
  const looksLikePrep = (n) =>
    /(썰기|다지기|갈기|삶기|볶기|데치기|넣기|준비하기|썬다|다진다|간다|삶는다)$/.test(n) || /(크기로|길이로|두께로)/.test(n);
  if (!str(r.title) || ingredients.length === 0 || steps.length === 0 || steps.length > 8) {
    throw new FormatError("레시피 형식이 맞지 않아요.");
  }
  // "넣어셔", "익혀셔요"처럼 잘못된 말끝 (#6)
  if ([...steps, ...cautions, str(r.summary)].some((t) => (/[^드]셔요?(?=[\s.!,]|$)/.test(t) || /[어아여]용[.!]?$/.test(t)) || /오타|맞춤법/.test(t))) {
    throw new FormatError("문장 끝 말투가 어색해요.");
  }
  if (ingredients.some((i) => looksLikePrep(i.name))) {
    throw new FormatError("재료 이름 칸에 손질법이 들어갔어요.");
  }
  return { title: str(r.title), summary: str(r.summary), ingredients, steps, cautions };
}

function buildPrompt(food, stageNo, stage, extra = {}) {
  const rules = stage.rules.length ? stage.rules.map((r) => `- ${r}`).join("\n") : "- (규칙 정리 중)";
  const avoid = stage.avoid.length ? stage.avoid.join(", ") : "(정리 중)";
  return `너는 씹기가 불편한 어르신을 위한 요리 도우미야.
아래 음식을 1인분 레시피로, "${stageNo}단계: ${stage.label}"에 맞게 바꿔 줘.

음식: ${food}
${extra.recipe ? `
[원래 레시피 — 식품의약품안전처 레시피 DB. 이 재료와 순서를 바탕으로 바꿔 줘]
재료: ${extra.recipe.ingredientsText.replace(/\n/g, " / ")}
만드는 법: ${extra.recipe.steps.map((t, i) => `${i + 1}) ${t.replace(/^\d+\.\s*/, "").replace(/\s*\n\s*/g, " ")}`).join(" ")}
` : ""}${extra.fixes && extra.fixes.length ? `
[지난번 답에서 꼭 고칠 점 — 이번에는 반드시 지켜]
${extra.fixes.map((f) => `- ${f}`).join("\n")}
` : ""}${extra.health && extra.health.length ? `
[몸 상태에 맞춘 조리]
${extra.health.map((h) => `- ${h}`).join("\n")}
` : ""}
[단계 기준]
${stage.shape}
${rules}
피할 재료/형태: ${avoid}

[지켜야 할 것]
- 이 단계 기준에서 벗어나는 조리법은 쓰지 마.
- 어르신이 읽기 쉬운 짧은 문장으로 써. 전문 용어는 쓰지 마.
- 모든 문장은 "~해요" 말투로 통일하고, 맞춤법과 띄어쓰기를 정확히 지켜. 예: "넣어요", "볶아요", "썰어요", "익혀요". "넣어셔", "익혀셔요"처럼 쓰지 마.
- 조리 단계는 7개 이하로.
- 설명(summary)과 주의할 점에는 지금 단계에 맞는 표현만 써. 다른 단계의 말(약한 이, 잇몸, 혀)을 섞지 마.
- 김치·깍두기·장아찌·젓갈처럼 보통 사 두거나 담가 둔 반찬은 새로 담그지 말고, 이미 있는 것을 손질하는 방법으로 바꿔.
- 전분·찹쌀풀은 걸쭉하게만 할 뿐 모양을 굳히지 못해. 무스처럼 모양을 굳힐 때는 반드시 응고제를 쓰고, 응고제가 없으면 "굳힌다"고 쓰지 마.
- 재료 이름 "무"(채소)와 요리 형태 "무스"를 헷갈리지 마.
- 삼킴(연하) 문제나 질병에 대한 의학적 조언은 하지 마.

[재료 칸 쓰는 법]
- name에는 재료 이름만 써 (예: "돼지고기"). 써는 법이나 조리법은 쓰지 마.
- 손질할 게 없으면 prep은 빈 문자열 ""로 둬. "없음"이라고 쓰지 마.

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
