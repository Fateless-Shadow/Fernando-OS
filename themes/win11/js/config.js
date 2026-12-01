// =============================
// APP CONFIG / DATA
// Central place for data that used to be scattered inline in homescreen.js.
// Loaded before homescreen.js, so these are plain globals it can use.
// =============================

const fileSystemData = {
  "Desktop": { type: "location", items: ["Screenshot.png", "Project Folder"] },
  "Downloads": { type: "location", items: ["Document.pdf", "Image.jpg", "Archive.zip"] },
  "Documents": { type: "location", items: ["Resume.pdf", "Cover Letter.docx", "Notes.txt"] },
  "Pictures": { type: "location", items: ["Wallpaper1.png", "Wallpaper2.png", "Logo.png"] },
  "Music": { type: "location", items: ["Song1.mp3", "Song2.mp3", "Playlist"] },
  "Videos": { type: "location", items: ["Movie.mp4", "Tutorial.mp4"] },
  "ThisPC": { type: "location", items: ["Desktop", "Documents", "Downloads", "Music", "Pictures", "Videos"] },
  "Network": { type: "location", items: [] }
};

const wallpapers = [
  "assets/images/img-1.jfif",
  "assets/images/img-2.jpg",
  "assets/images/img-3.jfif",
  "assets/images/img-4.jfif",
  "assets/images/img-5.jpg",
  "assets/images/img-6.jpg",
  "assets/images/img-7.jpg",
  "assets/images/img-8.jpg",
  "assets/images/img-9.jpg",
  "assets/images/img-10.jpg",
  "assets/images/img-11.jpg",
  "assets/images/img-12.jpg",
  "assets/images/img-13.jpg",
  "assets/images/img-14.jfif",
  "assets/images/img-15.jpg",
  "assets/images/img-16.jpg",
  "assets/images/img-17.jpg",
  "assets/images/img-18.jpg",
  "assets/images/img-19.jpg",
  "assets/images/img-20.jpg"
];

const afosExternalLinks = {
  github: "https://github.com/andrew-fernando-15",
  linkedin: "https://www.linkedin.com/in/andrew-fernando"
};

const appCategories = [
  { id: "all", label: "All Applications" },
  { id: "applications", label: "Applications" },
  { id: "projects", label: "Projects" },
  { id: "system", label: "System" },
  { id: "social", label: "Social" }
];

const AFOS_APP_LIFECYCLE = Object.freeze({
  AVAILABLE: "AVAILABLE",
  LAUNCHED: "LAUNCHED",
  OPEN: "OPEN",
  FOCUSED: "FOCUSED",
  MINIMIZED: "MINIMIZED",
  RESTORED: "RESTORED",
  CLOSED: "CLOSED"
});

const appRegistry = [
  {
    id: "files",
    name: "File Explorer",
    title: "File Explorer",
    windowId: "explorer-window",
    icon: "assets/icons/File.png",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: true,
    keywords: ["files", "explorer", "folders", "documents", "pc"]
  },
  {
    id: "terminal",
    name: "Terminal",
    title: "Terminal",
    windowId: "cmd-window",
    icon: "assets/icons/arch.png",
    type: "app",
    category: "system",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: true,
    keywords: ["cmd", "command prompt", "shell", "cli", "console"]
  },
  {
    id: "projects",
    name: "Projects",
    title: "Projects",
    windowId: "portfolio-window",
    icon: "assets/icons/project.png",
    type: "social",
    category: "projects",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: true,
    keywords: ["portfolio", "work", "showcase", "github projects", "samurai os"]
  },
  {
    id: "settings",
    name: "Settings",
    title: "Settings",
    windowId: "settings-window",
    icon: "assets/images/Settings.png",
    type: "app",
    category: "system",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: true,
    keywords: ["appearance", "wallpaper", "theme", "accent", "system", "preferences"]
  },
  {
    id: "about",
    name: "About Me",
    title: "About Me",
    windowId: "about-window",
    icon: "assets/icons/Aboutme.png",
    type: "card",
    category: "system",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    allowMaximize: false,
    defaultPinned: false,
    keywords: ["about", "andrew", "fernando", "bio", "contact", "card"]
  },
  {
    id: "help",
    name: "Help",
    title: "Help",
    windowId: "help-window",
    icon: "assets/images/logo.png",
    type: "app",
    category: "system",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["help", "guide", "controls", "shortcuts", "support", "manual"]
  },
  {
    id: "games",
    name: "Games",
    title: "Games",
    windowId: "games-window",
    icon: "assets/icons/games.jfif",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: true,
    keywords: ["arcade", "play", "mini games"]
  },
  {
    id: "click-to-grow",
    name: "Click To Grow",
    title: "Click To Grow",
    windowId: "grow-window",
    icon: "assets/icons/flower.png",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["flower", "webgl", "interactive", "canvas", "garden"]
  },
  {
    id: "github",
    name: "GitHub",
    title: "GitHub",
    windowId: "git-window",
    icon: "assets/icons/git.png",
    type: "social",
    category: "social",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: true,
    keywords: ["git", "repositories", "repos", "code", "github projects"]
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    title: "LinkedIn",
    windowId: "linkedin-window",
    icon: "assets/icons/linkedin.png",
    type: "social",
    category: "social",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["network", "career", "profile", "connect"]
  },
  {
    id: "instagram",
    name: "Instagram",
    title: "Instagram",
    windowId: "instagram-window",
    icon: "assets/icons/Instagram.png",
    type: "social",
    category: "social",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["ig", "social", "photos"]
  },
  {
    id: "tetris",
    name: "Tetris",
    title: "Tetris",
    windowId: "tetris-window",
    icon: "assets/icons/Tetris.jfif",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["game", "puzzle", "blocks"]
  },
  {
    id: "snake",
    name: "Snake",
    title: "Snake",
    windowId: "snake-window",
    icon: "assets/icons/snake.jpg",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["game", "arcade", "classic"]
  },
  {
    id: "connect4",
    name: "Connect 4",
    title: "Connect 4",
    windowId: "connect4-window",
    icon: "assets/icons/connect4.jfif",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["game", "board", "four"]
  },
  {
    id: "wordattack",
    name: "Word Attack",
    title: "Word Attack",
    windowId: "wordattack-window",
    icon: "assets/icons/word.png",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["game", "words", "typing"]
  },
  {
    id: "project-andrew-os",
    name: "Andrew OS (Samurai OS)",
    title: "Andrew OS (Samurai OS)",
    windowId: "portfolio-window",
    parentAppId: "projects",
    isShortcut: true,
    icon: "assets/icons/project.png",
    type: "social",
    category: "projects",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    projectTitle: "Andrew OS",
    keywords: ["portfolio", "samurai os", "desktop os", "github projects"]
  },
  {
    id: "project-andrew-xp",
    name: "AndrewXP — Windows XP Desktop",
    title: "AndrewXP — Windows XP Desktop",
    windowId: "portfolio-window",
    parentAppId: "projects",
    isShortcut: true,
    icon: "assets/icons/project.png",
    type: "social",
    category: "projects",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    projectTitle: "AndrewXP - Windows XP Web Desktop",
    keywords: ["portfolio", "winxp", "windows xp", "desktop os", "github projects"]
  },
  {
    id: "project-click-to-grow",
    name: "Click to Grow Flower (WebGL)",
    title: "Click to Grow Flower (WebGL)",
    windowId: "portfolio-window",
    parentAppId: "projects",
    isShortcut: true,
    icon: "assets/icons/flower.png",
    type: "social",
    category: "projects",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    projectTitle: "Click to Grow Flower",
    keywords: ["portfolio", "three.js", "glsl", "experiments", "github projects"]
  }
];

// Derive gameIcons from appRegistry so icon definitions stay single-source
const gameIcons = Object.fromEntries(
  appRegistry
    .filter(app => ["tetris", "snake", "connect4", "wordattack"].includes(app.id))
    .map(app => [app.windowId, app.icon])
);
