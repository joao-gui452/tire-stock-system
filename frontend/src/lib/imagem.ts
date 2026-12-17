"use client";

import {
  IMAGEM_MAX_BYTES,
  IMAGEM_QUALIDADE_INICIAL,
  bytesDoBase64,
  dimensoesAlvo,
  limparBase64,
  proximaQualidade,
} from "./assistente-logica";

export interface ImagemComprimida {
  base64: string;
  tipo: "image/jpeg";
  /** Para pré-visualizar no chat. */
  previewUrl: string;
}

function carregar(arquivo: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler a imagem"));
    };
    img.src = url;
  });
}

/** Redimensiona e recomprime em JPEG, baixando a qualidade até caber em IMAGEM_MAX_BYTES. */
export async function comprimirImagem(arquivo: File): Promise<ImagemComprimida> {
  if (!arquivo.type.startsWith("image/")) throw new Error("Escolha uma imagem");
  const img = await carregar(arquivo);
  const { largura, altura } = dimensoesAlvo(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Seu navegador não conseguiu processar a imagem");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, largura, altura);
  ctx.drawImage(img, 0, 0, largura, altura);

  let qualidade: number | null = IMAGEM_QUALIDADE_INICIAL;
  let ultimo = "";
  while (qualidade !== null) {
    ultimo = canvas.toDataURL("image/jpeg", qualidade);
    if (bytesDoBase64(limparBase64(ultimo)) <= IMAGEM_MAX_BYTES) break;
    qualidade = proximaQualidade(qualidade);
  }
  const base64 = limparBase64(ultimo);
  if (bytesDoBase64(base64) > IMAGEM_MAX_BYTES) throw new Error("Imagem muito grande mesmo comprimida. Tente uma foto mais próxima.");
  return { base64, tipo: "image/jpeg", previewUrl: ultimo };
}
