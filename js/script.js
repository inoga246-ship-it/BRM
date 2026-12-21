const brm = document.getElementById("brm");
const startTime = document.getElementById("startTime");
const distance = document.getElementById("distance");
const pcInput = document.getElementById("pcInput");
const shopInput = document.getElementById("shopInput");
const menuTrigger = document.getElementById("menuTrigger");
const menuContent = document.getElementById("menuContent");
const menuCloseBtn = document.getElementById("menuCloseBtn");
const resetBtn = document.getElementById("resetBtn");
const shopToggle = document.getElementById("shopToggle");
const mapDblClickToggle = document.getElementById("mapDblClickToggle");
const shopCard = document.getElementById("shopCard");

const convenienceBtnToggle = document.getElementById("convenienceBtnToggle");
const convenienceBtnWrapper = document.getElementById("convenienceBtnWrapper");
const convenienceBtn = document.getElementById("convenienceBtn");

const helpTrigger = document.getElementById("helpTrigger");
const helpModal = document.getElementById("helpModal");
const modalCloseBtn = document.getElementById("modalCloseBtn");

const pcPrevBtn = document.getElementById("pcPrevBtn");
const pcNextBtn = document.getElementById("pcNextBtn");
const pcRemainDist = document.getElementById("pcRemainDist");
const pcTitleRow = document.getElementById("pcLabel");

const shopPrevBtn = document.getElementById("shopPrevBtn");
const shopNextBtn = document.getElementById("shopNextBtn");
const shopRemainDist = document.getElementById("shopRemainDist");
const shopTitleRow = document.getElementById("shopLabel");

const graphBar = document.getElementById("graphBar");
const graphScale = document.getElementById("graphScale");
const elevationSvg = document.getElementById("elevationSvg");
const progressBarTrack = document.getElementById("progressBarTrack");
const gpsTrackBtn = document.getElementById("gpsTrackBtn");
const autoGpsToggle = document.getElementById("autoGpsToggle");

// GPS距離取得（📍ボタンを押した時だけ1回だけ取得するワンショット方式。電池消耗を抑えるため常時監視はしない）
let gpsIsFetching = false;
let gpsLastFetchAt = 0; // 最後にGPS取得を始めた時刻（自動取得の連打防止）
let gpsLastMatchedDist = null; // 直前にマッチした距離（往復ルートでの誤判定を防ぐための連続性チェックに使用）
const GPS_SEARCH_WINDOW_KM = 8;   // まず直前距離から±この範囲内を優先探索する（往路/復路の取り違え防止）
const GPS_MAX_MATCH_DIST_KM = 0.3; // ルートからこの距離以内なら即採用
const GPS_FAR_MATCH_DIST_KM = 1.0; // 優先範囲で見つからなければ全体を探索し、この距離以内なら採用（距離入力が古い場合や寄り道対策）

const saveName = document.getElementById("saveName");
const saveBtn = document.getElementById("saveBtn");
const savedListsSelect = document.getElementById("savedListsSelect");
const deleteBtn = document.getElementById("deleteBtn");
const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const importFileInput = document.getElementById("importFileInput");

// GPX関連の要素
const gpxBtn = document.getElementById("gpxBtn");
const gpxFileInput = document.getElementById("gpxFileInput");

const circleNumbers = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩", "⑪", "⑫", "⑬", "⑭", "⑮", "⑯", "⑰", "⑱", "⑲", "⑳"];

const defaultPCList = "PC1, 御幸橋, 24.9km\nPC2, 山城大橋, 68.0km";
const defaultShopList = "ローソン 八幡南店, 32.1\nセブン 宇治川店, 50.4";

let globalPCList = [];   
let globalShopList = []; 
let gpxTrackPoints = []; // GPXから解析した全トラックポイント [{lat, lon, ele, dist, gain}]

// 進捗バー拡大表示用の状態（0:全体表示 / 1:前2km+後38km＝計40km / 2:前2km+後18km＝計20km）
let zoomLevel = 0;
let zoomBaseStart = 0;
let zoomBaseEnd = 0;
let zoomPanOffsetKm = 0; // クリックしながら横にスライドした分の追加オフセット(km)
const ZOOM_BEFORE_KM = 2;
const ZOOM_LEVEL_AFTER_KM = { 1: 38, 2: 18 };

let pcDisplayIdx = -1; 
let pcAutoTrackIdx = -1;        
let isPcUserNavigating = false; 

let shopDisplayIdx = -1;
let shopAutoTrackIdx = -1;
let isShopUserNavigating = false;

let tempDistanceValue = ""; 

let lastPcInputText = null;
let lastShopInputText = null;

function toHalfWidthAlphaNum(str) {
  if (!str) return "";
  return str.replace(/[！-～]/g, function(s) {
    return String.fromCharCode(s.charCodeAt(0) - 0xFEE0);
  }).replace(/[\s ]+/g, '').toUpperCase();
}


// BRM設定で選んだ公称距離と制限時間
function getNominalBrm() {
  const [nominalDistance, limitHours] = (brm.value || "200,13.5").split(",").map(Number);
  return { nominalDistance, limitHours };
}

// 計算に使うコース実距離。
// GPX読み込み済みならGPX総距離、無ければPCリストの最大距離（GOAL）を使う。
// 公称距離から大きく外れている場合（古いリストの残り等）は公称距離にフォールバックする。
// 例: 公称200kmでも実走206.7kmなら206.7で残り距離・完走予想・貯金時間を計算する。
function getCourseDistance() {
  const { nominalDistance } = getNominalBrm();
  let actual = 0;
  if (gpxTrackPoints.length > 0) {
    actual = gpxTrackPoints[gpxTrackPoints.length - 1].dist;
  } else if (globalPCList.length > 0) {
    actual = Math.max(...globalPCList.map(item => item.dist));
  }
  if (actual > 0 && actual >= nominalDistance * 0.8 && actual <= nominalDistance * 1.25) {
    return actual;
  }
  return nominalDistance;
}

startTime.value = localStorage.getItem("startTime") || "";
brm.value = localStorage.getItem("brm") || "200,13.5";
distance.value = localStorage.getItem("distance") || "";
pcInput.value = localStorage.getItem("pcList3") || defaultPCList;
shopInput.value = localStorage.getItem("shopList3") || defaultShopList;

// GPXトラックデータの復元
try {
  const cachedGpx = localStorage.getItem("gpxTrackPoints");
  if (cachedGpx) gpxTrackPoints = JSON.parse(cachedGpx);
} catch(e) { gpxTrackPoints = []; }
if (gpxTrackPoints.length >= 2 && localStorage.getItem("eleCalcVersion") !== "2") {
  recalcElevationGain();
}

const savedToggleState = localStorage.getItem("shopToggleState");
if (savedToggleState === "false") {
  shopToggle.checked = false;
  document.body.classList.add("shop-off");
  shopCard.style.display = "none";
} else {
  shopToggle.checked = true;
  document.body.classList.remove("shop-off");
  shopCard.style.display = "block";
}

const savedMapDblClickState = localStorage.getItem("mapDblClickState");
if (savedMapDblClickState === "false") {
  mapDblClickToggle.checked = false;
} else {
  mapDblClickToggle.checked = true;
}

const savedConvenienceBtnState = localStorage.getItem("convenienceBtnState");
if (savedConvenienceBtnState === "false") {
  convenienceBtnToggle.checked = false;
  convenienceBtnWrapper.style.display = "none";
} else {
  convenienceBtnToggle.checked = true;
  convenienceBtnWrapper.style.display = "block";
}

// 表示時に現在距離を自動取得する設定（デフォルトON）
autoGpsToggle.checked = localStorage.getItem("autoGpsState") !== "false";
autoGpsToggle.addEventListener("change", () => {
  localStorage.setItem("autoGpsState", autoGpsToggle.checked);
  if (autoGpsToggle.checked) maybeAutoFetchGpsDistance(true);
});

// ===== 画面レイアウト切替（A/B/C/従来）と長押し並び替え =====
const layoutSelect = document.getElementById("layoutSelect");
const blocksContainer = document.getElementById("blocks");
const LAYOUT_DEFAULT_ORDER = {
  a: ["saving", "pc", "distance", "shop", "profile", "stats"],
  b: ["saving", "pc", "shop", "profile", "distance", "stats"],
  c: ["profile", "saving", "pc", "stats", "distance", "shop"],
  current: ["distance", "profile", "pc", "shop", "stats", "saving"]
};
let currentLayout = localStorage.getItem("layoutMode") || "a";
if (!LAYOUT_DEFAULT_ORDER[currentLayout]) currentLayout = "a";

function applyBlockOrder(order) {
  const blocks = {};
  blocksContainer.querySelectorAll(".block").forEach(b => { blocks[b.dataset.block] = b; });
  order.forEach(name => { if (blocks[name]) blocksContainer.appendChild(blocks[name]); });
  // 順序に無いブロックは末尾へ
  Object.keys(blocks).forEach(name => { if (!order.includes(name)) blocksContainer.appendChild(blocks[name]); });
}

function applyLayout(mode) {
  currentLayout = LAYOUT_DEFAULT_ORDER[mode] ? mode : "a";
  document.body.classList.remove("layout-a", "layout-b", "layout-c", "layout-current");
  document.body.classList.add("layout-" + currentLayout);
  layoutSelect.value = currentLayout;
  localStorage.setItem("layoutMode", currentLayout);
  let order = null;
  try { order = JSON.parse(localStorage.getItem("blockOrder_" + currentLayout) || "null"); } catch (e) { order = null; }
  applyBlockOrder(Array.isArray(order) && order.length ? order : LAYOUT_DEFAULT_ORDER[currentLayout]);
}
layoutSelect.addEventListener("change", () => applyLayout(layoutSelect.value));

// ===== 表示項目（ブロック／数値タイル）の表示・非表示 =====
const BLOCK_LABELS = { saving: "貯金時間", pc: "次PC", distance: "現在距離", shop: "次休憩", profile: "標高グラフ", stats: "数値タイル" };
const TILE_LABELS = { elapsed: "経過時間", remainTime: "残り時間", gross: "グロス速度", remainDistance: "残り距離", finish: "完走予想", needSpeed: "必要平均", remainGain: "残り獲得標高", sunset: "日没まで", currentTime: "現在時刻" };
const TILE_PRESETS = {
  a: ["gross", "needSpeed", "remainGain", "sunset", "currentTime"],
  b: ["elapsed", "remainTime", "gross", "needSpeed"],
  c: ["gross", "remainDistance", "finish", "needSpeed", "remainGain", "currentTime"],
  current: ["elapsed", "remainTime", "gross", "remainDistance", "finish", "needSpeed", "sunset"]
};
let itemVisibility = {};
try { itemVisibility = JSON.parse(localStorage.getItem("itemVisibility") || "{}"); } catch (e) { itemVisibility = {}; }

function saveVisibility() {
  localStorage.setItem("itemVisibility", JSON.stringify(itemVisibility));
}
function applyVisibility() {
  blocksContainer.querySelectorAll(".block").forEach(b => {
    b.style.display = itemVisibility["block_" + b.dataset.block] === false ? "none" : "";
  });
  document.querySelectorAll(".a-tile").forEach(t => {
    t.style.display = itemVisibility["tile_" + t.dataset.tile] === false ? "none" : "block";
  });
  document.querySelectorAll("[data-vis-key]").forEach(cb => {
    cb.checked = itemVisibility[cb.dataset.visKey] !== false;
  });
}
function buildVisibilityMenu() {
  const make = (gridId, labels, prefix) => {
    const grid = document.getElementById(gridId);
    grid.innerHTML = "";
    Object.entries(labels).forEach(([key, label]) => {
      const item = document.createElement("label");
      item.className = "vis-item";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.dataset.visKey = prefix + key;
      cb.checked = itemVisibility[prefix + key] !== false;
      cb.addEventListener("change", () => {
        itemVisibility[prefix + key] = cb.checked;
        if (prefix === "tile_") localStorage.setItem("tileVisCustomized", "true");
        saveVisibility();
        applyVisibility();
      });
      item.appendChild(cb);
      item.appendChild(document.createTextNode(label));
      grid.appendChild(item);
    });
  };
  make("blockVisGrid", BLOCK_LABELS, "block_");
  make("tileVisGrid", TILE_LABELS, "tile_");
}
buildVisibilityMenu();
window.__applyVisibility = () => {
  try { itemVisibility = JSON.parse(localStorage.getItem("itemVisibility") || "{}"); } catch (e) { itemVisibility = {}; }
  applyVisibility();
};

// レイアウト切替時、タイル表示を未カスタマイズならプリセットに合わせる
const _applyLayoutBase = applyLayout;
applyLayout = function (mode) {
  _applyLayoutBase(mode);
  if (localStorage.getItem("tileVisCustomized") !== "true") {
    const preset = TILE_PRESETS[currentLayout] || [];
    Object.keys(TILE_LABELS).forEach(k => { itemVisibility["tile_" + k] = preset.includes(k); });
    saveVisibility();
  }
  applyVisibility();
};
applyLayout(currentLayout);

// ===== 保存レイアウト（現在の画面構成を名前付きで保存・呼び出し） =====
const LAYOUT_STATE_KEYS = ["layoutMode", "blockOrder_a", "blockOrder_b", "blockOrder_c", "blockOrder_current",
  "blockScales", "itemVisibility", "tileVisCustomized", "pcArrivalSpeed"];
function loadSavedLayouts() {
  try { return JSON.parse(localStorage.getItem("savedLayouts") || "[]"); } catch (e) { return []; }
}
function renderSavedLayouts() {
  const list = document.getElementById("savedLayoutList");
  const layouts = loadSavedLayouts();
  list.innerHTML = "";
  if (layouts.length === 0) {
    const empty = document.createElement("div");
    empty.className = "saved-layout-empty";
    empty.innerText = "保存されたレイアウトはありません";
    list.appendChild(empty);
    return;
  }
  layouts.forEach((entry, idx) => {
    const item = document.createElement("div");
    item.className = "saved-layout-item";
    const name = document.createElement("span");
    name.className = "sl-name";
    name.innerText = entry.name;
    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.innerText = "呼び出し";
    loadBtn.addEventListener("click", () => {
      LAYOUT_STATE_KEYS.forEach(k => {
        if (entry.state[k] !== undefined && entry.state[k] !== null) localStorage.setItem(k, entry.state[k]);
        else localStorage.removeItem(k);
      });
      pcArrivalSpeedKmh = parseInt(localStorage.getItem("pcArrivalSpeed") || "17", 10);
      if (![15,16,17,18,19,20].includes(pcArrivalSpeedKmh)) pcArrivalSpeedKmh = 17;
      applyLayout(localStorage.getItem("layoutMode") || "a");
      if (window.__applyBlockScales) window.__applyBlockScales();
      if (window.__applyVisibility) window.__applyVisibility();
      if (window.__renderSavedLayouts) window.__renderSavedLayouts();
      updateDisplayOnly();
      menuContent.classList.remove("open");
    });
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.innerText = "削除";
    delBtn.addEventListener("click", () => {
      if (!confirm("保存レイアウト「" + entry.name + "」を削除しますか？")) return;
      const arr = loadSavedLayouts();
      arr.splice(idx, 1);
      localStorage.setItem("savedLayouts", JSON.stringify(arr));
      renderSavedLayouts();
    });
    item.appendChild(name);
    item.appendChild(loadBtn);
    item.appendChild(delBtn);
    list.appendChild(item);
  });
}
document.getElementById("layoutSaveBtn").addEventListener("click", () => {
  const nameInput = document.getElementById("layoutSaveName");
  const name = nameInput.value.trim() || ("レイアウト" + (loadSavedLayouts().length + 1));
  const state = {};
  LAYOUT_STATE_KEYS.forEach(k => { state[k] = localStorage.getItem(k); });
  // 現在の並び順が未保存のレイアウトでも保存できるよう、表示中の順序を明示的に記録
  state["blockOrder_" + currentLayout] = JSON.stringify(
    [...blocksContainer.querySelectorAll(".block")].map(b => b.dataset.block));
  state.layoutMode = currentLayout;
  const layouts = loadSavedLayouts();
  const existing = layouts.findIndex(e => e.name === name);
  if (existing >= 0) {
    if (!confirm("「" + name + "」は既にあります。上書きしますか？")) return;
    layouts[existing] = { name, state };
  } else {
    layouts.push({ name, state });
  }
  localStorage.setItem("savedLayouts", JSON.stringify(layouts));
  nameInput.value = "";
  renderSavedLayouts();
  alert("レイアウト「" + name + "」を保存しました");
});
renderSavedLayouts();
window.__renderSavedLayouts = renderSavedLayouts;

// 長押しで浮いてドラッグ移動／その場で離すとサイズ編集モード
(function initBlockDrag() {
  // --- ブロックごとのサイズ（zoom倍率） ---
  let blockScales = {};
  try { blockScales = JSON.parse(localStorage.getItem("blockScales") || "{}"); } catch (e) { blockScales = {}; }
  function applyScales() {
    blocksContainer.querySelectorAll(".block").forEach(b => {
      const sc = blockScales[b.dataset.block] || 1;
      b.style.zoom = sc;
      const val = b.querySelector(".size-val");
      if (val) val.innerText = Math.round(sc * 100) + "%";
    });
  }
  blocksContainer.querySelectorAll(".block").forEach(b => {
    const ctrl = document.createElement("div");
    ctrl.className = "size-ctrl";
    ctrl.innerHTML = '<button type="button" data-d="-0.1">−</button><span class="size-val">100%</span><button type="button" data-d="0.1">＋</button>';
    ctrl.addEventListener("pointerdown", e => e.stopPropagation());
    ctrl.querySelectorAll("button").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        const name = b.dataset.block;
        const next = Math.min(1.5, Math.max(0.7, Math.round(((blockScales[name] || 1) + parseFloat(btn.dataset.d)) * 10) / 10));
        blockScales[name] = next;
        localStorage.setItem("blockScales", JSON.stringify(blockScales));
        applyScales();
      });
    });
    b.appendChild(ctrl);
  });
  applyScales();
  window.__applyBlockScales = () => {
    try { blockScales = JSON.parse(localStorage.getItem("blockScales") || "{}"); } catch (e) { blockScales = {}; }
    applyScales();
  };

  // --- 編集モードの完了バー ---
  const editBar = document.createElement("div");
  editBar.id = "editBar";
  editBar.innerHTML = '<span>−／＋で各ブロックの大きさを変更</span><button type="button" id="editDoneBtn">完了</button>';
  document.body.appendChild(editBar);
  editBar.querySelector("#editDoneBtn").addEventListener("click", () => {
    document.body.classList.remove("editing");
  });
  window.__enterEditMode = () => document.body.classList.add("editing");

  // --- 長押しドラッグ ---
  let pressTimer = null;
  let pressBlock = null;
  let dragEl = null;
  let placeholder = null;
  let startX = 0, startY = 0, lastY = 0, offsetX = 0, offsetY = 0;
  let movedDist = 0;
  let scrolling = false;
  let suppressClick = false;

  function lift(block, clientX, clientY) {
    dragEl = block;
    movedDist = 0;
    const rect = block.getBoundingClientRect();
    offsetX = clientX - rect.left;
    offsetY = clientY - rect.top;
    placeholder = document.createElement("div");
    placeholder.className = "drag-placeholder";
    placeholder.style.height = rect.height + "px";
    block.parentNode.insertBefore(placeholder, block);
    block.classList.add("dragging", "lifted");
    block.style.position = "fixed";
    block.style.left = rect.left + "px";
    block.style.top = rect.top + "px";
    block.style.width = rect.width + "px";
    block.style.margin = "0";
    document.body.classList.add("block-dragging");
    if (navigator.vibrate) navigator.vibrate(30);
  }

  function movePlaceholder(clientX, clientY) {
    const siblings = [...blocksContainer.querySelectorAll(".block:not(.dragging)")];
    let target = null;
    for (const sib of siblings) {
      const r = sib.getBoundingClientRect();
      const midY = r.top + r.height / 2;
      const isHalf = r.width < blocksContainer.clientWidth * 0.6;
      const before = clientY < midY - (isHalf ? r.height / 4 : 0) ||
        (isHalf && Math.abs(clientY - midY) <= r.height / 2 && clientX < r.left + r.width / 2);
      if (before) { target = sib; break; }
    }
    const currentNext = placeholder.nextElementSibling === dragEl
      ? placeholder.nextElementSibling.nextElementSibling
      : placeholder.nextElementSibling;
    if (target === currentNext) return;
    // FLIP: 他ブロックが滑らかにずれる
    const beforeRects = new Map(siblings.map(el => [el, el.getBoundingClientRect()]));
    if (target) blocksContainer.insertBefore(placeholder, target);
    else blocksContainer.appendChild(placeholder);
    siblings.forEach(el => {
      const a = beforeRects.get(el);
      const b = el.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (dx || dy) {
        el.classList.remove("shift-anim");
        el.style.transform = `translate(${dx}px, ${dy}px)`;
        requestAnimationFrame(() => {
          el.classList.add("shift-anim");
          el.style.transform = "";
          setTimeout(() => el.classList.remove("shift-anim"), 240);
        });
      }
    });
  }

  blocksContainer.addEventListener("pointerdown", (e) => {
    if (e.target.closest("input, button, select, textarea, a, .size-ctrl")) return;
    const block = e.target.closest(".block");
    if (!block) return;
    pressBlock = block;
    startX = lastY = e.clientX; startY = lastY = e.clientY;
    lastY = e.clientY;
    scrolling = false;
    pressTimer = setTimeout(() => {
      pressTimer = null;
      lift(block, startX, startY);
    }, 380);
  });

  window.addEventListener("pointermove", (e) => {
    if (dragEl) {
      e.preventDefault();
      movedDist = Math.max(movedDist, Math.hypot(e.clientX - startX, e.clientY - startY));
      dragEl.style.left = (e.clientX - offsetX) + "px";
      dragEl.style.top = (e.clientY - offsetY) + "px";
      movePlaceholder(e.clientX, e.clientY);
      return;
    }
    if (!pressBlock) return;
    if (pressTimer && Math.hypot(e.clientX - startX, e.clientY - startY) > 14) {
      clearTimeout(pressTimer); pressTimer = null;
      scrolling = true;
    }
    if (scrolling) {
      // touch-action:none の代わりに手動スクロール
      window.scrollBy(0, lastY - e.clientY);
      lastY = e.clientY;
    }
  }, { passive: false });

  function endPress() {
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    pressBlock = null;
    scrolling = false;
    if (!dragEl) return;
    const wasTap = movedDist < 10;
    blocksContainer.insertBefore(dragEl, placeholder);
    placeholder.remove(); placeholder = null;
    dragEl.classList.remove("dragging", "lifted");
    dragEl.style.position = ""; dragEl.style.left = ""; dragEl.style.top = "";
    dragEl.style.width = ""; dragEl.style.margin = "";
    document.body.classList.remove("block-dragging");
    const order = [...blocksContainer.querySelectorAll(".block")].map(b => b.dataset.block);
    localStorage.setItem("blockOrder_" + currentLayout, JSON.stringify(order));
    dragEl = null;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 300);
    if (wasTap) document.body.classList.add("editing");
  }
  window.addEventListener("pointerup", endPress);
  window.addEventListener("pointercancel", endPress);
  blocksContainer.addEventListener("click", (e) => {
    if (suppressClick) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  blocksContainer.addEventListener("contextmenu", (e) => {
    if (!e.target.closest("input, textarea")) e.preventDefault();
  });
})();

menuTrigger.addEventListener("click", () => menuContent.classList.add("open"));
menuCloseBtn.addEventListener("click", () => menuContent.classList.remove("open"));
menuContent.addEventListener("click", (e) => { if (e.target === menuContent) { menuContent.classList.remove("open"); } });

helpTrigger.addEventListener("click", () => { helpModal.classList.add("open"); });
modalCloseBtn.addEventListener("click", () => { helpModal.classList.remove("open"); });
helpModal.addEventListener("click", (e) => { if (e.target === helpModal) { helpModal.classList.remove("open"); } });

shopToggle.addEventListener("change", () => {
  localStorage.setItem("shopToggleState", shopToggle.checked);
  if (shopToggle.checked) {
    document.body.classList.remove("shop-off");
    shopCard.style.display = "block";
  } else {
    document.body.classList.add("shop-off");
    shopCard.style.display = "none";
  }
  renderGraphScale(getCourseDistance());
  updateDisplayOnly();
});

mapDblClickToggle.addEventListener("change", () => { localStorage.setItem("mapDblClickState", mapDblClickToggle.checked); });

convenienceBtnToggle.addEventListener("change", () => {
  localStorage.setItem("convenienceBtnState", convenienceBtnToggle.checked);
  if (convenienceBtnToggle.checked) {
    convenienceBtnWrapper.style.display = "block";
    } else {
    convenienceBtnWrapper.style.display = "none";
    }
});

distance.addEventListener("focus", () => { tempDistanceValue = distance.value; distance.value = ""; });
distance.addEventListener("blur", () => { if (distance.value === "") { distance.value = tempDistanceValue; update(false); } });

// ===== 地図アプリの起動 =====
function openNativeMap(url) {
  const iab = window.cordova && (window.cordova.InAppBrowser || (window.cordova.plugins && window.cordova.plugins.inAppBrowser));
  if (iab) {
    // Monaca(Cordova)環境：_system でOSに処理を委ねる（ネイティブアプリを起動）
    iab.open(url, "_system", "");
  } else {
    // 通常ブラウザ環境：新しいタブで開く
    window.open(url, "_blank");
  }
}

function searchOnGoogleMap(keyword) {
  if (!keyword || keyword.includes("ゴール") || keyword.includes("登録なし") || keyword.includes("---")) return;
  const enc = encodeURIComponent(keyword);
  const ua = navigator.userAgent.toLowerCase();
  const isApp = !!window.cordova;

  if (isApp && /iphone|ipad|ipod/.test(ua)) {
    // Monacaアプリ・iOS → Apple Maps スキーム
    openNativeMap("maps://?q=" + enc);
  } else if (isApp) {
    // Monacaアプリ・Android → Google Maps スキーム
    openNativeMap("comgooglemaps://?q=" + enc);
  } else {
    // 通常ブラウザ → HTTPS URL（新しいタブ）
    openNativeMap("https://www.google.com/maps/search/?api=1&query=" + enc);
  }
}

function searchOnGoogleMapNearby(keyword, lat, lng) {
  const enc = encodeURIComponent(keyword);
  const ua = navigator.userAgent.toLowerCase();
  const isApp = !!window.cordova;

  if (isApp && /iphone|ipad|ipod/.test(ua)) {
    openNativeMap(`maps://?q=${enc}&sll=${lat},${lng}&z=15`);
  } else if (isApp) {
    openNativeMap(`comgooglemaps://?q=${enc}&center=${lat},${lng}&zoom=15`);
  } else {
    openNativeMap(`https://www.google.com/maps/search/?api=1&query=${enc}&center=${lat},${lng}`);
  }
}

convenienceBtn.addEventListener("click", () => {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (pos) => { searchOnGoogleMapNearby("コンビニ", pos.coords.latitude, pos.coords.longitude); },
      () => { searchOnGoogleMap("コンビニ"); },
      { timeout: 5000, maximumAge: 60000 }
    );
  } else {
    searchOnGoogleMap("コンビニ");
  }
});

pcRemainDist.addEventListener("dblclick", (e) => { e.stopPropagation(); exitZoomView(); if (isPcUserNavigating) { isPcUserNavigating = false; pcDisplayIdx = pcAutoTrackIdx; } update(true); });
pcTitleRow.addEventListener("dblclick", (e) => { e.stopPropagation(); if (!mapDblClickToggle.checked) return; if (globalPCList.length > 0 && pcDisplayIdx !== -1) { const item = globalPCList[pcDisplayIdx]; searchOnGoogleMap(item.id + " " + item.name); } });
shopRemainDist.addEventListener("dblclick", (e) => { e.stopPropagation(); exitZoomView(); if (isShopUserNavigating) { isShopUserNavigating = false; shopDisplayIdx = shopAutoTrackIdx; } update(true); });
shopTitleRow.addEventListener("dblclick", (e) => { e.stopPropagation(); if (!mapDblClickToggle.checked) return; if (globalShopList.length > 0 && shopDisplayIdx !== -1) { searchOnGoogleMap(globalShopList[shopDisplayIdx].name); } });

// --- GPXパーサー実装部分 ---
gpxBtn.addEventListener("click", () => gpxFileInput.click());
// 進捗バー周辺：タップ(移動なし)でズーム段階を循環、クリック(タップ)しながら横にスライドでパン移動
let panPointerId = null;
let panStartClientX = 0;
let panStartOffsetKm = 0;
let panMoved = false;
const PAN_DRAG_THRESHOLD_PX = 6;

graphScale.addEventListener("pointerdown", (e) => {
  panPointerId = e.pointerId; panStartClientX = e.clientX; panStartOffsetKm = zoomPanOffsetKm; panMoved = false;
});
graphScale.addEventListener("pointermove", (e) => {
  if (panPointerId === null || e.pointerId !== panPointerId) return;
  const dx = e.clientX - panStartClientX;
  if (!panMoved && Math.abs(dx) < PAN_DRAG_THRESHOLD_PX) return;
  panMoved = true;
  if (zoomLevel === 0) return; // 全体表示中はパン操作なし
  e.preventDefault();
  const rect = graphScale.getBoundingClientRect(); const widthPx = rect.width || 1;
  const spanKm = zoomBaseEnd - zoomBaseStart;
  const deltaKm = (dx / widthPx) * spanKm;
  // 指を左にドラッグ(dx<0)すると先(GOAL方向)の情報が見えるようにする
  zoomPanOffsetKm = panStartOffsetKm - deltaKm;
  renderGraphScale(getCourseDistance());
});
graphScale.addEventListener("pointerup", (e) => {
  if (panPointerId !== e.pointerId) return;
  if (!panMoved) { cycleZoomLevel(); }
  panPointerId = null;
});
graphScale.addEventListener("pointercancel", () => { panPointerId = null; });
// ===== ルートファイル（GPX / KML / KMZ）読み込み =====
// 形式ごとのパーサーで [{lat, lon, ele}] とウェイポイント [{lat, lon, name}] に変換し、
// applyImportedRoute() で共通処理（距離・獲得標高計算、PC/休憩リスト自動登録）を行う。

// 獲得標高の再計算：標高を距離60m幅の移動平均で平滑化し、2m以上の変化だけを数える。
// GPX/KMZの標高は地形モデル由来で細かい上下動が多く、そのまま積算すると実走
// （気圧計）の獲得標高より大きく出るため。（検証: BRM1213実走700m未満に対し約670m）
function recalcElevationGain() {
  if (!gpxTrackPoints || gpxTrackPoints.length < 2) return 0;
  const SMOOTH_WINDOW_KM = 0.06;
  const ELE_THRESHOLD = 2.0;
  const n = gpxTrackPoints.length;
  const smoothed = new Array(n);
  let left = 0, right = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    while (right < n && gpxTrackPoints[right].dist - gpxTrackPoints[i].dist <= SMOOTH_WINDOW_KM / 2) {
      sum += gpxTrackPoints[right].ele;
      right++;
    }
    while (gpxTrackPoints[i].dist - gpxTrackPoints[left].dist > SMOOTH_WINDOW_KM / 2) {
      sum -= gpxTrackPoints[left].ele;
      left++;
    }
    smoothed[i] = sum / (right - left);
  }
  let totalGain = 0;
  let lastCountedEle = smoothed[0];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const dEle = smoothed[i] - lastCountedEle;
      if (dEle >= ELE_THRESHOLD) {
        totalGain += dEle;
        lastCountedEle = smoothed[i];
      } else if (dEle <= -ELE_THRESHOLD) {
        lastCountedEle = smoothed[i];
      }
    }
    gpxTrackPoints[i].ele = smoothed[i];
    gpxTrackPoints[i].gain = totalGain;
  }
  localStorage.setItem("gpxTrackPoints", JSON.stringify(gpxTrackPoints));
  localStorage.setItem("eleCalcVersion", "2");
  return totalGain;
}

function applyImportedRoute(rawPoints, waypoints, sourceLabel) {
  if (!rawPoints || rawPoints.length < 2) {
    alert(sourceLabel + "ファイル内にルート線データが見つかりませんでした。");
    return false;
  }

  // まず累積距離を求める
  const cumDists = [0];
  for (let i = 1; i < rawPoints.length; i++) {
    cumDists.push(cumDists[i - 1] + calcHaversineDistance(
      rawPoints[i - 1].lat, rawPoints[i - 1].lon, rawPoints[i].lat, rawPoints[i].lon));
  }
  const totalDist = cumDists[cumDists.length - 1];

  gpxTrackPoints = rawPoints.map((p, i) => ({ lat: p.lat, lon: p.lon, ele: p.ele, dist: cumDists[i], gain: 0 }));
  const totalGain = recalcElevationGain();

  let pcTextLines = [];
  let shopTextLines = [];

  for (const wpt of waypoints) {
    const name = wpt.name;
    const nameLower = name.toLowerCase();

    let minDist = Infinity;
    let matchedPoint = gpxTrackPoints[0];
    for (let j = 0; j < gpxTrackPoints.length; j++) {
      const d = calcHaversineDistance(wpt.lat, wpt.lon, gpxTrackPoints[j].lat, gpxTrackPoints[j].lon);
      if (d < minDist) { minDist = d; matchedPoint = gpxTrackPoints[j]; }
    }

    const ptDistStr = matchedPoint.dist.toFixed(1);

    // Googleマップが自動で付ける出発地・目的地はSTART/FINISHと重複するので除外
    if (name.includes("出発地") || name.includes("目的地")) continue;

    const photoMatch = name.match(/^(?:photo|フォト|写真)\s*(\d*)/i);
    if (nameLower.includes("pc") || nameLower.includes("check") || nameLower.includes("チェック") || nameLower.includes("start") || nameLower.includes("goal") || nameLower.includes("finish") || nameLower.includes("通過") || photoMatch) {
      let cleanName = name.replace(/^(pc\d*|photo\d*|フォト\d*|写真\d*|通過チェック[①-⑳\d]*|start|goal|finish|チェック)\s*[\s ,，、_\-]/i, "").trim();
      cleanName = cleanName.replace(/^(通過チェック[①-⑳\d]*|ｐｃ\d*)/i, "").trim();

      let label = "PC";
      if (nameLower.includes("start")) label = "START";
      else if (nameLower.includes("goal") || nameLower.includes("finish")) label = "GOAL";
      else if (photoMatch) label = "Photo" + (photoMatch[1] || "");
      else if (nameLower.includes("通過") || nameLower.includes("check")) label = "通過チェック";

      pcTextLines.push({ d: matchedPoint.dist, text: `${label}, ${cleanName}, ${ptDistStr}km` });
    } else {
      shopTextLines.push({ d: matchedPoint.dist, text: `${name}, ${ptDistStr}` });
    }
  }

  pcTextLines.sort((a, b) => a.d - b.d);
  shopTextLines.sort((a, b) => a.d - b.d);

  let pcIdx = 1;
  let chkIdx = 1;
  const formattedPcLines = pcTextLines.map(item => {
    let t = item.text;
    if (t.startsWith("PC,")) { t = t.replace("PC,", `PC${pcIdx},`); pcIdx++; }
    else if (t.startsWith("通過チェック,")) { t = t.replace("通過チェック,", `通過チェック${circleNumbers[chkIdx - 1] || chkIdx},`); chkIdx++; }
    return t;
  });

  if (formattedPcLines.length > 0) pcInput.value = formattedPcLines.join("\n");
  if (shopTextLines.length > 0) shopInput.value = shopTextLines.map(item => item.text).join("\n");

  const finalRouteDist = Math.ceil(totalDist);
  if (finalRouteDist > 50) {
    let matchedBrmVal = "200,13.5";
    if (finalRouteDist > 550) matchedBrmVal = "600,40";
    else if (finalRouteDist > 350) matchedBrmVal = "400,27";
    else if (finalRouteDist > 250) matchedBrmVal = "300,20";
    brm.value = matchedBrmVal;
  }

  isPcUserNavigating = false;
  isShopUserNavigating = false;
  gpsLastMatchedDist = null;
  persistInputs();
  update(true);

  const hasElevation = rawPoints.some(p => p.ele !== 0);
  alert(`${sourceLabel}データの解析に成功しました！\n総距離: ${totalDist.toFixed(1)}km\n総獲得標高: ${Math.round(totalGain)}m${hasElevation ? "" : "（標高データなし）"}\nチェックポイントを自動登録しました。`);
  return true;
}

function parseGpxText(text) {
  const xmlDoc = new DOMParser().parseFromString(text, "text/xml");
  const trkpts = xmlDoc.getElementsByTagName("trkpt");
  const rawPoints = [];
  for (let i = 0; i < trkpts.length; i++) {
    const eleEl = trkpts[i].getElementsByTagName("ele")[0];
    rawPoints.push({
      lat: parseFloat(trkpts[i].getAttribute("lat")),
      lon: parseFloat(trkpts[i].getAttribute("lon")),
      ele: eleEl ? parseFloat(eleEl.textContent) : 0
    });
  }
  const waypoints = [];
  const wpts = xmlDoc.getElementsByTagName("wpt");
  for (let i = 0; i < wpts.length; i++) {
    const nameEl = wpts[i].getElementsByTagName("name")[0];
    waypoints.push({
      lat: parseFloat(wpts[i].getAttribute("lat")),
      lon: parseFloat(wpts[i].getAttribute("lon")),
      name: nameEl ? nameEl.textContent.trim() : `Point ${i + 1}`
    });
  }
  return { rawPoints, waypoints };
}

// KMLの coordinates 文字列（"経度,緯度,標高 経度,緯度,標高 ..."）をパース
function parseKmlCoordinates(text) {
  const points = [];
  for (const tuple of text.trim().split(/\s+/)) {
    const parts = tuple.split(",").map(Number);
    if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      points.push({ lon: parts[0], lat: parts[1], ele: parts[2] || 0 });
    }
  }
  return points;
}

function parseKmlText(text) {
  const xmlDoc = new DOMParser().parseFromString(text, "text/xml");
  const placemarks = xmlDoc.getElementsByTagName("Placemark");
  const lineSegments = [];
  const waypoints = [];

  for (let i = 0; i < placemarks.length; i++) {
    const pm = placemarks[i];
    const nameEl = pm.getElementsByTagName("name")[0];
    const name = nameEl ? nameEl.textContent.trim() : "";

    // ルート線（LineString / gx:Track）
    const lineStrings = pm.getElementsByTagName("LineString");
    for (let j = 0; j < lineStrings.length; j++) {
      const coordEl = lineStrings[j].getElementsByTagName("coordinates")[0];
      if (coordEl) {
        const pts = parseKmlCoordinates(coordEl.textContent);
        if (pts.length >= 2) lineSegments.push(pts);
      }
    }
    const gxCoords = pm.getElementsByTagNameNS("*", "coord");
    if (gxCoords.length >= 2) {
      const pts = [];
      for (let j = 0; j < gxCoords.length; j++) {
        const parts = gxCoords[j].textContent.trim().split(/\s+/).map(Number);
        if (parts.length >= 2) pts.push({ lon: parts[0], lat: parts[1], ele: parts[2] || 0 });
      }
      if (pts.length >= 2) lineSegments.push(pts);
    }

    // ポイント（PC・休憩スポット候補）。ルート線を持つPlacemarkの名前は地点名ではないので除く
    const pointEls = pm.getElementsByTagName("Point");
    if (pointEls.length > 0 && lineStrings.length === 0 && gxCoords.length === 0 && name) {
      const coordEl = pointEls[0].getElementsByTagName("coordinates")[0];
      if (coordEl) {
        const pts = parseKmlCoordinates(coordEl.textContent);
        if (pts.length > 0) waypoints.push({ lat: pts[0].lat, lon: pts[0].lon, name });
      }
    }
  }

  // 線が複数に分かれている場合は、端点の近い順につないで1本のルートにする
  let rawPoints = [];
  if (lineSegments.length > 0) {
    lineSegments.sort((a, b) => b.length - a.length);
    rawPoints = lineSegments.shift().slice();
    while (lineSegments.length > 0) {
      const tail = rawPoints[rawPoints.length - 1];
      let bestIdx = -1, bestDist = Infinity, bestReversed = false;
      lineSegments.forEach((seg, idx) => {
        const dStart = calcHaversineDistance(tail.lat, tail.lon, seg[0].lat, seg[0].lon);
        const dEnd = calcHaversineDistance(tail.lat, tail.lon, seg[seg.length - 1].lat, seg[seg.length - 1].lon);
        if (dStart < bestDist) { bestDist = dStart; bestIdx = idx; bestReversed = false; }
        if (dEnd < bestDist) { bestDist = dEnd; bestIdx = idx; bestReversed = true; }
      });
      const seg = lineSegments.splice(bestIdx, 1)[0];
      const ordered = bestReversed ? seg.slice().reverse() : seg;
      // 継ぎ目の重複点は除く
      const startAt = bestDist < 0.01 ? 1 : 0;
      rawPoints = rawPoints.concat(ordered.slice(startAt));
    }
  }

  return { rawPoints, waypoints };
}

// KMZ（ZIP）から doc.kml を取り出す。外部ライブラリなしでZIPを直接読む。
async function extractKmlFromKmz(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);

  // End of Central Directory を末尾から探す
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65536); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("KMZ(ZIP)形式として読み取れませんでした");

  const entryCount = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder("utf-8");
  let target = null;

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    if (/\.kml$/i.test(name)) {
      const entry = { name, method, compressedSize, localOffset };
      if (/(^|\/)doc\.kml$/i.test(name)) { target = entry; break; }
      if (!target) target = entry;
    }
    offset += 46 + nameLen + extraLen + commentLen;
  }
  if (!target) throw new Error("KMZ内にKMLファイルが見つかりませんでした");

  // ローカルヘッダーを読み飛ばしてデータ本体へ
  const lo = target.localOffset;
  if (view.getUint32(lo, true) !== 0x04034b50) throw new Error("KMZの内部構造が壊れています");
  const localNameLen = view.getUint16(lo + 26, true);
  const localExtraLen = view.getUint16(lo + 28, true);
  const dataStart = lo + 30 + localNameLen + localExtraLen;
  const compressed = bytes.subarray(dataStart, dataStart + target.compressedSize);

  if (target.method === 0) {
    return decoder.decode(compressed);
  }
  if (target.method === 8) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("この端末・ブラウザはKMZの解凍に対応していません。KMLに展開してから読み込んでください");
    }
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return await new Response(stream).text();
  }
  throw new Error("未対応の圧縮形式のKMZです（method=" + target.method + "）");
}

gpxFileInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".kmz")) {
      const kmlText = await extractKmlFromKmz(await file.arrayBuffer());
      const { rawPoints, waypoints } = parseKmlText(kmlText);
      applyImportedRoute(rawPoints, waypoints, "KMZ");
    } else if (lowerName.endsWith(".kml")) {
      const { rawPoints, waypoints } = parseKmlText(await file.text());
      applyImportedRoute(rawPoints, waypoints, "KML");
    } else {
      const { rawPoints, waypoints } = parseGpxText(await file.text());
      applyImportedRoute(rawPoints, waypoints, "GPX");
    }
  } catch (err) {
    alert("ファイルの解析中にエラーが発生しました。\n" + (err && err.message ? err.message : ""));
  } finally {
    gpxFileInput.value = "";
  }
});

// 2点間の距離(km)を計算（ハーバサイン公式）
function calcHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 現在のGPS座標をGPXルート上の距離(km)にマッチングする。
// ・トラックポイント（点）ではなく区間（線分）への垂線で判定する。
//   点の間隔が粗いGPXでも、ルート上にいれば離れていると誤判定しない。
// ・まず直前距離の±GPS_SEARCH_WINDOW_KM以内を優先探索する（往復ルート対策）。
//   そこで見つからなければ全体を探索する。現在距離の入力が古いまま
//   （しばらく更新していない・再起動直後で0のまま等）でも反応するようにするため。
// ・GPS精度が悪い時は許容距離を少し広げる。
// 戻り値: { dist, deviationKm } / 採用できない場合は null（bestDeviationKm付きオブジェクトを返す場合あり）
function nearestOnRoute(lat, lon, minDist, maxDist) {
  // 緯度経度を現在地中心の平面座標(km)に変換して線分への射影を計算する
  const kx = 111.32 * Math.cos(lat * Math.PI / 180); // 経度1度あたりkm
  const ky = 110.57;                                  // 緯度1度あたりkm
  let best = null, bestDev = Infinity;
  for (let i = 0; i < gpxTrackPoints.length - 1; i++) {
    const a = gpxTrackPoints[i], b = gpxTrackPoints[i + 1];
    if (b.dist < minDist || a.dist > maxDist) continue;
    const ax = (a.lon - lon) * kx, ay = (a.lat - lat) * ky;
    const bx = (b.lon - lon) * kx, by = (b.lat - lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t, py = ay + dy * t;
    const dev = Math.sqrt(px * px + py * py);
    if (dev < bestDev) {
      bestDev = dev;
      best = { dist: a.dist + (b.dist - a.dist) * t, deviationKm: dev };
    }
  }
  return best;
}

function matchPositionToRoute(lat, lon, lastDist, accuracyM) {
  if (gpxTrackPoints.length === 0) return null;
  const totalDist = gpxTrackPoints[gpxTrackPoints.length - 1].dist;
  // GPS精度が悪い時は許容距離を広げる（最大600m）
  const acceptKm = Math.max(GPS_MAX_MATCH_DIST_KM, Math.min(0.6, (accuracyM || 0) * 2 / 1000));

  // 1) 直前距離の周辺を優先（往路/復路の取り違え防止）
  if (lastDist !== null && !isNaN(lastDist)) {
    const near = nearestOnRoute(lat, lon, lastDist - GPS_SEARCH_WINDOW_KM, lastDist + GPS_SEARCH_WINDOW_KM);
    if (near && near.deviationKm <= acceptKm) return near;
  }
  // 2) 全体を探索（現在距離の入力が古い・寄り道中でも拾えるように）
  const whole = nearestOnRoute(lat, lon, 0, totalDist);
  if (whole && whole.deviationKm <= Math.max(acceptKm, GPS_FAR_MATCH_DIST_KM)) return whole;
  // 採用不可。ただし「どれくらい離れていたか」は呼び出し側で表示できるよう返す
  return whole ? { dist: null, deviationKm: whole.deviationKm } : null;
}

function setGpsButtonState(state) {
  // state: "idle" | "fetching" | "error"
  gpsTrackBtn.classList.remove("active", "searching");
  if (state === "fetching") gpsTrackBtn.classList.add("searching");
  else if (state === "error") gpsTrackBtn.classList.add("error-flash");
}

// 📍ボタンを押した時だけGPSを取得する（常時監視はしないため電池消耗を抑えられる）
// 1回だけの取得だと粗い位置が返ることがあるため、数秒間だけ監視して
// 精度の良い位置が取れたら確定する（最大10秒、取れなければ最良の位置を使う）。
function fetchGpsDistanceOnce(silent) {
  if (gpsIsFetching) return; // 取得中は多重実行しない
  if (gpxTrackPoints.length === 0) { if (!silent) alert("GPSで距離を取得するには、先にGPX/KMZファイルを読み込んでください。"); return; }
  if (!navigator.geolocation) { if (!silent) alert("この端末・ブラウザは位置情報の取得に対応していません。"); return; }

  gpsIsFetching = true;
  gpsLastFetchAt = Date.now();
  setGpsButtonState("fetching");

  const seedDist = parseFloat(distance.value);
  const lastDistForMatching = isNaN(seedDist) ? gpsLastMatchedDist : seedDist;

  let bestPos = null;
  let finished = false;
  const startedAt = Date.now();

  function finish(pos) {
    if (finished) return;
    finished = true;
    navigator.geolocation.clearWatch(watchId);
    clearTimeout(timerId);
    gpsIsFetching = false;

    if (!pos) {
      setGpsButtonState("error");
      setTimeout(() => setGpsButtonState("idle"), 1500);
      if (!silent) alert("GPS位置情報の取得に失敗しました。電波状況の良い場所で再度お試しください。");
      return;
    }
    const matched = matchPositionToRoute(pos.coords.latitude, pos.coords.longitude, lastDistForMatching, pos.coords.accuracy);
    if (!matched || matched.dist === null) {
      setGpsButtonState("error");
      setTimeout(() => setGpsButtonState("idle"), 1500);
      const devText = matched ? "（ルートから約" + Math.round(matched.deviationKm * 1000) + "m離れています）" : "";
      if (!silent) alert("現在地がルートから離れているため、距離を更新できませんでした。" + devText);
      return;
    }
    gpsLastMatchedDist = matched.dist;
    try { localStorage.setItem("lastGpsPos", JSON.stringify({ lat: pos.coords.latitude, lon: pos.coords.longitude })); } catch (e) {}
    distance.value = matched.dist.toFixed(1);
    persistInputs();
    exitZoomView();
    update(true);
    setGpsButtonState("idle");
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      if (!bestPos || pos.coords.accuracy < bestPos.coords.accuracy) bestPos = pos;
      const elapsedMs = Date.now() - startedAt;
      // 精度25m以下なら即確定。50m以下で3秒経過でも確定（走行中は待たせない）
      if (pos.coords.accuracy <= 25 || (pos.coords.accuracy <= 50 && elapsedMs >= 3000)) {
        finish(bestPos);
      }
    },
    (err) => {
      // 途中でエラーになっても、既に位置が取れていればそれを使う
      if (bestPos) finish(bestPos);
      else if (err.code === err.PERMISSION_DENIED) finish(null);
      // それ以外（一時的な取得失敗）はタイムアウトまで待つ
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
  const timerId = setTimeout(() => finish(bestPos), 10000);
}

gpsTrackBtn.addEventListener("click", () => { fetchGpsDistanceOnce(false); });

// アプリが画面に表示されたタイミングで現在距離を自動取得する。
// 地図アプリと切り替えながら使う想定で、ボタン操作なしに最新距離が表示される。
// 失敗してもアラートは出さず、手入力の距離をそのまま残す。
function maybeAutoFetchGpsDistance(force) {
  if (!autoGpsToggle.checked) return;
  if (document.hidden) return;
  if (gpxTrackPoints.length === 0) return;
  if (gpsIsFetching) return;
  if (document.activeElement === distance) return; // 手入力中は上書きしない
  if (menuContent.classList.contains("open")) return; // 設定中は取得しない
  if (!force && Date.now() - gpsLastFetchAt < 15000) return; // 連続表示での連打防止
  fetchGpsDistanceOnce(true);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) maybeAutoFetchGpsDistance(false);
});
window.addEventListener("focus", () => maybeAutoFetchGpsDistance(false));
window.addEventListener("pageshow", () => maybeAutoFetchGpsDistance(false));

// 日の出・日没時刻（NOAA近似式、通信不要）
function calcSunTimes(date, lat, lon) {
  const rad = Math.PI / 180;
  const start = new Date(date.getFullYear(), 0, 0);
  const doy = Math.floor((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86400000);
  const lngHour = lon / 15;
  function calc(isSunrise) {
    const t = doy + ((isSunrise ? 6 : 18) - lngHour) / 24;
    const M = (0.9856 * t) - 3.289;
    let L = M + (1.916 * Math.sin(M * rad)) + (0.020 * Math.sin(2 * M * rad)) + 282.634;
    L = ((L % 360) + 360) % 360;
    let RA = Math.atan(0.91764 * Math.tan(L * rad)) / rad;
    RA = ((RA % 360) + 360) % 360;
    RA += (Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90);
    RA /= 15;
    const sinDec = 0.39782 * Math.sin(L * rad);
    const cosDec = Math.cos(Math.asin(sinDec));
    const cosH = (Math.cos(90.833 * rad) - (sinDec * Math.sin(lat * rad))) / (cosDec * Math.cos(lat * rad));
    if (cosH > 1 || cosH < -1) return null;
    let H = isSunrise ? 360 - Math.acos(cosH) / rad : Math.acos(cosH) / rad;
    H /= 15;
    const T = H + RA - (0.06571 * t) - 6.622;
    let UT = T - lngHour;
    UT = ((UT % 24) + 24) % 24;
    const local = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) + UT * 3600000);
    return local;
  }
  return { sunrise: calc(true), sunset: calc(false) };
}

let lastSunsetKey = "";
function updateSunsetTile(now, currentDist) {
  const el = document.getElementById("sunset");
  const titleEl = document.getElementById("sunsetTitle");
  if (!el || !titleEl) return;
  // 位置：ルート上の現在地点 → 最後のGPS位置 → 大和高田（自宅付近）
  let lat = 34.5157519, lon = 135.7374033;
  if (gpxTrackPoints.length > 0) {
    let p = gpxTrackPoints[gpxTrackPoints.length - 1];
    for (let i = 0; i < gpxTrackPoints.length; i++) {
      if (gpxTrackPoints[i].dist >= currentDist) { p = gpxTrackPoints[i]; break; }
    }
    if (p && isFinite(p.lat) && isFinite(p.lon)) { lat = p.lat; lon = p.lon; }
  } else {
    try {
      const saved = JSON.parse(localStorage.getItem("lastGpsPos") || "null");
      if (saved && isFinite(saved.lat)) { lat = saved.lat; lon = saved.lon; }
    } catch (e) {}
  }
  const key = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate() + "|" +
    lat.toFixed(2) + "|" + lon.toFixed(2) + "|" + now.getHours() + ":" + now.getMinutes();
  if (key === lastSunsetKey) return;
  lastSunsetKey = key;
  const { sunrise, sunset } = calcSunTimes(now, lat, lon);
  const fmt = d => String(d.getHours()).padStart(2, '0') + ":" + String(d.getMinutes()).padStart(2, '0');
  const diffText = ms => {
    const totalMin = Math.round(Math.abs(ms) / 60000);
    return Math.floor(totalMin / 60) + "時間" + String(totalMin % 60).padStart(2, '0') + "分";
  };
  if (!sunrise || !sunset) { el.innerText = "--"; return; }
  if (now < sunrise) {
    titleEl.innerText = "日の出まで（" + fmt(sunrise) + "）";
    el.innerText = "あと" + diffText(sunrise - now);
  } else if (now < sunset) {
    titleEl.innerText = "日没まで（" + fmt(sunset) + "）";
    el.innerText = "あと" + diffText(sunset - now);
  } else {
    titleEl.innerText = "日没後（" + fmt(sunset) + "）";
    el.innerText = diffText(now - sunset) + "経過";
  }
}

function getGpxGainAtDistance(dist) {
  if (gpxTrackPoints.length === 0) return 0;
  if (dist <= 0) return 0;
  for (let i = 0; i < gpxTrackPoints.length; i++) {
    if (gpxTrackPoints[i].dist >= dist) return gpxTrackPoints[i].gain;
  }
  return gpxTrackPoints[gpxTrackPoints.length - 1].gain;
}

function getGpxElevationAtDistance(dist) {
  if (gpxTrackPoints.length === 0) return null;
  for (let i = 0; i < gpxTrackPoints.length; i++) {
    if (gpxTrackPoints[i].dist >= dist) {
      // 前後2点で線形補間してより正確な標高を返す
      if (i === 0) return Math.round(gpxTrackPoints[0].ele);
      const p0 = gpxTrackPoints[i - 1], p1 = gpxTrackPoints[i];
      const t = (p1.dist > p0.dist) ? (dist - p0.dist) / (p1.dist - p0.dist) : 0;
      return Math.round(p0.ele + (p1.ele - p0.ele) * t);
    }
  }
  return Math.round(gpxTrackPoints[gpxTrackPoints.length - 1].ele);
}

function loadSavedListsDropdown() {
  const savedData = localStorage.getItem("customBRMDataSets3");
  let lists = savedData ? JSON.parse(savedData) : {};
  savedListsSelect.innerHTML = "";
  const keys = Object.keys(lists);
  if (keys.length === 0) {
    const opt = document.createElement("option"); opt.value = ""; opt.innerText = "-- 保存データがありません --"; savedListsSelect.appendChild(opt); return;
  }
  const defaultOpt = document.createElement("option"); defaultOpt.value = ""; defaultOpt.innerText = "-- リストを選択して呼び出し --"; savedListsSelect.appendChild(defaultOpt);
  keys.forEach(key => { const opt = document.createElement("option"); opt.value = key; opt.innerText = key; savedListsSelect.appendChild(opt); });
}

saveBtn.addEventListener("click", () => {
  const name = saveName.value.trim(); if (!name) { alert("保存する名前を入力してください。"); return; }
  const savedData = localStorage.getItem("customBRMDataSets3"); let lists = savedData ? JSON.parse(savedData) : {};
  if (lists[name] && !confirm("「" + name + "」は既に保存されています。上書きしますか？")) { return; }
  lists[name] = { pc: pcInput.value.trim(), shop: shopInput.value.trim() };
  localStorage.setItem("customBRMDataSets3", JSON.stringify(lists));
  saveName.value = ""; loadSavedListsDropdown(); alert("セット「" + name + "」を保存しました。");
});

savedListsSelect.addEventListener("change", () => {
  const selectedName = savedListsSelect.value; if (!selectedName) return;
  const savedData = localStorage.getItem("customBRMDataSets3"); let lists = savedData ? JSON.parse(savedData) : {};
  if (lists[selectedName]) {
    const data = lists[selectedName]; pcInput.value = data.pc || ""; shopInput.value = data.shop || "";
    isPcUserNavigating = false; isShopUserNavigating = false; persistInputs(); update(true); alert("「" + selectedName + "」のデータを読み込みました。");
  }
});

deleteBtn.addEventListener("click", () => {
  const selectedName = savedListsSelect.value; if (!selectedName) { alert("削除したいリストを選択してください。"); return; }
  if (confirm("リスト「" + selectedName + "」を削除してもよろしいですか？")) {
    const savedData = localStorage.getItem("customBRMDataSets3"); let lists = savedData ? JSON.parse(savedData) : {};
    delete lists[selectedName]; localStorage.setItem("customBRMDataSets3", JSON.stringify(lists));
    loadSavedListsDropdown(); alert("削除しました。");
  }
});

const BACKUP_KEYS = ["startTime", "brm", "distance", "pcList3", "shopList3", "customBRMDataSets3", "shopToggleState", "mapDblClickState", "convenienceBtnState", "autoGpsState", "eleCalcVersion", "layoutMode", "blockOrder_a", "blockOrder_b", "blockOrder_c", "blockOrder_current", "pcArrivalSpeed", "blockScales", "itemVisibility", "tileVisCustomized", "savedLayouts", "gpxTrackPoints"];

exportBtn.addEventListener("click", () => {
  const backupData = {};
  BACKUP_KEYS.forEach(key => { const v = localStorage.getItem(key); if (v !== null) backupData[key] = v; });
  const now = new Date();
  const stamp = now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') + "_" + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
  const filename = "brm_pace_manager_backup_" + stamp + ".json";
  const content = JSON.stringify(backupData, null, 2);
  if (window.AndroidBridge && window.AndroidBridge.saveTextFile) {
    // APK版: ネイティブ側でダウンロードフォルダに保存する
    window.AndroidBridge.saveTextFile(filename, content);
    return;
  }
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  alert("バックアップファイルを書き出しました。");
});

importBtn.addEventListener("click", () => { importFileInput.click(); });

importFileInput.addEventListener("change", (e) => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      const validKeys = Object.keys(parsed).filter(k => BACKUP_KEYS.includes(k));
      if (validKeys.length === 0) { alert("このファイルには有効なバックアップデータが見つかりませんでした。"); return; }
      if (!confirm("現在の設定・リストをすべて上書きして読み込みます。よろしいですか？")) return;
      validKeys.forEach(key => { localStorage.setItem(key, parsed[key]); });

      startTime.value = localStorage.getItem("startTime") || "";
      brm.value = localStorage.getItem("brm") || "200,13.5";
      distance.value = localStorage.getItem("distance") || "";
      pcInput.value = localStorage.getItem("pcList3") || "";
      shopInput.value = localStorage.getItem("shopList3") || "";

      try {
        const cachedGpx = localStorage.getItem("gpxTrackPoints");
        gpxTrackPoints = cachedGpx ? JSON.parse(cachedGpx) : [];
      } catch(e) { gpxTrackPoints = []; }
      if (gpxTrackPoints.length >= 2 && localStorage.getItem("eleCalcVersion") !== "2") {
        recalcElevationGain();
      }

      const toggleState = localStorage.getItem("shopToggleState");
      shopToggle.checked = toggleState !== "false";
      document.body.classList.toggle("shop-off", !shopToggle.checked);
      shopCard.style.display = shopToggle.checked ? "block" : "none";

      const dblClickState = localStorage.getItem("mapDblClickState");
      mapDblClickToggle.checked = dblClickState !== "false";

      autoGpsToggle.checked = localStorage.getItem("autoGpsState") !== "false";
      applyLayout(localStorage.getItem("layoutMode") || "a");
      if (window.__applyBlockScales) window.__applyBlockScales();
      if (window.__applyVisibility) window.__applyVisibility();
      const convState = localStorage.getItem("convenienceBtnState");
      convenienceBtnToggle.checked = convState !== "false";
      convenienceBtnWrapper.style.display = convenienceBtnToggle.checked ? "block" : "none";

      isPcUserNavigating = false; isShopUserNavigating = false;
      loadSavedListsDropdown();
      update(true);
      alert("バックアップを読み込みました。");
    } catch (err) {
      alert("ファイルの読み込みに失敗しました。");
    } finally {
      importFileInput.value = "";
    }
  };
  reader.readAsText(file);
});

let pcArrivalSpeedKmh = parseInt(localStorage.getItem("pcArrivalSpeed") || "17", 10);
if (![15,16,17,18,19,20].includes(pcArrivalSpeedKmh)) pcArrivalSpeedKmh = 17;
document.getElementById("pcArrivalBox").addEventListener("click", () => {
  const speeds = [15, 16, 17, 18, 19, 20];
  pcArrivalSpeedKmh = speeds[(speeds.indexOf(pcArrivalSpeedKmh) + 1) % speeds.length];
  localStorage.setItem("pcArrivalSpeed", String(pcArrivalSpeedKmh));
  updateDisplayOnly();
});

pcPrevBtn.addEventListener("click", () => { if (globalPCList.length === 0) return; if (pcDisplayIdx > 0) { isPcUserNavigating = true; pcDisplayIdx--; renderGraphScale(getCourseDistance()); updateDisplayOnly(); } });
pcNextBtn.addEventListener("click", () => { if (globalPCList.length === 0) return; if (pcDisplayIdx < globalPCList.length - 1) { isPcUserNavigating = true; pcDisplayIdx++; renderGraphScale(getCourseDistance()); updateDisplayOnly(); } });
shopPrevBtn.addEventListener("click", () => { if (globalShopList.length === 0) return; if (shopDisplayIdx > 0) { isShopUserNavigating = true; shopDisplayIdx--; renderGraphScale(getCourseDistance()); updateDisplayOnly(); } });
shopNextBtn.addEventListener("click", () => { if (globalShopList.length === 0) return; if (shopDisplayIdx < globalShopList.length - 1) { isShopUserNavigating = true; shopDisplayIdx++; renderGraphScale(getCourseDistance()); updateDisplayOnly(); } });

function formatArrivalDate(targetDate, startStr) {
  if (!startStr) return "--:--"; const start = new Date(startStr); const hrs = String(targetDate.getHours()).padStart(2, '0'); const mins = String(targetDate.getMinutes()).padStart(2, '0');
  const time = hrs + ":" + mins;
  const dayDiff = Math.floor((new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate()) -
    new Date(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000);
  if (dayDiff === 0) return time;
  const dow = ["日", "月", "火", "水", "木", "金", "土"][targetDate.getDay()];
  const label = dayDiff === 1 ? "翌" + dow : "+" + dayDiff + "日" + dow;
  return '<span class="day-badge">' + label + '</span>' + time;
}

// ★今回の調整対象：表示HTML構築処理 (括弧の削除)
function updateDisplayOnly() {
  const currentDist = parseFloat(distance.value) || 0;
  let startReady = false; let start = null; if (startTime.value) { start = new Date(startTime.value); if (!isNaN(start.getTime())) startReady = true; }

  const currentGain = getGpxGainAtDistance(currentDist);

  if (globalPCList.length > 0 && pcDisplayIdx !== -1) {
    const selectedPC = globalPCList[pcDisplayIdx]; const diffDist = selectedPC.dist - currentDist;
    let prefix = (pcDisplayIdx === pcAutoTrackIdx) ? "次: " : (pcDisplayIdx < pcAutoTrackIdx ? "通過: " : "先々: ");
    document.getElementById("pcLabel").innerText = prefix + selectedPC.id + " " + selectedPC.name + "（" + selectedPC.dist.toFixed(1) + "km）";
    
    let gainStr = "--m";
    if (gpxTrackPoints.length > 0) {
      const pcGain = getGpxGainAtDistance(selectedPC.dist);
      const remGain = Math.max(0, Math.round(pcGain - currentGain));
      gainStr = remGain + "m";
    }
    // 【修正】（獲得標高 ○○m）の「（）」を削除しました
    pcRemainDist.innerHTML = diffDist >= 0 
      ? `残り ${diffDist.toFixed(1)} km<span class="ele-small">獲得標高 ${gainStr}</span>` 
      : `通過後 ${Math.abs(diffDist).toFixed(1)} km<span class="ele-small">獲得標高 --m</span>`;
    
    [15, 16, 17, 18, 19, 20].forEach(speed => {
      const el = document.getElementById("pc_sp" + speed);
      if (startReady) { el.innerHTML = formatArrivalDate(new Date(start.getTime() + (selectedPC.dist / speed) * 3600000), startTime.value); } else { el.innerText = "--:--"; }
    });
    document.getElementById("pcArrivalSpeed").innerText = pcArrivalSpeedKmh;
    document.getElementById("pcArrivalTime").innerHTML = startReady
      ? formatArrivalDate(new Date(start.getTime() + (selectedPC.dist / pcArrivalSpeedKmh) * 3600000), startTime.value)
      : "--:--";
  } else {
    document.getElementById("pcLabel").innerText = "次: ゴール"; pcRemainDist.innerHTML = '残り 0.0 km<span class="ele-small">獲得標高 --m</span>'; ["15","16","17","18","19","20"].forEach(s => document.getElementById("pc_sp" + s).innerText = "--:--");
    document.getElementById("pcArrivalTime").innerText = "--:--";
  }

  if (shopToggle.checked && globalShopList.length > 0 && shopDisplayIdx !== -1) {
    const selectedShop = globalShopList[shopDisplayIdx]; const diffDist = selectedShop.dist - currentDist;
    let prefix = (shopDisplayIdx === shopAutoTrackIdx) ? "次休憩: " : (shopDisplayIdx < shopAutoTrackIdx ? "通過休憩: " : "先々休憩: ");
    document.getElementById("shopLabel").innerText = prefix + selectedShop.id + " " + selectedShop.name + "（" + selectedShop.dist.toFixed(1) + "km）";
    
    let gainStr = "--m";
    if (gpxTrackPoints.length > 0) {
      const shopGain = getGpxGainAtDistance(selectedShop.dist);
      const remGain = Math.max(0, Math.round(shopGain - currentGain));
      gainStr = remGain + "m";
    }
    // 【修正】（獲得標高 ○○m）の「（）」を削除しました
    shopRemainDist.innerHTML = diffDist >= 0 
      ? `残り ${diffDist.toFixed(1)} km<span class="ele-small">獲得標高 ${gainStr}</span>` 
      : `通過後 ${Math.abs(diffDist).toFixed(1)} km<span class="ele-small">獲得標高 --m</span>`;
  } else {
    document.getElementById("shopLabel").innerText = "次休憩: 登録なし"; shopRemainDist.innerHTML = '残り -- km<span class="ele-small">獲得標高 --m</span>';
  }
}

// 現在のズーム段階・パンオフセットに応じた表示範囲[viewStart, viewEnd]を計算する
function getViewRange(targetDistance) {
  if (zoomLevel === 0) return [0, targetDistance];
  const span = zoomBaseEnd - zoomBaseStart;
  let start = zoomBaseStart + zoomPanOffsetKm;
  let end = zoomBaseEnd + zoomPanOffsetKm;
  // スタート以前・ゴール以降へのパンを無効にする
  if (start < 0) { end -= start; start = 0; }
  if (end > targetDistance) { start -= (end - targetDistance); end = targetDistance; if (start < 0) start = 0; }
  if (end <= start) end = start + 0.1;
  return [start, end];
}

let lastGraphRenderKey = "";
function renderGraphScale(targetDistance) {
  if (!targetDistance || targetDistance <= 0) return;

  const [viewStart, viewEnd] = getViewRange(targetDistance);
  // 毎秒の再描画を避ける（電池対策）：表示内容が変わった時だけ描き直す
  const renderKey = [targetDistance.toFixed(2), viewStart.toFixed(2), viewEnd.toFixed(2),
    pcDisplayIdx, shopDisplayIdx, shopToggle.checked, globalPCList.length, globalShopList.length,
    gpxTrackPoints.length, pcInput.value.length, shopInput.value.length].join("|");
  if (renderKey === lastGraphRenderKey) return;
  lastGraphRenderKey = renderKey;
  const viewSpan = viewEnd - viewStart;

  // START/GOALラベルは横ずれなし（左端=0%・右端=100%）なので、
  // グラフ本体（標高SVG・進捗バー）は端から端まで100%幅で使用する
  graphScale.style.setProperty("--graph-left", "0%");
  graphScale.style.setProperty("--graph-width", "100%");

  // 簡易工程図：ズーム中は表示範囲(viewStart〜viewEnd)、非ズーム時はGPXの実測距離全体を使って描画する
  if (zoomLevel !== 0) {
    renderElevationProfile(viewStart, viewEnd);
  } else {
    const actualTotalDist = gpxTrackPoints.length > 0 ? gpxTrackPoints[gpxTrackPoints.length - 1].dist : targetDistance;
    renderElevationProfile(0, actualTotalDist > 0 ? actualTotalDist : targetDistance);
  }

  const items = graphScale.querySelectorAll(".scale-point"); items.forEach(el => el.remove());

  // STARTラベル（左揃え・1.25em左にずれ）＋START地点の標高を上に表示
  const startEle = getGpxElevationAtDistance(viewStart);
  const startEleHtml = startEle !== null ? `<span class="neutral-ele">${startEle}m</span><br>` : "";
  const startLabel = viewStart <= 0.01 ? "START" : viewStart.toFixed(1) + "km";
  createScalePoint(0, startEleHtml + startLabel, "neutral-type start-label", "2px", null);

  // GOALラベル（右揃え・1.25em右にずれ）
  const goalEle = getGpxElevationAtDistance(viewEnd);
  const goalEleHtml = goalEle !== null ? `<span class="neutral-ele">${goalEle}m</span><br>` : "";
  const goalLabel = viewEnd >= targetDistance - 0.01 ? "GOAL" : viewEnd.toFixed(1) + "km";
  createScalePoint(100, goalEleHtml + goalLabel, "neutral-type goal-label", "2px", null);

  // 中間ポイントは表示範囲の中間地点（距離＋標高を表示）
  const midDist = (viewStart + viewEnd) / 2;
  if (midDist > viewStart + 0.5 && midDist < viewEnd - 0.5) {
    const midPct = ((midDist - viewStart) / viewSpan) * 100;
    const midEle = getGpxElevationAtDistance(midDist);
    const midEleHtml = midEle !== null ? `<span class="mid-ele">${midEle}m</span><br>` : "";
    createScalePoint(midPct, midEleHtml + midDist.toFixed(1) + "km", "mid-type", "2px", null);
  }

  let lastPctPC = -999; let useUpperRowPC = false;
  globalPCList.forEach((p, idx) => {
    if (p.dist < targetDistance && p.dist >= viewStart - 0.001 && p.dist <= viewEnd + 0.001) {
      const pct = ((p.dist - viewStart) / viewSpan) * 100; let label = String(p.id).split(/[\s,，、]/)[0]; if (label.length > 6) { label = label.substring(0, 4); }
      if (pct - lastPctPC < 4.5) { useUpperRowPC = !useUpperRowPC; } else { useUpperRowPC = false; }
      let typeClass = "pc-type " + (useUpperRowPC ? "pc-type-row1" : "pc-type-row0"); if (idx === pcDisplayIdx) typeClass += " active-pc";
      createScalePoint(pct, label, typeClass, useUpperRowPC ? "1px" : "10px", null); lastPctPC = pct;
    }
  });
  if (shopToggle.checked) {
    let lastPctShop = -999; let useLowerRowShop = false;
    globalShopList.forEach((s, idx) => {
      if (s.dist < targetDistance && s.dist >= viewStart - 0.001 && s.dist <= viewEnd + 0.001) {
        const pct = ((s.dist - viewStart) / viewSpan) * 100; let label = String(s.id).split(/[\s,，、]/)[0]; if (label.length > 6) { label = label.substring(0, 4); }
        if (pct - lastPctShop < 4.5) { useLowerRowShop = !useLowerRowShop; } else { useLowerRowShop = false; }
        let typeClass = "shop-type " + (useLowerRowShop ? "shop-type-row1" : "shop-type-row0"); if (idx === shopDisplayIdx) typeClass += " active-shop";
        createScalePoint(pct, label, typeClass, null, useLowerRowShop ? "1px" : "10px"); lastPctShop = pct;
      }
    });
  }
}

function createScalePoint(leftPct, label, className, topStyle, bottomStyle) {
  const div = document.createElement("div"); div.className = "scale-point " + className; div.style.left = leftPct + "%"; div.innerHTML = label;
  if (topStyle !== null) div.style.top = topStyle; if (bottomStyle !== null) div.style.bottom = bottomStyle; graphScale.appendChild(div);
}

// 進捗バー（とその周辺）のタップで、全体表示→前2km+後38km(計40km)→前2km+後18km(計20km)→全体表示...の3段階を循環する
function cycleZoomLevel() {
  const targetDistance = getCourseDistance();
  zoomLevel = (zoomLevel + 1) % 3;
  zoomPanOffsetKm = 0;
  if (zoomLevel !== 0) {
    const currentDist = parseFloat(distance.value) || 0;
    const afterKm = ZOOM_LEVEL_AFTER_KM[zoomLevel];
    zoomBaseStart = Math.max(0, currentDist - ZOOM_BEFORE_KM);
    zoomBaseEnd = currentDist + afterKm;
  }
  renderGraphScale(targetDistance);
}

// 現在距離の更新や残り距離のダブルクリックなど、全体表示に戻すべき操作で呼び出す
function exitZoomView() {
  if (zoomLevel !== 0) { zoomLevel = 0; zoomPanOffsetKm = 0; return true; }
  return false;
}

// 簡易工程図：GPXの標高データを使い、指定した距離範囲(viewStart〜viewEnd)を0%〜100%に正規化して
// 既存のSTART/GOALグラフ枠（graph-scale-container）の背面いっぱいに勾配プロファイルを描画する
function renderElevationProfile(viewStart, viewEnd) {
  if (!elevationSvg) return;
  if (gpxTrackPoints.length === 0 || viewEnd <= viewStart) { elevationSvg.innerHTML = ""; return; }

  const W = 1000, H = 100;

  let minEle = Infinity, maxEle = -Infinity;
  for (let i = 0; i < gpxTrackPoints.length; i++) {
    const e = gpxTrackPoints[i].ele;
    if (e < minEle) minEle = e; if (e > maxEle) maxEle = e;
  }
  if (!isFinite(minEle) || !isFinite(maxEle) || maxEle <= minEle) { maxEle = minEle + 1; }

  // 表示範囲(viewStart〜viewEnd)に含まれる点を抽出する（境界の前後を補完するため一点ずつ余分に含める）
  let inRange = [];
  for (let i = 0; i < gpxTrackPoints.length; i++) {
    const p = gpxTrackPoints[i];
    if (p.dist < viewStart) { inRange = [p]; continue; }
    inRange.push(p);
    if (p.dist > viewEnd) break;
  }
  if (inRange.length < 2) { elevationSvg.innerHTML = ""; return; }

  const rangeSpan = viewEnd - viewStart;
  // 描画負荷軽減のため、範囲内の点数が多い場合は最大200点程度にダウンサンプリングする
  const step = Math.max(1, Math.floor(inRange.length / 200));
  let pts = [];
  for (let i = 0; i < inRange.length; i += step) {
    const p = inRange[i];
    const x = Math.min(W, Math.max(0, ((p.dist - viewStart) / rangeSpan) * W));
    const y = H - ((p.ele - minEle) / (maxEle - minEle)) * H;
    pts.push(x.toFixed(1) + "," + y.toFixed(1));
  }
  const lastP = inRange[inRange.length - 1];
  const lastX = Math.min(W, Math.max(0, ((lastP.dist - viewStart) / rangeSpan) * W));
  const lastY = H - ((lastP.ele - minEle) / (maxEle - minEle)) * H;
  const lastPtStr = lastX.toFixed(1) + "," + lastY.toFixed(1);
  if (pts[pts.length - 1] !== lastPtStr) pts.push(lastPtStr);
  if (pts.length < 2) { elevationSvg.innerHTML = ""; return; }

  const lineD = "M " + pts.join(" L ");
  const lastX2 = pts[pts.length - 1].split(",")[0];
  const firstX2 = pts[0].split(",")[0];
  const areaD = lineD + ` L ${lastX2},${H} L ${firstX2},${H} Z`;

  elevationSvg.innerHTML = `<path d="${areaD}" class="elevation-area"></path><path d="${lineD}" class="elevation-line"></path>`;
}

function parseTextList(textData, isPCMode = false) {
  if (!textData) return [];
  const lines = textData.split("\n").filter(line => line.trim() !== ""); const tempResult = [];
  for (let line of lines) {
    const columns = line.split(/[,,、，]/).map(c => c.trim()); if (columns.length < 2) continue;
    let idOrName = columns[0]; let secondVal = columns[1]; let distStr = ""; let finalName = "";
    if (isPCMode) { if (columns.length >= 3) { distStr = columns[2]; finalName = secondVal; } else { distStr = secondVal; finalName = idOrName; } } else { distStr = secondVal; finalName = idOrName; }
    const itemDist = parseFloat(distStr.replace(/[^\d.]/g, "")); if (!isNaN(itemDist)) { tempResult.push({ rawId: idOrName, name: finalName, dist: itemDist }); }
  }
  tempResult.sort((a, b) => a.dist - b.dist); let genericCounter = 0;
  return tempResult.map(item => {
    let finalId = "";
    if (isPCMode) {
      let cleanId = toHalfWidthAlphaNum(item.rawId);
      if (cleanId.includes("PC")) { finalId = cleanId.match(/PC\d+/)?.[0] || cleanId; } else if (cleanId.includes("GOAL") || cleanId.includes("FINISH")) { finalId = "GOAL"; } else { finalId = circleNumbers[genericCounter] || `（${genericCounter + 1}）`; genericCounter++; }
    } else { finalId = circleNumbers[genericCounter] || `（${genericCounter + 1}）`; genericCounter++; }
    return { id: finalId, name: item.name, dist: item.dist };
  });
}

function persistInputs() {
  localStorage.setItem("startTime", startTime.value); localStorage.setItem("brm", brm.value); localStorage.setItem("distance", distance.value); localStorage.setItem("pcList3", pcInput.value); localStorage.setItem("shopList3", shopInput.value);
}

function update(isDistanceOrInputChanged = false) {
  const now = new Date(); const clockStr = String(now.getHours()).padStart(2, '0') + ":" + String(now.getMinutes()).padStart(2, '0') + ":" + String(now.getSeconds()).padStart(2, '0');
  document.getElementById("currentTime").innerText = clockStr;
  const headerClock = document.getElementById("headerClock");
  if (headerClock) headerClock.innerText = clockStr;
  const currentDist = parseFloat(distance.value) || 0; 
  if (pcInput.value !== lastPcInputText) { globalPCList = parseTextList(pcInput.value, true); lastPcInputText = pcInput.value; }
  if (shopInput.value !== lastShopInputText) { globalShopList = parseTextList(shopInput.value, false); lastShopInputText = shopInput.value; }
  const { limitHours } = getNominalBrm();
  const targetDistance = getCourseDistance();
  const [viewStart, viewEnd] = getViewRange(targetDistance);
  let progressPct = (viewEnd > viewStart) ? Math.min(100, Math.max(0, ((currentDist - viewStart) / (viewEnd - viewStart)) * 100)) : 0; 
  graphBar.style.width = progressPct + "%";

  let detectedPcIdx = globalPCList.length > 0 ? globalPCList.length - 1 : -1;
  for (let i = 0; i < globalPCList.length; i++) { if (globalPCList[i].dist > currentDist) { detectedPcIdx = i; break; } }
  pcAutoTrackIdx = detectedPcIdx; if (isDistanceOrInputChanged || !isPcUserNavigating || pcDisplayIdx === -1 || pcDisplayIdx >= globalPCList.length) { if (isDistanceOrInputChanged) isPcUserNavigating = false; pcDisplayIdx = pcAutoTrackIdx; }

  let detectedShopIdx = globalShopList.length > 0 ? globalShopList.length - 1 : -1;
  for (let i = 0; i < globalShopList.length; i++) { if (globalShopList[i].dist > currentDist) { detectedShopIdx = i; break; } }
  shopAutoTrackIdx = detectedShopIdx; if (isDistanceOrInputChanged || !isShopUserNavigating || shopDisplayIdx === -1 || shopDisplayIdx >= globalShopList.length) { if (isDistanceOrInputChanged) isShopUserNavigating = false; shopDisplayIdx = shopAutoTrackIdx; }

  renderGraphScale(targetDistance); updateDisplayOnly();
  document.getElementById("profileCurrent").innerText = currentDist.toFixed(1);
  document.getElementById("profileRemain").innerText = Math.max(0, targetDistance - currentDist).toFixed(1);
  document.getElementById("profileTotal").innerText = targetDistance.toFixed(1);
  updateSunsetTile(now, currentDist);
  const remainGainEl = document.getElementById("remainGain");
  if (remainGainEl) {
    if (gpxTrackPoints.length > 0) {
      const totalGain = gpxTrackPoints[gpxTrackPoints.length - 1].gain;
      const remainGain = Math.max(0, Math.round(totalGain - getGpxGainAtDistance(currentDist)));
      remainGainEl.innerText = remainGain + " m";
      remainGainEl.title = "全体 " + Math.round(totalGain) + "m";
    } else {
      remainGainEl.innerText = "--";
    }
  }
  if (startTime.value) {
    const st = new Date(startTime.value);
    if (!isNaN(st.getTime())) {
      const limit = new Date(st.getTime() + limitHours * 3600000);
      document.getElementById("limitClock").innerText =
        String(limit.getHours()).padStart(2, '0') + ":" + String(limit.getMinutes()).padStart(2, '0');
    }
  }
  const actualInfoEl = document.getElementById("actualDistanceInfo");
  if (actualInfoEl) {
    const { nominalDistance } = getNominalBrm();
    actualInfoEl.innerText = Math.abs(targetDistance - nominalDistance) >= 0.05
      ? "実距離 " + targetDistance.toFixed(1) + "km で計算中"
      : "";
  }
  if (!startTime.value) return; let start = new Date(startTime.value);
  if (isNaN(start.getTime())) return;
  if (now < start) {
    document.getElementById("elapsed").innerText = ""; document.getElementById("remainTime").innerText = ""; document.getElementById("gross").innerText = "--";
    document.getElementById("remainDistance").innerText = targetDistance.toFixed(1) + " km"; document.getElementById("finish").innerText = ""; document.getElementById("needSpeed").innerText = "--";
    document.getElementById("saving").innerText = ""; document.getElementById("saving").className = "big-value"; return;
  }
  let elapsed = (now - start) / 1000 / 3600; if (elapsed <= 0 || !distance.value) return;
  const gross = currentDist / elapsed; document.getElementById("elapsed").innerText = Math.floor(elapsed) + "時間" + Math.floor((elapsed - Math.floor(elapsed)) * 60) + "分";
  const totalRemainTime = limitHours - elapsed; document.getElementById("remainTime").innerText = totalRemainTime > 0 ? Math.floor(totalRemainTime) + "時間" + Math.floor((totalRemainTime - Math.floor(totalRemainTime)) * 60) + "分" : "タイムアウト";
  document.getElementById("gross").innerText = gross.toFixed(2) + " km/h"; const remainDist = targetDistance - currentDist; document.getElementById("remainDistance").innerText = Math.max(0, remainDist).toFixed(1) + " km";
  document.getElementById("finish").innerHTML = formatArrivalDate(new Date(start.getTime() + (targetDistance / gross) * 3600000), startTime.value);
  document.getElementById("needSpeed").innerText = (remainDist > 0 && totalRemainTime > 0) ? (remainDist / totalRemainTime).toFixed(1) + " km/h" : "---";
  
  const saving = limitHours - (targetDistance / gross); const savSign = saving >= 0 ? "+" : "-"; const savH = Math.floor(Math.abs(saving)); const savM = Math.floor((Math.abs(saving) % 1) * 60);
  let statusIcon = "🔴", statusClass = "big-value red"; if (saving >= 2) { statusIcon = "🟢"; statusClass = "big-value green"; } else if (saving >= 1) { statusIcon = "🟡"; statusClass = "big-value yellow"; }
  const savingElement = document.getElementById("saving"); savingElement.innerText = statusIcon + " " + savSign + savH + "時間" + savM + "分"; savingElement.className = statusClass;
  document.getElementById("finishSub").innerHTML = document.getElementById("finish").innerHTML;
  document.getElementById("elapsedSub").innerText = document.getElementById("elapsed").innerText;
  document.getElementById("remainSub").innerText = document.getElementById("remainTime").innerText;
}

resetBtn.addEventListener("click", () => {
  if (confirm("すべての設定、リスト、走行データをリセットしますか？")) {
    gpsLastMatchedDist = null;
    localStorage.removeItem("startTime"); localStorage.removeItem("distance"); localStorage.removeItem("pcList3"); localStorage.removeItem("shopList3");
    localStorage.removeItem("convenienceBtnState"); localStorage.removeItem("autoGpsState"); localStorage.removeItem("gpxTrackPoints");
    ["layoutMode", "blockOrder_a", "blockOrder_b", "blockOrder_c", "blockOrder_current", "pcArrivalSpeed", "blockScales", "itemVisibility", "tileVisCustomized", "eleCalcVersion"].forEach(k => localStorage.removeItem(k));
    pcArrivalSpeedKmh = 17; applyLayout("a"); if (window.__applyBlockScales) window.__applyBlockScales(); if (window.__applyVisibility) window.__applyVisibility();
    autoGpsToggle.checked = true;
    gpxTrackPoints = [];
    startTime.value = ""; distance.value = ""; pcInput.value = ""; shopInput.value = ""; saveName.value = ""; tempDistanceValue = ""; graphBar.style.width = "0%";
    ["elapsed", "remainTime", "gross", "remainDistance", "finish", "needSpeed", "saving"].forEach(id => document.getElementById(id).innerText = "--");
    document.getElementById("saving").className = "big-value"; isPcUserNavigating = false; isShopUserNavigating = false; zoomLevel = 0; zoomPanOffsetKm = 0; menuContent.classList.remove("open");
    loadSavedListsDropdown(); savedListsSelect.selectedIndex = 0; shopToggle.checked = true; localStorage.setItem("shopToggleState", "true");
    document.body.classList.remove("shop-off"); shopCard.style.display = "block"; mapDblClickToggle.checked = true; localStorage.setItem("mapDblClickState", "true");
    convenienceBtnToggle.checked = true; convenienceBtnWrapper.style.display = "block";
    update(true); alert("リセットが完了しました。");
  }
});

setInterval(() => update(false), 1000);
distance.addEventListener("input", () => { exitZoomView(); persistInputs(); update(true); });
pcInput.addEventListener("input", () => { persistInputs(); update(true); });
shopInput.addEventListener("input", () => { persistInputs(); update(true); });
startTime.addEventListener("change", () => { persistInputs(); update(false); });
brm.addEventListener("change", () => { persistInputs(); update(false); });
document.addEventListener("resume", () => { update(false); maybeAutoFetchGpsDistance(false); }, false);
loadSavedListsDropdown();
update(true);
setTimeout(() => maybeAutoFetchGpsDistance(false), 800);
