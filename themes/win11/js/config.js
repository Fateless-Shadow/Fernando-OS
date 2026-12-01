// =============================
// APP CONFIG / DATA
// Central place for data that used to be scattered inline in homescreen.js.
// Loaded before homescreen.js, so these are plain globals it can use.
// Note: Filesystem data is NOT hardcoded here — Local Disk (A:) is
// dynamically backed by GitHub (`github-fs.js` for owner `Fateless-Shadow`).
// =============================

const wallpapers = [
  "assets/images/img-1.jfif",
  "assets/images/img-2.jpg",
  "assets/images/img-3.jpg",
  "assets/images/img-4.jpg",
  "assets/images/img-5.jfif",
  "assets/images/img-6.jpg",
  "assets/images/img-7.jpg",
  "assets/images/img-8.jpg",
  "assets/images/img-9.jpg",
  "assets/images/img-17.jpg",
  "assets/images/img-01.jpg",
  "assets/images/atul-vinayak-hZioHCEWSAE-unsplash.jpg"
];

const afosProfile = Object.freeze({
  osName: "AF-OS",
  osSubtitle: "Mr.Fernando OS — Web Desktop Environment",
  version: "AF-OS 1.0",
  name: "Andrew Amirtharaj Fernando",
  shortName: "Andrew Fernando",
  role: "Computer Engineering Student | AI Developer | Web Developer",
  status: "Computer Engineering Student",
  location: "Mumbai, Maharashtra, India",
  email: "andrewafdo@gmail.com",
  githubUser: "andrew-fernando-15",
  githubStats: Object.freeze({ repos: 6, followers: 5, following: 5, joined: "2024" }),
  linkedinHandle: "linkedin.com/in/andrew-fernando",
  instagramHandle: "andrew__263739",
  instagramStats: Object.freeze({ posts: 0, followers: 176, following: 226 }),
  bio: "I turn ideas into intelligent tools. AI developer exploring where code learns and systems think.",
  skills: Object.freeze([
    "HTML5",
    "CSS3",
    "Vanilla JavaScript",
    "WebGL / GLSL / Three.js",
    "UI & Desktop OS Architecture",
    "AI Tooling"
  ]),
  stack: "HTML5, CSS3, Vanilla JavaScript (Zero frameworks)"
});

const afosProjects = Object.freeze([
  Object.freeze({
    id: "andrew-os",
    name: "Andrew OS (Samurai OS)",
    category: "desktop-os",
    categoryLabel: "Desktop OS",
    tech: ["HTML5", "CSS3", "JavaScript"],
    status: "Active Portfolio Shell",
    description: "Browser-based desktop operating system simulation with lockscreen, system bar, bottom dock, Start Menu, draggable/snapping windows, terminal, and portfolio apps.",
    preview: "assets/images/homescreen.png",
    liveUrl: "https://andrew-fernando-15.github.io/Portfolio-3/",
    repoUrl: "https://github.com/Fateless-Shadow/Fernando-OS",
    repoName: "Fernando-OS"
  }),
  Object.freeze({
    id: "andrew-xp",
    name: "AndrewXP - Windows XP Web Desktop",
    category: "desktop-os",
    categoryLabel: "Desktop OS",
    tech: ["HTML5", "CSS3", "JavaScript"],
    status: "Published",
    description: "Nostalgic Windows XP style web desktop recreated in the browser featuring Start Menu, draggable windows, classic UI chrome, and command prompt.",
    preview: "assets/images/WinXP.png",
    liveUrl: "https://Andrew-Fernando-15.github.io/Portfolio-Win-Xp/intro.html",
    repoUrl: "https://github.com/Andrew-Fernando-15/Portfolio-Win-Xp-",
    repoName: "Portfolio-Win-Xp-"
  }),
  Object.freeze({
    id: "click-to-grow",
    name: "Click to Grow Flower",
    category: "experiments",
    categoryLabel: "WebGL Experiment",
    tech: ["HTML5", "CSS3", "JavaScript", "Three.js", "GLSL"],
    status: "Published",
    description: "Interactive WebGL sketch drawing procedural flowers with custom GLSL fragment shaders and Three.js.",
    preview: "assets/images/Grow.png",
    liveUrl: "https://Andrew-Fernando-15.github.io/Click-to-grow-flower/",
    repoUrl: "https://github.com/Andrew-Fernando-15/Click-to-grow-flower",
    repoName: "Click-to-grow-flower",
    appId: "click-to-grow"
  }),
  Object.freeze({
    id: "game-tetris",
    name: "Tetris",
    category: "games",
    categoryLabel: "Mini Game",
    tech: ["HTML5", "CSS3", "JavaScript"],
    status: "Published",
    description: "Classic block stacking puzzle game hosted in Projects.",
    preview: "assets/images/tetris.jfif",
    liveUrl: "https://Andrew-Fernando-15.github.io/Projects/tetris-game/index.html",
    repoUrl: "https://github.com/Andrew-Fernando-15/Projects",
    repoName: "Projects (tetris-game)",
    appId: "tetris"
  }),
  Object.freeze({
    id: "game-snake",
    name: "Snake",
    category: "games",
    categoryLabel: "Mini Game",
    tech: ["HTML5", "CSS3", "JavaScript"],
    status: "Published",
    description: "Classic arcade Snake game hosted in Projects.",
    preview: "assets/images/snake.jfif",
    liveUrl: "https://Andrew-Fernando-15.github.io/Projects/snake-game/index.html",
    repoUrl: "https://github.com/Andrew-Fernando-15/Projects",
    repoName: "Projects (snake-game)",
    appId: "snake"
  }),
  Object.freeze({
    id: "game-connect4",
    name: "Connect 4",
    category: "games",
    categoryLabel: "Mini Game",
    tech: ["HTML5", "CSS3", "JavaScript"],
    status: "Published",
    description: "Classic 2-player Connect 4 disc drop board game hosted in Projects.",
    preview: "assets/images/connect4.jfif",
    liveUrl: "https://Andrew-Fernando-15.github.io/Projects/connect4-game/index.html",
    repoUrl: "https://github.com/Andrew-Fernando-15/Projects",
    repoName: "Projects (connect4-game)",
    appId: "connect4"
  }),
  Object.freeze({
    id: "game-wordattack",
    name: "Word Attack",
    category: "games",
    categoryLabel: "Mini Game",
    tech: ["HTML5", "CSS3", "JavaScript"],
    status: "Published",
    description: "Letter-matching word game hosted in Projects.",
    preview: "assets/images/type.jfif",
    liveUrl: "https://Andrew-Fernando-15.github.io/Projects/wordattack-game/index.html",
    repoUrl: "https://github.com/Andrew-Fernando-15/Projects",
    repoName: "Projects (wordattack-game)",
    appId: "wordattack"
  })
]);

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
    keywords: ["files", "explorer", "local disk", "github", "repositories", "readme"]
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
  },
  {
    id: "calculator",
    name: "Calculator",
    title: "Calculator",
    windowId: "calc-window",
    icon: "assets/images/logo.png",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["calc", "math", "arithmetic", "numbers", "utility"]
  },
  {
    id: "notepad",
    name: "Notepad",
    title: "Notepad",
    windowId: "notepad-window",
    icon: "assets/icons/word.png",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["notes", "editor", "text", "write", "draft"]
  },
  {
    id: "sysinfo",
    name: "System Information",
    title: "System Information",
    windowId: "sysinfo-window",
    icon: "assets/images/Settings.png",
    type: "app",
    category: "system",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["system", "info", "version", "browser", "environment", "specs"]
  },
  {
    id: "viewer",
    name: "Project Viewer",
    title: "Project Viewer",
    windowId: "viewer-window",
    icon: "assets/icons/project.png",
    type: "app",
    category: "projects",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["browser", "preview", "live", "demo", "iframe", "viewer"]
  },
  {
    id: "readme-viewer",
    name: "README Viewer",
    title: "README.md",
    windowId: "readme-viewer-window",
    icon: "assets/icons/File.png",
    type: "app",
    category: "projects",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["readme", "markdown", "docs", "documentation"]
  },
  {
    id: "image-viewer",
    name: "Image Viewer",
    title: "AF-OS Image Viewer",
    windowId: "image-viewer-window",
    icon: "assets/icons/File.png",
    type: "app",
    category: "applications",
    launchable: true,
    multiInstance: false,
    defaultState: "normal",
    defaultPinned: false,
    keywords: ["image", "photo", "picture", "preview", "viewer"]
  }
];

// Derive gameIcons from appRegistry so icon definitions stay single-source
const gameIcons = Object.fromEntries(
  appRegistry
    .filter(app => ["tetris", "snake", "connect4", "wordattack"].includes(app.id))
    .map(app => [app.windowId, app.icon])
);
