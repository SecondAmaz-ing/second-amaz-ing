"use strict";
// Import und Export von Excel- und CSV-Dateien. Nutzt die Hilfsfunktionen aus app.js.

// Spalten des Exports. „names“ sind weitere Überschriften, die der Import automatisch erkennt.
const COLUMNS = [
  { key: "article_no", label: "Artikelnummer" },
  { key: "name", label: "Name", names: ["Artikel", "Artikelname", "Bezeichnung", "Titel", "Produkt"] },
  { key: "brand", label: "Marke", names: ["Hersteller"] },
  { key: "category", label: "Kategorie", names: ["Art"] },
  { key: "status", label: "Status" },
  { key: "purchase_date", label: "Kaufdatum", type: "date", names: ["Einkaufsdatum", "Gekauft am", "Datum Einkauf", "Datum Kauf"] },
  { key: "purchase_platform", label: "Gekauft über", names: ["Einkaufsplattform", "Gekauft bei", "Quelle"] },
  { key: "purchase_price", label: "Artikelpreis", type: "money", names: ["Einkaufspreis", "EK", "EK Preis", "Kaufpreis", "Einkauf"] },
  { key: "purchase_shipping", label: "Versand Einkauf", type: "money", names: ["Versand", "Versandkosten"] },
  { key: "purchase_fees", label: "Gebühr Einkauf", type: "money", names: ["Gebühr", "Gebühren", "Käuferschutz"] },
  { key: "purchase_tax", label: "Steuern / MwSt.", type: "money", names: ["Steuern", "Steuer", "MwSt", "Mehrwertsteuer"] },
  { key: "purchase_customs", label: "Zoll und Einfuhr", type: "money", names: ["Zoll", "Zoll und Einfuhrumsatzsteuer"] },
  { key: "purchase_other", label: "Sonstige Einkaufskosten", type: "money", names: ["Sonstige Kosten"] },
  { key: "total_cost", label: "Gesamtkosten", type: "money", exportOnly: true },
  { key: "listing_price", label: "Inseratspreis", type: "money", names: ["Angebotspreis", "Wunschpreis", "Inserat Preis"] },
  ...LISTING_PLATFORMS.map((p) => ({ key: `ref_${p}`, label: `${p}: Link oder Artikel-ID`, names: [`${p} Link`, `${p} ID`, `Link ${p}`, `${p} Artikel-ID`, p] })),
  { key: "sale_date", label: "Verkaufsdatum", type: "date", names: ["Verkauft am", "Datum Verkauf"] },
  { key: "sale_platform", label: "Verkauft über", names: ["Verkaufsplattform", "Verkauft auf"] },
  { key: "sale_price", label: "Verkaufspreis", type: "money", names: ["VK", "VK Preis", "Verkauft für", "Verkauf"] },
  { key: "sale_fees", label: "Verkaufsgebühren", type: "money", names: ["Gebühr Verkauf"] },
  { key: "sale_shipping", label: "Versand Verkauf", type: "money", names: ["Selbst bezahlter Versand"] },
  { key: "sale_other", label: "Sonstige Verkaufskosten", type: "money", names: ["Verkaufskosten"] },
  { key: "profit", label: "Gewinn", type: "money", exportOnly: true },
  { key: "notes", label: "Notizen", names: ["Notiz", "Bemerkung", "Bemerkungen", "Kommentar"] },
];
const PHOTO_NOTE = "Fotos sind nicht enthalten.";

let xlsxLoading;
function loadXlsx() {
  xlsxLoading ??= new Promise((done, fail) => {
    const script = document.createElement("script");
    script.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
    script.integrity = "sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT";
    script.crossOrigin = "anonymous";
    script.onload = () => done(window.XLSX);
    script.onerror = () => { xlsxLoading = null; script.remove(); fail(new Error("Die Excel-Funktion konnte nicht geladen werden. Prüfe das Internet und versuche es noch einmal.")); };
    document.head.append(script);
  });
  return xlsxLoading;
}

// ---------- Export ----------
function exportValue(a, key) {
  if (key.startsWith("ref_")) {
    const p = key.slice(4);
    return p in a.listings ? a.listings[p] || "ja" : "";
  }
  if (key.startsWith("sale_") && !WITH_SALE.includes(a.status)) return "";
  if (key === "purchase_date" || key === "sale_date") return dateInput(a[key], a[key.replace("date", "month_only")]);
  return a[key] ?? "";
}

async function exportFile(rows, type) {
  let blob;
  if (type === "csv") {
    const cell = (v) => {
      if (typeof v === "number") return v.toFixed(2).replace(".", ",");
      let t = String(v);
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // sonst führt Excel den Text als Formel aus
      return `"${t.replace(/"/g, '""')}"`;
    };
    const lines = [COLUMNS.map((c) => cell(c.label)), ...rows.map((a) => COLUMNS.map((c) => cell(exportValue(a, c.key))))];
    blob = new Blob(["\ufeff" + lines.map((l) => l.join(";")).join("\r\n")], { type: "text/csv" });
  } else {
    const XLSX = await loadXlsx();
    const cell = (a, c) => {
      const v = exportValue(a, c.key);
      if (v === "") return null;
      if (c.type === "money") return { t: "n", v: Number(v), z: "#,##0.00" };
      // Echte Excel-Daten, damit man in Excel danach sortieren kann. 25569 ist der 01.01.1970.
      if (c.type === "date") return { t: "n", v: Date.parse(a[c.key]) / 86400000 + 25569, z: v.length === 7 ? "mm.yyyy" : "dd.mm.yyyy" };
      return { t: "s", v: String(v) };
    };
    const sheet = XLSX.utils.aoa_to_sheet([COLUMNS.map((c) => c.label), ...rows.map((a) => COLUMNS.map((c) => cell(a, c)))]);
    sheet["!cols"] = COLUMNS.map((c) => ({ wch: c.key === "name" ? 34 : Math.max(12, c.label.length + 1) }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Artikel");
    blob = new Blob([XLSX.write(book, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `second-amaz-ing-${today()}.${type}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  say(`${rows.length} Artikel exportiert. ${PHOTO_NOTE}`);
}

// ---------- Import ----------
// Liefert je Tabellenblatt eine Liste von Zeilen: { no: Zeilennummer, cells: [{ v, link }] }
async function readSheets(file) {
  const XLSX = await loadXlsx();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isText = /\.(csv|txt|tsv)$/i.test(file.name);
  let book;
  try {
    if (isText) {
      let text;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
      catch { text = new TextDecoder("windows-1252").decode(bytes); }
      book = XLSX.read(text, { type: "string", raw: true }); // raw: 8,90 bleibt Text und wird später richtig gelesen
    } else book = XLSX.read(bytes, { type: "array", cellNF: true });
  } catch { throw new Error("Die Datei kann nicht gelesen werden. Möglich sind Excel (.xlsx, .xls) und CSV."); }
  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
  const pad = (n) => String(n).padStart(2, "0");
  return book.SheetNames.map((name) => {
    const rows = new Map();
    for (const [address, cell] of Object.entries(book.Sheets[name])) {
      if (address[0] === "!" || cell.v == null || String(cell.v).trim() === "") continue;
      const { r, c } = XLSX.utils.decode_cell(address);
      let v = cell.t === "e" ? "Fehler in der Excel-Zelle" : cell.v;
      if (cell.t === "n" && cell.z && XLSX.SSF.is_date(cell.z)) {
        const d = XLSX.SSF.parse_date_code(cell.v, { date1904 });
        const showsDay = /d/i.test(String(cell.z).replace(/\[[^\]]*\]|"[^"]*"|\\./g, ""));
        if (d) v = `${showsDay ? `${pad(d.d)}.` : ""}${pad(d.m)}.${d.y}`;
      }
      if (typeof v === "string") v = v.trim();
      if (!rows.has(r)) rows.set(r, { no: r + 1, cells: [] });
      rows.get(r).cells[c] = { v, link: cell.l?.Target };
    }
    return { name, rows: [...rows.values()].sort((a, b) => a.no - b.no) };
  }).filter((sheet) => sheet.rows.length);
}

const plain = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9äöüß]/g, "");
const HEADINGS = new Map(COLUMNS.flatMap((c) => [c.label, ...(c.names || [])].map((n) => [plain(n), c])));
const headingOf = (cell) => HEADINGS.get(plain(cell?.v));
const known = (list, text) => list.find((x) => plain(x) === plain(text)) ?? text;

function parseStatus(text, hasSalePrice) {
  const t = plain(text);
  if (!t) return hasSalePrice ? "Verkauft" : "Auf Lager";
  const exact = STATUSES.find((s) => plain(s) === t);
  if (exact) return exact;
  if (/^(nicht|un)verkauft$/.test(t)) return "Auf Lager";
  if (/^(verkauft|sold)/.test(t)) return "Verkauft";
  if (/^(reserv)/.test(t)) return "Reserviert";
  if (/^(rückgabe|retoure|zurück)/.test(t)) return "Rückgabe";
  if (/^(storn)/.test(t)) return "Storno";
  if (/^(inseriert|online|eingestellt)/.test(t)) return "Inseriert";
  if (/^(auflager|lager|verfügbar|vorhanden)/.test(t)) return "Auf Lager";
  throw new Error(`Status „${text}“ ist unbekannt.`);
}

// choice: je Spalte ein Feldname aus COLUMNS, "extra" (an die Notizen) oder ""
function toArticle(row, choice, headings) {
  const get = (key) => row.cells[choice.indexOf(key)];
  const text = (key) => String(get(key)?.v ?? "").replace(/^'(?=[=+\-@])/, "").trim();
  const amount = (key) => {
    const v = get(key)?.v;
    if (v == null || /^[-–—]$/.test(v)) return null;
    const label = COLUMNS.find((c) => c.key === key).label;
    if (typeof v !== "number") return parseEuro(v.replace(/EUR/i, ""), label);
    if (v < 0) throw new Error(`„${label}“ ist negativ: ${v}`);
    return Number(v.toFixed(2));
  };
  if (!text("name")) throw new Error("Der Name fehlt.");
  const purchasePrice = amount("purchase_price"), salePrice = amount("sale_price");
  if (purchasePrice == null) throw new Error("Der Artikelpreis fehlt (bei geschenkten Artikeln 0 eintragen).");
  const status = parseStatus(text("status"), salePrice != null);
  if (status === "Verkauft" && salePrice == null) throw new Error("Status ist „Verkauft“, aber der Verkaufspreis fehlt.");
  if (!WITH_SALE.includes(status) && salePrice != null) throw new Error(`Verkaufspreis ist eingetragen, der Status ist aber „${status}“.`);
  const bought = parseDate(text("purchase_date"), "Kaufdatum"), sold = parseDate(text("sale_date"), "Verkaufsdatum");
  const listings = {};
  for (const p of LISTING_PLATFORMS) {
    const link = get(`ref_${p}`)?.link, ref = /^https?:/i.test(link) ? link : text(`ref_${p}`);
    if (ref && !/^(nein|-|–)$/i.test(ref)) listings[p] = /^(ja|x|✓)$/i.test(ref) ? "" : ref;
  }
  const extra = choice.map((key, i) => key === "extra" && row.cells[i] ? `${headings[i]}: ${row.cells[i].v}` : "").filter(Boolean);
  return {
    article_no: text("article_no") || null, name: text("name"), brand: text("brand"), category: known(CATEGORIES, text("category")), status,
    notes: [text("notes"), ...extra].filter(Boolean).join("\n"),
    purchase_date: bought.date, purchase_month_only: bought.monthOnly, purchase_platform: known(PLATFORMS, text("purchase_platform")), purchase_price: purchasePrice,
    purchase_shipping: amount("purchase_shipping") ?? 0, purchase_fees: amount("purchase_fees") ?? 0, purchase_tax: amount("purchase_tax") ?? 0,
    purchase_customs: amount("purchase_customs") ?? 0, purchase_other: amount("purchase_other") ?? 0,
    listing_price: amount("listing_price"), listings,
    sale_date: sold.date, sale_month_only: sold.monthOnly, sale_platform: known(PLATFORMS, text("sale_platform")), sale_price: salePrice,
    sale_fees: amount("sale_fees") ?? 0, sale_shipping: amount("sale_shipping") ?? 0, sale_other: amount("sale_other") ?? 0,
  };
}

// Gleicher Name, gleicher Preis und kein widersprechendes Kaufdatum: vermutlich schon eingetragen.
// Jeder vorhandene Artikel zählt nur einmal, zwei gleiche Käufe in der Datei bleiben also zwei.
function markDuplicates(items, existing) {
  const left = [...existing];
  const take = (test) => {
    const i = left.findIndex(test);
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  };
  const same = (a, b) => plain(a.name) === plain(b.name) && Number(a.purchase_price) === Number(b.purchase_price);
  for (const x of items) x.duplicate = take((a) => a.article_no === x.article.article_no && plain(a.name) === plain(x.article.name));
  for (const x of items) if (!x.duplicate) x.duplicate = take((a) => same(a, x.article) && a.purchase_date === x.article.purchase_date);
  for (const x of items) if (!x.duplicate) x.duplicate = take((a) => same(a, x.article)
    && (!a.purchase_date || !x.article.purchase_date || ((a.purchase_month_only || x.article.purchase_month_only) && a.purchase_date.slice(0, 7) === x.article.purchase_date.slice(0, 7))));
}

async function importPage() {
  const existing = await loadAll();
  return { html: `<h1>Excel oder CSV importieren</h1>
    <p>Wähle deine Datei aus. Danach siehst du, was übernommen wird. Gespeichert wird erst, wenn du auf „importieren“ klickst.</p>
    <label>Datei (.xlsx, .xls oder .csv)<input type="file" name="file" accept=".xlsx,.xls,.csv,.txt"></label>
    <div id="sheet"></div><div id="mapping"></div><div id="check"></div>`,
  bind() {
    const sheetBox = main.querySelector("#sheet"), mapBox = main.querySelector("#mapping"), checkBox = main.querySelector("#check");
    main.querySelector("[name=file]").onchange = async (event) => {
      const file = event.target.files[0];
      sheetBox.innerHTML = mapBox.innerHTML = checkBox.innerHTML = "";
      say("");
      if (!file) return;
      try {
        const sheets = await readSheets(file);
        if (!sheets.length) throw new Error("Die Datei ist leer.");
        // Vorgewählt ist das Blatt mit den meisten bekannten Überschriften.
        const score = (sheet) => Math.max(...sheet.rows.slice(0, 20).map((r) => r.cells.filter(headingOf).length));
        const best = sheets.reduce((a, b) => score(b) > score(a) ? b : a);
        if (sheets.length > 1) {
          sheetBox.innerHTML = select("Tabellenblatt", "sheet", sheets.map((s) => s.name), best.name);
          sheetBox.querySelector("select").onchange = (e) => showMapping(sheets.find((s) => s.name === e.target.value));
        }
        showMapping(best);
      } catch (error) { say(germanError(error), true); }
    };

    function showMapping({ rows }) {
      const first = rows.slice(0, 20);
      const header = first.reduce((a, b) => b.cells.filter(headingOf).length > a.cells.filter(headingOf).length ? b : a);
      const data = rows.filter((r) => r.no > header.no);
      const width = Math.max(...rows.map((r) => r.cells.length));
      const headings = Array.from({ length: width }, (_, i) => String(header.cells[i]?.v ?? `Spalte ${i + 1}`));
      const used = new Set();
      const choice = headings.map((_, i) => {
        const column = headingOf(header.cells[i]);
        if (!column || column.exportOnly || used.has(column.key)) return "";
        used.add(column.key);
        return column.key;
      });
      const options = [["", "Nicht übernehmen"], ["extra", "An die Notizen anhängen"], ...COLUMNS.filter((c) => !c.exportOnly).map((c) => [c.key, c.label])];
      const columns = headings.map((heading, i) => ({ heading, i, sample: data.find((r) => r.cells[i])?.cells[i].v })).filter((c) => c.sample !== undefined);
      mapBox.innerHTML = `<h2>Spalten zuordnen</h2><p>Bitte prüfe vor allem die Spalten für Preise und Kosten.</p>
        <div class="scroll"><table><thead><tr><th>Spalte in deiner Datei</th><th>Übernehmen als</th></tr></thead><tbody>
        ${columns.map((c) => `<tr><td class="wrap">${esc(c.heading)}<br><small>z. B. ${esc(typeof c.sample === "number" ? c.sample.toLocaleString("de-DE") : String(c.sample).slice(0, 60))}</small></td>
          <td><select data-column="${c.i}" aria-label="${esc(c.heading)} übernehmen als">${options.map(([key, label]) => `<option value="${key}" ${key === choice[c.i] ? "selected" : ""}>${esc(label)}</option>`).join("")}</select></td></tr>`).join("")}
        </tbody></table></div>`;
      mapBox.onchange = (e) => { choice[e.target.dataset.column] = e.target.value; showCheck(); };
      showCheck();

      function showCheck() {
        const twice = COLUMNS.find((c) => choice.filter((key) => key === c.key).length > 1);
        const missing = COLUMNS.find((c) => ["name", "purchase_price"].includes(c.key) && !choice.includes(c.key));
        if (twice || missing) {
          checkBox.innerHTML = `<p class="problem">${twice ? `„${twice.label}“ ist zwei Spalten zugeordnet. Bitte nur eine auswählen.` : `Bitte ordne noch eine Spalte „${missing.label}“ zu.`}</p>`;
          return;
        }
        const items = [], problems = [];
        for (const row of data) {
          try { items.push({ no: row.no, article: toArticle(row, choice, headings) }); }
          catch (error) { problems.push(`Zeile ${row.no}: ${error.message}`); }
        }
        markDuplicates(items, existing);
        const duplicates = items.filter((x) => x.duplicate).length;
        checkBox.innerHTML = `<h2>Prüfen</h2>
          ${problems.length ? `<div class="problem"><p>Nicht importierte Zeilen: ${problems.length}</p><ul>${problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>` : ""}
          ${duplicates ? `<label class="check"><input type="checkbox" id="with-duplicates">Vermutlich schon eingetragene Artikel trotzdem importieren (${duplicates})</label>` : ""}
          <div id="result"></div>`;
        const showResult = () => {
          const chosen = items.filter((x) => !x.duplicate || checkBox.querySelector("#with-duplicates").checked);
          const cents = (list) => list.reduce((t, v) => t + Math.round(v * 100), 0) / 100;
          const cost = (a) => cents([a.purchase_price, a.purchase_shipping, a.purchase_fees, a.purchase_tax, a.purchase_customs, a.purchase_other]);
          const profit = (a) => isSold(a) ? cents([a.sale_price, -a.sale_fees, -a.sale_shipping, -a.sale_other, -cost(a)]) : null;
          const articles = chosen.map((x) => x.article), sold = articles.filter(isSold);
          checkBox.querySelector("#result").innerHTML = `<p>Vergleiche die Summen mit deiner Datei: ${articles.length} Artikel, Gesamtkosten ${euro(cents(articles.map(cost)))},
              Umsatz ${euro(cents(sold.map((a) => a.sale_price)))}, Gewinn ${euro(cents(sold.map(profit)))}.</p>
            <div class="scroll"><table><thead><tr><th>Zeile</th><th>Artikel</th><th>Status</th><th class="num">Kosten</th><th class="num">Verkaufspreis</th><th class="num">Gewinn</th></tr></thead><tbody>
            ${chosen.slice(0, 20).map(({ no, article: a }) => `<tr><td>${no}</td><td class="wrap">${esc(a.name)}</td><td>${a.status}</td>${money(cost(a))}${money(isSold(a) ? a.sale_price : null)}${money(profit(a))}</tr>`).join("")}
            </tbody></table></div>${chosen.length > 20 ? `<p>Gezeigt werden die ersten 20 von ${chosen.length} Artikeln.</p>` : ""}
            <div class="actions"><button type="button" class="btn primary" id="start" ${chosen.length ? "" : "disabled"}>${chosen.length} Artikel importieren</button><a class="btn" href="#/artikel">Abbrechen</a></div>`;
          checkBox.querySelector("#start").onclick = async (event) => {
            event.target.disabled = true;
            try {
              // Alles in einem Schritt: entweder werden alle Artikel gespeichert oder keiner.
              const taken = new Set(existing.map((a) => a.article_no));
              const list = articles.map((a) => {
                const keep = /^ART-\d{4}-\d{4,6}$/.test(a.article_no) && !taken.has(a.article_no);
                if (keep) taken.add(a.article_no);
                return { ...a, article_no: keep ? a.article_no : null };
              }).sort((a, b) => (a.article_no === null) - (b.article_no === null)); // feste Nummern zuerst, damit neue nicht kollidieren
              await run(db.from("articles").insert(list));
              go("#/artikel", `${list.length} Artikel erfolgreich importiert.`);
            } catch (error) { event.target.disabled = false; say(germanError(error), true); }
          };
        };
        if (duplicates) checkBox.querySelector("#with-duplicates").onchange = showResult;
        showResult();
      }
    }
  } };
}
