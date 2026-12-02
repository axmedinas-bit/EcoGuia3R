import React, { useState } from 'react';
import { X, Lock, User, KeyRound, AlertCircle, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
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
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!usuario.trim() || !password) {
      setError('Por favor ingresa tu usuario y contraseña.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await sqliteService.signInWithCredentials(usuario, password);
      if (res.success) {
        setUsuario('');
        setPassword('');
        onLoginSuccess();
        onClose();
      } else {
        setError(res.error || 'Usuario o contraseña incorrectos.');
      }
    } catch {
      setError('Ocurrió un error al conectar con el servidor.');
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
          type="button"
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
              Panel global con usuario y contraseña
            </p>
          </div>
        </div>

        {/* Error message */}
        {error && (
          <div className="mb-5 p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-950 text-xs sm:text-sm font-bold flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <p className="leading-snug">{error}</p>
          </div>
        )}

        {/* Classic Credentials Form */}
        <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-4">
          <div>
            <label
              htmlFor="login-usuario"
              className="block text-xs font-extrabold text-[#1F2E24] uppercase tracking-wider mb-1.5"
            >
              Usuario
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-emerald-700 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-usuario"
                type="text"
                autoComplete="username"
                value={usuario}
                onChange={(e) => setUsuario(e.target.value)}
                placeholder="Ej. admin"
                className="w-full bg-[#F4FBF5] text-[#1F2E24] placeholder-[#4A5A4E]/60 text-sm font-semibold rounded-2xl pl-10 pr-4 py-3 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-extrabold text-[#1F2E24] uppercase tracking-wider mb-1.5"
            >
              Contraseña
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-emerald-700 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ingresa tu contraseña"
                className="w-full bg-[#F4FBF5] text-[#1F2E24] placeholder-[#4A5A4E]/60 text-sm font-semibold rounded-2xl pl-10 pr-11 py-3 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="pt-2 space-y-2.5">
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-extrabold text-base shadow-lg hover:shadow-xl transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Verificando credenciales...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5" />
                  <span>Ingresar al Panel</span>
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
        </form>
      </div>
    </div>
  );
};
