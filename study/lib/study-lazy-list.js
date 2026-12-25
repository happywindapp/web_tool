// Danh sách dài nạp dần: dựng 50 thẻ mỗi lần, cuộn gần cuối thì tự nạp tiếp, khi in thì dựng đủ.
const StudyLazyList = (() => {
  const PAGE = 50;

  function create(host) {
    let ids = [], shown = 0, render = null;
    const foot = document.createElement("div"), more = document.createElement("button");
    foot.className = "no-print"; foot.style.cssText = "margin:14px 0;text-align:center"; foot.hidden = true;
    more.type = "button"; more.className = "lg";
    foot.append(more);
    host.after(foot);

    function append(n = PAGE) {
      host.append(...ids.slice(shown, shown + n).map(render));
      shown = Math.min(ids.length, shown + n);
      foot.hidden = shown >= ids.length;
      more.textContent = `Xem thêm (còn ${ids.length - shown} câu)`;
    }

    more.onclick = () => append();
    if (typeof IntersectionObserver !== "undefined") {
      new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) append(); }, { rootMargin: "1200px" }).observe(foot);
    }
    window.addEventListener("beforeprint", () => { if (host.offsetParent) append(ids.length); });

    return {
      set(nextIds, renderItem) {
        ids = nextIds; render = renderItem; shown = 0;
        host.replaceChildren();
        append();
      }
    };
  }

  return { create };
})();
