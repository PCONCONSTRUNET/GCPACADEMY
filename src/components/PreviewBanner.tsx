import { AlertCircle } from "lucide-react";

export function PreviewBanner({ visible }: { visible: boolean }) {
  if (!visible) return null;

  return (
    <div className="bg-zinc-900 text-white px-4 py-2 text-xs flex items-center justify-center gap-2 text-center border-b-2 border-[#0be80b]">
      <AlertCircle className="w-3.5 h-3.5 text-[#0be80b] shrink-0" />
      <span>
        <strong>Modo Preview Local:</strong> Adicione suas chaves do Supabase e Mercado Pago no{" "}
        <code className="bg-zinc-800 px-1.5 py-0.5 rounded text-[#0be80b]">.env.local</code> para ativar banco real e pagamentos.
      </span>
    </div>
  );
}
