import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { TitleBar } from "./components/TitleBar";
import { UiProvider } from "./components/ui";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UiProvider>
      <TitleBar />
      <App />
    </UiProvider>
  </StrictMode>,
);
