/** Desenho do ícone do app (pneu estilizado), usado por ImageResponse em tamanhos diferentes. */
export function IconeApp({ tamanho }: { tamanho: number }) {
  const aro = tamanho * 0.5;
  return (
    <div style={{ width: tamanho, height: tamanho, display: "flex", alignItems: "center", justifyContent: "center", background: "#e8590c" }}>
      <div style={{ width: tamanho * 0.72, height: tamanho * 0.72, borderRadius: "50%", background: "#1c1917", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: aro, height: aro, borderRadius: "50%", background: "#d6d3d1", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ width: aro * 0.3, height: aro * 0.3, borderRadius: "50%", background: "#1c1917" }} />
        </div>
      </div>
    </div>
  );
}
