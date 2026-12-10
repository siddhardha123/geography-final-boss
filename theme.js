"use strict";

(() => {
  const key = "geography-final-boss-theme";
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let preferred;
  try {
    const saved = localStorage.getItem(key);
    if (saved === "dark" || saved === "light") preferred = saved;
  } catch {
    // Theme switching remains available when storage is disabled.
  }

  function applyTheme(theme) {
    root.dataset.theme = theme;
    themeColor.content = theme === "dark" ? "#101b17" : "#f8f7f0";
    const button = document.getElementById("theme-toggle");
    if (!button) return;
    const dark = theme === "dark";
    button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    button.title = button.getAttribute("aria-label");
    button.querySelector(".theme-icon").textContent = dark ? "☀︎" : "☾";
    button.querySelector(".theme-label").textContent = dark ? "Light mode" : "Dark mode";
  }

  function systemPreference() {
    return systemTheme.matches ? "dark" : "light";
  }

  applyTheme(preferred || systemPreference());
  document.addEventListener("DOMContentLoaded", () => {
    applyTheme(preferred || systemPreference());
    document.getElementById("theme-toggle").addEventListener("click", () => {
      preferred = root.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(preferred);
      try {
        localStorage.setItem(key, preferred);
      } catch {
        // Keep the choice for this visit.
      }
    });
  });
  systemTheme.addEventListener("change", () => {
    if (!preferred) applyTheme(systemPreference());
  });
})();
