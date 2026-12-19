import { z } from "zod";
export const languages = [
  "bash",
  "sql",
  "java",
  "javascript",
  "typescript",
  "python",
  "json",
  "xml",
  "html",
  "css",
  "yaml",
  "dockerfile",
  "c",
  "cpp",
  "csharp",
  "php",
  "go",
  "rust",
  "kotlin",
  "powershell",
  "markdown",
  "diff",
  "texto",
] as const;
export const blockKinds = ["code", "terminal"] as const;
export const colors = ["menta", "azul", "violeta", "ámbar", "rosa"] as const;
export const icons = [
  "git",
  "database",
  "terminal",
  "code",
  "layers",
  "link",
] as const;
const id = z.string().min(1);
const name = z.string().trim().min(1);
const stamp = z.string().datetime();
const base = z.object({
  id,
  name,
  color: z.enum(colors),
  icon: z.enum(icons),
  createdAt: stamp,
  updatedAt: stamp,
  archivedAt: stamp.nullable(),
});
export const block = z.object({
  id,
  language: z.enum(languages),
  description: z.string(),
  code: z.string().refine((s) => !!s.trim()),
  kind: z.enum(blockKinds).default("code"),
  filename: z.string().default(""),
});
export const guideHistoryEntry = z.object({
  at: stamp,
  title: z.string(),
  description: z.string(),
  blocks: z.array(block).min(1),
});
const tagsSchema = z
  .array(z.string().trim().min(1))
  .default([])
  .transform((arr) => Array.from(new Set(arr)));
const guide = z.object({
  id,
  title: name,
  description: z.string(),
  updatedAt: stamp,
  blocks: z.array(block).min(1),
  tags: tagsSchema,
  favorite: z.boolean().default(false),
  history: z.array(guideHistoryEntry).max(10).default([]),
});
export const link = z.object({
  id,
  title: name,
  note: z.string(),
  url: z
    .string()
    .url()
    .regex(/^https?:\/\//i),
  showFavicon: z.boolean(),
  tags: tagsSchema,
  favorite: z.boolean().default(false),
});
const section = base.extend({ guides: z.array(guide) });
const list = base.extend({ links: z.array(link) });
export const schema = z
  .object({
    version: z
      .union([z.literal(1), z.literal(2)])
      .transform(() => 2 as const),
    revision: z.number().int().nonnegative(),
    sections: z.array(section),
    lists: z.array(list),
  })
  .refine((db) => {
    const ids = [
      ...db.sections.flatMap((s) => [
        s.id,
        ...s.guides.flatMap((g) => [g.id, ...g.blocks.map((b) => b.id)]),
      ]),
      ...db.lists.flatMap((l) => [l.id, ...l.links.map((i) => i.id)]),
    ];
    return ids.length === new Set(ids).size;
  }, "Identificadores duplicados");
export type Library = z.output<typeof schema>;
export type Collection = z.output<typeof base>;
export type Section = z.output<typeof section>;
export type List = z.output<typeof list>;
export type Guide = z.output<typeof guide>;
export type GuideHistoryEntry = z.output<typeof guideHistoryEntry>;
export type Block = z.output<typeof block>;
export type BlockKind = (typeof blockKinds)[number];
export type LinkItem = z.output<typeof link>;
export type Language = (typeof languages)[number];
export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();
export const empty = (): Library => ({
  version: 2,
  revision: 0,
  sections: [],
  lists: [],
});
export const collection = (links = false): Collection => ({
  id: uid(),
  name: "",
  icon: links ? "link" : "terminal",
  color: links ? "ámbar" : "menta",
  createdAt: now(),
  updatedAt: now(),
  archivedAt: null,
});
export const newBlock = (): Block => ({
  id: uid(),
  language: "bash",
  description: "",
  code: "",
  kind: "code",
  filename: "",
});
export const newGuide = (): Guide => ({
  id: uid(),
  title: "",
  description: "",
  updatedAt: now(),
  blocks: [newBlock()],
  tags: [],
  favorite: false,
  history: [],
});
export function seed(): Library {
  const db = empty();
  const examples = [
    [
      "Git",
      "git",
      "menta",
      "Crear una rama de trabajo",
      "Crea una rama y cambia a ella en un solo paso.",
      "bash",
      "git checkout -b {{rama}}",
    ],
    [
      "SQL",
      "database",
      "azul",
      "Consultas con INNER JOIN",
      "Combina registros de dos tablas relacionadas.",
      "sql",
      "SELECT usuarios.nombre, pedidos.total\nFROM usuarios\nINNER JOIN pedidos ON pedidos.usuario_id = usuarios.id;",
    ],
  ] as const;
  for (const [
    name,
    icon,
    color,
    title,
    description,
    language,
    code,
  ] of examples) {
    db.sections.push({
      ...collection(),
      name,
      icon,
      color,
      guides: [
        {
          ...newGuide(),
          title,
          description,
          blocks: [{ ...newBlock(), language, code }],
        },
      ],
    });
  }
  return db;
}
export function matches(guide: Guide, query: string) {
  const text = [
    guide.title,
    guide.description,
    ...guide.tags,
    ...guide.blocks.flatMap((b) => [b.description, b.code, b.filename]),
  ].join(" ");
  return text.toLocaleLowerCase().includes(query.toLocaleLowerCase());
}
