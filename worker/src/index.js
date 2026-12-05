// Cloudflare Workers 중계 서버
// - Gemini API 키를 화면 코드에 노출하지 않기 위해 이 서버에서만 Gemini를 부른다.
// - POST /api/recommend { mode: "ingredients"|"food", text, profile, today } → 식약처 레시피 3개
// - POST /api/convert   { recipeId 또는 food, stage: 1|2|3, profile, today } → 바뀐 레시피 JSON
import { STAGES } from "./rules.js";
// 저장된 결과라도 다시 바꿀 만큼 큰 문제
const REDO = /묽은 물|면을 물 .*삶아 건지|불에 익히는 단계가 없어|불리지 않고 \d+분만 끓여/;
import { AGE_KEYS } from "./nutrition.js";
import { checkStage } from "./safety.js";
import { checkRecipe, ACTIONS, HEAT_ACTIONS, HEATS } from "./quality.js";
import { household, normalizeUnits, stepUnits, noTeaspoon } from "./measure.js";
import { healthPlan, planLines, applyPlan, capForHealth, sodiumCut, rinseSalty, servingsOf, enforceServing, swapInSteps, shortAmount } from "./health.js";
import { repairRecipe } from "./repair.js";
import { recommend, findRecipe, cleanFood, foodKind } from "./recommend.js";

// 프롬프트·규칙을 바꾸면 이 값을 올려서 예전 저장 결과를 쓰지 않게 한다.
const CACHE_VERSION = "v27-2026-12-02"; // v27: 찻숟가락 대신 밥숟가락으로만 계량
// AI가 안 될 때 꺼내 쓸 예전 저장 결과 (최근 것부터)
const OLD_VERSIONS = ["v26-2026-12-02", "v25-2026-12-02", "v24-2026-12-02", "v23-2026-12-02", "v22-2026-12-02", "v21-2026-12-01", "v20-2026-12-01", "v19-2026-12-01", "v18-2026-12-01", "v14-2026-12-01", "v8-2026-12-01"]; // v5: 단계별 구조(동작·불·시간·재료), 품질 검사, AI 검수, 집 계량

// AI 한 번 부를 때 기다리는 최대 시간. 어르신이 오래 기다리지 않도록.
const TIMEOUT_MS = 25000;

// 화면과 API가 같은 주소에서 나가므로 다른 사이트에서 부르는 것은 막는다 (무료 AI 사용량을 남이 쓰지 않게)
const CORS = {
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
// 한 사람이 짧은 시간에 새 변환을 너무 많이 부르면 잠깐 쉬게 한다 (저장된 결과는 제한 없음)
const recent = new Map();
function tooMany(ip) {
  const now = Date.now();
  const list = (recent.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now);
  recent.set(ip, list);
  if (recent.size > 5000) recent.clear();
  return list.length > 8; // 1분에 새 변환 8번까지
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });

    const url = new URL(request.url);
    // 시연 영상: 아이폰 사파리는 영상을 '부분 요청(Range)'으로만 재생해서, 206 응답으로 잘라 준다
    if (url.pathname === "/video/demo.mp4" && ["GET", "HEAD"].includes(request.method) && env.ASSETS) {
      const res = await env.ASSETS.fetch(new Request(new URL("/demo.mp4", url.origin)));
      if (!res.ok) return res;
      const buf = new Uint8Array(await res.arrayBuffer());
      const size = buf.length;
      const base = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" };
      const m = /bytes=(\d*)-(\d*)/.exec(request.headers.get("Range") || "");
      if (!m) return new Response(request.method === "HEAD" ? null : buf, { headers: { ...base, "Content-Length": String(size) } });
      let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
      const part = buf.subarray(start, end + 1);
      return new Response(request.method === "HEAD" ? null : part, { status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(part.length) } });
    }
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return json({ error: "이 주소에서만 쓸 수 있어요." }, 403);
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
    // 음식 이름이 아닌 말("ㅁㄴㅇㄹ", "배고파")은 AI에 보내지 않는다 (엉뚱한 레시피가 만들어지고 사용량만 씀)
    if (!recipe && foodKind(body.food) !== "food") return json({ error: "음식 이름을 말씀해 주세요. 예: 김치찌개, 계란찜" }, 400);
    // 같은 말을 여러 번 해도 한 번만 ("김치찌개 김치찌개 …")
    const food = recipe ? recipe.name : [...new Set(cleanFood(body.food).split(/\s+/))].join(" ").slice(0, 40);
    const stage = STAGES[body.stage];
    if (!food || !stage) return json({ error: "음식 이름과 단계(1~3)를 보내 주세요." }, 400);

    let cacheKeyTail = "";
    let cached = null, redo = false;
    try {
      // 같은 음식·단계·몸 상태는 저장해 둔 결과를 바로 돌려준다. (#9 무료 한도·속도)
      const who = [...profile.conditions, ...today].sort().join(",") || "-";
      const what = recipe ? `r${recipe.id}` : food.replace(/\s+/g, "");
      cacheKeyTail = `${Number(body.stage)}:${what}:${who}`;
      const cacheKey = `${CACHE_VERSION}:${cacheKeyTail}`;
      cached = env.CACHE ? await env.CACHE.get(cacheKey, "json").catch(() => null) : null;
      // 저장된 결과가 나중에 찾은 큰 문제(물만 넣고 간 무스, 물 1/2컵에 면 삶기)를 안고 있으면 새로 바꾼다 (그런 결과만, 한 번)
      try { redo = !!cached && !cached.redone && (checkRecipe(cached, recipe).some((x) => REDO.test(x)) || grainIssues(cached, profile, food).length > 0); } catch { redo = false; }
      if (cached && !redo) return json({ ...refresh(cached, recipe, profile, today), cached: true });

      if (tooMany(request.headers.get("CF-Connecting-IP") || "?")) {
        if (cached) return json({ ...refresh(cached, recipe, profile, today), cached: true });
        return json({ error: "지금 쓰는 분이 많아요. 1분 뒤에 다시 눌러 주세요." }, 429);
      }
      const stageNo = Number(body.stage);
      // 몸 상태: 조리법 지시(말) + 줄일 양념 양(코드로 계산한 숫자)
      const plan = healthPlan(recipe, profile, today);
      const extra = { recipe, health: [...healthLines(profile, today), ...planLines(plan)] };

      // 1) 바꾸기. 형식이 어긋난 답이 오면 한 번만 다시 받는다. (#2)
      let result;
      try {
        result = await convertWithGemini(env, buildPrompt(food, stageNo, stage, extra));
      } catch (err) {
        if (!(err instanceof FormatError)) throw err;
        // 다시 받을 때는 무엇이 문제였는지 알려 준다 (같은 실수 반복 막기)
        result = await convertWithGemini(env, `${buildPrompt(food, stageNo, stage, extra)}\n\n[지난 답의 문제] ${err.message} 이 점을 꼭 고쳐서 답해.`);
      }

      // 2) 코드 검사: 따라 할 수 있는지(quality) + 씹기 단계 안전(safety)
      const inspect = (r) => ({
        quality: [...checkRecipe(r, recipe), ...methodIssues(r, today, stageNo), ...textureIssues(r, stageNo), ...grainIssues(r, profile, food)],
        safety: checkStage({ ...r, steps: r.steps.map((x) => x.text) }, stageNo),
      });
      let found = inspect(result.recipe);
      const before = found.quality.length + found.safety.length;

      // 3) AI 검수: 원래 레시피와 바꾼 레시피, 코드가 찾은 문제를 같이 주고 고친 레시피를 다시 받는다.
      //    문제가 없어 보여도 한 번은 본다 (재료가 바뀌거나 순서가 이상한 건 코드로 다 못 잡아서).
      let reviewed = false;
      try {
        const fixed = await convertWithGemini(env, buildReviewPrompt(food, stageNo, stage, extra, result.recipe, found), "medium");
        const after = inspect(fixed.recipe);
        if (after.quality.length + after.safety.length <= before) {
          result = { ...fixed, changes: fixed.changes };
          found = after;
          reviewed = true;
        }
      } catch { /* 검수에 실패하면 첫 결과를 쓴다 */ }

      // 4) 그래도 남은 안전 문제는 주의 문구로 알린다. 딱딱한 알갱이·안 갈린 재료도 어르신이 알 수 있게.
      // (딱딱한 알갱이만 화면에 알린다. 안 갈린 재료 검사는 어림이라 검수용으로만 쓴다)
      const left = textureIssues(result.recipe, stageNo);
      for (const i of result.recipe.ingredients) {
        if (stageNo >= 2 && left.some((p) => p.includes(`'${i.name}'은(는) 딱딱한`))) {
          const c = i.name.charCodeAt(i.name.length - 1) - 0xac00;
          const eun = c >= 0 && c < 11172 && c % 28 ? "은" : "는";
          result.recipe.cautions.unshift(`${i.name}${eun} 곱게 갈아서 넣거나 빼고 드세요. 알갱이가 목에 걸릴 수 있어요.`);
        }
      }
      if (found.safety.length) {
        result.recipe.cautions = [...found.safety.map((p) => p.fix), ...result.recipe.cautions];
      }
      // 5) 남은 g·mL는 집 계량(밥숟가락·종이컵·개)으로
      //    재료 칸 양을 다시 계산해 바뀌면 과정 글 속 같은 양도 같이 바꾼다 (재료 칸과 과정 글이 서로 다르지 않게)
      for (const i of result.recipe.ingredients) {
        const before = shortAmount(i.amount);
        i.amount = household(i.name, i.amount);
        swapInSteps(result.recipe, i.name, before, shortAmount(i.amount));
      }
      // 6) 여러 인분 레시피면 1인분으로, 모호한 양·빠진 재료 표시·제목 정리는 코드가 고친다.
      if (recipe) enforceServing(result.recipe, recipe);
      repairRecipe(result.recipe, recipe);
      // 7) 줄이기로 한 양념이 정말 줄었는지 확인하고, 아니면 코드가 맞춘다.
      // 원래 레시피가 없는 음식은 1인분 상한으로 (말로 입력한 '제육볶음'에 고혈압이어도 간장 1밥숟가락 그대로이던 문제)
      const health = [...(recipe ? applyPlan(result.recipe, plan) : capForHealth(result.recipe, profile, today)), ...rinseSalty(result.recipe, profile, !recipe)];
      result.recipe.sodiumCut = recipe ? sodiumCut(plan, health) : 0; // 준비 화면 나트륨을 줄인 만큼 낮춰 보여 주려고
      // 8) 찻숟가락은 밥숟가락으로 (숟가락은 밥숟가락 하나로만)
      spoonOnly(result.recipe, health);
      const out = {
        ...result.recipe,
        health,
        check: { reviewed, changes: result.changes || [], qualityLeft: found.quality, safetyLeft: found.safety.length },
        stage: Number(body.stage),
        stageLabel: stage.label,
        model: result.model,
        source: recipe ? { id: recipe.id, name: recipe.name, nutrition: recipe.nutrition, tip: recipe.tip } : null,
      };
      if (env.CACHE) {
        // 저장이 실패해도(무료 저장 횟수 초과 등) 이미 만든 결과는 그대로 돌려준다
        try {
          // 다시 바꾼 결과는 표시해 둬서, 또 문제가 남아도 계속 다시 바꾸지 않게 (무료 한도)
          await env.CACHE.put(cacheKey, JSON.stringify(redo ? { ...out, redone: true } : out), { expirationTtl: 60 * 60 * 24 * 30 });
          // 버전과 상관없는 '마지막 성공' 사본: AI가 바쁘거나 무료 한도를 다 썼을 때 대신 보여 준다
          await env.CACHE.put(`last:${cacheKeyTail}`, JSON.stringify(out), { expirationTtl: 60 * 60 * 24 * 60 });
        } catch { /* 저장 못 해도 계속 */ }
      }
      return json({ ...out, cached: false });
    } catch (err) {
      // 다시 바꾸려다 실패하면 저장돼 있던 결과를 그대로 준다
      if (cached && redo) { try { return json({ ...refresh(cached, recipe, profile, today), cached: true }); } catch { /* 아래로 */ } }
      // AI가 바쁘거나(503) 한도를 넘었으면(429), 예전에 같은 음식·단계·몸 상태로 바꿔 둔 결과라도 돌려준다
      if (env.CACHE && cacheKeyTail) {
        for (const key of [`last:${cacheKeyTail}`, ...OLD_VERSIONS.map((v) => `${v}:${cacheKeyTail}`)]) {
          const old = await env.CACHE.get(key, "json").catch(() => null);
          if (old) {
            // 예전 결과는 예전 코드로 만든 것이라, 지금 코드로 할 수 있는 다듬기(1인분 상한·단계별 재료·말 실수)를 한 번 더
            return json({ ...refresh(old, recipe, profile, today), cached: true, stale: true });
          }
        }
        // 같은 몸 상태로 바꿔 둔 게 없으면, 몸 상태 없이 바꿔 둔 결과에 '양념 줄이기'(코드 계산)만 적용해 보여 준다.
        // 단, 소화가 안 되는 날인데 볶기·튀기기처럼 조리법 자체가 맞지 않으면 쓰지 않는다 (양만 줄여서는 안 되므로).
        const [st, what, who] = cacheKeyTail.split(":");
        if (who !== "-") {
          for (const key of [`last:${st}:${what}:-`, ...OLD_VERSIONS.map((v) => `${v}:${st}:${what}:-`)]) {
            const base = await env.CACHE.get(key, "json").catch(() => null);
            if (!base || !Array.isArray(base.steps) || !base.steps.every((x) => typeof x === "object")) continue;
            try {
              if (methodIssues(base, today, Number(st)).length) break;
              repairRecipe(base, recipe);
              const health = recipe ? applyPlan(base, healthPlan(recipe, profile, today)) : capForHealth(base, profile, today);
              spoonOnly(base, health);
              // 실제로 줄인 게 없으면 줄였다고 말하지 않는다
              base.cautions = [health.length
                ? "지금은 AI가 바빠서, 몸 상태에 맞춰 양념 양만 줄였어요."
                : "지금은 AI가 바빠서, 몸 상태를 반영하지 못한 기본 레시피예요.", ...(base.cautions || [])];
              return json({ ...base, health, cached: true, stale: true, partial: true });
            } catch { break; }
          }
        }
      }
      return json({ error: `AI 변환 중 오류: ${err.message}` }, 502);
    }
  },
};

// 저장해 둔 결과를 꺼낼 때: AI는 다시 부르지 않고, 그 뒤에 고친 코드(양 표기·1인분 상한·몸 상태 표)만 한 번 더 적용한다
function refresh(out, recipe, profile, today) {
  if (!Array.isArray(out.steps) || !out.steps.every((x) => typeof x === "object")) return out;
  try {
    if (STAGES[out.stage]) out.stageLabel = STAGES[out.stage].label; // 예전 말투('으깰 수 있어요')로 저장된 결과
    for (const i of out.ingredients || []) {
      const before = shortAmount(i.amount);
      i.amount = household(i.name, i.amount); // 괄호 속 무게로 다시 계산
      swapInSteps(out, i.name, before, shortAmount(i.amount));
      // 예전에 저장된 '손바닥 크기 1장의 연어를'(재료 칸은 '2토막')처럼 이름 앞 양이 재료 칸과 다르면 맞춘다
      const now = shortAmount(i.amount);
      const esc = i.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`((?:손바닥 크기|주사위 크기(?:\\(\\d+cm\\))?|동전 모양으로 썬)?\\s*\\d[\\d/과와 ]*(?:장|토막|개|조각|줌|마리|쪽|종이컵|밥숟가락))의 ${esc}(?=[을를이가은는과와도\\s])`, "g");
      out.steps = out.steps.map((st) => ({ ...st, text: st.text.replace(re, (m, amt) => (amt.trim() === now ? m : `${now}의 ${i.name}`)) }));
    }
    repairRecipe(out, recipe);
    // 저장된 뒤에 새로 생긴 안전 검사(김·질긴 해산물·수제비 반죽)도 주의 문구로
    for (const f of checkStage({ ...out, steps: out.steps.map((x) => x.text) }, Number(out.stage))) {
      if (!(out.cautions || []).includes(f.fix)) out.cautions = [f.fix, ...(out.cautions || [])];
    }
    // 저장된 뒤에 새로 생긴 알갱이 검사(통깨 등)도 주의 문구로
    for (const p of textureIssues(out, Number(out.stage))) {
      const n = (p.match(/^'([^']+)'은\(는\) 딱딱한/) || [])[1];
      if (!n || (out.cautions || []).some((c) => c.startsWith(n))) continue;
      const c = n.charCodeAt(n.length - 1) - 0xac00;
      out.cautions = [`${n}${c >= 0 && c < 11172 && c % 28 ? "은" : "는"} 곱게 갈아서 넣거나 빼고 드세요. 알갱이가 목에 걸릴 수 있어요.`, ...(out.cautions || [])];
    }
    let health;
    if (recipe) { const plan = healthPlan(recipe, profile, today); health = applyPlan(out, plan); out.sodiumCut = sodiumCut(plan, health); }
    else {
      // 예전에 저장된 결과는 상한이 없던 때 것일 수 있어 한 번 더 맞추고, 전에 적힌 줄과 합친다 (같은 재료는 새 줄로)
      const fresh = capForHealth(out, profile, today);
      health = [...(out.health || []).filter((h) => !fresh.some((f) => f.name === h.name)), ...fresh];
    }
    const rinse = rinseSalty(out, profile, !recipe);
    health = [...health.filter((h) => !rinse.some((x) => x.name === h.name)), ...rinse];
    spoonOnly(out, health);
    out.health = health;
  } catch { /* 못 다듬으면 그대로 */ }
  return out;
}

// 재료 칸·과정 글·몸 상태 표·주의 문구에 남은 "찻숟가락"을 밥숟가락으로
function spoonOnly(r, health = []) {
  for (const i of r.ingredients || []) i.amount = noTeaspoon(i.amount);
  r.steps = (r.steps || []).map((s) => (typeof s === "string" ? noTeaspoon(s) : { ...s, text: noTeaspoon(s.text) }));
  r.cautions = (r.cautions || []).map(noTeaspoon);
  r.summary = noTeaspoon(r.summary);
  for (const h of health || []) { h.from = noTeaspoon(h.from); h.to = noTeaspoon(h.to); }
}

const CONDITIONS = ["hypertension", "diabetes", "dyslipidemia"];
const TODAY = ["indigestion", "sleep"];
function cleanProfile(p = {}) {
  return {
    sex: p.sex === "m" ? "m" : "f",
    age: AGE_KEYS.includes(p.age) ? p.age : p.age === "65-74" ? "65-74" : "75-84",
    conditions: (Array.isArray(p.conditions) ? p.conditions : []).filter((c) => CONDITIONS.includes(c)),
    stage: [1, 2, 3].includes(Number(p.stage)) ? Number(p.stage) : 1,
  };
}
function cleanToday(t) {
  return (Array.isArray(t) ? t : []).filter((x) => TODAY.includes(x));
}

// 소화가 안 되는 날에 볶기·굽기·튀기기가 남아 있으면 검수에서 고치게 한다.
// 당뇨인데 잡곡·현미를 흰쌀로 바꿈 (잡곡밥: '당뇨를 위해 잡곡 대신 쌀을 늘리고' — 거꾸로)
const GRAIN = /잡곡|현미|보리|귀리|오트|흑미|수수|기장|퀴노아/;
function grainIssues(r, profile, food) {
  if (!(profile?.conditions || []).includes("diabetes")) return [];
  const had = GRAIN.test(String(food || ""));
  const keeps = r.ingredients.some((i) => GRAIN.test(i.name));
  if ((had && !keeps) || /(잡곡|현미|보리)\s*대신\s*(흰\s*)?쌀/.test(`${r.summary} ${(r.cautions || []).join(" ")}`))
    return ["당뇨가 있으신 분인데 잡곡·현미를 흰쌀로 바꿨어. 흰쌀은 혈당을 더 빨리 올려. 잡곡·현미는 그대로 두고, 6시간 이상 불려 물을 넉넉히(쌀의 1.5배) 잡아 부드럽게 짓는 것으로 고쳐. 요약 글도 맞춰."];
  return [];
}

function methodIssues(r, today, stageNo = 1) {
  // 기름에 튀기기는 뜨거운 기름이 위험하고(화상), 튀김옷이 딱딱해져서 어느 단계든 다른 방법으로
  const fried = r.steps
    .map((s, i) => (/튀기|튀겨|튀김기름/.test(s.text) ? `${i + 1}단계에서 기름에 튀겨. 어르신이 집에서 하기엔 뜨거운 기름이 위험해. 튀기지 말고 찌거나 삶거나, 팬에 기름을 조금만 둘러 익히는 방법으로 바꾸고, 튀김기름은 재료에서 빼.` : null))
    .filter(Boolean);
  if (!today.includes("indigestion")) return fried;
  return [...fried, ...r.steps
    .map((s, i) => (["볶기", "굽기"].includes(s.action) ? `${i + 1}단계가 '${s.action}'야. 오늘 소화가 안 되는 분이니 끓이기·찌기·데치기로 바꿔 (기름 없이 물을 조금 넣고 익히기).` : null))
    .filter(Boolean)];
}

// 씹는 단계에 비해 덩어리가 남는 재료 찾기 (AI 검수에서 고치게)
const SOFT = /물$|유$|다진\s*(마늘|생강)|간\s*(마늘|생강)|육수|국물|우유|두유|요구르트|요거트|장$|간장|소금|설탕|꿀|물엿|올리고당|조청|청$|기름|오일|식초|가루|전분|녹말|증진제|응고제|한천|젤라틴|즙$|액$|소스|버터|생크림|크림$|후추|두부$|순두부|연두부|술$|맛술|청주|다시마|멸치|가쓰오|케첩|마요네즈|머스터드|잼$/;
const CRUNCHY = /잣|땅콩|아몬드|호두|캐슈|피스타치오|견과|볶은\s*(현미|보리|곡물|콩)|누룽지|크루통|시리얼|그래놀라|김자반|튀긴/;
const GROUND = new Set(["갈기", "으깨기", "거르기"]);
function textureIssues(r, stageNo) {
  const out = [];
  const ground = new Set();
  const minced = new Set();
  const seen = new Set();
  for (const s of r.steps) {
    // "익힌 재료를 모두 갈아요", "끓인 죽을 갈아요"처럼 앞 단계 재료를 한꺼번에 가리키면 앞에서 쓴 재료가 다 갈린 것으로 본다
    const all = /재료|모두|전부|다 같이|건더기|죽|국|냄비|익힌|끓인|섞은|볶은|찐|삶은|데친/.test(s.text);
    for (const u of [...(s.uses || []), ...(all && (GROUND.has(s.action) || s.action === "다지기") ? seen : [])]) {
      if (GROUND.has(s.action)) ground.add(u);
      if (s.action === "다지기" || GROUND.has(s.action)) minced.add(u);
    }
    for (const u of s.uses || []) seen.add(u);
  }
  for (const i of r.ingredients) {
    const n = i.name;
    if (stageNo === 3 && !SOFT.test(n.replace(/\s/g, "")) && !ground.has(n) && !r.steps.some((s) => s.text.includes(n) && /건져|건지|빼요|버려/.test(s.text))) {
      out.push(`'${n}'이(가) 갈거나 으깨지 않고 그대로 들어가. 혀로 으깨는 단계라 갈기·으깨기 단계에 넣거나, 육수만 우리는 재료면 건져 내.`);
    }
    // 통깨·참깨 알갱이도 2단계부터는 갈아서 (간 깨·깨소금·부순 깨는 괜찮음)
    const seed = /통깨|참깨|흑임자|검은\s*깨|검정\s*깨|들깨(?!가루)|볶은\s*깨|^깨$/.test(n) && !/간\s|부순|빻은|깨소금|가루/.test(n) && !/갈|빻|부수|부숴/.test(i.prep || "");
    if (stageNo >= 2 && (CRUNCHY.test(n) || seed) && !ground.has(n)) {
      out.push(`'${n}'은(는) 딱딱한 알갱이라 그대로 올리거나 잘게 다지기만 하면 목에 걸릴 수 있어. 믹서로 곱게 갈아 넣거나 빼.`);
    }
  }
  return out;
}

// 몸 상태에 맞춘 조리 지시 (일반 식생활 안내 수준, 치료식 아님)
function healthLines(profile, today) {
  const lines = [];
  const c = new Set(profile.conditions);
  if (c.has("hypertension")) lines.push("혈압이 높으신 분: 간장·소금·된장·젓갈은 원래보다 줄이고, 국물은 적게 드시도록 해.");
  if (c.has("diabetes")) lines.push("당뇨가 있으신 분: 설탕·물엿·꿀은 줄이고, 밥·면·떡은 적게 곁들이도록 해. 잡곡·현미·보리는 흰쌀로 바꾸지 말고 오래 불려 물을 넉넉히 잡아 부드럽게 지어.");
  if (c.has("dyslipidemia")) lines.push("콜레스테롤이 높으신 분: 기름을 줄이고 튀기기 대신 찌기·삶기·끓이기를 써.");
  if (today.includes("indigestion")) lines.push("오늘 소화가 잘 안 되는 분: 튀기기·볶기 대신 찌기·데치기·끓이기를 쓰고, 맵고 자극적인 양념은 줄이고, 양은 조금 적게.");
  if (today.includes("sleep")) lines.push("오늘 잠을 잘 못 잔 분: 커피·녹차처럼 카페인이 든 재료는 쓰지 마.");
  return lines;
}

async function convertWithGemini(env, prompt, thinking = "low") {
  // 첫 모델이 바쁘면(503·429) 잠깐 쉬고 다시, 그래도 안 되면 예비 모델로 바꾼다.
  const models = [env.GEMINI_MODEL || "gemini-3.5-flash-lite", env.GEMINI_BACKUP_MODEL || "gemini-3.8-flash"];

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
                temperature: 0.3,
                // 바꾸기는 빠르게(low), 검수는 꼼꼼하게(medium) 생각하게 한다.
                thinkingConfig: { thinkingLevel: thinking },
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
  return { recipe: cleanRecipe(raw), model: usedModel, changes: Array.isArray(raw.changes) ? raw.changes.filter((c) => typeof c === "string").slice(0, 8) : [] };
}

class FormatError extends Error {}

// 조리 단계 하나: { text, action, heat, minutes, uses[] }. 빠진 칸은 글에서 찾아 채운다.
const ACTION_WORDS = [
  ["갈기", /믹서|블렌더|갈아|갈고/], ["다지기", /다져|다지|다진/], ["으깨기", /으깨|으깬|체에\s*내려/], ["불리기", /불려|불리|불린/],
  ["데치기", /데쳐|데치/], ["찌기", /쪄|찌기|찜기|찌고/], ["볶기", /볶아|볶고|볶/], ["굽기", /구워|굽/], ["졸이기", /졸여|조려|졸이/],
  ["끓이기", /끓여|끓이|끓으|삶아|삶/], ["썰기", /썰어|썰고|썬/], ["씻기", /씻어|씻고|헹궈/], ["거르기", /걸러|거르|체에/],
  ["굳히기", /굳혀|굳히/], ["식히기", /식혀|식히/], ["간하기", /간을|간해|간하/], ["섞기", /섞어|섞고|버무려|풀어/], ["담기", /담아|담고|올려|곁들/],
];
export function cleanStep(x) {
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const text = stepUnits(normalizeUnits(typeof x === "string" ? x.trim() : str(x?.text)));
  let action = str(x?.action);
  if (!ACTIONS.includes(action)) {
    // 글에서 마지막에 나오는 동작이 그 단계의 주된 일 ("볶은 뒤 물을 넣고 갈아요" → 갈기)
    let best = ["섞기", -1];
    for (const [name, re] of ACTION_WORDS) {
      const g = new RegExp(re.source, "g");
      let m;
      while ((m = g.exec(text))) if (m.index > best[1]) best = [name, m.index];
    }
    action = best[0];
  }
  let heat = str(x?.heat).replace(/\s/g, "").replace("센","센").replace(/^강불$/, "센불");
  if (!HEATS.includes(heat)) heat = (text.replace(/\s/g, "").match(/센불|강불|중약불|중불|약불/) || [""])[0].replace("강불", "센불");
  let minutes = Number(x?.minutes);
  if (!(minutes > 0 && minutes <= 120)) minutes = Number((text.match(/(\d+)\s*분/) || [])[1]) || null;
  const uses = (Array.isArray(x?.uses) ? x.uses : []).map(str).filter(Boolean).slice(0, 8);
  return { text, action, heat: HEAT_ACTIONS.has(action) || heat ? heat : "", minutes, uses };
}

// AI 답을 화면에 그대로 쓰기 전에 형식을 검사하고 다듬는다. (#2)
export function cleanRecipe(r) {
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const EMPTY = /^\(?\s*(없음|없다|해당 ?없음|-|n\/a)\s*\)?$/i;
  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : [])
    .map((i) => ({ name: str(i?.name), amount: normalizeUnits(str(i?.amount)), prep: str(i?.prep) }))
    .map((i) => ({ ...i, prep: EMPTY.test(i.prep) ? "" : i.prep }))
    .filter((i) => i.name);
  const steps = (Array.isArray(r.steps) ? r.steps : []).map(cleanStep).filter((x) => x.text);
  const cautions = (Array.isArray(r.cautions) ? r.cautions : []).map(str).filter(Boolean);

  // 재료 이름 칸에 손질법 문장이 들어온 경우(예: "얇게 썰기")
  const looksLikePrep = (n) =>
    /(썰기|다지기|갈기|삶기|볶기|데치기|넣기|준비하기|썬다|다진다|간다|삶는다)$/.test(n) || /(크기로|길이로|두께로)/.test(n);
  if (!str(r.title) || ingredients.length === 0 || steps.length === 0) {
    throw new FormatError("레시피 형식이 맞지 않아요.");
  }
  if (steps.length > 10) throw new FormatError("조리 단계가 너무 많아요. 비슷한 단계를 합쳐서 8개 이하로 줄여.");
  // "넣어셔", "익혀셔요"처럼 잘못된 말끝 (#6)
  // 말끝 실수는 다시 받지 않고 코드로 고친다 (다시 받아도 또 틀려서 변환이 통째로 실패한 적이 있음: 콩가루 쑥 다쿠아즈)
  const tone = (t) => String(t).replace(/([^드\s])셔요(?=[\s.!,]|$)/g, "$1요").replace(/([^드\s])셔(?=[\s.!,]|$)/g, "$1서").replace(/([어아여])용([.!]?)$/g, "$1요$2");
  for (const x of steps) x.text = tone(x.text);
  for (let k = 0; k < cautions.length; k++) cautions[k] = tone(cautions[k]);
  if (typeof r.summary === "string") r.summary = tone(r.summary);
  if ([...steps.map((x) => x.text), ...cautions, str(r.summary)].some((t) => /오타|맞춤법/.test(t))) {
    throw new FormatError("문장 끝 말투가 어색해요.");
  }
  // "돼지고기 0.5cm 크기로 다지기"처럼 이름 뒤에 손질법이 붙었으면 앞 재료 이름만 남기고 뒤는 손질 칸으로 옮긴다
  // (다시 받아도 또 그래서 동그랑땡 변환이 통째로 실패함)
  for (const i of ingredients) {
    if (!looksLikePrep(i.name)) continue;
    const words = i.name.split(/\s+/);
    const k = words.findIndex((w) => /\d|크기로|길이로|두께로|얇게|잘게|곱게|굵게|(썰기|다지기|갈기|삶기|볶기|데치기|넣기|준비하기|썬다|다진다|간다|삶는다)$/.test(w));
    if (k > 0) {
      const rest = words.slice(k).join(" ");
      i.name = words.slice(0, k).join(" ");
      i.prep = [rest, i.prep].filter(Boolean).join(". ");
    }
  }
  if (ingredients.some((i) => looksLikePrep(i.name))) {
    throw new FormatError("재료 이름 칸에 손질법이 들어갔어요.");
  }
  return { title: str(r.title), summary: str(r.summary), ingredients, steps, cautions };
}

// 원래 레시피 정리: "2의 검은깨"처럼 단계 번호로 가리키는 말을 떼고, 옛날식 손질(돌 고르기)을 표시한다.
function originalText(recipe) {
  const steps = recipe.steps.map((t, i) => {
    const x = t.replace(/^\d+\.\s*/, "").replace(/\s*\n\s*/g, " ").replace(/\b\d+\s*의\s*/g, "").replace(/\d+번\s*/g, "");
    return `${i + 1}) ${x}`;
  });
  const n = servingsOf(recipe);
  const serving = n > 1 ? `\n(이 원래 레시피는 약 ${n}인분 양이야. 모든 재료와 물의 양을 1/${n}로 줄여서 1인분으로 써.)` : "";
  return `재료: ${recipe.ingredientsText.replace(/\n/g, " / ")}${serving}\n만드는 법: ${steps.join(" ")}`;
}

const COMMON_RULES = `[지켜야 할 것]
- 어르신이 읽기 쉬운 짧은 문장으로 써. 전문 용어는 쓰지 마. 모든 문장은 "~해요" 말투로 ("넣어요", "볶아요"). "넣어셔"처럼 쓰지 마.
- 조리 단계는 3~8개. 한 단계에는 한 가지 일만.
- 재료 목록에 있는 재료만 과정에 써. 재료를 다른 재료로 바꿔 쓰지 마 (깨를 쌀로, 두부를 달걀로 등 절대 금지).
- 재료 목록의 모든 재료는 과정 어딘가에서 써야 해.
- 단계 번호로 재료를 가리키지 마 ("2의 깨" ✕ → "볶아서 간 검은깨" ○).
- 원래 레시피에 없는 재료는 넣지 마. 단, 물·전분·찹쌀가루·점도증진제·응고제는 이 단계에 필요하면 넣어도 돼.
- 요즘은 깨·곡물을 씻어서 팔기 때문에 "돌 고르기", "돌멩이 거르기" 같은 옛날식 손질은 빼. 대신 시판 볶은 깨처럼 바로 쓸 수 있는 재료로 써.
- 김치·깍두기·젓갈처럼 사 두는 반찬은 새로 담그지 말고 손질만 해.
- 전분·찹쌀풀은 걸쭉하게만 해. 모양을 굳힐 때는 반드시 응고제를 쓰고, 응고제가 없으면 "굳힌다"고 쓰지 마. "무"(채소)와 "무스"를 헷갈리지 마.
- 밥솥으로 밥을 지을 때는 불 세기를 쓰지 말고 "밥솥에 넣고 취사 버튼을 눌러요"처럼 써. 냄비로 지을 때만 불 세기와 시간을 써.
- 오븐·에어프라이어를 쓰면 불 세기 대신 "160도에서 15분"처럼 온도와 시간으로 써. 집에 오븐이 없는 분이 많으니 찜기나 뚜껑 덮은 팬으로도 할 수 있으면 그 방법을 먼저 써.
- 기름에 튀기지 마. 원래 튀김이면 찌기·삶기나 팬에 기름을 조금만 둘러 익히는 방법으로 바꿔 (뜨거운 기름은 어르신에게 위험해).
- 의학적 조언은 하지 마.

[양 쓰는 법 — 저울 없이 따라 할 수 있게]
- 재료 amount는 집에서 재는 단위로: 밥숟가락, 종이컵(180mL), 개, 모, 줌, 꼬집, 쪽, 대, 손바닥 크기. 무게(g)는 괄호에 같이 적어도 돼. 예: "두부 1/2모 (150g)", "물 1/2종이컵 (90mL)", "소금 1꼬집".
- 재료 성질에 맞는 단위를 써. 숟가락은 가루·장·기름·양념·깨·다진 재료처럼 숟가락으로 뜨는 것에만.
  두부·감자·양파는 "1/2모", "1/4개", 조금이면 "주사위 크기(2cm) 2조각" / 오이·애호박·당근은 "동전 모양으로 썬 3조각" /
  얇게 썬 고기(우삼겹·차돌·불고기감)는 "얇게 썬 5장", 덩어리 고기는 "손바닥 크기 1장", 다진 고기는 "2밥숟가락" /
  느타리·팽이는 "4가닥", "작은 1줌" / 깻잎·상추는 "5장" / 나물은 "1/2줌".
- "조금, 약간, 적당량, 적당히"는 쓰지 마.
- 크기는 "1cm 크기로", "0.5cm로 잘게"처럼 써. '사방 1cm' 같은 요리 용어는 쓰지 마.
- 숟가락은 밥숟가락 하나로만 재. 찻숟가락(티스푼)은 쓰지 마. 밥숟가락보다 적으면 "1/2밥숟가락", "1/3밥숟가락"처럼 나눠 써.
- 숫자 바로 뒤에 단위를 붙여 써: "1/2종이컵", "2밥숟가락", "1/3밥숟가락", "1/2모", "2개". ("종이컵 1/2컵", "밥숟가락 2숟가락" ✕)
- 물·육수·양념을 여러 단계에서 나눠 쓰면, 그 단계 글에 그 단계에서 쓸 양을 적고, 나눠 쓴 양을 모두 더하면 재료 칸의 양과 같아야 해. 예: 재료 "물 1/2종이컵" → "물 1/4종이컵을 넣고 갈아요" + "남은 물 1/4종이컵을 부어요".

[불과 시간 — 끓이기·데치기·찌기·볶기·굽기·졸이기 단계는 꼭]
- 글에 불 세기(센불·중불·약불)와 시간(○분)을 적고, 다 된 모습도 알려 줘. 예: "중불에서 5분 끓여요. 쌀알이 퍼져 걸쭉해지면 다 된 거예요."
- 같은 내용을 heat("센불"|"중불"|"중약불"|"약불")와 minutes(숫자)에도 적어.

[재료 칸 쓰는 법]
- name에는 재료 이름만 (예: "돼지고기"). 손질할 게 없으면 prep은 "".

[답 형식] 아래 JSON만 답해.
{
  "title": "바꾼 메뉴 이름",
  "summary": "원래 음식에서 무엇을 어떻게 바꿨는지 한두 문장",
  "ingredients": [{ "name": "재료", "amount": "집 계량 (g)", "prep": "손질법" }],
  "steps": [{
    "text": "조리 순서 문장",
    "action": "${ACTIONS.join("|")} 중 하나",
    "heat": "센불|중불|중약불|약불|''(불을 안 쓰면)",
    "minutes": 숫자 또는 null,
    "uses": ["이 단계에서 쓰는 재료 이름 (재료 목록의 name 그대로)"]
  }],
  "cautions": ["주의할 점"]__CHANGES__
}`;

function stageBlock(stageNo, stage) {
  const rules = stage.rules.map((r) => `- ${r}`).join("\n");
  return `[${stageNo}단계 기준: ${stage.label}]
${stage.shape}
${rules}
피할 재료/형태: ${stage.avoid.join(", ")}
- 설명과 주의할 점에는 이 단계 표현만 써. 다른 단계의 말(약한 이, 잇몸, 혀)을 섞지 마.`;
}

function buildPrompt(food, stageNo, stage, extra = {}) {
  return `너는 씹기가 불편한 어르신을 위한 요리 도우미야.
아래 음식을 1인분 레시피로, "${stageNo}단계: ${stage.label}"에 맞게 바꿔 줘.

음식: ${food}
${extra.recipe ? `
[원래 레시피 — 식품의약품안전처 레시피 DB. 이 재료와 순서를 바탕으로 바꿔 줘]
${originalText(extra.recipe)}
` : ""}${extra.health && extra.health.length ? `
[몸 상태에 맞춘 조리]
${extra.health.map((h) => `- ${h}`).join("\n")}
` : ""}
${stageBlock(stageNo, stage)}

${COMMON_RULES.replace("__CHANGES__", "")}`;
}

// 검수: 원래 레시피 + 바꾼 레시피 + 코드가 찾은 문제 → 고친 레시피 전체
function buildReviewPrompt(food, stageNo, stage, extra, draft, found) {
  const problems = [...found.quality, ...found.safety.map((p) => p.why)];
  return `너는 어르신 요리 레시피 검수자야. 아래 "바꾼 레시피"를 어르신이 처음부터 끝까지 그대로 따라 한다고 생각하고 꼼꼼히 확인한 뒤, 고친 레시피 전체를 다시 써 줘.

음식: ${food}
${extra.recipe ? `
[원래 레시피 — 식품의약품안전처]
${originalText(extra.recipe)}
` : ""}${extra.health && extra.health.length ? `
[몸 상태에 맞춘 조리]
${extra.health.map((h) => `- ${h}`).join("\n")}
` : ""}
${stageBlock(stageNo, stage)}

[바꾼 레시피]
${JSON.stringify(draft)}

[코드 검사가 찾은 문제 — 반드시 고쳐]
${problems.length ? problems.map((p) => `- ${p}`).join("\n") : "- (없음. 그래도 아래 확인 목록은 직접 확인해)"}

[직접 확인할 것]
1. 재료 목록과 과정이 정확히 맞는지. 과정 중간에 목록에 없는 재료가 튀어나오거나, 재료가 다른 재료로 바뀌지 않았는지 (예: 깨가 쌀로).
2. 원래 레시피의 재료와 순서를 지켰는지. 원래 레시피의 실수나 옛날식 손질(돌 고르기, 단계 번호 가리키기)은 고쳐.
3. 모든 양이 밥숟가락·종이컵·개·모처럼 저울 없이 잴 수 있는지. 물을 나눠 쓰면 단계마다 양이 있고, 그 합이 재료 칸의 양과 같은지.
4. 불을 쓰는 단계마다 불 세기, 시간, 다 된 모습이 있는지.
5. ${stageNo}단계 기준(크기·부드러움·걸쭉함)을 지키는지.
6. 순서가 자연스러운지 (손질 → 익히기 → 마무리), 한 단계에 일이 너무 많지 않은지.

${COMMON_RULES.replace("__CHANGES__", `,
  "changes": ["무엇을 고쳤는지 짧게 (고친 게 없으면 빈 배열)"]`)}`;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}
