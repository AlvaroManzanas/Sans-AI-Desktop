(() => {
  try {
    const theme = JSON.parse(localStorage.getItem("theme"));
    if (theme === "arctic" || theme === "petal") {
      document.documentElement.dataset.theme = theme;
    }
  } catch {
    // Storage is optional; the default theme still loads.
  }
})();
