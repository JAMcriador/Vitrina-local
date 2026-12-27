import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Ocorreu um erro inesperado na aplicação.",
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = "Não foi possível carregar este módulo agora.";
      if (this.state.message.includes("Quota exceeded")) {
        friendly =
          "Limite diário gratuito do banco de dados atingido. A cota é renovada diariamente ou pode ser ampliada no console do Firebase.";
      } else if (this.state.message.includes("insufficient permissions")) {
        friendly =
          "Permissão recusada pelas regras de segurança. Verifique se sua conta está autenticada com e-mail verificado.";
      }

      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-orange-50 text-[#EA580C] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-[#0B1F3A] mb-2">
              Algo precisou de atenção
            </h2>
            <p className="text-sm text-slate-600 mb-6">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122E53] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
