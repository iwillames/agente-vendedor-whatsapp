import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

export const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(RAIZ, ".env"), quiet: true });

// Conversas e pedidos ficam em dados/, fora do git. Os testes usam outra pasta.
export const DADOS = process.env.VENDEDOR_DADOS || path.join(RAIZ, "dados");
fs.mkdirSync(DADOS, { recursive: true });

const texto = (nome, padrao = "") => (process.env[nome] || "").trim() || padrao;

export const PORTA = Number(process.env.PORT) || 3100;
export const EMPRESA = texto("EMPRESA", "Frigorífico Bomfim");
export const MODELO = texto("CLAUDE_MODEL", "claude-opus-5-6");
// Acima disto por item, a IA não aceita sozinha: passa para um atendente
export const LIMITE_QUANTIDADE = Number(process.env.LIMITE_QUANTIDADE) || 1000;

// Códigos que o pedido leva para o Cronos. Vazio = pendência mostrada na conferência.
export const CRONOS = {
  vendedor: texto("CRONOS_COD_VENDEDOR"),
  filial: texto("CRONOS_COD_FILIAL"),
  local: texto("CRONOS_COD_LOCAL"),
  condicao: texto("CRONOS_COD_CONDICAO"),
  portador: texto("CRONOS_COD_PORTADOR"),
  tabela: texto("CRONOS_TABELA_PRECO"),
};
