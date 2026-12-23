import {
  Database,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileCog,
  FileImage,
  FileJson,
  FileKey,
  FileLock,
  FileSpreadsheet,
  FileTerminal,
  FileText,
  FileType,
  FileVideo,
  Folder,
  Link2,
  Package,
  type LucideIcon,
} from "lucide-react";

export type FileKind =
  | "folder"
  | "link"
  | "archive"
  | "image"
  | "video"
  | "audio"
  | "doc"
  | "pdf"
  | "sheet"
  | "code"
  | "data"
  | "config"
  | "script"
  | "key"
  | "secret"
  | "db"
  | "package"
  | "font"
  | "log"
  | "file";

export interface FileInfo {
  kind: FileKind;
  /** Short tag shown in the badge: ZIP, TXT, PDF… */
  tag: string;
  /** Human description for the Tipo column: "Archivo comprimido". */
  label: string;
  icon: LucideIcon;
}

const KINDS: Record<FileKind, { label: string; icon: LucideIcon }> = {
  folder: { label: "Carpeta", icon: Folder },
  link: { label: "Acceso directo", icon: Link2 },
  archive: { label: "Archivo comprimido", icon: FileArchive },
  image: { label: "Imagen", icon: FileImage },
  video: { label: "Video", icon: FileVideo },
  audio: { label: "Audio", icon: FileAudio },
  doc: { label: "Documento de texto", icon: FileText },
  pdf: { label: "Documento PDF", icon: FileText },
  sheet: { label: "Hoja de cálculo", icon: FileSpreadsheet },
  code: { label: "Código fuente", icon: FileCode },
  data: { label: "Datos", icon: FileJson },
  config: { label: "Configuración", icon: FileCog },
  script: { label: "Script", icon: FileTerminal },
  key: { label: "Clave o certificado", icon: FileKey },
  secret: { label: "Variables de entorno", icon: FileLock },
  db: { label: "Base de datos", icon: Database },
  package: { label: "Instalador o paquete", icon: Package },
  font: { label: "Fuente", icon: FileType },
  log: { label: "Registro", icon: FileText },
  file: { label: "Archivo", icon: File },
};

const EXT: Record<string, FileKind> = {};
const add = (kind: FileKind, list: string) => list.split(" ").forEach((e) => (EXT[e] = kind));
add("archive", "zip rar 7z tar gz tgz bz2 tbz xz txz zst lz4 lzma cab iso dmg");
add("image", "png jpg jpeg gif webp svg bmp ico tif tiff heic avif psd raw");
add("video", "mp4 mkv mov avi webm wmv flv m4v mpg mpeg");
add("audio", "mp3 wav flac ogg m4a aac opus wma mid");
add("doc", "txt md markdown rtf doc docx odt pages tex rst");
add("pdf", "pdf");
add("sheet", "csv tsv xls xlsx ods numbers");
add("code", "js mjs cjs ts tsx jsx py rb php go rs java kt c h cpp hpp cs swift lua pl r dart vue svelte html htm css scss less sql");
add("data", "json jsonc xml yaml yml toml ndjson");
add("config", "conf cfg ini service timer socket env.example properties lock plist");
add("script", "sh bash zsh fish ps1 bat cmd command");
add("key", "pem key pub crt cer csr p12 pfx ppk asc gpg der");
add("db", "db sqlite sqlite3 mdb accdb dump bak");
add("package", "exe msi deb rpm apk appimage jar war whl pkg snap flatpak dll so");
add("font", "ttf otf woff woff2 eot");
add("log", "log out err");

/** Names that mean something on their own, without an extension. */
const NAMES: Record<string, FileKind> = {
  ".env": "secret",
  dockerfile: "config",
  makefile: "script",
  readme: "doc",
  license: "doc",
  "authorized_keys": "key",
  "known_hosts": "key",
  "id_rsa": "key",
  "id_ed25519": "key",
  "id_ecdsa": "key",
  ".bashrc": "script",
  ".profile": "script",
  ".zshrc": "script",
  ".gitconfig": "config",
  ".gitignore": "config",
  ".npmrc": "config",
};

/** The extension the badge shows: the last one, or both for .tar.gz-style pairs. */
function extOf(name: string) {
  const low = name.toLowerCase();
  const pair = low.match(/\.(tar\.(?:gz|bz2|xz|zst))$/);
  if (pair) return pair[1];
  const i = low.lastIndexOf(".");
  return i > 0 && i < low.length - 1 ? low.slice(i + 1) : "";
}

export function fileInfo(name: string, dir = false, link = false): FileInfo {
  if (dir) return { kind: "folder", tag: "", ...KINDS.folder };
  const low = name.toLowerCase();
  const ext = extOf(name);
  const named = NAMES[low] ?? (low.startsWith(".env") ? "secret" : undefined);
  const kind: FileKind = link ? "link" : named ?? EXT[ext.split(".").pop() || ""] ?? "file";
  // Dotfiles (.env, .bashrc) have no extension: a short name is the tag, a long one gets none.
  const dot = !ext && low.startsWith(".") && low.length <= 8 ? low.slice(1) : "";
  const tag = (ext || dot).toUpperCase();
  const label = kind === "file" && ext ? `Archivo ${ext.toUpperCase()}` : KINDS[kind].label;
  return { kind, tag: tag.length > 8 ? tag.slice(0, 8) : tag, label, icon: KINDS[kind].icon };
}

/** "1,2 MB (1 234 567 bytes)" for the details. */
export function exactSize(n: number, short: (n: number) => string) {
  return n < 1024 ? `${n} bytes` : `${short(n)} (${n.toLocaleString("es")} bytes)`;
}

export function fullDate(ms?: number) {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("es", { dateStyle: "long", timeStyle: "short" });
}

export function shortDate(ms?: number) {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
}

/** rwxr-xr-x → "Dueño: lectura y escritura · Grupo: lectura · Otros: lectura" */
export function describeMode(mode: string) {
  const m = mode.replace(/^[-dlcbps]/, "");
  if (!/^[-rwxsStT]{9}$/.test(m)) return "";
  const who = ["Dueño", "Grupo", "Otros"];
  return who
    .map((w, i) => {
      const [r, wr, x] = m.slice(i * 3, i * 3 + 3);
      const can = [r === "r" && "leer", wr === "w" && "escribir", x !== "-" && x !== "S" && x !== "T" && "ejecutar"].filter(Boolean);
      return `${w}: ${can.length ? can.join(", ") : "nada"}`;
    })
    .join(" · ");
}
