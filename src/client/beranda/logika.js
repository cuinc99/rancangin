// Fungsi beranda tanpa DOM, dipakai halaman dan tes.
export var MAX = 8000;
export var WORKSPACE = "ruang-kerja.html";
export var SLUGS = ["sekolah", "studio", "kopi", "keluarga", "konten"];
export var MANIFEST_LIMIT = 128 * 1024;
var CONTEXT_PREFIX = "Stack aplikasi yang sudah ada: ";

// Only the fixed labels on the right ever leave the parser. Nothing is copied from the file.
export var STACKS = {
  "package.json": {
    fields: ["dependencies", "devDependencies"],
    known: [
      ["next", "Next.js"], ["nuxt", "Nuxt"], ["react", "React"], ["react-native", "React Native"],
      ["expo", "Expo"], ["vue", "Vue"], ["svelte", "Svelte"], ["@sveltejs/kit", "SvelteKit"],
      ["@angular/core", "Angular"], ["solid-js", "SolidJS"], ["astro", "Astro"],
      ["@remix-run/react", "Remix"], ["electron", "Electron"], ["express", "Express"],
      ["fastify", "Fastify"], ["hono", "Hono"], ["@nestjs/core", "NestJS"],
      ["typescript", "TypeScript"], ["vite", "Vite"], ["webpack", "Webpack"],
      ["tailwindcss", "Tailwind CSS"], ["bootstrap", "Bootstrap"], ["@mui/material", "Material UI"],
      ["redux", "Redux"], ["zustand", "Zustand"], ["pinia", "Pinia"],
      ["@tanstack/react-query", "TanStack Query"], ["graphql", "GraphQL"],
      ["@prisma/client", "Prisma"], ["prisma", "Prisma"], ["drizzle-orm", "Drizzle ORM"],
      ["typeorm", "TypeORM"], ["sequelize", "Sequelize"], ["mongoose", "MongoDB"], ["mongodb", "MongoDB"],
      ["pg", "PostgreSQL"], ["mysql2", "MySQL"], ["better-sqlite3", "SQLite"],
      ["redis", "Redis"], ["ioredis", "Redis"], ["firebase", "Firebase"],
      ["@supabase/supabase-js", "Supabase"], ["jest", "Jest"], ["vitest", "Vitest"],
      ["@playwright/test", "Playwright"], ["cypress", "Cypress"]
    ]
  },
  "composer.json": {
    fields: ["require", "require-dev"],
    known: [
      ["php", "PHP"], ["laravel/framework", "Laravel"], ["livewire/livewire", "Livewire"],
      ["filament/filament", "Filament"], ["inertiajs/inertia-laravel", "Inertia.js"],
      ["laravel/sanctum", "Laravel Sanctum"], ["symfony/framework-bundle", "Symfony"],
      ["codeigniter4/framework", "CodeIgniter"], ["cakephp/cakephp", "CakePHP"],
      ["yiisoft/yii2", "Yii"], ["slim/slim", "Slim"], ["doctrine/orm", "Doctrine ORM"],
      ["twig/twig", "Twig"], ["predis/predis", "Redis"], ["mongodb/mongodb", "MongoDB"],
      ["phpunit/phpunit", "PHPUnit"], ["pestphp/pest", "Pest"]
    ]
  }
};

function own(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }

export function manifestKind(name, size) {
  var kind = String(name).toLowerCase();
  if (!own(STACKS, kind)) return { error: "Pilih berkas bernama package.json atau composer.json." };
  if (!(size > 0)) return { error: "Berkas kosong." };
  if (size > MANIFEST_LIMIT) return { error: "Berkas melebihi 128 KiB." };
  return { kind: kind };
}

export function detectStack(kind, text) {
  var data;
  try { data = JSON.parse(text); } catch (error) { return { error: "Isi berkas bukan JSON yang valid." }; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "Struktur berkas tidak dikenali." };
  var labels = [];
  STACKS[kind].known.forEach(function (entry) {
    var found = STACKS[kind].fields.some(function (field) {
      var group = own(data, field) ? data[field] : null;
      return group && typeof group === "object" && !Array.isArray(group) && own(group, entry[0]);
    });
    if (found && labels.indexOf(entry[1]) === -1) labels.push(entry[1]);
  });
  return labels.length ? { labels: labels } : { error: "Tidak ada stack yang dikenali di berkas ini." };
}

export function contextLine(labels) { return CONTEXT_PREFIX + labels.join(", ") + "."; }

// Never cuts anything: the caller gets the overflow and must refuse to apply it.
export function appendText(draft, addition) {
  var base = draft.trim() ? draft.replace(/\s+$/, "") + "\n\n" : "";
  var text = base + addition;
  return { text: text, over: Math.max(0, text.trim().length - MAX) };
}

export function appendContext(draft, labels) {
  var result = appendText(draft, contextLine(labels));
  result.exists = draft.indexOf(CONTEXT_PREFIX) !== -1;
  result.ok = labels.length > 0 && !result.exists && result.over === 0;
  return result;
}

// encodeURIComponent throws on half of a surrogate pair.
function wellFormed(text) {
  return text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (part) {
    return part.length === 2 ? part : "\uFFFD";
  });
}

export function ideaHash(text, mode) {
  var idea = wellFormed(text.trim());
  if (!idea || idea.length > MAX) return null;
  return "#idea=" + encodeURIComponent(idea) + "&mode=" + (mode === "design" ? "design" : "chat");
}

export function isWorkspaceHash(hash) {
  return hash === "#contoh" || hash.indexOf("#plan=") === 0 || hash.indexOf("#idea=") === 0 ||
    (hash.indexOf("#template=") === 0 && SLUGS.indexOf(hash.slice(10)) !== -1);
}

export function rupiah(value) {
  return (value < 0 ? "−" : "") + "Rp" + String(Math.abs(value)).replace(/\B(?=(\d{3})+$)/g, ".");
}
