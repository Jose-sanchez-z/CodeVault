export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  percent: number;
  color: string;
  hints: string[];
}

export function evaluatePassword(password: string): PasswordStrength {
  if (!password) {
    return {
      score: 0,
      label: "Sin contraseña",
      percent: 0,
      color: "#6b7280",
      hints: ["Escribe una contraseña"],
    };
  }

  let points = 0;
  const hints: string[] = [];

  if (password.length >= 8) points += 1;
  else hints.push("Usa al menos 8 caracteres");
  if (password.length >= 12) points += 1.5;
  if (password.length >= 16) points += 1;
  if (password.length >= 20) points += 0.5;

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const classes = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;

  points += (classes - 1) * 0.7;
  if (!hasUpper) hints.push("Añade mayúsculas");
  if (!hasDigit) hints.push("Añade números");
  if (!hasSymbol) hints.push("Añade símbolos");

  // Penalize repeated chars / common sequences / very low diversity
  const uniqueChars = new Set(password).size;
  if (uniqueChars <= Math.max(3, password.length * 0.35)) {
    points -= 1.5;
    hints.push("Evita repetir caracteres");
  }
  if (/(.)\1{2,}/.test(password)) points -= 0.7;
  if (/(0123|1234|2345|abcd|qwerty|password|contraseña|admin)/i.test(password)) {
    points -= 2;
    hints.push("Evita secuencias o palabras comunes");
  }

  let score: 0 | 1 | 2 | 3 | 4;
  if (password.length < 6 || points < 1.5) score = 0;
  else if (points < 2.8) score = 1;
  else if (points < 4.0) score = 2;
  else if (points < 5.2) score = 3;
  else score = 4;

  const table = [
    { label: "Muy débil", percent: 20, color: "#ef4444" },
    { label: "Débil", percent: 40, color: "#f97316" },
    { label: "Aceptable", percent: 60, color: "#eab308" },
    { label: "Fuerte", percent: 80, color: "#22c55e" },
    { label: "Muy fuerte", percent: 100, color: "#61e6b4" },
  ] as const;

  return { score, ...table[score], hints };
}
