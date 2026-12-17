import { ImageResponse } from "next/og";
import { IconeApp } from "@/components/icone-app";

const TAMANHOS = [192, 512] as const;

export function generateStaticParams() {
  return TAMANHOS.map((s) => ({ size: String(s) }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  const tamanho = TAMANHOS.find((t) => String(t) === size);
  if (!tamanho) return new Response("Tamanho de ícone inválido", { status: 404 });
  return new ImageResponse(<IconeApp tamanho={tamanho} />, { width: tamanho, height: tamanho });
}
