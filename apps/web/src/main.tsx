import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@fontsource-variable/inter";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The splash stays long enough to be seen rather than flash, then gets out of the way.
const splash = document.getElementById("splash");
if (splash) {
  const fonts = document.fonts.ready;
  const shortest = new Promise((done) => setTimeout(done, Math.max(0, 700 - performance.now())));
  void Promise.all([fonts, shortest]).then(() => {
    splash.classList.add("done");
    setTimeout(() => splash.remove(), 400);
  });
}
