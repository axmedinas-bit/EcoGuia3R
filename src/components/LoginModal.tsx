import React, { useState } from 'react';
import { X, Lock, ShieldCheck, AlertCircle, Globe, Loader2 } from 'lucide-react';
import { sqliteService } from '../db/sqlite';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
}) => {
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setError('');
    setIsLoading(true);

    try {
      const res = await sqliteService.signInWithGoogleAdmin();
      if (res.success) {
        onLoginSuccess();
        onClose();
      } else {
        setError(res.error || 'No se pudo autorizar el acceso.');
      }
    } catch {
      setError('Ocurrió un error al conectar con Firebase Authentication.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-md w-full p-7 sm:p-9 shadow-2xl border border-emerald-200 relative animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 transition-colors cursor-pointer"
          aria-label="Cerrar modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-4 mb-6">
          <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shadow-md shrink-0">
            <Lock className="w-7 h-7" />
          </div>
          <div>
            <h3 className="font-display font-bold text-2xl sm:text-3xl text-emerald-950">
              Acceso Administrativo
            </h3>
            <p className="text-sm text-emerald-800 font-semibold mt-0.5">
              Base de datos global sincronizada en la nube
            </p>
          </div>
        </div>

        {/* Info Banner */}
        <div className="mb-5 p-4 rounded-2xl bg-[#F4FBF5] border border-[#C5DDCB] text-xs sm:text-sm text-[#1F2E24] space-y-1.5">
          <div className="flex items-center gap-2 font-extrabold text-[#174D32]">
            <Globe className="w-4 h-4 text-[#2E7D32] shrink-0" />
            <span>Sincronización multi-dispositivo</span>
          </div>
          <p className="text-[#4A5A4E] leading-relaxed">
            Inicia sesión con una cuenta de Google autorizada para consultar y gestionar todos los registros globales en tiempo real desde cualquier teléfono o computadora.
          </p>
        </div>

        {/* Error message */}
        {error && (
          <div className="mb-5 p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-950 text-sm font-bold flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <p className="leading-snug">{error}</p>
          </div>
        )}

        {/* Google Login Button */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              void handleGoogleSignIn();
            }}
            disabled={isLoading}
            className="w-full py-3.5 px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-extrabold text-base shadow-lg hover:shadow-xl transition-all cursor-pointer flex items-center justify-center gap-3 disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Conectando con Google...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-5 h-5" />
                <span>Continuar con Google</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[#1F2E24] font-bold text-xs transition-colors cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
};
