// 화면 뼈대: 음식 이름 + 단계를 Workers 중계 서버로 보내고, 받은 레시피를 보여 준다.
// API 주소는 .env 의 VITE_API_URL (배포한 Workers 주소). 없으면 로컬 Workers 주소를 쓴다.
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8787";

const form = document.querySelector("#food-form");
const result = document.querySelector("#result");
const button = form.querySelector("button");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const food = form.food.value.trim();
  const stage = Number(form.stage.value);
  if (!food) return;

  button.disabled = true;
  result.textContent = "레시피를 바꾸고 있어요. 잠시만 기다려 주세요…";

  try {
    const res = await fetch(`${API_URL}/api/convert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ food, stage }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "변환에 실패했어요.");
    renderRecipe(data);
  } catch (err) {
    result.textContent = `문제가 생겼어요: ${err.message}`;
  } finally {
    button.disabled = false;
  }
});

function renderRecipe(recipe) {
  result.replaceChildren();

  const title = document.createElement("h2");
  title.textContent = `${recipe.title} (${recipe.stageLabel})`;
  result.append(title);

  if (recipe.summary) {
    const summary = document.createElement("p");
    summary.textContent = recipe.summary;
    result.append(summary);
  }

  result.append(heading("재료 (1인분)"), list("ul", recipe.ingredients.map(
    (i) => `${i.name} ${i.amount}${i.prep ? ` — ${i.prep}` : ""}`,
  )));
  result.append(heading("만드는 순서"), list("ol", recipe.steps));

  if (recipe.cautions?.length) {
    result.append(heading("주의할 점"), list("ul", recipe.cautions));
  }
}

function heading(text) {
  const h = document.createElement("h3");
  h.textContent = text;
  return h;
}

function list(tag, items) {
  const el = document.createElement(tag);
  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = item;
    el.append(li);
  }
  return el;
}
