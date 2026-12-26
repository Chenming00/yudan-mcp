"use strict";
const element = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('[role="tab"]')];
function switchTab(selected) {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    element(tab.getAttribute("aria-controls")).hidden = !active;
  }
}
for (const tab of tabs) {
  tab.addEventListener("click", () => switchTab(tab));
  tab.addEventListener("keydown", e => {
    const i = tabs.indexOf(tab);
    const target = {ArrowLeft: (i + tabs.length - 1) % tabs.length,
      ArrowRight: (i + 1) % tabs.length, Home: 0, End: tabs.length - 1}[e.key];
    if (Number.isInteger(target)) {
      e.preventDefault();
      switchTab(tabs[target]);
      tabs[target].focus();
    }
  });
}

let timer;
function announce(message) {
  const toast = element("toast");
  clearTimeout(timer);
  toast.textContent = message;
  toast.classList.add("show");
  timer = setTimeout(() => {
    toast.classList.remove("show");
    toast.textContent = "";
  }, 2900);
}

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const id = button.dataset.copy;
    const source = element(id);
    try {
      await navigator.clipboard.writeText(source.textContent.trim());
      announce(id === "endpoint" ? "已复制 MCP 地址" : id === "template" ?
        "已复制模板，请在客户端替换令牌占位符" : id === "name" ? "已复制服务名称" : "已复制提问示例");
    } catch {
      if (id === "endpoint" || id === "name") switchTab(tabs[0]);
      source.scrollIntoView({block:"center"});
      const range = document.createRange();
      range.selectNodeContents(source);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      announce("内容已选中，请手动复制");
    }
  });
}
const menu = document.querySelector(".menu");
function toggle(open) {
  element("nav").classList.toggle("open", open);
  menu.setAttribute("aria-expanded", String(open));
}
menu.addEventListener("click", () => toggle(menu.getAttribute("aria-expanded") !== "true"));
document.addEventListener("click", e => {
  if (!menu.contains(e.target)) toggle(false);
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    toggle(false);
    menu.focus();
  }
});
function revealAuth() {
  if (location.hash === "#auth") element("auth").open = true;
}
document.querySelector('a[href="#auth"]').addEventListener("click", () => {
  element("auth").open = true;
});
window.addEventListener("hashchange", revealAuth);
revealAuth();
