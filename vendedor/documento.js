// CPF e CNPJ, incluindo o CNPJ com letras (em vigor desde julho de 2026).

/** Tira pontos, barras e traços: "12.ABC.345/01DE-35" vira "12ABC34501DE35". */
export const limparDocumento = (doc) => String(doc || "").toUpperCase().replace(/[^0-9A-Z]/g, "");

const digito = (soma) => (soma % 11 < 2 ? 0 : 11 - (soma % 11));
const somar = (texto, pesos) => pesos.reduce((s, peso, i) => s + (texto.charCodeAt(i) - 48) * peso, 0);

function cpfValido(cpf) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false;
  const d1 = digito(somar(cpf, [10, 9, 8, 7, 6, 5, 4, 3, 2]));
  const d2 = digito(somar(cpf, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]));
  return cpf.endsWith(`${d1}${d2}`);
}

function cnpjValido(cnpj) {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj) || /^(.)\1+$/.test(cnpj)) return false;
  const pesos = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = digito(somar(cnpj, pesos));
  const d2 = digito(somar(cnpj, [6, ...pesos]));
  return cnpj.endsWith(`${d1}${d2}`);
}

/** Devolve "CPF", "CNPJ" ou null quando o número não confere. */
export function tipoDocumento(doc) {
  const limpo = limparDocumento(doc);
  if (cpfValido(limpo)) return "CPF";
  if (cnpjValido(limpo)) return "CNPJ";
  return null;
}

export function formatarDocumento(doc) {
  const d = limparDocumento(doc);
  if (d.length === 11) return d.replace(/(.{3})(.{3})(.{3})(.{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, "$1.$2.$3/$4-$5");
  return d;
}
