"use strict";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const ocean = document.querySelector(".ocean");
const motionButton = ocean.querySelector(".motion-control");
const canvas = ocean.querySelector(".surf-canvas");
let surf = null;
let oceanVisible = true;
let wavesPaused = false;
let surfTime = 2.58;
let lastFrameAt = 0;
let waveFrame = 0;
let pointerAt = -Infinity;

try {
  surf = initSurf(ocean);
} catch (error) {
  console.warn("The live ocean is unavailable in this browser.", error);
}

function drawWaves(now) {
  if (!lastFrameAt || now - lastFrameAt >= 31) {
    if (lastFrameAt) surfTime += Math.min((now - lastFrameAt) / 1000, 0.15);
    surf.draw(surfTime);
    lastFrameAt = now;
  }
  waveFrame = requestAnimationFrame(drawWaves);
}

function updateWaves() {
  const available = Boolean(surf) && !reducedMotion.matches;
  ocean.classList.toggle("has-surf", available);
  motionButton.hidden = !available;
  motionButton.textContent = wavesPaused ? "Play waves" : "Pause waves";
  const playing = available && oceanVisible && !wavesPaused;
  if (playing && !waveFrame) {
    waveFrame = requestAnimationFrame(drawWaves);
  } else if (!playing && waveFrame) {
    cancelAnimationFrame(waveFrame);
    waveFrame = 0;
    lastFrameAt = 0;
  }
}

if (surf) {
  surf.draw(surfTime);
  function resizeSurf() {
    if (!surf) return;
    surf.resize();
    surf.draw(surfTime);
  }

  if ("ResizeObserver" in window) {
    new ResizeObserver(resizeSurf).observe(ocean);
  } else {
    window.addEventListener("resize", resizeSurf);
  }

  canvas.addEventListener("webglcontextlost", () => {
    surf = null;
    updateWaves();
  });
}

motionButton.addEventListener("click", () => {
  wavesPaused = !wavesPaused;
  updateWaves();
});

function ripple(event) {
  if (!waveFrame || event.timeStamp - pointerAt < 135 || event.target.closest("a, button")) return;
  if (surf.ripple(event.clientX, event.clientY, surfTime)) pointerAt = event.timeStamp;
}

ocean.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "touch") ripple(event);
}, { passive: true });
ocean.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "touch") ripple(event);
}, { passive: true });

if ("IntersectionObserver" in window) {
  const heroObserver = new IntersectionObserver(([entry]) => {
    oceanVisible = entry.isIntersecting;
    updateWaves();
  });
  heroObserver.observe(ocean);

  if (!reducedMotion.matches) {
    document.documentElement.classList.add("reveal-ready");
    const portraitObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          portraitObserver.unobserve(entry.target);
        }
      }
    }, { threshold: 0.16 });
    document.querySelectorAll("[data-reveal]").forEach((element) => portraitObserver.observe(element));
  }
}

const work = document.querySelector(".work");
const beachFrame = work.querySelector(".beach-frame");
const beachScene = work.querySelector(".beach-scene");
const arrival = document.querySelector(".shore-arrival");
let beachFrameRequest = 0;

function zoomBeach() {
  beachFrameRequest = 0;
  if (reducedMotion.matches) return;
  const lead = Math.min(window.innerHeight * 0.17, 145);
  const travel = Math.max(1, work.offsetHeight - beachFrame.offsetHeight);
  const beachProgress = Math.min(1, Math.max(0, (lead - work.getBoundingClientRect().top) / (travel + lead)));
  const arrivalProgress = Math.min(1, Math.max(0, 1 - arrival.getBoundingClientRect().top / window.innerHeight));
  beachScene.style.setProperty("--beach-zoom", (1 + 0.36 * beachProgress).toFixed(3));
  arrival.style.setProperty("--arrival-zoom", (1.02 + 0.17 * arrivalProgress).toFixed(3));
}

function queueBeachZoom() {
  if (!beachFrameRequest && !reducedMotion.matches) beachFrameRequest = requestAnimationFrame(zoomBeach);
}

function updateMotion() {
  document.documentElement.classList.toggle("beach-zoom-ready", !reducedMotion.matches);
  updateWaves();
  queueBeachZoom();
}

window.addEventListener("scroll", queueBeachZoom, { passive: true });
window.addEventListener("resize", queueBeachZoom);
reducedMotion.addEventListener("change", updateMotion);
updateMotion();

const dialog = document.querySelector(".project-dialog");
if (typeof dialog.showModal === "function") {
  const dialogContent = dialog.querySelector(".dialog-project");
  let activeShell;

  for (const shell of document.querySelectorAll("[data-project-shell]")) {
    shell.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const project = document.querySelector(shell.hash);
      if (!project) return;

      event.preventDefault();
      const preview = project.querySelector(".project-art").cloneNode(true);
      const copy = project.querySelector(".project-copy").cloneNode(true);
      copy.querySelector("h3").id = "dialog-title";
      dialogContent.replaceChildren(preview, copy);
      activeShell = shell;
      dialog.showModal();
    });
  }

  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => activeShell.focus({ preventScroll: true }));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}
