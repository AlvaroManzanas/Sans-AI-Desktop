const back = document.getElementById("back");
back.addEventListener("click", (event) => {
  event.preventDefault();
  if (window.desktop?.closeWindow) window.desktop.closeWindow();
  else window.close();
});
