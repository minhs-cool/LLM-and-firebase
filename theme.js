(() => {
  const storageKey = "study-app-theme";
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  let preference;
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (saved === "light" || saved === "dark") preference = saved;
  } catch { /* Theme switching also works when storage is unavailable. */ }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll("[data-theme-toggle]").forEach(button => {
      const label = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(theme === "dark"));
      button.title = label;
      button.querySelector("[data-theme-icon]").textContent = theme === "dark" ? "☀" : "☾";
    });
  }

  const preferredTheme = () => preference || (systemTheme.matches ? "dark" : "light");
  applyTheme(preferredTheme());

  document.addEventListener("DOMContentLoaded", () => {
    applyTheme(preferredTheme());
    document.querySelectorAll("[data-theme-toggle]").forEach(button => {
      button.addEventListener("click", () => {
        preference = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        try { window.localStorage.setItem(storageKey, preference); } catch { /* Keep the in-memory preference. */ }
        applyTheme(preference);
      });
    });
  });

  systemTheme.addEventListener("change", () => {
    if (!preference) applyTheme(preferredTheme());
  });
})();
