/* Home-only local preview; no network calls, storage, or financial transactions. */
(() => {
  "use strict";
  const costInput = document.getElementById("landing-cost");
  const markupInput = document.getElementById("landing-markup");
  const priceOutput = document.getElementById("landing-price");
  const profitOutput = document.getElementById("landing-profit");
  if (!costInput || !markupInput || !priceOutput || !profitOutput) return;

  const formatter = new Intl.NumberFormat("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const formatEGP = number => formatter.format(number) + " جنيه";

  function updatePreview() {
    const cost = Number(costInput.value);
    const markup = Number(markupInput.value);
    const valid = costInput.value.trim() !== "" &&
      markupInput.value.trim() !== "" &&
      costInput.validity.valid &&
      markupInput.validity.valid &&
      Number.isFinite(cost) && Number.isFinite(markup) &&
      cost >= 0 && cost <= 1e9 && markup >= 0 && markup <= 1000;

    if (!valid) {
      priceOutput.textContent = "راجع المدخلات";
      profitOutput.textContent = "—";
      return;
    }
    const profit = cost * markup / 100;
    const price = cost + profit;
    priceOutput.textContent = formatEGP(price);
    profitOutput.textContent = formatEGP(profit);
  }

  costInput.addEventListener("input", updatePreview);
  markupInput.addEventListener("input", updatePreview);
  updatePreview();
})();

/* Rich home catalog: live search, family filters, sort, quick preview.
   Reads only existing card data attributes/DOM; no network, no price or
   link changes. Order/details links are copied from the card itself. */
(() => {
  "use strict";
  const input = document.getElementById("homeCatalogSearch");
  const grid = document.querySelector("[data-home-grid]");
  if (!input || !grid) return;
  const cards = [...grid.querySelectorAll("[data-product-card]")];
  const chips = [...document.querySelectorAll("[data-home-filter]")];
  const sortSel = document.getElementById("homeCatalogSort");
  const count = document.querySelector("[data-home-count]");
  const empty = document.querySelector("[data-home-empty]");
  const norm = s => (s || "").toLowerCase()
    .replace(/[ً-ٰٟ]/g, "").replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
  const indexed = cards.map((card, i) => ({
    card, i,
    family: card.dataset.family || "other",
    price: Number(card.dataset.productPrice) || 0,
    name: norm(card.querySelector(".pf-card-name")?.textContent),
    text: norm((card.dataset.search || "") + " " + card.textContent)
  }));
  let family = "all";
  function apply() {
    const q = norm(input.value);
    let shown = 0;
    for (const item of indexed) {
      const match = (family === "all" || item.family === family) && (!q || item.text.includes(q));
      item.card.hidden = !match;
      if (match) shown++;
    }
    for (const chip of chips) chip.setAttribute("aria-pressed", String(chip.dataset.homeFilter === family));
    if (count) count.textContent = q || family !== "all" ? shown + " نتيجة من " + cards.length : cards.length + " منتج";
    if (empty) empty.hidden = shown !== 0;
  }
  function sort() {
    const mode = sortSel?.value || "featured";
    const ordered = [...indexed].sort((a, b) =>
      mode === "price-asc" ? a.price - b.price || a.i - b.i :
      mode === "price-desc" ? b.price - a.price || a.i - b.i :
      mode === "name" ? a.name.localeCompare(b.name, "ar") :
      a.i - b.i);
    for (const item of ordered) grid.append(item.card);
  }
  const share = () => {
    const url = new URL(location.href);
    const q = input.value.trim();
    if (q) url.searchParams.set("q", q); else url.searchParams.delete("q");
    history.replaceState(null, "", url.pathname + (url.search || "") + (url.hash || ""));
  };
  input.addEventListener("input", apply);
  input.addEventListener("change", share);
  document.querySelector("[data-home-clear]")?.addEventListener("click", () => { input.value = ""; apply(); share(); input.focus(); });
  document.querySelector("[data-home-reset]")?.addEventListener("click", () => { input.value = ""; family = "all"; apply(); share(); input.focus(); });
  for (const chip of chips) chip.addEventListener("click", () => { family = chip.dataset.homeFilter || "all"; apply(); });
  sortSel?.addEventListener("change", sort);
  const initial = new URL(location.href).searchParams.get("q");
  if (initial) input.value = initial;
  apply();

  const dialog = document.getElementById("homePreview");
  if (!dialog || typeof dialog.showModal !== "function") return;
  for (const card of cards) {
    const actions = card.querySelector(".pf-card-actions");
    if (!actions) continue;
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "pf-card-more pf-preview-btn"; btn.textContent = "معاينة سريعة";
    btn.addEventListener("click", () => {
      dialog.querySelector("#homePreviewName").textContent = card.querySelector(".pf-card-name")?.textContent.trim() || "";
      dialog.querySelector(".pf-preview-line").textContent = card.querySelector(".pf-card-line")?.textContent.trim() || "";
      dialog.querySelector(".pf-preview-aud").textContent = card.querySelector(".pf-card-aud")?.textContent.trim() || "";
      dialog.querySelector(".pf-preview-price").textContent = card.querySelector(".pf-price")?.textContent.trim() || "";
      const trust = dialog.querySelector(".pf-preview-trust");
      trust.replaceChildren(...[...card.querySelectorAll(".pf-card-trust li")].map(li => { const c = document.createElement("li"); c.textContent = li.textContent; return c; }));
      const media = dialog.querySelector(".pf-preview-media");
      const img = card.querySelector(".pf-card-media img");
      media.replaceChildren(...(img ? [Object.assign(document.createElement("img"), { src: img.currentSrc || img.src, alt: img.alt })] : []));
      const order = card.querySelector(".pf-card-cta"), more = card.querySelector(".pf-card-more[href]");
      const o = dialog.querySelector(".pf-preview-order"), m = dialog.querySelector(".pf-preview-more");
      if (order) { o.href = order.href; o.hidden = false; } else o.hidden = true;
      if (more) { m.href = more.href; m.hidden = false; } else m.hidden = true;
      dialog.showModal();
    });
    actions.prepend(btn);
  }
  dialog.querySelector("[data-preview-close]")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
})();
