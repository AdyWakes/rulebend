import "./ui/style.css";
import { Game } from "./game.ts";

Game.start().catch((error: unknown) => {
  document.getElementById("goal")!.textContent = "The game could not start. It needs a browser with WebGL 2.";
  console.error(error);
});
