export interface PanelData {
  id: number;
  tag: string;
  title: string;
  body: string;
  category: string;
}

// Master list of unique projects (1 to 10)
const PROJECTS_LIST: Omit<PanelData, "id" | "tag">[] = [
  {
    title: "THREE.JS TASKS",
    body: "A sleek, dark-themed Kanban task management dashboard designed for organizing Three.js projects and generative workflows.",
    category: "PRODUCTIVITY",
  },
  {
    title: "AULLEVO",
    body: "An AI-powered automation platform and extension that speeds up repetitive form fills and job applications at lightspeed.",
    category: "AI AUTOMATION",
  },
  {
    title: "CHARAP AI",
    body: "An AI kitchen assistant offering real-time Filipino recipe guidance, voice interaction, and built-in cooking timers.",
    category: "AI ASSISTANT",
  },
  {
    title: "THE INFINITE ASCENT",
    body: "An architectural visualization study of a meditative spiral staircase rendered with warm ambient light, global illumination, and shadow depth.",
    category: "3D ARCHITECTURE",
  },
  {
    title: "LUMINOUS BLOOM",
    body: "An interactive 3D floral shader featuring glowing emissive lotus petals, bloom animations, and warm light particle dynamics.",
    category: "SHADERS & 3D",
  },
  {
    title: "INSIDE THE GRID",
    body: "A WebGPU and Three.js TSL showcase featuring real-time dynamic wireframe grid deformations, spatial depth, and procedural lighting.",
    category: "WEBGPU",
  },
  {
    title: "VAULTFS",
    body: "A minimalist web-based virtual file system interface designed for organizing structured directory trees and document vaults.",
    category: "SYSTEMS UI",
  },
  {
    title: "XENEX ASHURA",
    body: "A cybernetic interactive portfolio experience featuring fluid caustic shaders, ambient audio playback, and floating wireframe geometries.",
    category: "INTERACTIVE PORTFOLIO",
  },
  {
    title: "PHILIPPINE ARCHIVE",
    body: "An interactive 3D spatial carousel showcasing historical Philippine milestones, cultural landmarks, and presidents.",
    category: "3D GALLERY",
  },
  {
    title: "LO-FI AUDIO VISUALIZER",
    body: "A curved 3D interactive audio visualizer pairing cozy lo-fi room atmosphere with real-time sound frequency waveforms.",
    category: "AUDIO VISUALS",
  },
  {
    title: "3D Spatial Cinema",
    body: "A 3D Galaxy with Black Hole Design for Cinematic in Three.js.",
    category: "3D CINEMA",
  },
  {
    title: "AI-Jarvis Lawfirm",
    body: "A Speaking 3D AI Lawfirm Assistant for Legal Consultation in Three.js.",
    category: "3D AI ASSISTANT",
  },
  {
    title: "Automation Portfolio",
    body: "A Isometric SVG Portfolio with showcasing skills in AI and Automation Engineering in Workflow Planning and Task Management.",
    category: "SYSTEMS UI",
  },
];

// Number of unique projects. Card N shows image /assets/p{(N - 1) % PROJECT_COUNT + 1}.png,
// so add a project here together with its matching pN.png image.
export const PROJECT_COUNT = PROJECTS_LIST.length;

/**
 * Retrieves panel metadata for any index (1 to 46).
 * Uses modulo mapping so 3D slice image #N aligns with project data #N.
 */
export const getPanelData = (panelIndex: number): PanelData => {
  // Map panel 1..46 onto project 0..9
  const projectIndex = (panelIndex - 1) % PROJECTS_LIST.length;
  const project = PROJECTS_LIST[projectIndex];

  return {
    id: panelIndex,
    tag: `PANEL ${String(panelIndex).padStart(2, "0")}`,
    title: project.title,
    body: project.body,
    category: project.category,
  };
};
