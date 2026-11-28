// =============================
// WINDOW SYSTEM
// =============================

// =============================
// TOAST NOTIFICATIONS (replaces alert())
// =============================

function showToast(message, duration = 3000) {

  const container = document.getElementById("toast-container");
  if (!container) {
    // Fallback, should not normally happen
    console.log(message);
    return;
  }

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;

  container.appendChild(toast);

  // Force a frame so the transition actually plays
  requestAnimationFrame(() => {
    toast.classList.add("toast-show");
  });

  setTimeout(() => {

    toast.classList.remove("toast-show");
    toast.classList.add("toast-hide");

    setTimeout(() => {
      toast.remove();
    }, 300);

  }, duration);

}

let zIndex = 60;

const icons = document.querySelectorAll(".icon");
const windows = document.querySelectorAll(".window");
const taskbarApps = document.getElementById("taskbar-apps");

icons.forEach(icon => {

  const windowId = icon.dataset.window;
  const win = document.getElementById(windowId);

  if (!win) return;

  icon.addEventListener("click", () => {

    win.classList.remove("hidden");
    
    // Apply window type from data-type attribute
    const type = icon.dataset.type || "app";
    applyWindowType(win, type);
    
    focusWindow(win);

    createTaskbarIcon(win, icon);

    if (windowId === "settings-window") {
      const maxBtn = win.querySelector(".max-btn");
      if (maxBtn && !win.classList.contains("maximized")) {
        maxBtn.click();
      }
    }

  });

});

function focusWindow(win) {

  zIndex++;
  win.style.zIndex = zIndex;

}

windows.forEach(win => {

  win.addEventListener("mousedown", () => {
    focusWindow(win);
  });

});

// Window state tracking
const windowState = {};


// =============================
// WINDOW CONTROLS
// =============================

/* MINIMIZE */

document.querySelectorAll(".min-btn").forEach(btn => {

  btn.addEventListener("click", () => {

    const win = btn.closest(".window");
    const id = win.id;

    // (Wallpaper applies immediately on button click now)

    const icon = document.querySelector(`[data-task="${id}"]`);

    if (!icon) return;

    const iconRect = icon.getBoundingClientRect();
    const winRect = win.getBoundingClientRect();

    const dx = iconRect.left - winRect.left;
    const dy = iconRect.top - winRect.top;

    win.classList.add("minimizing");

    win.style.transform = `translate(${dx}px,${dy}px) scale(0.1)`;
    win.style.opacity = "0";

    setTimeout(() => {

      win.classList.add("hidden");

      win.classList.remove("minimizing");

      win.style.transform = "";
      win.style.opacity = "";

      windowState[id] = "minimized";

    }, 350);

  });

});


/* MAXIMIZE */

document.querySelectorAll(".max-btn").forEach(btn => {

  btn.addEventListener("click", () => {

    const win = btn.closest(".window");

    win.classList.add("size-transition");

    if (win.classList.contains("maximized")) {

      win.classList.remove("maximized");

      win.style.width = win.dataset.w;
      win.style.height = win.dataset.h;
      win.style.left = win.dataset.x;
      win.style.top = win.dataset.y;

    } else {

      win.dataset.w = win.style.width;
      win.dataset.h = win.style.height;
      win.dataset.x = win.style.left;
      win.dataset.y = win.style.top;

      win.style.left = "0";
      win.style.top = "0";
      win.style.width = "100vw";
      win.style.height = "calc(100vh - 50px)";

      win.classList.add("maximized");

    }

    // Remove the transition class once the animation finishes, so it
    // doesn't interfere with (slow down) subsequent dragging.
    setTimeout(() => {
      win.classList.remove("size-transition");
    }, 250);

  });

});


/* CLOSE */

document.querySelectorAll(".close-btn").forEach(btn => {

  btn.addEventListener("click", () => {

    const win = btn.closest(".window");
    const id = win.id;

    win.classList.add("hidden");

    const icon = document.querySelector(`[data-task="${id}"]`);

    if (icon) icon.remove();

    delete windowState[id];

  });

});


// =============================
// TASKBAR ICON SYSTEM
// =============================

function createTaskbarIcon(win, icon) {

  if (document.querySelector(`[data-task="${win.id}"]`)) return;

  const img = icon.querySelector("img").src;

  const app = document.createElement("img");

  app.src = img;
  app.className = "taskbar-app active";
  app.dataset.task = win.id;

  app.onclick = () => {

    if (win.classList.contains("hidden")) {

      win.classList.remove("hidden");
      focusWindow(win);

    } else {

      win.classList.add("hidden");

    }

  };

  taskbarApps.appendChild(app);

}

function removeTaskbarIcon(id) {

  const app = document.querySelector(`[data-task="${id}"]`);

  if (app) app.remove();

}


// =============================
// DRAG WINDOWS (shared mouse + touch handler, translate3d + RAF throttled)
// =============================

function makeWindowDraggable(win) {

  const header = win.querySelector(".window-header");
  if (!header) return;

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let baseLeft = 0;
  let baseTop = 0;
  let pendingDx = 0;
  let pendingDy = 0;
  let rafId = null;

  function applyTransformRAF() {

    rafId = null;
    win.style.transform = `translate3d(${pendingDx}px, ${pendingDy}px, 0)`;

  }

  function dragStart(clientX, clientY) {

    dragging = true;

    startX = clientX;
    startY = clientY;

    // offsetLeft/offsetTop reflect current computed position
    baseLeft = win.offsetLeft;
    baseTop = win.offsetTop;

    win.classList.add("dragging");

    focusWindow(win);

  }

  function dragMove(clientX, clientY) {

    if (!dragging) return;

    pendingDx = clientX - startX;
    pendingDy = clientY - startY;

    if (rafId === null) {
      rafId = requestAnimationFrame(applyTransformRAF);
    }

  }

  function dragEnd() {

    if (!dragging) return;

    dragging = false;

    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    // Commit the final position into left/top, then clear the transform,
    // so maximize/restore/minimize (which read win.style.left/top) keep working.
    win.style.left = baseLeft + pendingDx + "px";
    win.style.top = baseTop + pendingDy + "px";
    win.style.transform = "";

    pendingDx = 0;
    pendingDy = 0;

    win.classList.remove("dragging");

  }

  // Mouse
  header.addEventListener("mousedown", (e) => {
    dragStart(e.clientX, e.clientY);
  });

  document.addEventListener("mousemove", (e) => {
    dragMove(e.clientX, e.clientY);
  });

  document.addEventListener("mouseup", dragEnd);

  // Touch
  header.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    dragStart(t.clientX, t.clientY);
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!dragging) return;
    const t = e.touches[0];
    dragMove(t.clientX, t.clientY);
  }, { passive: true });

  document.addEventListener("touchend", dragEnd);

}

windows.forEach(makeWindowDraggable);
// =============================
// WINDOW RESIZING (drag from edges/corners)
// =============================

function makeWindowResizable(win) {

  const directions = ["top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"];
  const minWidth = 260;
  const minHeight = 160;

  directions.forEach(dir => {

    const handle = document.createElement("div");
    handle.className = `resize-handle ${dir}`;
    win.appendChild(handle);

    let resizing = false;
    let startX = 0, startY = 0;
    let startWidth = 0, startHeight = 0;
    let startLeft = 0, startTop = 0;

    handle.addEventListener("mousedown", (e) => {

      if (win.classList.contains("maximized")) return;

      e.stopPropagation();
      e.preventDefault();

      resizing = true;

      startX = e.clientX;
      startY = e.clientY;
      startWidth = win.offsetWidth;
      startHeight = win.offsetHeight;
      startLeft = win.offsetLeft;
      startTop = win.offsetTop;

      focusWindow(win);
      win.classList.add("dragging");

    });

    document.addEventListener("mousemove", (e) => {

      if (!resizing) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (dir.includes("right")) {
        win.style.width = Math.max(minWidth, startWidth + dx) + "px";
      }

      if (dir.includes("left")) {
        const newWidth = Math.max(minWidth, startWidth - dx);
        win.style.width = newWidth + "px";
        win.style.left = startLeft + (startWidth - newWidth) + "px";
      }

      if (dir.includes("bottom")) {
        win.style.height = Math.max(minHeight, startHeight + dy) + "px";
      }

      if (dir.includes("top")) {
        const newHeight = Math.max(minHeight, startHeight - dy);
        win.style.height = newHeight + "px";
        win.style.top = startTop + (startHeight - newHeight) + "px";
      }

    });

    document.addEventListener("mouseup", () => {
      if (!resizing) return;
      resizing = false;
      win.classList.remove("dragging");
    });

  });

}

windows.forEach(makeWindowResizable);

// =============================
// START MENU
// =============================

const startButton = document.getElementById("start-button");
const startMenu = document.getElementById("start-menu");

startButton.addEventListener("click", (e) => {

  e.stopPropagation();

  startMenu.classList.toggle("open");

});

startMenu.addEventListener("click", (e) => {

  e.stopPropagation();

});

document.addEventListener("click", () => {

  startMenu.classList.remove("open");

});


// =============================
// CLOCK
// =============================

function updateClock() {

  const now = new Date();

  const days = [
    "SUNDAY","MONDAY","TUESDAY",
    "WEDNESDAY","THURSDAY","FRIDAY","SATURDAY"
  ];

  const months = [
    "JANUARY","FEBRUARY","MARCH","APRIL",
    "MAY","JUNE","JULY","AUGUST",
    "SEPTEMBER","OCTOBER","NOVEMBER","DECEMBER"
  ];

  document.getElementById("day").textContent = days[now.getDay()];

  document.getElementById("date").textContent =
    `${now.getDate()} ${months[now.getMonth()]}, ${now.getFullYear()}`;

  let h = now.getHours();
  let m = now.getMinutes();
  let ampm = h >= 12 ? "PM" : "AM";

  h = h % 12 || 12;
  m = m < 10 ? "0" + m : m;

  document.getElementById("time").textContent = `${h}:${m} ${ampm}`;

}

setInterval(updateClock, 1000);
updateClock();


// =============================
// SEARCH BAR (working search: filters apps, Enter opens first match)
// =============================

const wrapper = document.querySelector(".input-wrapper");
const searchIcon = document.querySelector(".search-icon");
const taskbarSearchInput = document.getElementById("taskbar-search-input");
const startSearchInput = document.getElementById("start-search-input");
const startSearchEmpty = document.getElementById("start-search-empty");

if (searchIcon) {

  searchIcon.addEventListener("click", () => {

    wrapper.classList.toggle("active");

    if (wrapper.classList.contains("active") && taskbarSearchInput) {
      taskbarSearchInput.focus();
    }

  });

}

function getSearchableApps() {
  return Array.from(document.querySelectorAll(".start-grid .icon"));
}

function filterApps(query) {

  const q = query.trim().toLowerCase();
  const apps = getSearchableApps();
  let visibleCount = 0;

  apps.forEach(app => {

    const label = app.querySelector("span")?.textContent?.toLowerCase() || "";
    const matches = q === "" || label.includes(q);

    app.classList.toggle("hidden", !matches);

    if (matches) visibleCount++;

  });

  if (startSearchEmpty) {
    startSearchEmpty.classList.toggle("hidden", !(q !== "" && visibleCount === 0));
  }

}

function resetAppFilter() {
  filterApps("");
}

function openFirstMatch(query) {

  const q = query.trim().toLowerCase();

  if (q === "") return;

  const match = getSearchableApps().find(app => {
    const label = app.querySelector("span")?.textContent?.toLowerCase() || "";
    return label.includes(q);
  });

  if (match) match.click();

}

// Taskbar search: opens/filters the start menu as you type
if (taskbarSearchInput) {

  taskbarSearchInput.addEventListener("input", () => {

    const query = taskbarSearchInput.value;

    if (query.trim() !== "") {
      startMenu.classList.add("open");
    }

    filterApps(query);

    if (startSearchInput) startSearchInput.value = query;

  });

  taskbarSearchInput.addEventListener("keydown", (e) => {

    if (e.key === "Enter") {

      openFirstMatch(taskbarSearchInput.value);

      taskbarSearchInput.value = "";
      if (startSearchInput) startSearchInput.value = "";
      resetAppFilter();
      startMenu.classList.remove("open");
      wrapper.classList.remove("active");

    } else if (e.key === "Escape") {

      taskbarSearchInput.value = "";
      resetAppFilter();
      startMenu.classList.remove("open");
      wrapper.classList.remove("active");

    }

  });

  // Prevent the document click-to-close-start-menu handler from firing
  // when the click originated inside the taskbar search box.
  taskbarSearchInput.addEventListener("click", (e) => e.stopPropagation());

}

// Start-menu's own search box
if (startSearchInput) {

  startSearchInput.addEventListener("input", () => {

    const query = startSearchInput.value;

    filterApps(query);

    if (taskbarSearchInput) taskbarSearchInput.value = query;

  });

  startSearchInput.addEventListener("keydown", (e) => {

    if (e.key === "Enter") {

      openFirstMatch(startSearchInput.value);

      startSearchInput.value = "";
      if (taskbarSearchInput) taskbarSearchInput.value = "";
      resetAppFilter();
      startMenu.classList.remove("open");

    } else if (e.key === "Escape") {

      startSearchInput.value = "";
      resetAppFilter();

    }

  });

  startSearchInput.addEventListener("click", (e) => e.stopPropagation());

}

// Reset the filter whenever the start menu is closed, so it's fresh next open
document.addEventListener("click", () => {
  if (startSearchInput) startSearchInput.value = "";
  if (taskbarSearchInput) taskbarSearchInput.value = "";
  resetAppFilter();
});


// =============================
// TERMINAL
// =============================

const cmdInput = document.getElementById("cmd-input");
const cmdOutput = document.getElementById("cmd-output");

function print(text) {
  if (!cmdOutput) return;

  const line = document.createElement("div");
  line.textContent = text;

  cmdOutput.appendChild(line);

  cmdOutput.scrollTop = cmdOutput.scrollHeight;

}

function handleCommand(cmd) {

  const c = cmd.toLowerCase().trim();

  switch (c) {

    case "help":

      print("Available commands:");
      print("  help                    - Show this help message");
      print("  about creator           - About the developer");
      print("  about this project      - About Samurai OS");
      print("  date                    - Show current date");
      print("  time                    - Show current time");
      print("  open github             - Open GitHub in new tab");
      print("  open portfolio          - Open portfolio in new tab");
      print("  clear                   - Clear the terminal");

      break;

    case "about this project":

      print("Samurai OS Terminal");
      print("Built by Andrew");
      print("A fun project to learn JavaScript and create a cool terminal experience!");
      print("Inspired by classic OS and Windows terminals.");

      break;

    case "about creator":

      print("Andrew is a passionate developer and designer.");
      print("Loves creating fun projects and learning new technologies.");
      print("Check out my portfolio for more cool stuff!");

      break;

    case "date":

      print(new Date().toLocaleDateString());

      break;

    case "time":

      print(new Date().toLocaleTimeString());

      break;

    case "open github":

      window.open("https://github.com/andrew-fernando-15", "_blank");
      print("Opening GitHub...");

      break;

    case "open portfolio":

      const portfolioWindow = document.getElementById("portfolio-window");
      if (portfolioWindow) {
        portfolioWindow.classList.remove("hidden");
        applyWindowType(portfolioWindow, "social");
        focusWindow(portfolioWindow);
        const portfolioIcon = document.querySelector('[data-window="portfolio-window"]');
        if (portfolioIcon) {
          createTaskbarIcon(portfolioWindow, portfolioIcon);
        }
      }
      print("Opening portfolio...");

      break;

    case "clear":

      cmdOutput.innerHTML = "";

      break;

    case "help me":

      break;

    default:

      print("Command not found. Type 'help' for available commands.");

  }

}

if (cmdInput) {

  cmdInput.addEventListener("keydown", function(e) {

    if (e.key === "Enter") {

      const command = this.value.trim();

      if (command === "") return;

      const space = document.createElement("div");
      space.innerHTML = "&nbsp;";
      cmdOutput.appendChild(space);

      const cmdLine = document.createElement("div");
      cmdLine.innerHTML = "<span style='color:#0f0'>C:\\></span> " + command;
      cmdOutput.appendChild(cmdLine);

      handleCommand(command);

      this.value = "";

    }

  });

}

if (cmdOutput) {

  print("Samurai OS Terminal");
  print("Type 'help'");

}

// =============================
// WALLPAPER (static, chosen from Settings)
// =============================

// wallpapers array now lives in js/config.js
const WALLPAPER_STORAGE_KEY = "mrFernandoOS.wallpaper";

// The wallpaper actually shown on the desktop right now.
let currentWallpaper = localStorage.getItem(WALLPAPER_STORAGE_KEY) || wallpapers[0];

// The wallpaper the user picked in Settings but hasn't applied yet
// (applied = swapped onto the desktop when the Settings window is minimized).
let pendingWallpaper = null;

function setDesktopWallpaper(url) {

  const desktop = document.querySelector(".desktop");
  if (!desktop) return;

  desktop.style.backgroundImage = `url('${url}')`;
  currentWallpaper = url;

  localStorage.setItem(WALLPAPER_STORAGE_KEY, url);

}

// Apply the saved/default wallpaper on load.
setDesktopWallpaper(currentWallpaper);

// Build the wallpaper thumbnail grid inside Settings > Appearance.
function buildWallpaperPicker() {

  const grid = document.getElementById("wallpaper-options");
  const applyBtn = document.getElementById("wallpaper-apply-btn");

  if (!grid || !applyBtn) return;

  grid.innerHTML = "";

  wallpapers.forEach(url => {

    const thumb = document.createElement("div");
    thumb.className = "wallpaper-thumb";
    thumb.style.backgroundImage = `url('${url}')`;
    thumb.dataset.wallpaper = url;

    if (url === currentWallpaper) {
      thumb.classList.add("selected");
    }

    thumb.addEventListener("click", () => {

      grid.querySelectorAll(".wallpaper-thumb").forEach(t => t.classList.remove("selected"));
      thumb.classList.add("selected");

      pendingWallpaper = url;
      applyBtn.disabled = (pendingWallpaper === currentWallpaper);

    });

    grid.appendChild(thumb);

  });

  applyBtn.disabled = true;

}

document.getElementById("wallpaper-apply-btn")?.addEventListener("click", () => {

  if (!pendingWallpaper || pendingWallpaper === currentWallpaper) return;

  setDesktopWallpaper(pendingWallpaper);
  pendingWallpaper = null;
  
  showToast("Wallpaper applied successfully");

  document.getElementById("wallpaper-apply-btn").disabled = true;

});

// =============================
// DESKTOP CONTEXT MENU
// =============================

const desktop = document.querySelector(".desktop");
const menu = document.getElementById("desktop-menu");

if(desktop && menu){

desktop.addEventListener("contextmenu",(e)=>{

e.preventDefault();

menu.style.display="block";
menu.style.left=e.pageX+"px";
menu.style.top=e.pageY+"px";

});

document.addEventListener("click",()=>{

menu.style.display="none";

});

}

// =============================
// ABOUT SAMURAI OS
// =============================

function openAbout(){

const win=document.getElementById("about-window");

if(!win) return;

win.classList.remove("hidden");

focusWindow(win);

createTaskbarIcon(win,{
querySelector:()=>({src:"icons/about.png"})
});

}

// =============================
// WINDOW SIZE TYPES
// =============================

function applyWindowType(win, type) {
  if (type === "social") {
    win.classList.add("window-social");
    win.classList.remove("window-app");
  } else if (type === "app") {
    win.classList.add("window-app");
    win.classList.remove("window-social");
  }
}

// =============================
// FILE EXPLORER
// =============================

// fileSystemData now lives in js/config.js
let currentFolder = null;
let currentLocation = "ThisPC";
let navigationHistory = [];

function updateBackButton() {
  const backBtn = document.getElementById("explorer-back");
  if (backBtn) {
    backBtn.disabled = navigationHistory.length === 0;
    backBtn.style.opacity = navigationHistory.length === 0 ? "0.5" : "1";
    backBtn.style.cursor = navigationHistory.length === 0 ? "not-allowed" : "pointer";
  }
}

function updateExplorerPath() {
  const breadcrumb = document.getElementById("explorer-breadcrumb");
  if (breadcrumb) {
    if (currentFolder) {
      breadcrumb.textContent = `This PC > ${currentLocation} > ${currentFolder}`;
    } else {
      breadcrumb.textContent = `This PC > ${currentLocation}`;
    }
  }
}

function openFolder(folderName) {
  const container = document.getElementById("file-system");
  
  if (!container) return;
  
  if (!fileSystemData[folderName]) return;
  
  // Save current state to history before navigating
  navigationHistory.push({
    location: currentLocation,
    folder: currentFolder
  });
  updateBackButton();
  
  const folder = fileSystemData[folderName];
  
  container.innerHTML = "";
  currentFolder = folderName;
  updateExplorerPath();
  
  folder.items.forEach(item => {
    const div = document.createElement("div");
    const isFolder = !item.includes(".") || item === "Playlist" || item === "Project Folder";
    
    div.className = isFolder ? "explorer-folder" : "explorer-file";
    div.innerHTML = `
      <div class="explorer-icon">${isFolder ? '<div class="folder-icon"></div>' : '<div class="file-icon"></div>'}</div>
      <div class="explorer-name">${item}</div>
    `;
    div.style.cursor = "pointer";
    div.addEventListener("click", () => {
      if (isFolder) {
        openFolder(item);
      } else {
        showToast(`Opening: ${item}`);
      }
    });
    container.appendChild(div);
  });
}

function navigateToLocation(location) {
  const container = document.getElementById("file-system");
  const sidebar = document.querySelectorAll(".sidebar-item");
  
  if (!container) return;
  
  // Only save to history if we're actually changing location/folder
  if (currentLocation !== location || currentFolder !== null) {
    navigationHistory.push({
      location: currentLocation,
      folder: currentFolder
    });
  }
  updateBackButton();
  
  // Update active sidebar item
  sidebar.forEach(item => {
    item.classList.remove("active");
    if (item.dataset.nav === location) {
      item.classList.add("active");
    }
  });
  
  currentLocation = location;
  currentFolder = null;
  
  container.innerHTML = "";
  updateExplorerPath();
  
  if (!fileSystemData[location]) return;
  
  const locationData = fileSystemData[location];
  
  locationData.items.forEach(itemName => {
    const div = document.createElement("div");
    div.className = "explorer-folder";
    div.innerHTML = `
      <div class="explorer-icon"><div class="folder-icon"></div></div>
      <div class="explorer-name">${itemName}</div>
    `;
    div.style.cursor = "pointer";
    div.addEventListener("click", () => {
      openFolder(itemName);
    });
    container.appendChild(div);
  });
}

function goBack() {
  if (navigationHistory.length === 0) return;
  
  const previous = navigationHistory.pop();
  updateBackButton();
  
  // Restore previous state without adding to history again
  currentLocation = previous.location;
  currentFolder = previous.folder;
  
  const container = document.getElementById("file-system");
  const sidebar = document.querySelectorAll(".sidebar-item");
  
  if (!container) return;
  
  // Update active sidebar item
  sidebar.forEach(item => {
    item.classList.remove("active");
    if (item.dataset.nav === currentLocation) {
      item.classList.add("active");
    }
  });
  
  container.innerHTML = "";
  updateExplorerPath();
  
  // If we were in a folder, show its contents
  if (currentFolder) {
    const folder = fileSystemData[currentFolder];
    if (folder) {
      folder.items.forEach(item => {
        const div = document.createElement("div");
        const isFolder = !item.includes(".") || item === "Playlist" || item === "Project Folder";
        
        div.className = isFolder ? "explorer-folder" : "explorer-file";
        div.innerHTML = `
          <div class="explorer-icon">${isFolder ? '<div class="folder-icon"></div>' : '<div class="file-icon"></div>'}</div>
          <div class="explorer-name">${item}</div>
        `;
        div.style.cursor = "pointer";
        div.addEventListener("click", () => {
          if (isFolder) {
            openFolder(item);
          } else {
            showToast(`Opening: ${item}`);
          }
        });
        container.appendChild(div);
      });
    }
  } else {
    // Show the location's folders
    const locationData = fileSystemData[currentLocation];
    if (locationData) {
      locationData.items.forEach(itemName => {
        const div = document.createElement("div");
        div.className = "explorer-folder";
        div.innerHTML = `
          <div class="explorer-icon"><div class="folder-icon"></div></div>
          <div class="explorer-name">${itemName}</div>
        `;
        div.style.cursor = "pointer";
        div.addEventListener("click", () => {
          openFolder(itemName);
        });
        container.appendChild(div);
      });
    }
  }
}

// Back button handler
const backBtn = document.getElementById("explorer-back");
if (backBtn) {
  backBtn.addEventListener("click", goBack);
}

// Sidebar navigation
const sidebarItems = document.querySelectorAll(".sidebar-item");
sidebarItems.forEach(item => {
  item.addEventListener("click", () => {
    const location = item.dataset.nav;
    navigateToLocation(location);
  });
});

// Toolbar buttons (placeholder functionality)
const newBtn = document.getElementById("explorer-new");
const sortBtn = document.getElementById("explorer-sort");
const viewBtn = document.getElementById("explorer-view");

if (newBtn) {
  newBtn.addEventListener("click", () => {
    showToast("New Folder/File functionality coming soon");
  });
}

if (sortBtn) {
  sortBtn.addEventListener("click", () => {
    showToast("Sort options coming soon");
  });
}

if (viewBtn) {
  viewBtn.addEventListener("click", () => {
    showToast("View options coming soon");
  });
}

// Initialize file explorer with This PC
const explorerWindow = document.getElementById("explorer-window");
if (explorerWindow) {
  const fileSystemContainer = document.getElementById("file-system");
  if (fileSystemContainer && fileSystemContainer.children.length === 0) {
    navigateToLocation("ThisPC");
    updateBackButton();
  }
}


// =============================
// CLICK TO GROW FLOWER
// =============================

let flowerClicks = 0;
const flowerStages = ["🌱", "🌿", "🌱", "🌾", "🌻"];

const flowerBtn = document.getElementById("flower-btn");
const flowerDisplay = document.getElementById("flower-display");
const flowerCount = document.getElementById("flower-count");

if (flowerBtn) {
  flowerBtn.addEventListener("click", () => {
    flowerClicks++;
    
    if (flowerDisplay) {
      const stageIndex = Math.min(flowerClicks, flowerStages.length - 1);
      flowerDisplay.textContent = flowerStages[stageIndex];
      flowerDisplay.style.transform = `scale(${1 + (flowerClicks * 0.05)})`;
      flowerDisplay.style.transition = "transform .3s ease";
    }
    
    if (flowerCount) {
      flowerCount.textContent = `Clicks: ${flowerClicks}`;
    }
  });
}

// =============================
// START MENU APP LAUNCH
// =============================

const startMenuIcons = document.querySelectorAll(".start-grid .icon");

startMenuIcons.forEach(icon => {
  icon.addEventListener("click", () => {
    const windowId = icon.dataset.window;
    const type = icon.dataset.type || "app";
    const win = document.getElementById(windowId);
    
    if (!win) return;
    
    win.classList.remove("hidden");
    applyWindowType(win, type);
    focusWindow(win);
    
    const iconElement = document.querySelector(`[data-window="${windowId}"]`);
    if (iconElement) {
      createTaskbarIcon(win, iconElement);
    }
    
    startMenu.classList.remove("open");

    if (typeof taskbarSearchInput !== "undefined" && taskbarSearchInput) taskbarSearchInput.value = "";
    if (typeof startSearchInput !== "undefined" && startSearchInput) startSearchInput.value = "";
    if (typeof resetAppFilter === "function") resetAppFilter();
  });
});

// =============================
// LINKEDIN PROFILE INTERACTIONS
// =============================

const linkedInConnectBtn = document.getElementById("linkedin-connect");
const linkedInMessageBtn = document.getElementById("linkedin-message");
const linkedInPortfolioBtn = document.getElementById("linkedin-portfolio");

if (linkedInConnectBtn) {
  linkedInConnectBtn.addEventListener("click", () => {
    showToast("Connection request sent! Andrew will review your request soon.");
  });
}

if (linkedInMessageBtn) {
  linkedInMessageBtn.addEventListener("click", () => {
    showToast("📧 Send a message to andrewafdo@gmail.com")
  });
}

if (linkedInPortfolioBtn) {
  linkedInPortfolioBtn.addEventListener("click", () => {
    const portfolioWindow = document.getElementById("portfolio-window");
    if (portfolioWindow) {
      portfolioWindow.classList.remove("hidden");
      applyWindowType(portfolioWindow, "social");
      focusWindow(portfolioWindow);
      
      const portfolioIcon = document.querySelector('[data-window="portfolio-window"]');
      if (portfolioIcon) {
        createTaskbarIcon(portfolioWindow, portfolioIcon);
      }
    }
  });
}


// =============================
// INSTAGRAM PROFILE BUTTONS
// =============================

const instagramViewWorkBtn = document.getElementById("instagram-view-work");
const instagramMessageBtn = document.getElementById("instagram-message");
const instagramOpenBtn = document.getElementById("instagram-open");

if (instagramViewWorkBtn) {
  instagramViewWorkBtn.addEventListener("click", () => {
    const portfolioWin = document.getElementById("portfolio-window");
    if (portfolioWin) {
      portfolioWin.classList.remove("hidden");
      applyWindowType(portfolioWin, "social");
      focusWindow(portfolioWin);
      createTaskbarIcon(portfolioWin, document.querySelector('[data-window="portfolio-window"]'));
    }
  });
}

if (instagramMessageBtn) {
  instagramMessageBtn.addEventListener("click", () => {
    showToast("📧 Send a message to andrewafdo@gmail.com");
  });
}

if (instagramOpenBtn) {
  instagramOpenBtn.addEventListener("click", () => {
    window.open("https://instagram.com/andrew__263739", "_blank");
  });
}


// =============================
// GITHUB PROFILE BUTTONS
// =============================

const githubViewProjectsBtn = document.getElementById("github-view-projects");
const githubMessageBtn = document.getElementById("github-message");
const githubOpenBtn = document.getElementById("github-open");

if (githubViewProjectsBtn) {
  githubViewProjectsBtn.addEventListener("click", () => {
    const portfolioWindow = document.getElementById("portfolio-window");
    if (portfolioWindow) {
      portfolioWindow.classList.remove("hidden");
      applyWindowType(portfolioWindow, "social");
      focusWindow(portfolioWindow);
      
      const portfolioIcon = document.querySelector('[data-window="portfolio-window"]');
      if (portfolioIcon) {
        createTaskbarIcon(portfolioWindow, portfolioIcon);
      }
    }
  });
}

if (githubMessageBtn) {
  githubMessageBtn.addEventListener("click", () => {
    showToast("📧 Send a message to andrewafdo@gmail.com");
  });
}

if (githubOpenBtn) {
  githubOpenBtn.addEventListener("click", () => {
    window.open("https://github.com/andrew-fernando-15", "_blank");
  });
}


// =============================
// PORTFOLIO PROJECT CARDS
// =============================

const projectCards = document.querySelectorAll(".project-card");

// Category tab filtering
const tabButtons = document.querySelectorAll(".tab-btn");

tabButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    tabButtons.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");

    const filter = btn.dataset.filter;

    projectCards.forEach(card => {
      const category = card.dataset.category;
      if (filter === "all" || category === filter) {
        card.classList.remove("hidden");
      } else {
        card.classList.add("hidden");
      }
    });
  });
});

projectCards.forEach(card => {
  const expandedView = card.querySelector(".project-expanded");
  const briefView = card.querySelector(".project-brief");
  
  card.addEventListener("click", () => {
    const isExpanded = expandedView.style.display !== "none";
    
    if (isExpanded) {
      // Collapse
      expandedView.style.display = "none";
      briefView.style.display = "flex";
    } else {
      // Expand
      briefView.style.display = "none";
      expandedView.style.display = "flex";
    }
  });
});

// =============================
// FLIP CARD ANIMATION
// =============================
function flipCard() {
  const card = document.getElementById("aboutCard");
  if (card) {
    card.classList.toggle("flipped");
  }
}
const aboutWindow = document.getElementById("about-window");
if (aboutWindow) {
  // Disable maximize button
  const maxBtn = aboutWindow.querySelector(".max-btn");
  if (maxBtn) maxBtn.style.display = "none";
}

// =============================
// GAMES
// =============================

// gameIcons now lives in js/config.js
function openGameWindow(windowId) {
  const win = document.getElementById(windowId);
  if (!win) return;
  win.classList.remove("hidden");
  applyWindowType(win, "app");
  focusWindow(win);

  if (!document.querySelector(`[data-task="${windowId}"]`)) {
    const app = document.createElement("img");
    app.src = gameIcons[windowId];
    app.className = "taskbar-app active";
    app.dataset.task = windowId;

    app.onclick = () => {
      if (win.classList.contains("hidden")) {
        win.classList.remove("hidden");
        focusWindow(win);
      } else {
        win.classList.add("hidden");
      }
    };

    taskbarApps.appendChild(app);
  }
}

// =============================
// KEYBOARD SHORTCUTS
// =============================
// =============================
// ALT+Q WINDOW SWITCHER (Windows Alt-Tab style overlay)
// =============================

const switcherOverlay = document.getElementById("window-switcher");
const switcherCards = document.getElementById("window-switcher-cards");

let switcherActive = false;
let switcherOrder = [];
let switcherIndex = 0;

function getWindowTitle(win) {
  const span = win.querySelector(".window-header span");
  return span ? span.textContent.trim() : win.id;
}

function getWindowIconSrc(win) {
  const iconBtn = document.querySelector(`[data-window="${win.id}"]`);
  const img = iconBtn ? iconBtn.querySelector("img") : null;
  return img ? img.src : "";
}

function openSwitcher() {

  switcherOrder = Array.from(windows)
    .filter(w => !w.classList.contains("hidden"))
    .sort((a, b) => parseInt(b.style.zIndex || "0", 10) - parseInt(a.style.zIndex || "0", 10));

  if (switcherOrder.length < 2) return;

  switcherActive = true;
  switcherIndex = 1;

  renderSwitcher();

  switcherOverlay.classList.remove("hidden");

}

function renderSwitcher() {

  switcherCards.innerHTML = "";

  switcherOrder.forEach((win, i) => {

    const card = document.createElement("div");
    card.className = "switcher-card" + (i === switcherIndex ? " selected" : "");

    const icon = document.createElement("img");
    icon.src = getWindowIconSrc(win);

    const label = document.createElement("span");
    label.textContent = getWindowTitle(win);

    card.appendChild(icon);
    card.appendChild(label);

    switcherCards.appendChild(card);

  });

}

function advanceSwitcher() {
  switcherIndex = (switcherIndex + 1) % switcherOrder.length;
  renderSwitcher();
}

function closeSwitcher(commit) {

  if (commit && switcherOrder[switcherIndex]) {
    focusWindow(switcherOrder[switcherIndex]);
  }

  switcherActive = false;
  switcherOverlay.classList.add("hidden");
  switcherCards.innerHTML = "";

}

document.addEventListener("keyup", (e) => {

  if (e.key === "Alt" && switcherActive) {
    closeSwitcher(true);
  }

});
// Returns the currently-focused (highest z-index, visible) window, if any.
function getFocusedWindow() {

  let top = null;
  let topZ = -Infinity;

  windows.forEach(win => {

    if (win.classList.contains("hidden")) return;

    const z = parseInt(win.style.zIndex || "0", 10);

    if (z > topZ) {
      topZ = z;
      top = win;
    }

  });

  return top;

}

document.addEventListener("keydown", (e) => {

  // Don't hijack Esc/Alt+Tab while the user is typing in an input/textarea,
  // EXCEPT Esc, which should still be able to close things like the terminal.
  const isTyping = ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName);

  if (e.key === "Escape") {
    if (switcherActive) {
      closeSwitcher(false);
      return;
    }

    if (startMenu.classList.contains("open")) {
      startMenu.classList.remove("open");
      return;
    }

    const focused = getFocusedWindow();
    if (focused) {
      focused.classList.add("hidden");
    }

    return;

  }

  if (isTyping) return;

  if (e.key.toLowerCase() === "q" && e.altKey) {

    e.preventDefault();

    if (!switcherActive) {
      openSwitcher();
    } else {
      advanceSwitcher();
    }

    return;

  }

});

document.getElementById("launch-tetris")?.addEventListener("click", () => openGameWindow("tetris-window"));
document.getElementById("launch-snake")?.addEventListener("click", () => openGameWindow("snake-window"));
document.getElementById("launch-connect4")?.addEventListener("click", () => openGameWindow("connect4-window"));
document.getElementById("launch-wordattack")?.addEventListener("click", () => openGameWindow("wordattack-window"));

// =============================
// SETTINGS WINDOW
// =============================

function openSettingsWindow() {

  const win = document.getElementById("settings-window");
  if (!win) return;

  win.classList.remove("hidden");
  applyWindowType(win, "app");
  focusWindow(win);

  if (startMenu.classList.contains("open")) {
    startMenu.classList.remove("open");
  }

  buildWallpaperPicker();

  // Show a taskbar icon for Settings only while it's actually open,
  // using the dedicated settings image icon (not a pinned taskbar button).
  if (!document.querySelector('[data-task="settings-window"]')) {

    const fakeIcon = document.createElement("div");
    const img = document.createElement("img");
    img.src = 'assets/images/Settings.png';
    fakeIcon.appendChild(img);

    createTaskbarIcon(win, fakeIcon);

  }

}

document.getElementById("start-settings-btn")?.addEventListener("click", openSettingsWindow);
document.getElementById("desktop-settings-btn")?.addEventListener("click", openSettingsWindow);

// Sidebar category switching (only "Appearance" has real content in this
// demo; other categories just show a friendly toast).
document.querySelectorAll(".settings-nav-item").forEach(item => {

  item.addEventListener("click", () => {

    document.querySelectorAll(".settings-nav-item").forEach(i => i.classList.remove("active"));
    item.classList.add("active");

    if (item.dataset.pane !== "appearance") {
      showToast(`${item.textContent.trim()} settings coming soon`);
    }

  });

});

// Appearance (Auto / Light / Dark) selection
document.querySelectorAll(".appearance-option").forEach(option => {

  option.addEventListener("click", () => {

    document.querySelectorAll(".appearance-option").forEach(o => o.classList.remove("active"));
    option.classList.add("active");

    const theme = option.dataset.theme;
    showToast(`Appearance set to ${theme.charAt(0).toUpperCase() + theme.slice(1)}`);

  });

});

// Accent color swatches — updates the OS accent color live via CSS variables
function hexToRgbString(hex) {

  const clean = hex.replace("#", "");
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);

  return `${r}, ${g}, ${b}`;

}

document.querySelectorAll(".accent-swatch").forEach(swatch => {

  swatch.addEventListener("click", () => {

    document.querySelectorAll(".accent-swatch").forEach(s => s.classList.remove("active"));
    swatch.classList.add("active");

    const color = swatch.dataset.color;

    if (color && color !== "multicolor") {
      document.documentElement.style.setProperty("--accent", color);
      document.documentElement.style.setProperty("--accent-rgb", hexToRgbString(color));
    }

  });

});

// Toggle switches just give feedback in this demo
document.querySelectorAll(".settings-toggle-row .switch input").forEach(toggle => {

  toggle.addEventListener("change", () => {
    showToast(toggle.checked ? "Enabled" : "Disabled");
  });

});