// Produtos que o canal vende. Vem de dados/produtos.csv (planilha preparada pela empresa);
// enquanto ela não existe, vale a lista de exemplo.
import fs from "node:fs";
import path from "node:path";
import { DADOS, RAIZ } from "./config.js";

const ARQUIVO = path.join(DADOS, "produtos.csv");
const EXEMPLO = path.join(RAIZ, "exemplos", "produtos-exemplo.csv");
const COLUNAS = ["codigo", "produto", "grupo", "unidade", "preco", "peso_caixa_kg", "apelidos"];

export const normalizar = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Número no formato brasileiro ("1.234,56" ou "39,90"). Devolve NaN quando não é número. */
export function lerNumero(s) {
  const t = String(s ?? "").replace(/R\$|\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || /^\d+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  return /^\d+\.\d{1,2}$/.test(t) ? Number(t) : NaN;
}

// O Excel em português salva CSV em UTF-8 ou em Windows-1252, conforme a opção escolhida
function lerTexto(arquivo) {
  const bytes = fs.readFileSync(arquivo);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function separarLinha(linha) {
  const campos = [];
  let atual = "";
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"' && aspas && linha[i + 1] === '"') {
      atual += '"';
      i++;
    } else if (c === '"') aspas = !aspas;
    else if (c === ";" && !aspas) {
      campos.push(atual.trim());
      atual = "";
    } else atual += c;
  }
  campos.push(atual.trim());
  return campos;
}

/** Lê o CSV. Linha com problema fica de fora e vira aviso no painel: preço errado não pode ser vendido. */
export function interpretar(texto) {
  const linhas = texto.replace(/^\uFEFF/, "").split(/\r?\n/);
  const cabecalho = separarLinha(linhas[0]).map(normalizar);
  const faltam = COLUNAS.slice(0, 5).filter((c) => !cabecalho.includes(c));
  if (faltam.length) return { produtos: [], avisos: [`Faltam colunas na planilha: ${faltam.join(", ")}. O separador deve ser ponto e vírgula.`] };

  const produtos = new Map();
  const avisos = [];
  linhas.slice(1).forEach((linha, i) => {
    if (!linha.replace(/[;\s]/g, "")) return;
    const campos = separarLinha(linha);
    const v = Object.fromEntries(COLUNAS.map((c) => [c, campos[cabecalho.indexOf(c)] ?? ""]));
    const avisar = (motivo) => avisos.push(`Linha ${i + 2} (${v.produto || v.codigo || "sem nome"}) ignorada: ${motivo}.`);
    const preco = Math.round(lerNumero(v.preco) * 100);
    const pesoCaixa = v.peso_caixa_kg ? lerNumero(v.peso_caixa_kg) : 0;
    const unidade = v.unidade.toUpperCase();
    if (!v.codigo || !v.produto) return avisar("sem código ou sem nome");
    if (produtos.has(v.codigo)) return avisar(`código ${v.codigo} repetido`);
    if (!(preco > 0)) return avisar(`preço inválido "${v.preco}"`);
    if (!unidade) return avisar("sem unidade");
    if (Number.isNaN(pesoCaixa)) return avisar(`peso da caixa inválido "${v.peso_caixa_kg}"`);
    const apelidos = v.apelidos.split(",").map((a) => a.trim()).filter(Boolean);
    produtos.set(v.codigo, { codigo: v.codigo, nome: v.produto, grupo: v.grupo || "Outros", unidade, preco, pesoCaixa, apelidos });
  });
  return { produtos: [...produtos.values()], avisos };
}

let cache = null;

/** Catálogo em vigor. É relido sozinho quando o arquivo muda. */
export function catalogo() {
  const exemplo = !fs.existsSync(ARQUIVO);
  const arquivo = exemplo ? EXEMPLO : ARQUIVO;
  const versao = `${arquivo}:${fs.statSync(arquivo).mtimeMs}`;
  if (cache?.versao !== versao) cache = { versao, exemplo, ...interpretar(lerTexto(arquivo)) };
  return cache;
}

export const obterProduto = (codigo) => catalogo().produtos.find((p) => p.codigo === String(codigo).trim());

const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "com", "sem", "kg", "quilo", "quilos", "caixa", "caixas", "um", "uma", "e"]);
const raiz = (palavra) => (palavra.length > 3 ? palavra.replace(/s$/, "") : palavra);
const palavras = (s) =>
  normalizar(s)
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !PALAVRAS_VAZIAS.has(p))
    .map(raiz);

/** Busca por nome, apelido, grupo ou código, da melhor para a pior correspondência. */
export function buscarProdutos(termo, limite = 12) {
  const { produtos } = catalogo();
  const procuradas = palavras(termo);
  if (!procuradas.length) return [];
  return produtos
    .map((p) => {
      const nome = palavras(`${p.nome} ${p.apelidos.join(" ")} ${p.codigo}`);
      const grupo = palavras(p.grupo);
      const pontos = procuradas.reduce((s, q) => {
        if (nome.includes(q)) return s + 3;
        if (q.length >= 4 && nome.some((n) => n.startsWith(q) || (n.length >= 4 && q.startsWith(n)))) return s + 2;
        return grupo.includes(q) ? s + 1 : s;
      }, 0);
      return { p, pontos };
    })
    .filter((r) => r.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || a.p.nome.localeCompare(b.p.nome, "pt-BR"))
    .slice(0, limite)
    .map((r) => r.p);
}

export const grupos = () => [...new Set(catalogo().produtos.map((p) => p.grupo))].sort((a, b) => a.localeCompare(b, "pt-BR"));
