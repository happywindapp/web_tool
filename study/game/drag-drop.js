// Kéo-thả dùng Pointer Events + hỗ trợ bàn phím và aria-live cho game study.
const DragDrop = (() => {
  function attach(container, opts) {
    const cardSel = opts?.cardSelector || "[data-drag]";
    const dropSel = opts?.dropSelector || "[data-drop]";
    const onDrop = typeof opts?.onDrop === "function" ? opts.onDrop : () => false;

    const live = document.createElement("div");
    live.className = "sr-only";
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    container.append(live);

    const announce = msg => { live.textContent = ""; setTimeout(() => { live.textContent = msg; }, 10); };

    let drag = null;
    let picked = null;
    let overZone = null;

    function refreshAttrs() {
      container.querySelectorAll(cardSel).forEach(el => {
        el.classList.add("dd-card");
        if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
        if (!el.hasAttribute("aria-grabbed")) el.setAttribute("aria-grabbed", "false");
      });
      container.querySelectorAll(dropSel).forEach(el => {
        if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
      });
    }

    function setOver(zone) {
      if (overZone === zone) return;
      if (overZone) overZone.classList.remove("is-over");
      overZone = zone;
      if (overZone) overZone.classList.add("is-over");
    }

    function zoneAt(x, y) {
      const els = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
      for (const el of els) {
        const z = el.closest ? el.closest(dropSel) : null;
        if (z && container.contains(z)) return z;
      }
      return null;
    }

    function clearDrag() {
      if (!drag) return;
      drag.ghost.remove();
      drag.card.classList.remove("is-dragging");
      setOver(null);
      drag = null;
    }

    function clearPick(restoreFocus) {
      if (!picked) return;
      const prev = picked;
      prev.classList.remove("is-picked");
      prev.setAttribute("aria-grabbed", "false");
      picked = null;
      if (restoreFocus) prev.focus();
    }

    function onPointerDown(e) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const card = e.target.closest ? e.target.closest(cardSel) : null;
      if (!card || !container.contains(card) || card.hasAttribute("disabled")) return;
      clearPick(false);
      e.preventDefault();
      const rect = card.getBoundingClientRect();
      const ghost = card.cloneNode(true);
      ghost.className = card.className + " dd-ghost";
      ghost.style.width = rect.width + "px";
      ghost.style.left = rect.left + "px";
      ghost.style.top = rect.top + "px";
      document.body.append(ghost);
      card.classList.add("is-dragging");
      try { card.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      drag = { card, ghost, id: e.pointerId, ox: e.clientX - rect.left, oy: e.clientY - rect.top };
    }

    function onPointerMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault();
      drag.ghost.style.left = (e.clientX - drag.ox) + "px";
      drag.ghost.style.top = (e.clientY - drag.oy) + "px";
      setOver(zoneAt(e.clientX, e.clientY));
    }

    function onPointerUp(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const { card } = drag;
      const zone = e.type === "pointerup" ? zoneAt(e.clientX, e.clientY) : null;
      try { card.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      clearDrag();
      if (zone) {
        const ok = !!onDrop(card, zone);
        announce(ok ? "Đã thả thẻ vào đúng vùng." : "Thẻ chưa khớp vùng thả.");
      }
    }

    function onKeyDown(e) {
      if (e.key === "Escape" && picked) {
        e.preventDefault();
        clearPick(true);
        announce("Đã hủy chọn thẻ.");
        return;
      }
      if (e.key !== "Enter" && e.key !== " ") return;
      const card = e.target.closest ? e.target.closest(cardSel) : null;
      if (card && container.contains(card) && !card.hasAttribute("disabled")) {
        e.preventDefault();
        if (picked === card) {
          clearPick(false);
          announce("Đã bỏ chọn thẻ.");
        } else {
          clearPick(false);
          picked = card;
          picked.classList.add("is-picked");
          picked.setAttribute("aria-grabbed", "true");
          announce("Đã nhấc thẻ. Nhấn Tab tới vùng thả rồi Enter để thả, Esc để hủy.");
        }
        return;
      }
      const zone = e.target.closest ? e.target.closest(dropSel) : null;
      if (zone && container.contains(zone) && picked) {
        e.preventDefault();
        const cardEl = picked;
        clearPick(false);
        const ok = !!onDrop(cardEl, zone);
        announce(ok ? "Đã thả thẻ vào đúng vùng." : "Thẻ chưa khớp vùng thả.");
      }
    }

    refreshAttrs();
    container.addEventListener("pointerdown", onPointerDown);
    container.addEventListener("pointermove", onPointerMove);
    container.addEventListener("pointerup", onPointerUp);
    container.addEventListener("pointercancel", onPointerUp);
    container.addEventListener("keydown", onKeyDown);

    return {
      refresh: refreshAttrs,
      destroy() {
        clearDrag();
        clearPick(false);
        container.removeEventListener("pointerdown", onPointerDown);
        container.removeEventListener("pointermove", onPointerMove);
        container.removeEventListener("pointerup", onPointerUp);
        container.removeEventListener("pointercancel", onPointerUp);
        container.removeEventListener("keydown", onKeyDown);
        live.remove();
      }
    };
  }

  return { attach };
})();
