const userTile = document.getElementById("user-tile");
const powerButton = document.getElementById("power-button");
const lockScreen = document.getElementById("lock-screen");
const startupAudio = document.getElementById("xp-startup-audio");

// Paths
const DESKTOP_PATH = "desktop.html";  // standalone XP desktop page
const POWER_PATH = "Tricked.html";    // power off page

// When user clicks the Administrator tile:
userTile.addEventListener("click", () => {
  // Show welcome-xp.png as full-screen background
  lockScreen.style.backgroundImage = 'url("assets/wallpapers/welcome-xp.png")';
  lockScreen.style.backgroundSize = "cover";
  lockScreen.style.backgroundPosition = "center";

  // Hide tile and power controls while welcome is shown
  userTile.style.display = "none";
  if (powerButton) {
    const powerArea = powerButton.closest(".power-area");
    if (powerArea) {
      powerArea.style.display = "none";
    }
  }

  // Play startup sound during welcome
  if (startupAudio) {
    startupAudio.currentTime = 0;
    startupAudio.volume = 0.4; // adjust if needed
    startupAudio.play().catch(() => {
      // ignore if browser blocks for some reason
    });
  }

  // After ~sound duration, go to desktop
  // If your MP3 is ~3s, keep 3000; tweak to sync with the audio
  setTimeout(() => {
    window.location.href = DESKTOP_PATH;
  }, 3000);
});

// Power button -> Tricked.html
if (powerButton) {
  powerButton.addEventListener("click", (e) => {
    e.stopPropagation();
    window.location.href = POWER_PATH;
  });
}
