import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MindMapApp } from "./mind-map";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MindMapApp />
  </StrictMode>
);
