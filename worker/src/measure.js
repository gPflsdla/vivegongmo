// 그램·밀리리터를 집에서 쓰는 계량으로 바꾼다. (밥숟가락·찻숟가락·종이컵·모·개·줌·꼬집)
// 저울 없이 따라 할 수 있게 집 계량을 앞에, 원래 무게는 괄호에 둔다. 예: "150g" → "두부 1/2모 (150g)"
// 기준: 밥숟가락(큰술) 15mL, 찻숟가락(작은술) 5mL, 종이컵 180mL.
// 재료별 무게는 식약처·농진청 계량 안내와 일반 조리서의 대표값을 쓴 어림값이다.

export const CUP_ML = 180;
export const SPOON_ML = 15;

// 액체: mL로 보고 종이컵/밥숟가락으로
const LIQUID = /^(찬|따뜻한|뜨거운|끓는|미지근한|생)?물$|육수|우유|두유|생크림|크림$|국물|다시마물|쌀뜨물|전분물|주스|요구르트|요거트|막걸리|식혜|밀크$|코코넛밀크|두유|소스물|육즙/; // "콩나물"은 액체가 아님
// 양념: 1밥숟가락의 무게(g)
// 꼬집으로 집을 수 없는 것(액체·장류)은 아주 적어도 "1/2찻숟가락"
const SPOON_LIQUID = /오일|즙$|액$|된장|고추장|쌈장|춘장|청국장|케첩|마요네즈|머스터드|버터|생크림|간장|액젓|식초|맛술|청주|매실청|레몬즙|참기름|들기름|식용유|올리브유|기름|굴소스|올리고당|물엿|꿀|조청/;
const SPOON_G = [
  [/소금|맛소금|죽염/, 15],      // 1작은술≈5g → 1큰술 15g 기준으로 계산하면 1g이 '1꼬집'에 가깝게 나온다
  [/설탕|황설탕|흑설탕/, 12],
  [/고춧가루/, 7],
  [/깨|흑임자|들깨가루|깻가루/, 8],
  [/잣|땅콩|아몬드|호두|견과|해바라기씨|호박씨|함초|오미자|구기자|건포도|크랜베리/, 8],
  [/스프$|수프$|페스트|페이스트|응고제|증진제|날치알|연어알|명란/, 10],
  [/젓$|젓갈|액젓/, 15], // 새우젓은 새우가 아니라 숟가락으로
  [/전분|녹말|밀가루|쌀가루|찹쌀가루|부침가루|빵가루|콩가루|가루/, 8],
  [/된장|고추장|쌈장|춘장|청국장/, 18],
  [/간장|액젓|식초|맛술|청주|매실청|레몬즙|참기름|들기름|식용유|올리브유|기름|굴소스|올리고당|물엿|꿀|조청|케첩|마요네즈|머스터드|다진마늘|다진생강|버터|즙$|액$|오일/, 15],
];
// 셀 수 있는 재료: [이름, 1단위 무게(g), 단위, 조금 쓸 때 단위 [1조각 무게(g), 이름]]
// 1단위의 1/4보다 적게 쓰면 '조금 쓸 때 단위'로 센다 (두부 20g → 주사위 크기 2조각).
const DICE = [9, "주사위 크기(2cm)", "조각"];
const COIN = [5, "동전 모양으로 썬", "조각"];
const PIECES = [
  // 얇게 썬 고기는 장으로, 다진 고기는 숟가락으로 (아래 MINCED에서), 덩어리 고기는 손바닥 크기
  [/우삼겹|차돌|대패|샤브|불고기|베이컨|슬라이스/, 10, "장", null, "얇게 썬"],
  [/고기|돼지|소고기|쇠고기|닭|오리|삼겹|목살|등심|안심|사태|양지/, 100, "손바닥 크기", [10, "주사위 크기(2cm)", "조각"]],
  [/생선|연어|고등어|대구|명태|동태|삼치|조기|갈치|가자미|금태|장어|병어|민어|도미|우럭|광어|코다리|임연수/, 80, "토막", [10, "주사위 크기(2cm)", "조각"]],
  [/연두부|순두부/, 300, "봉", [15, "숟가락으로 뜬", "덩이"]],
  [/두부/, 300, "모", DICE],
  [/메추리알/, 10, "개"],
  [/전복/, 40, "개"],
  [/유부/, 10, "장"],
  [/바지락|모시조개|조개$|홍합$|꼬막$|재첩/, 100, "줌"], // 껍데기째 한 줌 ≈ 100g
  [/라면|라멘/, 110, "봉지"],
  [/블루베리/, 1, "알"],
  [/산딸기|라즈베리/, 3, "알"],
  [/포도|청포도|샤인머스캣/, 5, "알"],
  [/체리|대추/, 6, "알"],
  [/은행/, 2, "알"],
  [/밤$|^밤/, 15, "알"],
  [/자두/, 60, "개", DICE],
  [/오렌지|귤|한라봉|천혜향|레몬|라임|자몽/, 150, "개", DICE],
  [/복숭아/, 200, "개", DICE],
  [/바질|파슬리|고수|허브|민트|로즈마리/, 20, "줌", [1, "", "잎"]],
  [/새싹|어린잎|무순/, 20, "줌"],
  [/실고추/, 1, "꼬집"],
  [/다시마/, 10, "장", null, "손바닥 크기"],
  [/달걀|계란/, 50, "개"],
  [/새우/, 10, "마리"],
  [/오징어/, 150, "마리"],
  [/주꾸미|쭈꾸미/, 30, "마리"],
  [/낙지/, 150, "마리"],
  [/국멸치|국물용멸치|다시멸치|^멸치$/, 2, "마리"],
  [/가다랑어포|가쓰오|김가루|북어채|황태채/, 5, "줌"],
  [/단호박|늙은호박/, 600, "통", DICE],
  [/애호박|호박|주키니/, 300, "개", COIN],
  [/오이/, 200, "개", COIN],
  [/당근/, 200, "개", COIN],
  [/무$|^무/, 150, "토막", COIN],
  [/양파/, 200, "개", DICE],
  [/감자/, 150, "개", DICE],
  [/고구마/, 200, "개", DICE],
  [/가지/, 150, "개", COIN],
  [/방울토마토/, 15, "개"],
  [/토마토/, 150, "개", DICE],
  [/파프리카|피망/, 150, "개", DICE],
  [/사과|배$/, 250, "개", DICE],
  [/바나나/, 120, "개", COIN],
  [/대파|파$/, 100, "대", [5, "5cm 길이", "토막"]],
  [/쪽파|실파/, 10, "뿌리"],
  [/마늘/, 5, "쪽"],
  [/생강/, 10, "톨", [3, "엄지손톱 크기", "조각"]],
  [/청양고추|풋고추|홍고추|고추/, 10, "개", [2, "어슷 썬", "조각"]],
  [/팽이/, 150, "봉지", [20, "작은", "줌"]],
  [/스파게티|파스타|소면|중면|국수|메밀면|쌀국수|당면/, 100, "줌(500원 동전 굵기)"],
  [/느타리|만가닥|목이/, 5, "가닥"],
  [/표고|양송이|새송이|송이|버섯/, 20, "개", [5, "얇게 썬", "조각"]],
  [/깻잎/, 1.5, "장"],
  [/상추|치커리|케일/, 5, "장"],
  [/배추|양배추|봄동|얼갈이/, 50, "장", [10, "손가락 길이로 썬", "조각"]],
  [/시금치|부추|미나리|쑥갓|나물|숙주|청경채|달래|냉이|두릅|고사리|아욱|근대|취$|방풍/, 50, "줌", [10, "", "포기"]],
  [/김치|깍두기|섞박지|백김치/, 150, "종이컵"],
  [/^쌀$|불린쌀|불린 쌀|찹쌀|현미|멥쌀/, 150, "종이컵"],
  [/밥$/, 210, "공기"],
];
// 숟가락으로 뜨는 것: 가루·장·다진 것·알갱이
const SCOOP = /게살|꼬막살|조갯살|홍합살|가루|분$|깨|다진|으깬|간\s|장$|소스|페이스트|버터|치즈|잼|청$|퓌레|무스|^쌀|쌀$|콩$|팥|곡물|오트|귀리|현미|보리|조$/;

const FRACTIONS = [[0.25, "1/4"], [1 / 3, "1/3"], [0.5, "1/2"], [2 / 3, "2/3"], [0.75, "3/4"]];
function nice(x) {
  if (x <= 0) return null;
  const whole = Math.floor(x + 1e-9);
  const rest = x - whole;
  let best = null;
  if (rest < 0.13) best = "";
  else if (rest > 0.87) return String(whole + 1);
  else {
    let d = 9;
    for (const [v, s] of FRACTIONS) if (Math.abs(rest - v) < d) { d = Math.abs(rest - v); best = s; }
  }
  if (whole === 0) return best || null;
  const wa = [2, 4, 5, 9].includes(whole % 10) ? "와" : "과"; // 2와(이와), 1과(일과)
  return best ? `${whole}${wa} ${best}` : String(whole);
}

function spoons(ml, liquid = false) {
  if (ml < 2.5) return liquid ? "1/2찻숟가락" : "1꼬집";
  if (ml < 7.5) {
    const t = nice(ml / 5);
    return t ? `${t}찻숟가락` : "1꼬집";
  }
  return `${nice(ml / SPOON_ML) || "1/2"}밥숟가락`;
}

// "90g", "200ml", "1/2컵" 같은 양 문자열을 집 계량으로. 이미 집 계량이면 그대로.
export function household(name = "", amount = "") {
  // "1밥숟가락 (5g)"처럼 무게가 괄호에 있으면, AI의 어림 대신 계량표로 다시 계산해 늘 같은 값이 나오게 한다.
  const metric = normalizeUnits(amount).match(/\(\s*([\d.]+\s*(?:g|kg|ml|mL|L|cc))\s*\)/);
  if (metric) {
    const again = fromMetric(name, metric[1].replace(/\s/g, ""));
    if (again !== metric[1].replace(/\s/g, "")) return again;
  }
  return fromMetric(name, amount);
}

function fromMetric(name = "", amount = "") {
  const a = normalizeUnits(amount);
  if (!a) return a;
  const n = String(name).replace(/\s/g, "");
  if (/숟가락|큰술|작은술|스푼|종이컵|컵|모|개|쪽|줌|꼬집|대|마리|토막|봉|장|공기|뿌리|톨|손바닥|조금|약간/.test(a) && !/^[\d.\/~\s]+(g|kg|ml|mL|L|cc)$/i.test(a)) {
    return a.replace(/큰술|T\b/g, "밥숟가락").replace(/작은술|t\b/g, "찻숟가락");
  }
  const m = a.match(/^약?\s*([\d.]+)(?:\s*[~-]\s*([\d.]+))?\s*(g|kg|ml|mL|L|cc)$/i);
  if (!m) return a;
  let v = Number(m[2] ? (Number(m[1]) + Number(m[2])) / 2 : m[1]);
  const unit = m[3].toLowerCase();
  if (unit === "kg") v *= 1000;
  if (unit === "l") v *= 1000;
  const metric = a.replace(/\s+/g, "");

  if (LIQUID.test(n) || unit === "ml" || unit === "l" || unit === "cc") {
    if (v >= 90) return `${nice(v / CUP_ML)}종이컵 (${metric})`;
    return `${spoons(v)} (${metric})`;
  }
  for (const [re, g] of SPOON_G) {
    if (re.test(n)) {
      if (v / g > 6) break; // 양념이 아주 많으면 종이컵이 낫지만 드문 경우라 무게 그대로
      return `${spoons((v / g) * SPOON_ML, SPOON_LIQUID.test(n))} (${metric})`;
    }
  }
  if (/^(다진|으깬|간\s)/.test(String(name).trim())) return `${spoons(v)} (${metric})`; // 다진 고기·다진 파는 숟가락
  for (const [re, g, unitName, small, before] of PIECES) {
    if (/^(건|말린)/.test(n) && !/다시마|미역/.test(n)) break; // 말린 재료는 가벼워서 개수로 어림하기 어렵다
    if (!re.test(n)) continue;
    const pre = before ? `${before} ` : "";
    // 한 개씩 세는 것(장·가닥·마리·쪽·뿌리·줌)은 정수로
    if ((["장", "가닥", "쪽", "뿌리", "꼬집", "알"].includes(unitName) || (unitName === "마리" && g <= 60)) || (unitName === "줌" && g <= 5)) {
      return `${pre}${Math.max(1, Math.round(v / g))}${unitName} (${metric})`;
    }
    const ratio = v / g;
    if (/팽이/.test(n) && v < 10) return `${Math.max(2, Math.round(v))}가닥 (${metric})`; // 아주 조금이면 가닥으로
    // 작은 조각이 7개 넘게 나오면 세기 어려우니 '1/5모'처럼 나눠 말한다
    if (ratio < 0.24 && small && Math.round(v / small[0]) > 6) return `${ratio < 0.18 ? "1/6" : "1/5"}${unitName} (${metric})`;
    if (ratio < 0.24 && small) {
      const [per, label, u] = small;
      return `${label ? label + " " : ""}${Math.max(1, Math.round(v / per))}${u} (${metric})`;
    }
    const t = nice(ratio);
    if (!t) break;
    // 작은 것(고추·달걀 등)은 거의 정수면 정수로, 아니면 "1과 1/2개"처럼 (15g 고추를 '2개'라 하지 않게)
    if (["개"].includes(unitName) && g <= 60 && ratio >= 0.75 && Math.abs(ratio - Math.round(ratio)) < 0.2) return `${Math.round(ratio)}${unitName} (${metric})`;
    if (unitName === "손바닥 크기") return `손바닥 크기 ${t}장 (${metric})`;
    if (unitName === "토막" && /무/.test(n)) return `손바닥 크기 ${t}토막 (${metric})`;
    return `${t}${unitName} (${metric})`;
  }
  // 표에 없는 재료: 숟가락으로 뜨는 성질이면 숟가락, 아니면 주사위 크기 조각으로 어림
  if (SCOOP.test(n) || v < 3) return `${spoons(v)} (${metric})`;
  if (v <= 60) return `주사위 크기(2cm) ${Math.max(1, Math.round(v / 9))}조각 (${metric})`;
  const hand = nice(v / 50); // 표에 없는 많은 양은 한 손에 쥐는 '줌'으로 어림
  return hand ? `${hand}줌 (${metric})` : a;
}

// AI가 쓴 들쭉날쭉한 계량 표기를 한 가지로: "종이컵 1/4컵" → "1/4종이컵", "밥숟가락 3숟가락" → "3밥숟가락"
const NUM = "(\\d+(?:\\.\\d+)?(?:\\s*[과와]\\s*\\d+\\/\\d+)?|\\d+\\/\\d+)";
export function normalizeUnits(text = "") {
  return String(text)
    .replace(new RegExp(`종이컵\\s*(?:으로\\s*)?${NUM}\\s*컵`, "g"), "$1종이컵")
    .replace(new RegExp(`(밥|찻)숟가락\\s*(?:크게|가득|듬뿍|평평하게|깎아서)?\\s*${NUM}\\s*(?:숟가락|스푼|술)`, "g"), "$2$1숟가락")
    .replace(new RegExp(`${NUM}\\s*큰술`, "g"), "$1밥숟가락")
    .replace(new RegExp(`${NUM}\\s*작은술`, "g"), "$1찻숟가락")
    .replace(new RegExp(`(^|[^밥찻])${NUM}\\s*숟가락`, "g"), "$1$2밥숟가락")
    .replace(new RegExp(`${NUM}\\s*컵`, "g"), (m, n) => (/종이/.test(m) ? m : `${n}종이컵`))
    .replace(/종이종이컵/g, "종이컵")
    .replace(/(\d+)\s*종이컵\s*반/g, "$1과 1/2종이컵")
    .replace(/(\d+)\s*(밥|찻)숟가락\s*반/g, "$1과 1/2$2숟가락")
    .replace(/반\s*종이컵/g, "1/2종이컵")
    .replace(/(밥|찻)숟가락\s*반/g, "1/2$1숟가락")
    .replace(/\s+/g, " ")
    .trim();
}

// "1/2종이컵", "1과 1/2밥숟가락" → 숫자 (종이컵은 mL, 숟가락은 mL로)
export function toMl(amount = "") {
  // "1종이컵과 2밥숟가락"처럼 여러 단위가 이어지면 모두 더한다. 괄호 속 무게는 뺀다.
  const t = normalizeUnits(amount).replace(/\(.*?\)/g, "");
  const re = /(\d+(?:\.\d+)?)(?:\s*[과와]\s*(\d+)\/(\d+))?(?:\/(\d+))?\s*(종이컵|밥숟가락|찻숟가락)/g;
  let sum = 0;
  let m;
  while ((m = re.exec(t))) {
    let v = Number(m[1]);
    if (m[4]) v = v / Number(m[4]);
    if (m[2]) v += Number(m[2]) / Number(m[3]);
    sum += v * (m[5] === "종이컵" ? CUP_ML : m[5] === "밥숟가락" ? SPOON_ML : 5);
  }
  return sum || null;
}

// 과정 글 속 "물 30g", "우유 100ml"처럼 무게로 적힌 액체를 집 계량으로
export function stepUnits(text = "") {
  return String(text)
    .replace(/(^|[^\d.])0\.5\s*(종이컵|밥숟가락|찻숟가락)/g, "$11/2$2")
    .replace(/([1-9]\d*)\.5\s*(종이컵|밥숟가락|찻숟가락)/g, "$1과 1/2$2")
    .replace(/(\d+)과(\d+\/\d+)/g, "$1과 $2")
    // "1/2모 와" → "1/2모와": 양 뒤 조사 앞의 빈칸 없애기
    .replace(/(\d[^\s,.]*?(?:모|개|줌|장|컵|숟가락|조각|토막|꼬집|대|쪽|g|mL|ml))\s+(와|과|을|를|이|가|에|으로|로|은|는|도|만)(?=[\s,.]|$)/g, "$1$2").replace(/(물|육수|우유|두유|다시마물|멸치육수)\s*(\d+(?:\.\d+)?)\s*(g|ml|mL|cc)(?![a-zA-Z])/g, (m, n, v, u) => {
    const h = household(n, `${v}${u}`);
    return h.startsWith(`${v}`) ? m : `${n} ${h.replace(/\s*\(.*\)$/, "")}`;
  }).replace(/\((\d+(?:\.\d+)?)\s*(g|ml|mL)\)/g, "");
}
