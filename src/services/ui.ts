import {
  GitBranch,
  Database,
  Terminal,
  Code2,
  Layers3,
  Link2,
} from "lucide-vue-next";
export const symbols = {
  git: GitBranch,
  database: Database,
  terminal: Terminal,
  code: Code2,
  layers: Layers3,
  link: Link2,
};
export async function copy(text: string) {
  await navigator.clipboard.writeText(text);
}
