/* prepod.js — интерфейс преподавателя: загрузка JSON, список записей, просмотр, оценка */
(function(){
  "use strict";
  var S = window.WB_SCHEMA;
  var CRIT = window.WB_REVIEW_CRITERIA || [];
  var LS_RECORDS = "comm_theory_teacher_records_v1";
  var LS_SELECTED = "comm_theory_teacher_selected_v1";
  var records = [];
  var selectedId = null;
  var apiAvailable = false;
  var $ = function(id){ return document.getElementById(id); };

  function uid(){
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "rec-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }
  function toast(msg, err){
    var t = $("toast");
    t.textContent = msg; t.classList.toggle("err", !!err); t.classList.add("on");
    clearTimeout(t._t); t._t = setTimeout(function(){ t.classList.remove("on"); }, 3400);
  }
  function lsGet(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
  function lsSet(k, v){ try { localStorage.setItem(k, v); return true; } catch(e){ return false; } }
  function lsDel(k){ try { localStorage.removeItem(k); } catch(e){} }
  function esc(s){
    return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
    });
  }
  function fmtDate(iso){
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleString("ru-RU", {day:"2-digit", month:"2-digit", year:"2-digit", hour:"2-digit", minute:"2-digit"});
  }
  function fmtDateSec(iso){
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleString("ru-RU", {day:"2-digit", month:"2-digit", year:"2-digit", hour:"2-digit", minute:"2-digit", second:"2-digit"});
  }

  /* ---------- хранилище ---------- */
  function loadRecords(){
    var raw = lsGet(LS_RECORDS);
    if (!raw) return;
    try {
      var d = JSON.parse(raw);
      if (Array.isArray(d)) records = d;
    } catch(e){ records = []; }
    records = records.filter(function(r){ return r && r.recordId && r.submission; });
  }
  function saveRecords(){
    var ok = lsSet(LS_RECORDS, JSON.stringify(records));
    var note = $("storageNote");
    if (note) note.textContent = ok ? "Записи хранятся в этом браузере. Сделайте «Экспорт всех» для резервной копии." : "Внимание: браузер не разрешает сохранение. Загруженные записи исчезнут после перезагрузки.";
    if (note) note.classList.toggle("err", !ok);
    return ok;
  }

  /* ---------- импорт ---------- */
  function normalizeSubmission(d){
    if (!d || d.format !== "comm-theory-workbook") return null;
    if (!d.route || !S.routes[d.route] || !d.answers || typeof d.answers !== "object") return null;
    var answers = {};
    Object.keys(d.answers).forEach(function(k){
      if (d.answers[k] !== null && d.answers[k] !== undefined) answers[k] = d.answers[k];
    });
    var all = [];
    S.commonStart.fields.forEach(function(f){ all.push(f); });
    S.routes[d.route].sections.forEach(function(s){ s.fields.forEach(function(f){ all.push(f); }); });
    S.commonEnd.fields.forEach(function(f){ all.push(f); });
    var missing = all.filter(function(f){
      if (!f.required) return false;
      var v = answers[f.id];
      return !(typeof v === "string" && v.trim());
    }).map(function(f){ return f.id; });
    return {
      format: "comm-theory-workbook",
      version: d.version || 1,
      submissionId: d.submissionId || uid(),
      exportedAt: d.exportedAt || d.savedAt || new Date().toISOString(),
      revision: d.revision || 0,
      course: d.course || S.course,
      student: { name: (d.student && d.student.name) || "", group: (d.student && d.student.group) || "" },
      route: d.route,
      routeName: (S.routes[d.route] && S.routes[d.route].name) || d.routeName || "",
      complete: missing.length === 0,
      missing: missing,
      answers: answers
    };
  }
  function addRecord(sub, importedAt){
    var isDup = records.some(function(r){ return r.submission && r.submission.submissionId === sub.submissionId; });
    var rec = {
      recordId: uid(),
      importedAt: importedAt || new Date().toISOString(),
      duplicate: isDup,
      submission: sub,
      review: { status: "new", scores: {}, comment: "", ai: null }
    };
    records.unshift(rec);
    return rec;
  }
  function importFiles(files){
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    var pending = list.length, added = [], errors = 0;
    list.forEach(function(file){
      var reader = new FileReader();
      reader.onload = function(){
        try {
          var d = JSON.parse(String(reader.result || ""));
          if (d && d.format === "comm-theory-teacher-records" && Array.isArray(d.records)) {
            d.records.forEach(function(r){
              if (r && r.submission) {
                var sub = normalizeSubmission(r.submission);
                if (sub) {
                  var rec = addRecord(sub, r.importedAt || new Date().toISOString());
                  if (r.review) rec.review = Object.assign({status:"new", scores:{}, comment:"", ai:null}, r.review);
                  added.push(rec);
                }
              }
            });
          } else {
            var sub = normalizeSubmission(d);
            if (!sub) throw new Error("не файл рабочей тетради");
            var rec = addRecord(sub);
            added.push(rec);
          }
        } catch(e){ errors++; }
        pending--;
        if (pending === 0) finishImport(added, errors);
      };
      reader.onerror = function(){ errors++; pending--; if (pending === 0) finishImport(added, errors); };
      reader.readAsText(file, "utf-8");
    });
  }
  function finishImport(added, errors){
    if (added.length) {
      saveRecords();
      selectedId = added[0].recordId;
      lsSet(LS_SELECTED, selectedId);
    }
    renderList();
    renderRecord();
    if (added.length && !errors) toast("Добавлено записей: " + added.length + ". Старые не заменены.");
    else if (added.length && errors) toast("Добавлено: " + added.length + ", ошибок в файлах: " + errors, true);
    else if (errors) toast("Не удалось прочитать JSON. Нужен файл рабочей тетради.", true);
  }

  /* ---------- список ---------- */
  function renderList(){
    var list = $("recordList");
    $("recordCount").textContent = String(records.length);
    list.innerHTML = "";
    if (!records.length) {
      var empty = document.createElement("p");
      empty.className = "t-side-hint";
      empty.textContent = "Список пуст. Загрузите JSON.";
      list.appendChild(empty);
      return;
    }
    records.forEach(function(rec){
      var sub = rec.submission;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "t-item" + (rec.recordId === selectedId ? " active" : "");
      b.dataset.id = rec.recordId;
      var name = (sub.student && sub.student.name) ? sub.student.name : "Без имени";
      var status = (rec.review && rec.review.status) || "new";
      var statusLabel = status === "accept" ? "зачтено" : (status === "revise" ? "на доработку" : "не проверено");
      var tags = '<span class="t-badge ' + status + '">' + statusLabel + '</span>';
      if (sub.complete === false || (sub.missing && sub.missing.length)) tags += ' <span class="t-badge incomplete">неполная</span>';
      if (rec.duplicate) tags += ' <span class="t-badge dup">повтор</span>';
      b.innerHTML =
        '<span class="t-item-top"><span class="t-item-name">' + esc(name) + '</span><span class="t-item-route">' + esc(sub.route) + '</span></span>' +
        '<span class="t-item-meta">' + esc((sub.student && sub.student.group) || "—") + ' · ' + esc(fmtDateSec(rec.importedAt)) + '</span>' +
        '<span class="t-item-meta">' + tags + '</span>';
      b.addEventListener("click", function(){
        selectedId = rec.recordId;
        lsSet(LS_SELECTED, selectedId);
        renderList(); renderRecord();
        window.scrollTo({top: 0, behavior: "instant"});
      });
      list.appendChild(b);
    });
  }

  /* ---------- просмотр записи ---------- */
  function fieldValue(v){
    if (v === true) return "☑";
    if (v === false || v == null) return "";
    return String(v).trim();
  }
  function renderSubmissionContent(container, sub){
    container.innerHTML = "";
    function addSec(sec, kicker){
      var s = document.createElement("section"); s.className = "t-sec";
      var k = document.createElement("div"); k.className = "t-kicker"; k.textContent = kicker || ""; s.appendChild(k);
      var h = document.createElement("h3"); h.textContent = sec.title; s.appendChild(h);
      if (sec.intro) { var p = document.createElement("p"); p.className = "t-sec-intro"; p.textContent = sec.intro; s.appendChild(p); }
      var box = document.createElement("div"); box.className = "t-fields";
      sec.fields.forEach(function(f){
        if (f.type === "checkbox") {
          var c = document.createElement("p"); c.className = "t-fcheck" + (sub.answers[f.id] === true ? "" : " off");
          c.textContent = (sub.answers[f.id] === true ? "☑ " : "☐ ") + f.label;
          box.appendChild(c);
          return;
        }
        var d = document.createElement("div"); d.className = "t-field";
        var l = document.createElement("div"); l.className = "t-flabel"; l.textContent = f.label; d.appendChild(l);
        if (f.hint) { var hnt = document.createElement("p"); hnt.className = "t-fhint"; hnt.textContent = f.hint; d.appendChild(hnt); }
        var v = document.createElement("p");
        var val = fieldValue(sub.answers[f.id]);
        if (val) { v.className = "t-fval"; v.textContent = val; }
        else { v.className = "t-fval empty"; v.textContent = f.required ? "— не заполнено (обязательное поле)" : "—"; }
        d.appendChild(v); box.appendChild(d);
      });
      s.appendChild(box); container.appendChild(s);
    }
    addSec(S.commonStart, "Общая рамка · раздел 0");
    if (S.routes[sub.route]) S.routes[sub.route].sections.forEach(function(sec, i){ addSec(sec, "Маршрут " + sub.route + " · раздел " + (i + 1)); });
    addSec(S.commonEnd, "Финал · лист защиты");
  }
  function currentRecord(){
    return records.filter(function(r){ return r.recordId === selectedId; })[0] || null;
  }
  function buildCriteria(){
    var box = $("criteriaBox");
    box.innerHTML = "";
    CRIT.forEach(function(c){
      var row = document.createElement("div"); row.className = "t-crit";
      var lb = document.createElement("label"); lb.textContent = c.label; lb.setAttribute("for", "score-" + c.id);
      var inp = document.createElement("input"); inp.type = "number"; inp.min = "0"; inp.max = "2"; inp.step = "1"; inp.id = "score-" + c.id; inp.dataset.crit = c.id;
      inp.addEventListener("input", function(){
        var rec = currentRecord(); if (!rec) return;
        var n = parseInt(inp.value, 10);
        if (isNaN(n)) n = null;
        if (n != null) { n = Math.max(0, Math.min(2, n)); inp.value = String(n); rec.review.scores[c.id] = n; }
        else delete rec.review.scores[c.id];
        updateTotal(); saveReview();
      });
      row.appendChild(lb); row.appendChild(inp); box.appendChild(row);
    });
  }
  function updateTotal(){
    var rec = currentRecord(); var total = 0;
    if (rec && rec.review && rec.review.scores) {
      Object.keys(rec.review.scores).forEach(function(k){ var n = Number(rec.review.scores[k]); if (!isNaN(n)) total += n; });
    }
    $("scoreTotal").textContent = String(total);
  }
  function saveReview(){
    var rec = currentRecord(); if (!rec) return;
    var ok = saveRecords();
    var el = $("reviewSaved");
    el.textContent = ok ? ("оценка сохранена " + new Date().toLocaleTimeString("ru-RU", {hour:"2-digit", minute:"2-digit"})) : "не сохраняется в браузере";
    el.classList.toggle("err", !ok);
  }
  function renderRecord(){
    var rec = currentRecord();
    $("emptyState").style.display = rec ? "none" : "block";
    $("recordView").hidden = !rec;
    if (!rec) return;
    var sub = rec.submission;
    $("recKicker").textContent = "Запись · маршрут " + sub.route + " · загружено " + fmtDate(rec.importedAt);
    $("recName").textContent = (sub.student && sub.student.name) ? sub.student.name : "Без имени";
    $("recMeta").innerHTML =
      "Группа: <b>" + esc((sub.student && sub.student.group) || "—") + "</b> · Маршрут: <b>" + esc(sub.route) + " · " + esc(sub.routeName) + "</b><br>" +
      "Экспорт студента: " + esc(fmtDate(sub.exportedAt)) + " · Ревизия: " + esc(sub.revision || 1) +
      " · Импорт: " + esc(fmtDate(rec.importedAt));
    var tags = $("recTags"); tags.innerHTML = "";
    function tag(text, cls){ var s = document.createElement("span"); s.className = "t-badge " + (cls || ""); s.textContent = text; tags.appendChild(s); }
    var st = (rec.review && rec.review.status) || "new";
    tag(st === "accept" ? "зачтено" : st === "revise" ? "на доработку" : "не проверено", st);
    if (sub.complete === false || (sub.missing && sub.missing.length)) {
      var miss = (sub.missing && sub.missing.length) ? sub.missing.length : "?";
      tag("неполная: не заполнено обязательных полей — " + miss, "incomplete");
    } else tag("все обязательные поля заполнены", "accept");
    if (rec.duplicate) tag("повторная загрузка того же submissionId", "dup");
    renderSubmissionContent($("recordContent"), sub);
    // review fields
    CRIT.forEach(function(c){
      var inp = $("score-" + c.id);
      var v = rec.review && rec.review.scores ? rec.review.scores[c.id] : null;
      inp.value = (v === null || v === undefined) ? "" : String(v);
    });
    $("reviewStatus").value = st;
    $("reviewComment").value = (rec.review && rec.review.comment) || "";
    var hasReview = rec.review && ((rec.review.comment || "").trim() || Object.keys(rec.review.scores || {}).length || (rec.review.status && rec.review.status !== "new"));
    $("reviewSaved").textContent = hasReview ? "оценка сохранена" : "оценка сохраняется в браузере";
    $("reviewSaved").classList.remove("err");
    updateTotal();
    renderAi(rec);
  }
  function renderAi(rec){
    var box = $("aiResult");
    var ai = rec.review && rec.review.ai;
    if (!ai) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false; box.innerHTML = "";
    var title = document.createElement("h4"); title.textContent = "Черновик ИИ-отзыва (" + (ai.model || "модель") + ")"; box.appendChild(title);
    var body = document.createElement("div");
    body.textContent = ai.text || "";
    box.appendChild(body);
    if (ai.scores && typeof ai.scores === "object") {
      var actions = document.createElement("div"); actions.className = "ai-actions";
      var apply = document.createElement("button"); apply.type = "button"; apply.className = "btn small primary"; apply.textContent = "Подставить оценку";
      apply.addEventListener("click", function(){
        CRIT.forEach(function(c){
          if (ai.scores[c.id] != null) {
            var n = Math.max(0, Math.min(2, parseInt(ai.scores[c.id], 10) || 0));
            rec.review.scores[c.id] = n;
          }
        });
        if (ai.comment) rec.review.comment = ai.comment;
        if (ai.status && ["new","accept","revise"].indexOf(ai.status) >= 0) rec.review.status = ai.status;
        saveRecords(); renderRecord(); toast("Черновик оценки подставлен. Проверьте и поправьте.");
      });
      actions.appendChild(apply);
      var hide = document.createElement("button"); hide.type = "button"; hide.className = "btn small ghost"; hide.textContent = "Скрыть";
      hide.addEventListener("click", function(){ rec.review.ai = null; saveRecords(); renderAi(rec); });
      actions.appendChild(hide);
      box.appendChild(actions);
    }
  }

  /* ---------- печать записи ---------- */
  function buildPrintView(){
    var pv = $("printView"); if (!pv) return;
    var rec = currentRecord(); pv.innerHTML = ""; if (!rec) return;
    var sub = rec.submission;
    var head = document.createElement("div"); head.className = "pr-head";
    head.innerHTML =
      '<p class="pr-kicker">' + esc(S.course) + ' · рабочая тетрадь</p>' +
      '<h1>' + esc(S.title) + '</h1>' +
      '<p class="pr-meta">Студент: <b>' + esc((sub.student && sub.student.name) || "—") + '</b> · Группа: <b>' + esc((sub.student && sub.student.group) || "—") + '</b><br>' +
      'Маршрут: <b>' + esc(sub.route) + ' · ' + esc(sub.routeName) + '</b> · Экспорт: ' + esc(fmtDate(sub.exportedAt)) + '</p>';
    pv.appendChild(head);
    function addSec(sec){
      var s = document.createElement("section"); s.className = "pr-sec";
      var h = document.createElement("h2"); h.textContent = sec.title; s.appendChild(h);
      sec.fields.forEach(function(f){
        if (f.type === "checkbox") {
          var c = document.createElement("p"); c.className = "pr-check"; c.textContent = (sub.answers[f.id] === true ? "☑ " : "☐ ") + f.label; s.appendChild(c);
        } else {
          var wrap = document.createElement("div"); wrap.className = "pr-field";
          var l = document.createElement("p"); l.className = "pr-l"; l.textContent = f.label;
          var v = document.createElement("p"); v.className = "pr-v";
          var raw = sub.answers[f.id]; v.textContent = (typeof raw === "string" && raw.trim()) ? raw.trim() : "—";
          wrap.appendChild(l); wrap.appendChild(v); s.appendChild(wrap);
        }
      });
      pv.appendChild(s);
    }
    addSec(S.commonStart);
    if (S.routes[sub.route]) S.routes[sub.route].sections.forEach(addSec);
    addSec(S.commonEnd);
    var foot = document.createElement("p"); foot.className = "pr-foot";
    foot.textContent = "Импорт: " + fmtDate(rec.importedAt) + " · Статус: " + ((rec.review && rec.review.status) || "new");
    pv.appendChild(foot);
  }
  function printRecord(){ buildPrintView(); setTimeout(function(){ window.print(); }, 30); }

  /* ---------- экспорт / очистка ---------- */
  function downloadJson(obj, filename){
    var blob = new Blob([JSON.stringify(obj, null, 2)], {type:"application/json;charset=utf-8"});
    var url = URL.createObjectURL(blob); var a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
  }
  function exportAll(){
    downloadJson({format:"comm-theory-teacher-records", version:1, exportedAt:new Date().toISOString(), records:records},
      "workbook_records_" + new Date().toISOString().slice(0,16).replace(/[-:T]/g,"") + ".json");
    toast("Резервная копия сохранена: " + records.length + " записей.");
  }
  function deleteSelected(){
    var rec = currentRecord(); if (!rec) return;
    if (!confirm("Удалить запись «" + ((rec.submission.student && rec.submission.student.name) || "Без имени") + "» из списка? Это не повлияет на файл на диске.")) return;
    records = records.filter(function(r){ return r.recordId !== rec.recordId; });
    selectedId = records.length ? records[0].recordId : null;
    lsSet(LS_SELECTED, selectedId || ""); saveRecords(); renderList(); renderRecord();
    toast("Запись удалена из списка.");
  }
  function clearAll(){
    if (!records.length) return;
    if (!confirm("Очистить все загруженные записи в этом браузере? Сначала лучше сделать «Экспорт всех».")) return;
    records = []; selectedId = null; lsDel(LS_RECORDS); lsDel(LS_SELECTED);
    renderList(); renderRecord(); toast("Список очищен.");
  }

  /* ---------- локальный API ---------- */
  function checkApi(){
    var hint = $("aiHint"), btn = $("btnAi");
    if (location.protocol === "file:") {
      hint.textContent = "Доступно при запуске через локальный сервер serve.py (не file://).";
      return;
    }
    fetch("/api/health", {cache:"no-store"}).then(function(r){ return r.ok ? r.json() : null; }).then(function(d){
      if (d && d.ok) {
        apiAvailable = true; btn.disabled = false;
        hint.textContent = "Локальный API доступен: " + (d.model || "qwen") + ". ИИ готовит черновик отзыва, оценку ставит преподаватель.";
      } else { hint.textContent = "ИИ-проверка доступна при запуске через локальный сервер serve.py."; }
    }).catch(function(){ hint.textContent = "ИИ-проверка доступна при запуске через локальный сервер serve.py."; });
  }
  function parseAiText(txt){
    var t = String(txt || "").trim();
    t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/,"");
    var m = t.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch(e){} }
    return {text:t};
  }
  function buildReadable(sub){
    var lines = [];
    function add(sec){
      lines.push("\n[" + sec.title + "]");
      sec.fields.forEach(function(f){
        var v = sub.answers[f.id];
        if (f.type === "checkbox") lines.push((v === true ? "[x] " : "[ ] ") + f.label);
        else lines.push(f.label + ": " + (typeof v === "string" && v.trim() ? v.trim() : "—"));
      });
    }
    lines.push("Студент: " + ((sub.student && sub.student.name) || "—") + " · группа: " + ((sub.student && sub.student.group) || "—"));
    lines.push("Маршрут: " + sub.route + " · " + sub.routeName);
    add(S.commonStart);
    if (S.routes[sub.route]) S.routes[sub.route].sections.forEach(add);
    add(S.commonEnd);
    return lines.join("\n");
  }
  function aiCheck(){
    var rec = currentRecord(); if (!rec) return;
    var btn = $("btnAi"), box = $("aiResult");
    btn.disabled = true; btn.textContent = "Проверяем…";
    box.hidden = false; box.textContent = "Модель читает работу…";
    fetch("/api/check", {
      method: "POST", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({submission: rec.submission, text: buildReadable(rec.submission)})
    }).then(function(r){ return r.json().then(function(d){ return {ok:r.ok, d:d}; }); }).then(function(res){
      if (!res.ok || !res.d) throw new Error((res.d && res.d.error) || "API вернул ошибку");
      var d = res.d;
      var result = d.evaluation || {};
      var text = result.text || "";
      if (!text) {
        var parts = [];
        if (result.summary) parts.push(result.summary);
        if (Array.isArray(result.strengths) && result.strengths.length) parts.push("Сильные места:\n— " + result.strengths.join("\n— "));
        if (Array.isArray(result.issues) && result.issues.length) parts.push("Что проверить:\n— " + result.issues.join("\n— "));
        if (result.comment) parts.push("Комментарий: " + result.comment);
        text = parts.join("\n\n");
      }
      rec.review.ai = {model: d.model || "qwen", text: text, scores: result.scores || null, comment: result.comment || "", status: result.status || null};
      saveRecords(); renderAi(rec);
      toast("Черновик отзыва готов. Это подсказка, а не оценка.");
    }).catch(function(e){
      box.hidden = false; box.textContent = "Ошибка ИИ-проверки: " + (e && e.message ? e.message : "неизвестно");
    }).finally(function(){ btn.disabled = false; btn.textContent = "Проверить черновик отзыва"; });
  }

  /* ---------- init ---------- */
  loadRecords();
  buildCriteria();
  var savedSel = lsGet(LS_SELECTED);
  if (savedSel && records.some(function(r){ return r.recordId === savedSel; })) selectedId = savedSel;
  if (!selectedId && records.length) selectedId = records[0].recordId;
  renderList();
  renderRecord();
  checkApi();

  $("btnImport").addEventListener("click", function(){ $("fileImport").click(); });
  $("fileImport").addEventListener("change", function(e){
    importFiles(e.target.files);
    e.target.value = "";
  });
  $("btnExportAll").addEventListener("click", exportAll);
  $("btnClearAll").addEventListener("click", clearAll);
  $("btnDeleteRec").addEventListener("click", deleteSelected);
  $("btnPrintRec").addEventListener("click", printRecord);
  $("btnAi").addEventListener("click", aiCheck);
  $("reviewStatus").addEventListener("change", function(){
    var rec = currentRecord(); if (!rec) return;
    rec.review.status = $("reviewStatus").value; saveRecords(); renderList(); renderRecord();
  });
  $("reviewComment").addEventListener("input", function(){
    var rec = currentRecord(); if (!rec) return;
    rec.review.comment = $("reviewComment").value; saveReview();
  });
  window.addEventListener("beforeprint", buildPrintView);
})();
