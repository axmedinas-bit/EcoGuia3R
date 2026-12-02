import React, { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { WhyRecycle } from './components/WhyRecycle';
import { WhatToRecycle } from './components/WhatToRecycle';
import { ContainersSection } from './components/ContainersSection';
import { PracticalTips } from './components/PracticalTips';
import { WasteGame } from './components/WasteGame';
import { SuggestionsForm } from './components/SuggestionsForm';
import { AdminPanel } from './components/AdminPanel';
import { LoginModal } from './components/LoginModal';
import { PythonModal } from './components/PythonModal';
import { Footer } from './components/Footer';
import { sqliteService } from './db/sqlite';
import { auth } from './firebase';
import { ResiduoItem } from './types';
import { CheckCircle2 } from 'lucide-react';

export default function App() {
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [activeView, setActiveView] = useState<'home' | 'panel'>('home');
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isPythonModalOpen, setIsPythonModalOpen] = useState(false);
  const [sugerenciasCount, setSugerenciasCount] = useState<number>(0);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);

  const showFlash = useCallback((msg: string) => {
    setFlashMessage(msg);
    setTimeout(() => {
      setFlashMessage((current) => (current === msg ? null : current));
    }, 4000);
  }, []);

  // Escucha global en tiempo real de Firebase Auth y estadísticas públicas de Firestore
  useEffect(() => {
    sqliteService.init();

    const unsubStats = sqliteService.subscribePublicStats((count) => {
      setSugerenciasCount(count);
    });

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setIsAdmin(false);
        setActiveView((prev) => (prev === 'panel' ? 'home' : prev));
        return;
      }
      const authorized = await sqliteService.verifyUserIsAdmin(user);
      setIsAdmin(authorized);
      if (!authorized) {
        setActiveView((prev) => (prev === 'panel' ? 'home' : prev));
      }
    });

    const handleWindowFocus = () => {
      void sqliteService.fetchPublicStatsOnce().then((count) => {
        if (count > 0) setSugerenciasCount(count);
      });
    };

    window.addEventListener('focus', handleWindowFocus);

    return () => {
      unsubStats();
      unsubAuth();
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, []);

  const handleLoginSuccess = () => {
    setIsAdmin(true);
    setActiveView('panel');
    showFlash('Has iniciado sesión como administrador global.');
  };

  const handleLogout = async () => {
    await sqliteService.signOutAdmin();
    setIsAdmin(false);
    setActiveView('home');
    showFlash('Has cerrado sesión correctamente.');
  };

  const handleRefreshData = useCallback(() => {
    void sqliteService.fetchPublicStatsOnce().then((count) => {
      setSugerenciasCount(count);
    });
  }, []);

  const handleSuggestionAdded = () => {
    void sqliteService.fetchPublicStatsOnce().then((count) => {
      if (count > 0) setSugerenciasCount(count);
    });
    showFlash('¡Tu sugerencia fue guardada en la base de datos global! Gracias por tu aporte.');
  };

  const handleSelectSearchResiduo = (item: ResiduoItem) => {
    showFlash(`Búsqueda: ${item.nombre} corresponde al contenedor ${item.tipo.toUpperCase()}.`);
    const elem = document.getElementById('contenedores');
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col font-body selection:bg-emerald-200 selection:text-emerald-950">
      
      {/* Flash Notification Banner */}
      {flashMessage && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="bg-[#174D32] text-white px-5 py-3 rounded-2xl shadow-2xl border border-[#CFEF9D]/40 backdrop-blur-md flex items-center gap-3 text-xs sm:text-sm font-semibold max-w-md">
            <CheckCircle2 className="w-4 h-4 text-[#CFEF9D] shrink-0" />
            <p className="flex-1">{flashMessage}</p>
            <button
              onClick={() => setFlashMessage(null)}
              className="text-white/70 hover:text-white text-xs px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Main Navbar */}
      <Navbar
        isAdmin={isAdmin}
        onOpenLogin={() => setIsLoginOpen(true)}
        onLogout={() => {
          void handleLogout();
        }}
        onOpenPanel={() => setActiveView('panel')}
        activeView={activeView}
        onGoHome={() => setActiveView('home')}
        onSelectSearchResiduo={handleSelectSearchResiduo}
        sugerenciasCount={sugerenciasCount}
        onOpenPython={() => setIsPythonModalOpen(true)}
      />

      {/* Main Content Router */}
      <main id="inicio" className="flex-1">
        {activeView === 'panel' && isAdmin ? (
          <AdminPanel
            onGoHome={() => setActiveView('home')}
            onLogout={() => {
              void handleLogout();
            }}
            onRefresh={handleRefreshData}
            onPublicCountSync={setSugerenciasCount}
          />
        ) : (
          <>
            <Hero />
            <WhyRecycle />
            <WhatToRecycle />
            <ContainersSection />
            <PracticalTips />
            <WasteGame />
            <SuggestionsForm
              onSuggestionAdded={handleSuggestionAdded}
              sugerenciasCount={sugerenciasCount}
            />
          </>
        )}
      </main>

      {/* Footer */}
      <Footer
        onOpenLogin={() => setIsLoginOpen(true)}
        isAdmin={isAdmin}
        onOpenPanel={() => setActiveView('panel')}
        onOpenPython={() => setIsPythonModalOpen(true)}
      />

      {/* Login Modal */}
      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        onLoginSuccess={handleLoginSuccess}
      />

      {/* Python Ecosystem Modal */}
      <PythonModal
        isOpen={isPythonModalOpen}
        onClose={() => setIsPythonModalOpen(false)}
      />
    </div>
  );
}
