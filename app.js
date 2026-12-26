"use strict";
const PLATFORMS = ["Vinted", "eBay", "Kleinanzeigen", "Privat", "Sonstige"];
const CATEGORIES = ["Tasche", "Geldbörse", "Kleidung", "Schuhe", "Schmuck", "Accessoire", "Sonstiges"];
const main = document.getElementById("main");
const header = document.getElementById("header");
const message = document.getElementById("message");
const configured = Boolean(window.CONFIG.url && window.CONFIG.key);
const db = configured ? window.supabase.createClient(window.CONFIG.url, window.CONFIG.key) : null;
let session = null;
let renderId = 0;

// ---------- Hilfsfunktionen ----------
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const euro = (v) => v == null ? "–" : Number(v).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const percent = (v) => v == null ? "–" : v.toLocaleString("de-DE", { style: "percent", maximumFractionDigits: 1 });
const date = (v) => v ? v.split("-").reverse().join(".") : "–";
const sum = (rows, key) => rows.reduce((t, r) => t + Math.round(Number(r[key]) * 100), 0) / 100;
const today = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const money = (v, label = "") => `<td class="num ${v < 0 ? "neg" : ""}" data-label="${label}">${euro(v)}</td>`;
const isSold = (a) => a.status === "Verkauft";

// Versteht 8,90 / 8.90 / 1.234,56 / 1.234
function parseEuro(text, label) {
  let t = text.trim().replace(/[€\s]/g, "");
  if (t === "") return 0;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new Error(`„${label}“ ist kein gültiger Betrag: ${text}`);
  return Number(t);
}

function say(text, isError = false) {
  message.textContent = text;
  message.className = isError ? "error" : "";
  message.hidden = !text;
  if (text) window.scrollTo(0, 0);
}

function germanError(error) {
  const text = error?.message || String(error);
  if (/invalid login/i.test(text)) return "E-Mail oder Passwort ist falsch.";
  if (/failed to fetch|load failed|networkerror/i.test(text)) return "Keine Verbindung zur Datenbank. Prüfe das Internet. Nach langer Pause muss das Projekt eventuell in Supabase wieder gestartet werden.";
  return text;
}

async function run(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

// ---------- Daten ----------
async function loadAll() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = await run(db.from("articles").select("*").order("article_no", { ascending: false }).range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
const loadOne = (id) => run(db.from("articles").select("*").eq("id", id).single());

async function photoUrls(rows) {
  const paths = rows.map((r) => r.photo_path).filter(Boolean);
  const urls = {};
  for (let i = 0; i < paths.length; i += 500) {
    const data = await run(db.storage.from("photos").createSignedUrls(paths.slice(i, i + 500), 3600));
    for (const d of data) if (d.signedUrl) urls[d.path] = d.signedUrl;
  }
  return urls;
}

// Verkleinert Fotos im Browser, damit der kostenlose Speicher lange reicht.
async function uploadPhoto(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error("Das Foto kann nicht gelesen werden. Bitte als JPG oder PNG hochladen."); }
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.82));
  const path = `${session.user.id}/${crypto.randomUUID()}.jpg`;
  await run(db.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" }));
  return path;
}
// Ein übrig gebliebenes Foto ist harmlos, deshalb hier kein Abbruch.
const removePhoto = (path) => path ? db.storage.from("photos").remove([path]) : null;

// ---------- Formularbausteine ----------
const field = (label, name, value = "", attrs = "") =>
  `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const moneyField = (label, name, value, required = false) =>
  field(`${label} (€)`, name, value == null ? "" : Number(value).toFixed(2).replace(".", ","), `inputmode="decimal" autocomplete="off" ${required ? "required" : ""}`);
const select = (label, name, options, value) => {
  const all = value && !options.includes(value) ? [value, ...options] : options;
  return `<label>${label}<select name="${name}">${all.map((o) => `<option ${o === value ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
};

function onSubmit(form, handler) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    try { await handler(new FormData(form)); }
    catch (error) { say(germanError(error), true); }
    finally { button.disabled = false; }
  });
}

let pendingMessage = "";
function go(hash, text) {
  pendingMessage = text;
  if (location.hash === hash) render(); else location.hash = hash;
}

// Bestätigung steht sichtbar auf der Seite statt in einem Pop-up.
function confirmBox(question, buttonText, action) {
  const box = document.getElementById("confirm");
  box.innerHTML = `<div class="confirm"><p>${esc(question)}</p><div class="actions">
    <button type="button" class="btn danger" id="yes">${esc(buttonText)}</button>
    <button type="button" class="btn" id="no">Abbrechen</button></div></div>`;
  box.querySelector("#no").onclick = () => { box.innerHTML = ""; };
  box.querySelector("#yes").onclick = async (event) => {
    event.target.disabled = true;
    try { await action(); }
    catch (error) { event.target.disabled = false; say(germanError(error), true); }
  };
  box.scrollIntoView({ block: "center" });
}

// ---------- Seiten ----------
function loginPage() {
  main.innerHTML = `<form class="login"><div class="logo">SECOND <span>AMAZ-ING</span></div>
    ${field("E-Mail", "email", "", 'type="email" autocomplete="username" required')}
    ${field("Passwort", "password", "", 'type="password" autocomplete="current-password" required')}
    <button type="submit" class="btn primary">Anmelden</button></form>`;
  onSubmit(main.querySelector("form"), async (f) => {
    await run(db.auth.signInWithPassword({ email: f.get("email").trim(), password: f.get("password") }));
    say("");
  });
}

function groupTable(title, firstColumn, sold, keyOf) {
  const groups = new Map();
  for (const a of sold) {
    const key = keyOf(a) || "Ohne Angabe";
    groups.set(key, [...(groups.get(key) || []), a]);
  }
  const rows = [...groups].sort((a, b) => firstColumn === "Monat" ? b[0].localeCompare(a[0]) : sum(b[1], "profit") - sum(a[1], "profit"));
  return `<h2>${title}</h2><div class="scroll"><table><thead><tr><th>${firstColumn}</th><th class="num">Verkauft</th><th class="num">Umsatz</th><th class="num">Gewinn</th></tr></thead><tbody>
    ${rows.map(([key, list]) => `<tr><td>${esc(firstColumn === "Monat" ? key.split("-").reverse().join("/") : key)}</td><td class="num">${list.length}</td>${money(sum(list, "sale_price"))}${money(sum(list, "profit"))}</tr>`).join("")}
    </tbody></table></div>`;
}

async function overviewPage(params) {
  const from = params.get("von") || "", to = params.get("bis") || "";
  const all = await loadAll();
  const stock = all.filter((a) => !isSold(a));
  const sold = all.filter((a) => isSold(a) && (!from || a.sale_date >= from) && (!to || a.sale_date <= to));
  const revenue = sum(sold, "sale_price"), profit = sum(sold, "profit"), cost = sum(sold, "total_cost");
  const kpi = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  return { html: `<h1>Übersicht</h1>
    <form><div class="fields pair">
      ${field("Verkauft von", "von", from, 'type="date"')}${field("Verkauft bis", "bis", to, 'type="date"')}</div>
      <div class="actions"><button type="submit" class="btn primary">Zeitraum anzeigen</button><a class="btn" href="#/">Gesamten Zeitraum anzeigen</a></div></form>
    <h2>Verkäufe ${from || to ? "im Zeitraum" : "gesamt"}</h2>
    <dl class="kpis">${kpi("Umsatz", euro(revenue))}${kpi("Gewinn", euro(profit))}${kpi("Verkaufte Artikel", sold.length)}
      ${kpi("Ø Gewinn pro Artikel", sold.length ? euro(profit / sold.length) : "–")}
      ${kpi("Gewinnmarge", percent(revenue ? profit / revenue : null))}${kpi("ROI", percent(cost ? profit / cost : null))}</dl>
    <h2>Lager heute</h2>
    <dl class="kpis">${kpi("Artikel im Lager", stock.length)}${kpi("Gebundenes Kapital", euro(sum(stock, "total_cost")))}
      ${kpi("Noch nicht inseriert", stock.filter((a) => a.status === "Auf Lager").length)}</dl>
    ${sold.length ? groupTable("Nach Monat", "Monat", sold, (a) => a.sale_date.slice(0, 7))
      + groupTable("Nach Plattform", "Plattform", sold, (a) => a.sale_platform)
      + groupTable("Nach Marke", "Marke", sold, (a) => a.brand) : "<p>Noch keine Verkäufe in diesem Zeitraum.</p>"}`,
  bind() {
    onSubmit(main.querySelector("form"), async (f) => {
      if (f.get("von") && f.get("bis") && f.get("von") > f.get("bis")) throw new Error("„Verkauft von“ liegt nach „Verkauft bis“.");
      go(`#/?${new URLSearchParams({ von: f.get("von"), bis: f.get("bis") })}`, "");
    });
  } };
}

async function listPage() {
  const all = await loadAll();
  const urls = await photoUrls(all);
  const row = (a) => `<tr><td class="pic">${urls[a.photo_path] ? `<img class="thumb" loading="lazy" src="${esc(urls[a.photo_path])}" alt="">` : '<div class="thumb"></div>'}</td>
    <td class="no"><a href="#/artikel/${a.id}">${esc(a.article_no)}</a></td><td class="name">${esc(a.name)}<br><small>${esc(a.brand)}</small></td>
    <td class="status">${esc(a.status)}</td><td class="bought">${date(a.purchase_date)}</td>${money(a.total_cost, "Kosten")}${money(a.sale_price, "Verkauft für")}${money(a.profit, "Gewinn")}</tr>`;
  return { html: `<h1>Artikel</h1><div class="fields">
      ${field("Suche (Artikelnummer, Name, Marke)", "q", "", 'type="search"')}
      ${select("Status anzeigen", "status", ["Alle", "Auf Lager", "Inseriert", "Verkauft"], "Alle")}</div>
    <div class="actions"><a class="btn primary" href="#/neu">Neuer Artikel</a><button type="button" class="btn" id="csv">Alle Artikel als CSV exportieren</button></div>
    <p id="count"></p><div class="scroll"><table class="cards"><thead><tr><th>Foto</th><th>Nummer</th><th>Artikel</th><th>Status</th><th>Gekauft</th><th class="num">Kosten</th><th class="num">Verkaufspreis</th><th class="num">Gewinn</th></tr></thead><tbody id="rows"></tbody></table></div>`,
  bind() {
    const q = main.querySelector("[name=q]"), status = main.querySelector("[name=status]");
    const show = () => {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = all.filter((a) => (status.value === "Alle" || a.status === status.value)
        && words.every((w) => `${a.article_no} ${a.name} ${a.brand}`.toLowerCase().includes(w)));
      main.querySelector("#rows").innerHTML = hits.map(row).join("");
      main.querySelector("#count").textContent = `${hits.length} Artikel`;
    };
    q.oninput = status.onchange = show;
    main.querySelector("#csv").onclick = () => exportCsv(all);
    show();
  } };
}

function exportCsv(rows) {
  const columns = { article_no: "Artikelnummer", name: "Name", brand: "Marke", category: "Kategorie", status: "Status",
    purchase_date: "Kaufdatum", purchase_platform: "Gekauft über", purchase_price: "Einkaufspreis", purchase_shipping: "Versand Einkauf",
    purchase_customs: "Zoll und Einfuhr", purchase_other: "Sonstige Kosten", total_cost: "Gesamtkosten", sale_date: "Verkaufsdatum",
    sale_platform: "Verkauft über", sale_price: "Verkaufspreis", sale_fees: "Verkaufsgebühren", sale_shipping: "Versand Verkauf", profit: "Gewinn", notes: "Notizen" };
  const cell = (v) => {
    if (typeof v === "number") return v.toFixed(2).replace(".", ",");
    let t = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // sonst führt Excel den Text als Formel aus
    return `"${t.replace(/"/g, '""')}"`;
  };
  const lines = [Object.values(columns).map(cell), ...rows.map((r) => Object.keys(columns).map((k) => cell(r[k])))];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff" + lines.map((l) => l.join(";")).join("\r\n")], { type: "text/csv" }));
  link.download = `second-amaz-ing-${today()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  say(`${rows.length} Artikel exportiert.`);
}

async function formPage(id) {
  const a = id ? await loadOne(id) : { purchase_date: today(), status: "Auf Lager" };
  return { html: `<h1>${id ? `${esc(a.article_no)} bearbeiten` : "Neuer Artikel"}</h1><form>
    <h2>Artikel</h2><div class="fields">
      ${field("Name", "name", a.name, "required")}${field("Marke", "brand", a.brand)}
      ${select("Kategorie", "category", CATEGORIES, a.category || CATEGORIES[0])}
      ${id && isSold(a) ? "" : select("Status", "status", ["Auf Lager", "Inseriert"], a.status)}
      <label>${a.photo_path ? "Foto ersetzen" : "Foto"}<input type="file" name="photo" accept="image/*"></label>
      <label class="wide">Notizen<textarea name="notes" rows="3">${esc(a.notes)}</textarea></label></div>
    <h2>Einkauf</h2><div class="fields">
      ${field("Kaufdatum", "purchase_date", a.purchase_date, 'type="date" required')}
      ${select("Gekauft über", "purchase_platform", PLATFORMS, a.purchase_platform || PLATFORMS[0])}
      ${moneyField("Einkaufspreis", "purchase_price", a.purchase_price, true)}
      ${moneyField("Versandkosten beim Einkauf", "purchase_shipping", a.purchase_shipping)}
      ${moneyField("Zoll und Einfuhrumsatzsteuer", "purchase_customs", a.purchase_customs)}
      ${moneyField("Sonstige Einkaufskosten", "purchase_other", a.purchase_other)}</div>
    <div class="actions"><button type="submit" class="btn primary">Artikel speichern</button>
      <a class="btn" href="${id ? `#/artikel/${id}` : "#/artikel"}">Abbrechen</a></div></form>`,
  bind() {
    onSubmit(main.querySelector("form"), async (f) => {
      if (!f.get("name").trim()) throw new Error("Bitte einen Namen eingeben.");
      const values = {
        name: f.get("name").trim(), brand: f.get("brand").trim(), category: f.get("category"), notes: f.get("notes").trim(),
        purchase_date: f.get("purchase_date"), purchase_platform: f.get("purchase_platform"),
        purchase_price: parseEuro(f.get("purchase_price"), "Einkaufspreis"),
        purchase_shipping: parseEuro(f.get("purchase_shipping"), "Versandkosten beim Einkauf"),
        purchase_customs: parseEuro(f.get("purchase_customs"), "Zoll und Einfuhrumsatzsteuer"),
        purchase_other: parseEuro(f.get("purchase_other"), "Sonstige Einkaufskosten"),
      };
      if (f.has("status")) values.status = f.get("status");
      const file = f.get("photo");
      if (file?.size) values.photo_path = await uploadPhoto(file);
      let saved;
      try {
        saved = await run(id ? db.from("articles").update(values).eq("id", id).select().single()
          : db.from("articles").insert(values).select().single());
      } catch (error) { await removePhoto(values.photo_path); throw error; }
      if (values.photo_path) await removePhoto(a.photo_path);
      go(`#/artikel/${saved.id}`, `Artikel ${saved.article_no} erfolgreich gespeichert.`);
    });
  } };
}

async function detailPage(id) {
  const a = await loadOne(id);
  const url = (await photoUrls([a]))[a.photo_path];
  const line = (label, value) => `<tr><th>${label}</th><td class="num">${value}</td></tr>`;
  return { html: `<h1>${esc(a.article_no)}: ${esc(a.name)}</h1>
    ${url ? `<img class="photo" src="${esc(url)}" alt="Foto von ${esc(a.name)}">` : ""}
    <p>${[a.brand, a.category, a.status].filter(Boolean).map(esc).join(" · ")}</p>${a.notes ? `<p>${esc(a.notes)}</p>` : ""}
    <div class="actions">${isSold(a) ? `<a class="btn" href="#/verkauf/${id}">Verkauf bearbeiten</a><button type="button" class="btn danger" id="undo">Verkauf rückgängig machen</button>`
      : `<a class="btn primary" href="#/verkauf/${id}">Verkauf erfassen</a>`}
      <a class="btn" href="#/bearbeiten/${id}">Artikel bearbeiten</a><button type="button" class="btn danger" id="delete">Artikel löschen</button></div>
    <div id="confirm"></div>
    <h2>Einkauf</h2><div class="scroll"><table><tbody>${line("Kaufdatum", date(a.purchase_date))}${line("Gekauft über", esc(a.purchase_platform))}
      ${line("Einkaufspreis", euro(a.purchase_price))}${line("Versandkosten", euro(a.purchase_shipping))}${line("Zoll und Einfuhrumsatzsteuer", euro(a.purchase_customs))}
      ${line("Sonstige Kosten", euro(a.purchase_other))}${line("<strong>Gesamtkosten</strong>", `<strong>${euro(a.total_cost)}</strong>`)}</tbody></table></div>
    ${isSold(a) ? `<h2>Verkauf</h2><div class="scroll"><table><tbody>${line("Verkaufsdatum", date(a.sale_date))}${line("Verkauft über", esc(a.sale_platform))}
      ${line("Verkaufspreis", euro(a.sale_price))}${line("Verkaufsgebühren", euro(a.sale_fees))}${line("Versandkosten", euro(a.sale_shipping))}
      ${line("<strong>Gewinn</strong>", `<strong>${euro(a.profit)}</strong>`)}${line("Gewinnmarge", percent(a.sale_price > 0 ? a.profit / a.sale_price : null))}
      ${line("ROI", percent(a.total_cost > 0 ? a.profit / a.total_cost : null))}</tbody></table></div>` : ""}`,
  bind() {
    const undo = main.querySelector("#undo");
    if (undo) undo.onclick = () => confirmBox(`Verkauf von ${a.article_no} rückgängig machen? Die Verkaufsdaten werden gelöscht, der Artikel ist wieder auf Lager.`, "Ja, Verkauf rückgängig machen", async () => {
      await run(db.from("articles").update({ status: "Auf Lager", sale_date: null, sale_price: null, sale_platform: "", sale_fees: 0, sale_shipping: 0 }).eq("id", id));
      go(`#/artikel/${id}`, `Verkauf von ${a.article_no} rückgängig gemacht.`);
    });
    main.querySelector("#delete").onclick = () => confirmBox(`${a.article_no} (${a.name}) endgültig löschen? Das kann nicht rückgängig gemacht werden.`, "Ja, Artikel löschen", async () => {
      await run(db.from("articles").delete().eq("id", id));
      await removePhoto(a.photo_path);
      go("#/artikel", `Artikel ${a.article_no} gelöscht.`);
    });
  } };
}

async function salePage(id) {
  const a = await loadOne(id);
  return { html: `<h1>Verkauf ${isSold(a) ? "bearbeiten" : "erfassen"}: ${esc(a.article_no)}</h1>
    <p>${esc(a.name)} · Gesamtkosten ${euro(a.total_cost)}</p><form><div class="fields">
      ${field("Verkaufsdatum", "sale_date", a.sale_date || today(), 'type="date" required')}
      ${select("Verkauft über", "sale_platform", PLATFORMS, a.sale_platform || PLATFORMS[0])}
      ${moneyField("Verkaufspreis", "sale_price", a.sale_price, true)}
      ${moneyField("Verkaufsgebühren", "sale_fees", a.sale_fees)}
      ${moneyField("Selbst bezahlter Versand", "sale_shipping", a.sale_shipping)}</div>
    <div class="actions"><button type="submit" class="btn primary">Verkauf speichern</button><a class="btn" href="#/artikel/${id}">Abbrechen</a></div></form>`,
  bind() {
    onSubmit(main.querySelector("form"), async (f) => {
      const saved = await run(db.from("articles").update({
        status: "Verkauft", sale_date: f.get("sale_date"), sale_platform: f.get("sale_platform"),
        sale_price: parseEuro(f.get("sale_price"), "Verkaufspreis"), sale_fees: parseEuro(f.get("sale_fees"), "Verkaufsgebühren"),
        sale_shipping: parseEuro(f.get("sale_shipping"), "Selbst bezahlter Versand"),
      }).eq("id", id).select().single());
      go(`#/artikel/${id}`, `Verkauf von ${saved.article_no} erfolgreich erfasst. Gewinn: ${euro(saved.profit)}.`);
    });
  } };
}

// ---------- Navigation ----------
async function render() {
  const current = ++renderId;
  say(pendingMessage);
  pendingMessage = "";
  header.hidden = !session;
  if (!session) return loginPage();
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const [page, id] = path.split("/");
  for (const link of header.querySelectorAll("nav a")) {
    if (link.getAttribute("href") === `#/${page}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  main.innerHTML = "<p>Wird geladen …</p>";
  try {
    let view;
    if (page === "artikel") view = await (id ? detailPage(id) : listPage());
    else if (page === "neu") view = await formPage();
    else if (page === "bearbeiten" && id) view = await formPage(id);
    else if (page === "verkauf" && id) view = await salePage(id);
    else view = await overviewPage(new URLSearchParams(query));
    if (current !== renderId) return; // inzwischen wurde weitergeklickt
    main.innerHTML = view.html;
    view.bind?.();
  } catch (error) {
    if (current !== renderId) return;
    main.innerHTML = '<p>Diese Seite konnte nicht geladen werden. <a href="#/artikel">Zur Artikelliste</a></p>';
    say(germanError(error), true);
  }
}

if (!configured) {
  main.innerHTML = "<h1>Fast fertig</h1><p>In <code>config.js</code> fehlen noch die Supabase-URL und der Key. Die Schritte stehen im README.</p>";
} else {
  window.addEventListener("hashchange", render);
  document.getElementById("logout").onclick = () => db.auth.signOut();
  let userId;
  db.auth.onAuthStateChange((_event, next) => {
    session = next;
    // Nur bei An- oder Abmeldung neu zeichnen, sonst gingen halb ausgefüllte Formulare verloren.
    if (userId === (next?.user.id ?? null)) return;
    userId = next?.user.id ?? null;
    setTimeout(render, 0);
  });
}
