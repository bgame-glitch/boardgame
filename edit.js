// 앱 안에서 게임 정보를 고치는 기능. index.html 의 코드 뒤에 붙어서 동작해요. (EDIT_API = 저장하는 곳 주소)
(() => {
  const STORE = "bg-edit-key";
  let memKey = ""; // 저장소를 못 쓰는 브라우저에서는 열려 있는 동안만 기억
  const getKey = () => { try { return localStorage.getItem(STORE) || memKey; } catch { return memKey; } };
  const setKey = v => { memKey = v; try { v ? localStorage.setItem(STORE, v) : localStorage.removeItem(STORE); } catch {} };
  const MSG = {
    link: "수정용 링크가 바뀌었어요. 새 수정용 링크로 열어주세요.",
    busy: "다른 사람이 저장하는 중이에요. 잠시 뒤 다시 눌러주세요.",
    changed: "그사이 다른 사람이 이 게임을 고쳤어요. 닫고 다시 열어주세요.",
    invalid: "저장할 수 없는 값이 있어요. 위치와 베스트 인원을 확인해주세요.",
  };
  const FAIL = "저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.";

  document.head.insertAdjacentHTML("beforeend", `<style>
    .ed label, .ed .lb { display:block; font-size:13px; color:var(--muted); margin:14px 0 6px; }
    .ed .chips { flex-wrap:wrap; }
    .ed textarea { width:100%; font:inherit; font-size:16px; padding:10px 12px; border:1px solid var(--line); border-radius:10px; background:var(--bg); color:var(--text); }
    .ed .btn, #sheet .edit-btn { width:100%; cursor:pointer; font-family:inherit; }
    .ed .btn.primary { margin-top:16px; }
    .ed .btn:disabled { opacity:.5; }
    .ed .del { background:none; border:none; color:#c0392b; }
    .ed .del.sure { background:#c0392b; color:#fff; }
    .ed .err { color:#c0392b; font-size:14px; min-height:20px; margin-top:10px; }
    .ed .shelf { margin:10px auto 0; }
    .ed .shelf-top, .ed .cell { cursor:pointer; }
    .ed .cell.old { box-shadow:0 0 0 2px var(--loc) inset; }
    .ed .now { color:var(--loc); font-weight:700; }
    #ed-toast { position:fixed; top:16px; left:50%; transform:translateX(-50%); z-index:30; background:var(--accent); color:var(--accent-text); padding:11px 18px; border-radius:12px; font-size:14px; font-weight:600; white-space:nowrap; }
  </style>`);

  function toast(t) {
    document.getElementById("ed-toast")?.remove();
    const d = document.createElement("div"); d.id = "ed-toast"; d.setAttribute("role", "status"); d.textContent = t;
    document.body.appendChild(d); setTimeout(() => d.remove(), 2500);
  }
  const keyOf = x => ({ name: x.name, loc: x.loc, blId: x.blId, best: x.best, owner: x.owner, exp: x.exp });
  const same = (a, b) => JSON.stringify(keyOf(a)) === JSON.stringify(keyOf(b));
  function applyRows(rows) { games = toGames(rows); update(); }
  async function call(body) {
    // text/plain 으로 보내야 구글 쪽에서 막히지 않아요
    const r = await fetch(EDIT_API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ editKey: getKey(), ...body }) });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }

  // 상세 화면에 수정 버튼 달기
  const baseOpen = openSheet;
  openSheet = (x, picked) => {
    baseOpen(x, picked);
    if (!getKey()) return; // 보기용 링크로 연 사람에게는 수정 버튼이 없어요
    const b = document.createElement("button");
    b.className = "btn edit-btn"; b.textContent = "✏️ 수정";
    b.onclick = () => editForm(x);
    sheet.querySelector(".links").appendChild(b);
  };

  function frame(title, html) {
    sheet.innerHTML = `<button class="close" aria-label="닫기">×</button><h2 style="text-align:left"></h2><div class="ed">${html}</div>`;
    sheet.querySelector("h2").textContent = title;
    sheet.querySelector(".close").onclick = closeSheet;
    sheet.scrollTop = 0;
    return s => sheet.querySelector(s);
  }

  function editForm(x) {
    const start = parseLoc(x.loc);
    const st = { room: start ? start.room : "", cell: start ? (start.top ? "위" : cellKey(start)) : "", owner: x.owner, best: x.best };
    const $ = frame(x.name + " 수정", `
      <div class="lb">방</div><div class="chips" id="ed-room"></div>
      <div class="lb">칸 <span class="now" id="ed-now"></span></div><div id="ed-shelf"></div>
      <div class="lb">주인</div><div class="chips" id="ed-owner"></div>
      <div class="lb">베스트 인원</div><div class="chips" id="ed-best"></div>
      <label for="ed-exp">확장 (여러 개면 / 로 나눠 적기)</label><textarea id="ed-exp" rows="2" maxlength="300"></textarea>
      <div class="err" role="alert"></div>
      <button class="btn primary" id="ed-save">저장</button>
      <button class="btn" id="ed-cancel">취소</button>
      <button class="btn del" id="ed-del">이 게임 삭제</button>`);
    $("#ed-exp").value = x.exp;
    const newLoc = () => st.room && st.cell ? st.room + " " + st.cell : "";
    const oldLoc = start ? start.room + " " + (start.top ? "위" : cellKey(start)) : "";
    const fill = (id, list, key, text = v => v) => {
      const box = $(id); box.innerHTML = "";
      list.forEach(v => box.appendChild(chip(text(v), st[key] === v, () => {
        if (key === "room" && st.room !== v) st.cell = "";
        st[key] = v; draw();
      })));
    };
    function draw() {
      fill("#ed-room", Object.keys(SHELVES), "room");
      fill("#ed-owner", uniq([...games.map(g => g.owner), x.owner]), "owner");
      const nums = x.noPlayers ? [] : Array.from({ length: Math.min(x.max, 12) - x.min + 1 }, (_, i) => String(x.min + i));
      fill("#ed-best", [...new Set([...nums, x.best].filter(Boolean)), ""], "best", v => v ? v + "인" : "모름");
      const now = newLoc();
      $("#ed-now").textContent = !st.room ? "방을 먼저 골라주세요" : !st.cell ? "칸을 눌러주세요" : now === oldLoc ? now : (oldLoc ? oldLoc + " → " : "") + now;
      const slot = $("#ed-shelf"); slot.innerHTML = "";
      if (!st.room) return;
      const map = shelfMap(st.room + " A1");
      map.querySelector(".here")?.classList.remove("here");
      const pick = (el, key) => {
        if (st.cell === key) el.classList.add("here");
        else if (oldLoc === st.room + " " + key) el.classList.add("old");
        el.setAttribute("role", "button"); el.tabIndex = 0; el.setAttribute("aria-label", st.room + " " + key);
        el.onclick = () => { st.cell = key; draw(); };
        el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); } };
      };
      pick(map.querySelector(".shelf-top"), "위");
      // shelfMap 은 칸을 A열 위→아래, B열 위→아래 … 순서로 만들어요
      const cells = [...map.querySelectorAll(".cell")]; let i = 0;
      for (let c = 0; c < SHELVES[st.room].cols; c++)
        for (let r = 0; r < rowsOf(SHELVES[st.room], c); r++) pick(cells[i++], String.fromCharCode(65 + c) + (r + 1));
      slot.appendChild(map);
    }
    draw();

    const buttons = () => [...sheet.querySelectorAll(".ed .btn")];
    async function send(body, done) {
      const mine = $(".ed"), err = $(".err");
      buttons().forEach(b => b.disabled = true); err.textContent = "";
      try {
        const r = await call({ key: keyOf(x), ...body });
        if (r.rows) applyRows(r.rows);
        if (r.ok) return done(mine.isConnected && sheetBg.classList.contains("open"));
        if (r.error === "link") setKey("");
        err.textContent = MSG[r.error] || FAIL;
      } catch { err.textContent = FAIL; }
      buttons().forEach(b => b.disabled = false);
    }
    $("#ed-cancel").onclick = () => openSheet(x);
    $("#ed-save").onclick = () => {
      if (st.room && !st.cell) { $(".err").textContent = "책장 그림에서 칸을 눌러주세요."; return; }
      const next = { loc: newLoc(), owner: st.owner, best: st.best, exp: $("#ed-exp").value.replace(/[\r\n]+/g, " ").replace(/\s*,\s*/g, " / ").trim() };
      const old = { loc: oldLoc, owner: x.owner, best: x.best, exp: x.exp }, changes = {};
      Object.keys(next).forEach(k => { if (next[k] !== old[k]) changes[k] = next[k]; });
      if (!Object.keys(changes).length) { openSheet(x); return; }
      send({ action: "save", changes }, open => {
        const want = { ...x, ...changes };
        if (open) openSheet(games.find(g => same(g, want)) || want);
        toast("저장됐어요");
      });
    };
    $("#ed-del").onclick = e => {
      const b = e.currentTarget;
      if (!b.classList.contains("sure")) {
        b.classList.add("sure"); b.textContent = "정말 삭제할까요? 한 번 더 누르면 삭제돼요"; return;
      }
      send({ action: "delete" }, open => { if (open) closeSheet(); toast("삭제했어요"); });
    };
  }

  // 수정용 링크(#edit=…)로 열면 그 열쇠를 기억하고, 주소에서는 지워요 (화면 주소를 복사해 보내도 열쇠가 안 새게)
  async function takeKey() {
    const m = location.hash.match(/^#edit=([\w-]+)$/);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    setKey(m[1]);
    try {
      const r = await call({ action: "check" });
      if (r.error === "link") { setKey(""); toast("예전 수정용 링크예요. 새 링크로 열어주세요"); }
      else if (r.ok) toast("✏️ 수정할 수 있어요");
    } catch {} // 연결이 안 되면 저장할 때 다시 확인해요
  }
  window.addEventListener("hashchange", takeKey);
  takeKey();

  // 먼저 data.csv 목록을 보여주고, 시트의 최신 목록이 오면 바꿔 끼워요
  (async () => {
    const latest = fetch(EDIT_API).then(r => r.json()).catch(() => null);
    for (let i = 0; i < 50 && !games.length; i++) await new Promise(r => setTimeout(r, 100));
    const r = await latest;
    if (r && r.ok && r.rows.length > 1) applyRows(r.rows); // 시트를 못 읽으면 data.csv 목록 그대로
  })();
})();
