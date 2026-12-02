// Genera las tarjetas SVG del README a partir de la API pública de GitHub.
// Uso: node scripts/stats.mjs (opcional GITHUB_TOKEN para más rate limit).
import { mkdir, writeFile } from "node:fs/promises";

const USER = "RK8hub";
const API = "https://api.github.com";
const OUT = new URL("../assets/", import.meta.url);

const themes = {
  light: { bg: "#F2F0EB", text: "#252525", muted: "#777777", track: "#D8D4CC" },
  dark: { bg: "#141414", text: "#F2F0EB", muted: "#A5A5A5", track: "#2E2E2E" },
};

const headers = { Accept: "application/vnd.github+json", "User-Agent": "rk8-stats" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function api(path) {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} → ${path}`);
  return res.json();
}

const [user, repos] = await Promise.all([
  api(`/users/${USER}`),
  api(`/users/${USER}/repos?per_page=100&type=owner`),
]);
if (!repos.length) throw new Error("La API no devolvió repositorios");

// shortcut: cuenta hasta 100 repos y suma lenguajes por bytes, si algún día pasa de 100 hay que paginar
const languages = {};
const perRepo = await Promise.all(repos.map((repo) => api(repo.languages_url).catch(() => ({}))));
for (const langs of perRepo) {
  for (const [name, bytes] of Object.entries(langs)) languages[name] = (languages[name] ?? 0) + bytes;
}

const stars = repos.reduce((sum, repo) => sum + repo.stargazers_count, 0);
const totalBytes = Object.values(languages).reduce((a, b) => a + b, 0);
const top = Object.entries(languages)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 6)
  .map(([name, bytes]) => ({ name, pct: totalBytes ? (bytes / totalBytes) * 100 : 0 }));

// Colores oficiales de GitHub Linguist; si falla la descarga se usa el color del texto.
const langColors = await fetch("https://raw.githubusercontent.com/ozh/github-colors/master/colors.json")
  .then((res) => (res.ok ? res.json() : {}))
  .catch(() => ({}));
const langColor = (name) => langColors[name]?.color ?? null;

const projects = [
  { repo: "RK8hub/EquipTracker", name: "EquipTracker", blurb: "Inventario de TI: equipos, operadores, asignaciones e incidencias" },
  { repo: "RK8-HQ/PinoleroPrints", name: "PinoleroPrints", blurb: "Diseño, sublimación e impresión en Nicaragua" },
];
const featured = await Promise.all(
  projects.map(async (project) => {
    const repo = await api(`/repos/${project.repo}`);
    return { ...project, language: repo.language ?? "—", stars: repo.stargazers_count };
  }),
);

const num = (n) => n.toLocaleString("es-ES");
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

function shell(theme, label, body, height = 200) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="${height}" viewBox="0 0 460 ${height}" role="img" aria-label="${esc(label)}">
<rect width="460" height="${height}" rx="10" fill="${theme.bg}"/>
<g font-family="${font}">
${body}
</g>
</svg>
`;
}

function statsCard(theme) {
  const cells = [
    [num(user.public_repos), "Repositorios"],
    [num(stars), "Estrellas"],
    [num(Object.keys(languages).length), "Lenguajes"],
    [num(user.followers), "Seguidores"],
  ];
  const body = [
    `<text x="28" y="46" font-size="11" letter-spacing="2" fill="${theme.muted}">ESTADÍSTICAS</text>`,
    `<line x1="28" y1="66" x2="432" y2="66" stroke="${theme.track}" stroke-width="1"/>`,
    ...cells.map(([value, label], i) => {
      const x = 57.5 + i * 115;
      return `<text x="${x}" y="128" text-anchor="middle" font-size="32" font-weight="700" fill="${theme.text}">${value}</text>
<text x="${x}" y="154" text-anchor="middle" font-size="11" letter-spacing="1" fill="${theme.muted}">${label.toUpperCase()}</text>`;
    }),
  ].join("\n");
  return shell(theme, "Estadísticas de GitHub de RK8hub", body);
}

function langsCard(theme) {
  const body = [
    `<text x="28" y="44" font-size="11" letter-spacing="2" fill="${theme.muted}">LENGUAJES</text>`,
    ...top.map(({ name, pct }, i) => {
      const y = 78 + i * 20;
      return `<circle cx="33" cy="${y - 4}" r="5" fill="${langColor(name) ?? theme.muted}"/>
<text x="46" y="${y}" font-size="12.5" fill="${theme.muted}">${esc(name)}</text>
<text x="432" y="${y}" text-anchor="end" font-size="11.5" fill="${theme.muted}">${pct.toFixed(1)}%</text>`;
    }),
  ].join("\n");
  return shell(theme, "Lenguajes más usados por RK8hub", body);
}

function wrap(text, max) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && (line + " " + word).length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

function repoCard(project, theme = themes.dark) {
  const lines = wrap(project.blurb, 62);
  if (lines.length > 2) {
    lines.length = 2;
    lines[1] = `${lines[1].slice(0, 59).replace(/\s+\S*$/, "")}…`;
  }
  if (lines.some((line) => line.length > 62)) throw new Error(`Descripción demasiado larga: ${project.name}`);
  const body = [
    `<text x="28" y="38" font-size="17" font-weight="700" fill="${theme.text}">${esc(project.name)}</text>`,
    ...lines.map((line, i) => `<text x="28" y="${66 + i * 20}" font-size="12" fill="${theme.muted}">${esc(line)}</text>`),
    `<circle cx="32" cy="106" r="4" fill="${langColor(project.language) ?? theme.muted}"/>`,
    `<text x="44" y="110" font-size="11.5" fill="${theme.muted}">${esc(project.language)}</text>`,
    `<text x="432" y="110" text-anchor="end" font-size="11.5" fill="${theme.muted}">★ ${num(project.stars)}</text>`,
  ].join("\n");
  return shell(theme, `${project.name} en GitHub`, body, 130);
}

await mkdir(OUT, { recursive: true });
const files = [];
for (const [mode, theme] of Object.entries(themes)) {
  files.push([`stats-${mode}.svg`, statsCard(theme)], [`langs-${mode}.svg`, langsCard(theme)]);
}
// Las tarjetas de proyecto van siempre en oscuro, como las originales del README.
for (const project of featured) files.push([`repo-${project.name.toLowerCase()}.svg`, repoCard(project)]);
for (const [name, svg] of files) {
  if (svg.includes("NaN")) throw new Error(`SVG inválido: ${name}`);
  await writeFile(new URL(name, OUT), svg);
}

console.log(`${user.public_repos} repos · ${stars} estrellas · ${top.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(", ")}`);
