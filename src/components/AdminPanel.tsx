import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sugerencia, Administrador } from '../types';
import { sqliteService, validateSugerenciaInput, type BackendSyncMode } from '../db/sqlite';
import {
  COUNTRY_CODES,
  DEFAULT_COUNTRY_CODE,
  formatPhoneWithCountryCode,
  parsePhoneWithCountryCode,
} from '../utils/phone';
import { 
  Trash2, 
  Edit3, 
  Eye, 
  FileSpreadsheet, 
  Search, 
  ArrowLeft, 
  LogOut, 
  Users, 
  UserPlus, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  RefreshCw,
  Mail,
  Calendar,
  MessageSquare,
  UserCheck,
  Database,
  FileCode,
  Save,
  Plus,
  Phone,
  Briefcase,
  Loader2,
  Clock
} from 'lucide-react';

interface AdminPanelProps {
  onGoHome: () => void;
  onLogout: () => void;
  onRefresh: () => void;
  onPublicCountSync?: (count: number) => void;
}

const formatShortId = (id: string) => (id.length > 8 ? id.slice(0, 8) : id);

export const AdminPanel: React.FC<AdminPanelProps> = ({
  onGoHome,
  onLogout,
  onRefresh,
  onPublicCountSync,
}) => {
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
  const [administradores, setAdministradores] = useState<Administrador[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [syncMode, setSyncMode] = useState<BackendSyncMode>(() => sqliteService.getSyncMode());
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'sugerencias' | 'administradores' | 'python'>('sugerencias');

  // Modals state
  const [viewingSugerencia, setViewingSugerencia] = useState<Sugerencia | null>(null);
  const [editingSugerencia, setEditingSugerencia] = useState<Sugerencia | null>(null);
  
  // Edit form state
  const [editNombre, setEditNombre] = useState('');
  const [editCorreo, setEditCorreo] = useState('');
  const [editPaisCodigo, setEditPaisCodigo] = useState(DEFAULT_COUNTRY_CODE);
  const [editTelefonoLocal, setEditTelefonoLocal] = useState('');
  const [editProfesion, setEditProfesion] = useState('');
  const [editMensaje, setEditMensaje] = useState('');
  const [editError, setEditError] = useState('');

  // Inline new suggestion form state (with debounced autosave)
  const [isCreatingSugerencia, setIsCreatingSugerencia] = useState(false);
  const [newRecordId, setNewRecordId] = useState<string | null>(null);
  const [newNombre, setNewNombre] = useState('');
  const [newCorreo, setNewCorreo] = useState('');
  const [newPaisCodigo, setNewPaisCodigo] = useState(DEFAULT_COUNTRY_CODE);
  const [newTelefonoLocal, setNewTelefonoLocal] = useState('');
  const [newProfesion, setNewProfesion] = useState('');
  const [newMensaje, setNewMensaje] = useState('');
  const [newFormError, setNewFormError] = useState('');

  // Autosave & explicit DB sync state
  const [saveState, setSaveState] = useState<{
    status: 'idle' | 'pending' | 'saving' | 'saved' | 'error';
    label: string;
    timestamp?: string;
  }>({
    status: 'idle',
    label: 'Conectando con la nube...',
  });

  // Refs to prevent duplicate inserts and race conditions
  const activeNewIdRef = useRef<string | null>(null);
  const lastNewSavedSnapshotRef = useRef<string>('');
  const newAutoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editAutoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEditSavedSnapshotRef = useRef<string>('');
  const inFlightNewSaveRef = useRef<Promise<boolean> | null>(null);
  const inFlightEditSaveRef = useRef<Promise<boolean> | null>(null);
  const saveSequenceRef = useRef<number>(0);

  // Admin management state (classic username & password)
  const [newAdminUsuario, setNewAdminUsuario] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminConfirmPassword, setNewAdminConfirmPassword] = useState('');
  const [isCreatingAdmin, setIsCreatingAdmin] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{ success: boolean; message: string } | null>(null);

  // Change password state for active admin
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{ success: boolean; message: string } | null>(null);

  // In-app deletion states (replaces window.confirm/alert which get blocked in iframes)
  const [deletingSugerencia, setDeletingSugerencia] = useState<Sugerencia | null>(null);
  const [deletingAdmin, setDeletingAdmin] = useState<Administrador | null>(null);
  const [adminDeleteError, setAdminDeleteError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const formatTimeNow = () =>
    new Date().toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

  const reloadData = useCallback(async () => {
    try {
      const items = await sqliteService.fetchSugerenciasOnce();
      setSugerencias(items);
      setIsLoadingData(false);
      onPublicCountSync?.(items.length);
      void sqliteService.syncMetadataTotal(items.length);
      onRefresh();
    } catch {
      setSaveState({
        status: 'error',
        label: 'No se pudo actualizar desde la nube',
      });
    }
  }, [onRefresh, onPublicCountSync]);

  // Suscripción global en tiempo real + recarga automática al enfocar ventana
  useEffect(() => {
    let isMounted = true;
    void sqliteService.ensureInitialSeed();

    const unsubSyncMode = sqliteService.subscribeSyncMode((mode) => {
      if (isMounted) setSyncMode(mode);
    });

    const unsubSugerencias = sqliteService.subscribeSugerencias(
      (items) => {
        if (!isMounted) return;
        setSugerencias(items);
        setIsLoadingData(false);
        onPublicCountSync?.(items.length);
        void sqliteService.syncMetadataTotal(items.length);
        setSaveState((prev) =>
          prev.status === 'idle'
            ? {
                status: 'idle',
                label: 'Sincronizado en tiempo real',
                timestamp: formatTimeNow(),
              }
            : prev
        );
      },
      (errMsg) => {
        if (!isMounted) return;
        setIsLoadingData(false);
        setSaveState({ status: 'error', label: errMsg });
      }
    );

    const unsubAdmins = sqliteService.subscribeAdministradores(
      (admins) => {
        if (!isMounted) return;
        setAdministradores(admins);
      },
      (errMsg) => {
        if (!isMounted) return;
        setAdminStatus({ success: false, message: errMsg });
      }
    );

    const handleFocusSync = () => {
      if (document.visibilityState === 'hidden') return;
      void sqliteService.fetchSugerenciasOnce().then((items) => {
        if (!isMounted) return;
        setSugerencias(items);
        onPublicCountSync?.(items.length);
      }).catch(() => {
        // El listener onSnapshot mantiene el reintento automático
      });
    };

    window.addEventListener('focus', handleFocusSync);
    document.addEventListener('visibilitychange', handleFocusSync);

    return () => {
      isMounted = false;
      unsubSyncMode();
      unsubSugerencias();
      unsubAdmins();
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleFocusSync);
    };
  }, [onPublicCountSync]);

  const buildSnapshot = (
    id: string | null,
    nombre: string,
    correo: string,
    telefono: string,
    profesion: string,
    mensaje: string
  ) =>
    JSON.stringify({
      id: id ?? null,
      nombre,
      correo,
      telefono,
      profesion,
      mensaje,
    });

  const clearNewAutoSaveTimer = () => {
    if (newAutoSaveTimerRef.current) {
      clearTimeout(newAutoSaveTimerRef.current);
      newAutoSaveTimerRef.current = null;
    }
  };

  const clearEditAutoSaveTimer = () => {
    if (editAutoSaveTimerRef.current) {
      clearTimeout(editAutoSaveTimerRef.current);
      editAutoSaveTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearNewAutoSaveTimer();
      clearEditAutoSaveTimer();
    };
  }, []);

  const persistNewRecord = useCallback(
    async (isManual: boolean): Promise<boolean> => {
      clearNewAutoSaveTimer();

      if (inFlightNewSaveRef.current) {
        await inFlightNewSaveRef.current;
      }

      const telefonoCompleto = formatPhoneWithCountryCode(newPaisCodigo, newTelefonoLocal);
      const validationError = validateSugerenciaInput({
        nombre: newNombre,
        correo: newCorreo,
        telefono: telefonoCompleto,
        profesion: newProfesion,
        mensaje: newMensaje,
      });

      if (validationError) {
        if (isManual) {
          setNewFormError(validationError);
          setSaveState({ status: 'error', label: validationError });
        }
        return false;
      }

      const currentId = activeNewIdRef.current;
      const snapshot = buildSnapshot(
        currentId,
        newNombre,
        newCorreo,
        telefonoCompleto,
        newProfesion,
        newMensaje
      );

      if (snapshot === lastNewSavedSnapshotRef.current && currentId !== null) {
        setNewFormError('');
        setSaveState({
          status: 'saved',
          label: isManual ? 'Sincronizado (sin cambios pendientes)' : 'Guardado automáticamente',
          timestamp: formatTimeNow(),
        });
        return true;
      }

      const seq = ++saveSequenceRef.current;
      setNewFormError('');
      setSaveState({ status: 'saving', label: 'Guardando en la nube...' });

      const saveTask = (async (): Promise<boolean> => {
        const res = await sqliteService.saveSugerencia({
          id: activeNewIdRef.current,
          nombre: newNombre,
          correo: newCorreo,
          telefono: telefonoCompleto,
          profesion: newProfesion,
          mensaje: newMensaje,
        });

        if (res.success && res.sugerencia) {
          // Promover ID de forma síncrona para evitar duplicados en siguientes disparos
          activeNewIdRef.current = res.sugerencia.id;
          setNewRecordId(res.sugerencia.id);
          lastNewSavedSnapshotRef.current = buildSnapshot(
            res.sugerencia.id,
            res.sugerencia.nombre,
            res.sugerencia.correo,
            res.sugerencia.telefono,
            res.sugerencia.profesion,
            res.sugerencia.mensaje
          );
          if (seq === saveSequenceRef.current) {
            setSaveState({
              status: 'saved',
              label: isManual
                ? `Guardado global (#${formatShortId(res.sugerencia.id)})`
                : `Guardado automáticamente (#${formatShortId(res.sugerencia.id)})`,
              timestamp: formatTimeNow(),
            });
          }
          return true;
        }

        const errMsg = res.error || 'No se pudo guardar el registro.';
        setNewFormError(errMsg);
        setSaveState({ status: 'error', label: errMsg });
        return false;
      })();

      inFlightNewSaveRef.current = saveTask.finally(() => {
        inFlightNewSaveRef.current = null;
      });
      return await inFlightNewSaveRef.current;
    },
    [newNombre, newCorreo, newPaisCodigo, newTelefonoLocal, newProfesion, newMensaje]
  );

  // Debounced autosave (650ms) for new record creation (modo permisivo para datos sucios)
  useEffect(() => {
    if (!isCreatingSugerencia) return;

    const hasAnyInput =
      newNombre !== '' ||
      newCorreo !== '' ||
      newTelefonoLocal !== '' ||
      newProfesion !== '' ||
      newMensaje !== '';

    if (!hasAnyInput && activeNewIdRef.current === null) {
      setSaveState((prev) =>
        prev.status === 'pending'
          ? { status: 'idle', label: 'Sincronizado en tiempo real' }
          : prev
      );
      return;
    }

    const telefonoCompleto = formatPhoneWithCountryCode(newPaisCodigo, newTelefonoLocal);
    const currentSnapshot = buildSnapshot(
      activeNewIdRef.current,
      newNombre,
      newCorreo,
      telefonoCompleto,
      newProfesion,
      newMensaje
    );

    if (currentSnapshot === lastNewSavedSnapshotRef.current && activeNewIdRef.current !== null) {
      return;
    }

    clearNewAutoSaveTimer();

    setNewFormError('');
    setSaveState({ status: 'pending', label: 'Escribiendo... autoguardado pendiente' });

    newAutoSaveTimerRef.current = setTimeout(() => {
      void persistNewRecord(false);
    }, 650);

    return () => {
      clearNewAutoSaveTimer();
    };
  }, [
    isCreatingSugerencia,
    newNombre,
    newCorreo,
    newPaisCodigo,
    newTelefonoLocal,
    newProfesion,
    newMensaje,
    persistNewRecord,
  ]);

  const handleResetNewSugerencia = () => {
    clearNewAutoSaveTimer();
    activeNewIdRef.current = null;
    lastNewSavedSnapshotRef.current = '';
    setNewRecordId(null);
    setNewNombre('');
    setNewCorreo('');
    setNewPaisCodigo(DEFAULT_COUNTRY_CODE);
    setNewTelefonoLocal('');
    setNewProfesion('');
    setNewMensaje('');
    setNewFormError('');
    setSaveState({ status: 'idle', label: 'Listo para un nuevo registro global' });
  };

  const handleDelete = (s: Sugerencia) => {
    setDeletingSugerencia(s);
  };

  const confirmDeleteSugerencia = async () => {
    if (!deletingSugerencia) return;
    const deletedId = deletingSugerencia.id;
    const deletedName = deletingSugerencia.nombre;
    const res = await sqliteService.deleteSugerencia(deletedId);
    if (res.success) {
      if (activeNewIdRef.current === deletedId) {
        handleResetNewSugerencia();
      }
      setDeletingSugerencia(null);
      setFeedbackMessage({
        type: 'success',
        text: `El registro "${deletedName || 'Sin nombre'}" (#${formatShortId(deletedId)}) fue eliminado de la base de datos global.`
      });
      setTimeout(() => setFeedbackMessage(null), 4000);
    } else {
      setFeedbackMessage({
        type: 'error',
        text: res.error || 'No se pudo eliminar el registro seleccionado.'
      });
    }
  };

  const handleStartEdit = (s: Sugerencia) => {
    clearEditAutoSaveTimer();
    const parsed = parsePhoneWithCountryCode(s.telefono);
    setEditingSugerencia(s);
    setEditNombre(s.nombre);
    setEditCorreo(s.correo);
    setEditPaisCodigo(parsed.countryCode);
    setEditTelefonoLocal(parsed.localNumber);
    setEditProfesion(s.profesion || '');
    setEditMensaje(s.mensaje);
    setEditError('');
    lastEditSavedSnapshotRef.current = buildSnapshot(
      s.id,
      s.nombre,
      s.correo,
      formatPhoneWithCountryCode(parsed.countryCode, parsed.localNumber),
      s.profesion || '',
      s.mensaje
    );
  };

  const persistEditSugerencia = useCallback(
    async (isManual: boolean): Promise<boolean> => {
      clearEditAutoSaveTimer();
      if (!editingSugerencia) return false;

      if (inFlightEditSaveRef.current) {
        await inFlightEditSaveRef.current;
      }

      const telefonoCompleto = formatPhoneWithCountryCode(editPaisCodigo, editTelefonoLocal);
      const validationError = validateSugerenciaInput({
        nombre: editNombre,
        correo: editCorreo,
        telefono: telefonoCompleto,
        profesion: editProfesion,
        mensaje: editMensaje,
      });

      if (validationError) {
        if (isManual) {
          setEditError(validationError);
          setSaveState({ status: 'error', label: validationError });
        }
        return false;
      }

      const snapshot = buildSnapshot(
        editingSugerencia.id,
        editNombre,
        editCorreo,
        telefonoCompleto,
        editProfesion,
        editMensaje
      );

      if (snapshot === lastEditSavedSnapshotRef.current) {
        setEditError('');
        setSaveState({
          status: 'saved',
          label: isManual ? 'Cambios ya sincronizados' : 'Guardado automáticamente',
          timestamp: formatTimeNow(),
        });
        return true;
      }

      setEditError('');
      setSaveState({ status: 'saving', label: 'Guardando cambios...' });

      const editTask = (async (): Promise<boolean> => {
        const res = await sqliteService.saveSugerencia({
          id: editingSugerencia.id,
          nombre: editNombre,
          correo: editCorreo,
          telefono: telefonoCompleto,
          profesion: editProfesion,
          mensaje: editMensaje,
        });

        if (res.success && res.sugerencia) {
          lastEditSavedSnapshotRef.current = buildSnapshot(
            res.sugerencia.id,
            res.sugerencia.nombre,
            res.sugerencia.correo,
            res.sugerencia.telefono,
            res.sugerencia.profesion,
            res.sugerencia.mensaje
          );
          setSaveState({
            status: 'saved',
            label: isManual
              ? `Registro #${formatShortId(res.sugerencia.id)} guardado`
              : `Guardado automáticamente (#${formatShortId(res.sugerencia.id)})`,
            timestamp: formatTimeNow(),
          });
          return true;
        }

        const err = res.error || 'No se pudo guardar la modificación.';
        setEditError(err);
        setSaveState({ status: 'error', label: err });
        return false;
      })();

      inFlightEditSaveRef.current = editTask.finally(() => {
        inFlightEditSaveRef.current = null;
      });
      return await inFlightEditSaveRef.current;
    },
    [
      editingSugerencia,
      editNombre,
      editCorreo,
      editPaisCodigo,
      editTelefonoLocal,
      editProfesion,
      editMensaje,
    ]
  );

  // Debounced autosave (650ms) inside Edit Suggestion modal
  useEffect(() => {
    if (!editingSugerencia) return;

    const telefonoCompleto = formatPhoneWithCountryCode(editPaisCodigo, editTelefonoLocal);
    const snapshot = buildSnapshot(
      editingSugerencia.id,
      editNombre,
      editCorreo,
      telefonoCompleto,
      editProfesion,
      editMensaje
    );

    if (snapshot === lastEditSavedSnapshotRef.current) return;

    clearEditAutoSaveTimer();

    setEditError('');
    setSaveState({ status: 'pending', label: 'Editando... autoguardado pendiente' });

    editAutoSaveTimerRef.current = setTimeout(() => {
      void persistEditSugerencia(false);
    }, 650);

    return () => {
      clearEditAutoSaveTimer();
    };
  }, [
    editingSugerencia,
    editNombre,
    editCorreo,
    editPaisCodigo,
    editTelefonoLocal,
    editProfesion,
    editMensaje,
    persistEditSugerencia,
  ]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const editingId = editingSugerencia?.id;
    const ok = await persistEditSugerencia(true);
    if (ok) {
      setEditingSugerencia(null);
      setFeedbackMessage({
        type: 'success',
        text: `Los cambios del registro #${editingId ? formatShortId(editingId) : ''} se guardaron en la base de datos global.`,
      });
      setTimeout(() => setFeedbackMessage(null), 4000);
    }
  };

  // Explicit "Guardar en base de datos" / "Guardar ahora" handler
  const handleForceSaveToDatabase = async (forceCreateEmpty = false) => {
    clearNewAutoSaveTimer();
    clearEditAutoSaveTimer();

    if (editingSugerencia) {
      const ok = await persistEditSugerencia(true);
      if (!ok) return;
      const sync = await sqliteService.syncDatabase();
      if (sync.success) {
        setSugerencias(sync.items);
        onPublicCountSync?.(sync.totalSugerencias);
        setFeedbackMessage({
          type: 'success',
          text: `Cambios guardados y sincronizados globalmente (${sync.totalSugerencias} registros).`,
        });
        setTimeout(() => setFeedbackMessage(null), 4000);
      }
      return;
    }

    if (isCreatingSugerencia) {
      const hasAnyInput =
        newNombre !== '' ||
        newCorreo !== '' ||
        newTelefonoLocal !== '' ||
        newProfesion !== '' ||
        newMensaje !== '';

      if (hasAnyInput || activeNewIdRef.current !== null || forceCreateEmpty) {
        const ok = await persistNewRecord(true);
        if (!ok) return;
      }
    }

    const sync = await sqliteService.syncDatabase();
    if (sync.success) {
      setSugerencias(sync.items);
      onPublicCountSync?.(sync.totalSugerencias);
      setSaveState({
        status: 'saved',
        label: 'Base de datos global sincronizada',
        timestamp: sync.syncedAt,
      });
      setFeedbackMessage({
        type: 'success',
        text: `Base de datos sincronizada globalmente (${sync.totalSugerencias} registros visibles en todos los dispositivos).`,
      });
      setTimeout(() => setFeedbackMessage(null), 4000);
    } else {
      setSaveState({ status: 'error', label: sync.error || 'Error de sincronización' });
      setFeedbackMessage({
        type: 'error',
        text: sync.error || 'Error al sincronizar con la base de datos remota.',
      });
    }
  };

  // Download Excel (.xls format compatible with Microsoft Excel and Google Sheets)
  const handleDownloadExcel = () => {
    const data = sugerencias;
    const dateStr = new Date().toLocaleDateString('es-CO');

    // Create a styled HTML table spreadsheet that Excel opens natively with all styles and accents
    let excelContent = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
        <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
        <x:Name>Sugerencias EcoGuía</x:Name>
        <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
        </x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
        <style>
          body { font-family: Calibri, Arial, sans-serif; }
          table { border-collapse: collapse; width: 100%; }
          th { background-color: #2E7D32; color: #FFFFFF; font-weight: bold; text-align: left; padding: 10px; border: 1px solid #1B5E20; }
          td { padding: 8px 10px; border: 1px solid #C5DDCB; vertical-align: top; }
          tr:nth-child(even) { background-color: #F4FBF5; }
          .title { font-size: 16pt; font-weight: bold; color: #174D32; margin-bottom: 5px; }
          .subtitle { font-size: 10pt; color: #4A5A4E; margin-bottom: 15px; }
        </style>
      </head>
      <body>
        <div class="title">EcoGuía - Reporte Global de Sugerencias Ciudadanas</div>
        <div class="subtitle">Generado el: ${dateStr} | Total de registros globales: ${data.length}</div>
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Nombre del Remitente</th>
              <th>Correo Electrónico</th>
              <th>Teléfono</th>
              <th>Profesión</th>
              <th>Propuesta o Sugerencia</th>
              <th>Fecha y Hora</th>
            </tr>
          </thead>
          <tbody>
    `;

    for (const s of data) {
      excelContent += `
        <tr>
          <td>${escapeHtml(s.id)}</td>
          <td>${escapeHtml(s.nombre)}</td>
          <td>${escapeHtml(s.correo)}</td>
          <td>${escapeHtml(s.telefono || 'No registrado')}</td>
          <td>${escapeHtml(s.profesion || 'No registrado')}</td>
          <td>${escapeHtml(s.mensaje)}</td>
          <td>${escapeHtml(s.fecha)}</td>
        </tr>
      `;
    }

    excelContent += `
          </tbody>
        </table>
      </body>
      </html>
    `;

    const blob = new Blob([excelContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Sugerencias_Reciclaje_EcoGuia_${new Date().toISOString().slice(0, 10)}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportPythonSQL = () => {
    const dump = sqliteService.exportSQLDump(sugerencias, administradores);
    const blob = new Blob([dump], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ecoguia_python_sqlite_${new Date().toISOString().slice(0, 10)}.sql`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const escapeHtml = (str: string) => {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  };

  // Global admin creation (usuario + contraseña)
  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminStatus(null);

    if (!newAdminUsuario.trim()) {
      setAdminStatus({ success: false, message: 'Ingresa un nombre de usuario.' });
      return;
    }
    if (newAdminPassword !== newAdminConfirmPassword) {
      setAdminStatus({ success: false, message: 'Las contraseñas no coinciden.' });
      return;
    }

    setIsCreatingAdmin(true);
    try {
      const res = await sqliteService.createAdminUser(newAdminUsuario, newAdminPassword);
      if (res.success) {
        setAdminStatus({
          success: true,
          message: `El administrador '${newAdminUsuario.trim().toLowerCase()}' fue creado y sincronizado globalmente.`,
        });
        setNewAdminUsuario('');
        setNewAdminPassword('');
        setNewAdminConfirmPassword('');
      } else {
        setAdminStatus({ success: false, message: res.error || 'No se pudo crear el administrador.' });
      }
    } finally {
      setIsCreatingAdmin(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);

    if (newPassword !== confirmNewPassword) {
      setPasswordStatus({ success: false, message: 'La nueva contraseña y su confirmación no coinciden.' });
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const res = await sqliteService.changeCurrentAdminPassword(currentPassword, newPassword);
      if (res.success) {
        setPasswordStatus({
          success: true,
          message: 'Tu contraseña se actualizó correctamente.',
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
      } else {
        setPasswordStatus({ success: false, message: res.error || 'No se pudo cambiar la contraseña.' });
      }
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  // Delete admin user
  const handleDeleteAdmin = (admin: Administrador) => {
    setAdminDeleteError(null);
    setDeletingAdmin(admin);
  };

  const confirmDeleteAdmin = async () => {
    if (!deletingAdmin) return;
    const res = await sqliteService.deleteAdminUser(deletingAdmin.id);
    if (res.success) {
      const username = deletingAdmin.usuario;
      setDeletingAdmin(null);
      setAdminDeleteError(null);
      setFeedbackMessage({
        type: 'success',
        text: `Se ha retirado el acceso al administrador '${username}' correctamente.`
      });
      setTimeout(() => setFeedbackMessage(null), 4000);
    } else {
      setAdminDeleteError(res.error || 'No se pudo eliminar el administrador.');
    }
  };

  const filtered = sugerencias.filter(s =>
    String(s.nombre ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(s.correo ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(s.telefono ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(s.profesion ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(s.mensaje ?? '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F4FBF5] via-[#E3F1E6] to-[#F4FBF5] py-10 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Header Bar */}
        <div className="bg-white rounded-3xl p-6 sm:p-7 border border-[#C5DDCB] shadow-md flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <button
              onClick={onGoHome}
              className="p-2.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-[#174D32] transition-colors cursor-pointer border border-[#C5DDCB]"
              title="Volver a la página informativa"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display font-bold text-2xl text-[#1F2E24]">
                  Panel de Administración
                </h1>
                <span className="text-xs bg-emerald-100 text-[#174D32] px-2.5 py-0.5 rounded-full font-bold">
                  EcoGuía
                </span>
              </div>
              <p className="text-xs text-[#4A5A4E] font-medium mt-0.5">
                Control de sugerencias comunitarias y gestión de administradores
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
            {/* Indicador discreto de estado de autoguardado */}
            <div
              className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-2 transition-colors ${
                saveState.status === 'saving'
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : saveState.status === 'saved'
                  ? 'bg-emerald-50 text-[#174D32] border-emerald-200'
                  : saveState.status === 'pending'
                  ? 'bg-sky-50 text-sky-900 border-sky-200'
                  : saveState.status === 'error'
                  ? 'bg-rose-50 text-rose-900 border-rose-200'
                  : 'bg-[#F4FBF5] text-[#4A5A4E] border-[#C5DDCB]'
              }`}
              title={saveState.label}
            >
              {saveState.status === 'saving' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700 shrink-0" />
              ) : saveState.status === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
              ) : saveState.status === 'pending' ? (
                <Clock className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
              )}
              <span className="truncate max-w-[210px]">
                {saveState.label}
                {saveState.timestamp ? ` · ${saveState.timestamp}` : ''}
              </span>
            </div>

            {/* Botón explícito de guardado en base de datos */}
            <button
              type="button"
              onClick={() => {
                void handleForceSaveToDatabase(false);
              }}
              className="btn-shine px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold bg-[#2E7D32] hover:bg-[#1B5E20] active:scale-95 text-white transition-all cursor-pointer flex items-center gap-2 shadow-md hover:shadow-lg"
              title="Guardar cambios pendientes y sincronizar con la base de datos global"
            >
              <Save className="w-4 h-4" />
              <span>Guardar en base de datos</span>
            </button>

            <button
              onClick={onGoHome}
              className="px-4 py-2.5 rounded-xl text-sm font-bold text-[#174D32] hover:bg-emerald-50 border border-[#C5DDCB] transition-colors cursor-pointer shadow-xs"
            >
              Ir a la página principal
            </button>
            <button
              onClick={onLogout}
              className="px-4 py-2.5 rounded-xl text-sm font-bold bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 transition-colors cursor-pointer flex items-center gap-2 shadow-xs"
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>

        {/* Aviso informativo únicamente en modo estático GitHub Pages (sin backend remoto configurado) */}
        {syncMode === 'static-pages' && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm font-semibold flex items-start gap-3 shadow-sm">
            <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <p>
              Estás usando la versión estática publicada en <strong>GitHub Pages</strong> (cargada con{' '}
              <code className="bg-amber-100 px-1.5 py-0.5 rounded">api_sugerencias.json</code>). Todas las funciones
              del panel operan en tu navegador; para sincronizar datos en tiempo real entre distintos dispositivos desde
              GitHub Pages, configura la variable <code className="bg-amber-100 px-1.5 py-0.5 rounded">VITE_API_BASE_URL</code> en
              GitHub Actions apuntando a tu servidor público con Cloud SQL.
            </p>
          </div>
        )}

        {/* Notificación de acciones (eliminaciones, actualizaciones) */}
        {feedbackMessage && (
          <div
            className={`p-4 rounded-2xl text-sm font-semibold flex items-center justify-between gap-3 shadow-sm border animate-in fade-in duration-200 ${
              feedbackMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-950 border-emerald-300'
                : 'bg-rose-50 text-rose-950 border-rose-300'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {feedbackMessage.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-700 shrink-0" />
              )}
              <p>{feedbackMessage.text}</p>
            </div>
            <button
              onClick={() => setFeedbackMessage(null)}
              className="p-1 rounded-lg hover:bg-black/5 text-current cursor-pointer"
              title="Cerrar notificación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-3 border-b border-[#C5DDCB] pb-3 text-sm font-bold">
          <button
            onClick={() => setActiveTab('sugerencias')}
            className={`px-6 py-3 rounded-2xl transition-all cursor-pointer flex items-center gap-2.5 ${
              activeTab === 'sugerencias'
                ? 'bg-[#2E7D32] text-white shadow-lg'
                : 'text-[#1F2E24] hover:bg-white/80 bg-white/50 border border-[#C5DDCB] shadow-xs'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Sugerencias recibidas</span>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
              activeTab === 'sugerencias' ? 'bg-white text-[#174D32]' : 'bg-emerald-100 text-[#174D32]'
            }`}>
              {sugerencias.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('administradores')}
            className={`px-6 py-3 rounded-2xl transition-all cursor-pointer flex items-center gap-2.5 ${
              activeTab === 'administradores'
                ? 'bg-[#2E7D32] text-white shadow-lg'
                : 'text-[#1F2E24] hover:bg-white/80 bg-white/50 border border-[#C5DDCB] shadow-xs'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Apartado de Administradores</span>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
              activeTab === 'administradores' ? 'bg-white text-[#174D32]' : 'bg-emerald-100 text-[#174D32]'
            }`}>
              {administradores.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('python')}
            className={`px-6 py-3 rounded-2xl transition-all cursor-pointer flex items-center gap-2.5 ${
              activeTab === 'python'
                ? 'bg-[#155E38] text-white shadow-lg'
                : 'text-[#1F2E24] hover:bg-white/80 bg-white/50 border border-[#C5DDCB] shadow-xs'
            }`}
          >
            <span className="text-base">🐍</span>
            <span>Backend & Scripts Python</span>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
              activeTab === 'python' ? 'bg-white text-[#155E38]' : 'bg-emerald-100 text-[#174D32]'
            }`}>
              6 scripts
            </span>
          </button>
        </div>

        {/* TAB 1: SUGERENCIAS */}
        {activeTab === 'sugerencias' && (
          <div className="space-y-6">
            
            {/* Action Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              
              {/* Search */}
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-[#174D32] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por nombre, correo o mensaje..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-white text-[#1F2E24] text-sm font-medium rounded-xl pl-10 pr-3.5 py-3 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50] shadow-sm"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (isCreatingSugerencia) {
                      setIsCreatingSugerencia(false);
                    } else {
                      handleResetNewSugerencia();
                      setIsCreatingSugerencia(true);
                    }
                  }}
                  className={`px-4 py-3 rounded-xl text-sm font-extrabold transition-all flex items-center gap-2 cursor-pointer shadow-sm border ${
                    isCreatingSugerencia
                      ? 'bg-emerald-100 text-[#174D32] border-emerald-400'
                      : 'bg-white hover:bg-emerald-50 text-[#174D32] border-[#C5DDCB]'
                  }`}
                  title="Crear un nuevo registro en Buzón Ciudadano con autoguardado"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isCreatingSugerencia ? 'Ocultar formulario' : 'Nuevo registro'}</span>
                </button>

                <button
                  onClick={() => {
                    void reloadData();
                  }}
                  className="p-3 rounded-xl bg-white hover:bg-emerald-50 text-[#174D32] border border-[#C5DDCB] text-sm font-bold transition-colors cursor-pointer shadow-sm"
                  title="Sincronizar datos desde la nube"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>

                <button
                  onClick={handleDownloadExcel}
                  className="btn-shine px-5 py-3 rounded-xl bg-[#2E7D32] hover:bg-[#1B5E20] text-white text-sm font-extrabold transition-all flex items-center gap-2 cursor-pointer shadow-lg hover:shadow-xl"
                  title="Descargar tabla en formato compatible con Microsoft Excel"
                >
                  <FileSpreadsheet className="w-5 h-5" />
                  <span>Descargar en Excel</span>
                </button>

                <button
                  onClick={handleExportPythonSQL}
                  className="btn-shine px-4 py-3 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-[#174D32] border border-emerald-300 text-sm font-bold transition-all flex items-center gap-2 cursor-pointer shadow-md"
                  title="Descargar base de datos compatible con Python y SQLite (instance/app.db)"
                >
                  <Database className="w-4 h-4 text-emerald-800" />
                  <span className="hidden sm:inline">Respaldo Python</span>
                </button>
              </div>
            </div>

            {/* Formulario de Nuevo Registro con Autoguardado (Buzón Ciudadano) */}
            {isCreatingSugerencia && (
              <div className="bg-white rounded-3xl p-6 sm:p-7 border-2 border-emerald-300 shadow-lg space-y-5 animate-in fade-in duration-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E3F1E6] pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display font-bold text-lg sm:text-xl text-[#1F2E24]">
                        Nuevo registro en Buzón Ciudadano
                      </h3>
                      {newRecordId !== null && (
                        <span className="bg-emerald-100 text-[#174D32] text-xs font-extrabold px-2.5 py-0.5 rounded-full border border-emerald-300">
                          ID #{formatShortId(newRecordId)} activo
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#4A5A4E] mt-0.5">
                      Al escribir cualquier campo se guardará automáticamente tras 650 ms en la nube (permite texto libre y datos de prueba).
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetNewSugerencia}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#1F2E24] text-xs font-bold transition-colors cursor-pointer"
                    >
                      Limpiar / Nuevo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleForceSaveToDatabase(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#2E7D32] hover:bg-[#1B5E20] text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-sm"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Guardar ahora</span>
                    </button>
                  </div>
                </div>

                {newFormError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{newFormError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                      Nombre completo
                    </label>
                    <input
                      type="text"
                      value={newNombre}
                      onChange={(e) => setNewNombre(e.target.value)}
                      onBlur={() => {
                        if (newNombre !== '' || newCorreo !== '' || newTelefonoLocal !== '' || newProfesion !== '' || newMensaje !== '' || activeNewIdRef.current !== null) {
                          void persistNewRecord(false);
                        }
                      }}
                      placeholder="Ej. Laura Mendoza"
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs sm:text-sm rounded-xl px-3.5 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                      Correo electrónico
                    </label>
                    <input
                      type="text"
                      value={newCorreo}
                      onChange={(e) => setNewCorreo(e.target.value)}
                      onBlur={() => {
                        if (newNombre !== '' || newCorreo !== '' || newTelefonoLocal !== '' || newProfesion !== '' || newMensaje !== '' || activeNewIdRef.current !== null) {
                          void persistNewRecord(false);
                        }
                      }}
                      placeholder="laura@ejemplo.com o texto libre"
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs sm:text-sm rounded-xl px-3.5 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                      Teléfono
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Indicativo del país"
                        value={newPaisCodigo}
                        onChange={(e) => setNewPaisCodigo(e.target.value)}
                        className="w-28 shrink-0 bg-[#F4FBF5] text-[#1F2E24] text-xs font-bold rounded-xl px-2 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50] cursor-pointer"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code || 'none'} value={c.code}>
                            {c.flag} {c.code ? `${c.code} (${c.country})` : c.country}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newTelefonoLocal}
                        onChange={(e) => setNewTelefonoLocal(e.target.value)}
                        onBlur={() => {
                          if (newNombre !== '' || newCorreo !== '' || newTelefonoLocal !== '' || newProfesion !== '' || newMensaje !== '' || activeNewIdRef.current !== null) {
                            void persistNewRecord(false);
                          }
                        }}
                        placeholder="300 412 8890 o texto libre"
                        className="w-full min-w-0 bg-[#F4FBF5] text-[#1F2E24] text-xs sm:text-sm rounded-xl px-3 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                      Profesión
                    </label>
                    <input
                      type="text"
                      value={newProfesion}
                      onChange={(e) => setNewProfesion(e.target.value)}
                      onBlur={() => {
                        if (newNombre !== '' || newCorreo !== '' || newTelefonoLocal !== '' || newProfesion !== '' || newMensaje !== '' || activeNewIdRef.current !== null) {
                          void persistNewRecord(false);
                        }
                      }}
                      placeholder="Ej. Bióloga"
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs sm:text-sm rounded-xl px-3.5 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                    Mensaje o propuesta
                  </label>
                  <textarea
                    rows={2}
                    value={newMensaje}
                    onChange={(e) => setNewMensaje(e.target.value)}
                    onBlur={() => {
                      if (newNombre !== '' || newCorreo !== '' || newTelefonoLocal !== '' || newProfesion !== '' || newMensaje !== '' || activeNewIdRef.current !== null) {
                        persistNewRecord(false);
                      }
                    }}
                    placeholder="Escribe la sugerencia o comentario ciudadano..."
                    className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs sm:text-sm rounded-xl p-3.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50] resize-y"
                  />
                </div>
              </div>
            )}

            {/* Table */}
            <div className="bg-white rounded-3xl border border-[#C5DDCB] shadow-elevation-2 overflow-hidden">
              <div className="p-6 border-b border-[#E3F1E6] flex items-center justify-between bg-gradient-to-r from-[#F4FBF5] to-white">
                <div>
                  <h2 className="font-display font-bold text-xl text-[#1F2E24]">
                    Listado de sugerencias de reciclaje
                  </h2>
                  <p className="text-sm text-[#4A5A4E] mt-0.5">
                    Mostrando {filtered.length} de {sugerencias.length} registro(s)
                  </p>
                </div>
                <span className="text-xs sm:text-sm font-extrabold text-[#2E7D32] bg-emerald-100/90 px-3.5 py-1.5 rounded-full border border-emerald-300 shadow-xs">
                  Buzón Activo
                </span>
              </div>

              {isLoadingData ? (
                <div className="p-12 text-center text-[#4A5A4E] flex flex-col items-center gap-3">
                  <Loader2 className="w-8 h-8 text-[#2E7D32] animate-spin" />
                  <p className="font-display font-bold text-base text-[#1F2E24]">
                    Sincronizando registros globales...
                  </p>
                </div>
              ) : filtered.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm sm:text-base">
                    <thead>
                      <tr className="bg-[#E8F5E9] text-[#174D32] font-extrabold border-b border-[#C5DDCB] text-sm">
                        <th className="py-4 px-4 w-20 text-center">ID</th>
                        <th className="py-4 px-4">Remitente</th>
                        <th className="py-4 px-4">Correo</th>
                        <th className="py-4 px-4 whitespace-nowrap">Teléfono</th>
                        <th className="py-4 px-4">Profesión</th>
                        <th className="py-4 px-4">Mensaje</th>
                        <th className="py-4 px-4 whitespace-nowrap">Fecha</th>
                        <th className="py-4 px-4 text-center w-40">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3F1E6]">
                      {filtered.map((s) => (
                        <tr key={s.id} className="hover:bg-[#F4FBF5] transition-colors">
                          <td className="py-4 px-4 font-mono font-bold text-center text-xs text-[#2E7D32]" title={s.id}>
                            #{formatShortId(s.id)}
                          </td>
                          <td className="py-4 px-4 font-bold text-[#1F2E24] max-w-[180px] break-words [overflow-wrap:anywhere]">
                            {s.nombre && s.nombre.trim() ? (
                              <span title={s.nombre}>{s.nombre}</span>
                            ) : (
                              <span className="text-slate-400 italic font-normal text-xs">Vacío</span>
                            )}
                          </td>
                          <td className="py-4 px-4 text-[#4A5A4E] text-xs sm:text-sm max-w-[190px] break-words [overflow-wrap:anywhere]">
                            {s.correo && s.correo.trim() ? (
                              /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.correo.trim()) ? (
                                <a href={`mailto:${s.correo.trim()}`} className="underline hover:text-[#2E7D32]">
                                  {s.correo}
                                </a>
                              ) : (
                                <span className="text-[#4A5A4E]" title={s.correo}>{s.correo}</span>
                              )
                            ) : (
                              <span className="text-slate-400 italic text-xs">Vacío</span>
                            )}
                          </td>
                          <td className="py-4 px-4 text-xs sm:text-sm font-mono max-w-[170px] break-words [overflow-wrap:anywhere]">
                            {s.telefono && s.telefono.trim() ? (
                              <span className="text-[#1F2E24] font-semibold" title={s.telefono}>{s.telefono}</span>
                            ) : (
                              <span className="text-slate-400 italic font-sans text-xs">No registrado</span>
                            )}
                          </td>
                          <td className="py-4 px-4 text-xs sm:text-sm max-w-[170px] break-words [overflow-wrap:anywhere]">
                            {s.profesion && s.profesion.trim() ? (
                              <span className="inline-block max-w-full break-words [overflow-wrap:anywhere] bg-emerald-50 text-[#174D32] font-semibold px-2.5 py-0.5 rounded-lg border border-emerald-200">
                                {s.profesion}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic text-xs">No registrado</span>
                            )}
                          </td>
                          <td className="py-4 px-4 text-[#1F2E24] max-w-[220px] truncate text-sm" title={s.mensaje}>
                            {s.mensaje && s.mensaje.trim() ? (
                              s.mensaje
                            ) : (
                              <span className="text-slate-400 italic text-xs">Vacío</span>
                            )}
                          </td>
                          <td className="py-4 px-4 text-xs font-mono text-[#4A5A4E] whitespace-nowrap">
                            {s.fecha || '—'}
                          </td>
                          <td className="py-4 px-4 text-center">
                            <div className="inline-flex items-center gap-2">
                              {/* Visualizar */}
                              <button
                                onClick={() => setViewingSugerencia(s)}
                                className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#174D32] transition-colors cursor-pointer shadow-xs border border-emerald-200"
                                title="Visualizar detalles completos"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              {/* Editar */}
                              <button
                                onClick={() => handleStartEdit(s)}
                                className="p-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 transition-colors cursor-pointer shadow-xs border border-amber-200"
                                title="Editar sugerencia"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>

                              {/* Eliminar */}
                              <button
                                type="button"
                                onClick={() => handleDelete(s)}
                                className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 active:scale-95 text-rose-700 transition-all cursor-pointer shadow-xs border border-rose-200"
                                title={`Eliminar sugerencia #${s.id}`}
                                aria-label={`Eliminar sugerencia #${s.id} de ${s.nombre}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-12 text-center text-[#4A5A4E]">
                  <MessageSquare className="w-10 h-10 text-emerald-300 mx-auto mb-2" />
                  <p className="font-display font-bold text-lg text-[#1F2E24]">No se encontraron sugerencias</p>
                  <p className="text-xs">Los mensajes nuevos aparecerán aquí automáticamente.</p>
                </div>
              )}
            </div>

          </div>
        )}

        {/* TAB 2: APARTADO DE ADMINISTRADORES */}
        {activeTab === 'administradores' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Lista de administradores */}
            <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-[#C5DDCB] shadow-md space-y-5">
              <div className="border-b border-[#E3F1E6] pb-4 flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-xl text-[#1F2E24] flex items-center gap-2">
                    <UserCheck className="w-5 h-5 text-[#2E7D32]" />
                    Administradores del sistema
                  </h3>
                  <p className="text-xs text-[#4A5A4E] mt-0.5">
                    Cuentas con usuario y contraseña sincronizadas en la base de datos global
                  </p>
                </div>
                <span className="text-xs font-bold bg-emerald-100 text-[#174D32] px-2.5 py-1 rounded-full">
                  {administradores.length} activo(s)
                </span>
              </div>

              <div className="divide-y divide-[#E3F1E6]">
                {administradores.map((admin) => (
                  <div key={admin.id} className="py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-emerald-100 text-[#174D32] flex items-center justify-center font-bold text-sm shrink-0">
                        {admin.usuario.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#1F2E24] truncate">{admin.usuario}</p>
                        <p className="text-[11px] text-[#4A5A4E] truncate">
                          {admin.esPrincipal ? 'Administrador Principal' : `Agregado por ${admin.addedBy || 'admin'}`} &bull; Acceso total global
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {admin.esPrincipal ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-[#174D32] text-[11px] font-bold border border-emerald-200">
                          Principal
                        </span>
                      ) : (
                        <button
                          onClick={() => handleDeleteAdmin(admin)}
                          className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors cursor-pointer border border-rose-200"
                          title="Eliminar administrador"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Crear nuevo administrador + Cambiar contraseña */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white rounded-3xl p-6 sm:p-7 border border-[#C5DDCB] shadow-md space-y-5">
                <div className="border-b border-[#E3F1E6] pb-4">
                  <h3 className="font-display font-bold text-xl text-[#1F2E24] flex items-center gap-2">
                    <UserPlus className="w-5 h-5 text-[#2E7D32]" />
                    Crear Nuevo Administrador
                  </h3>
                  <p className="text-xs text-[#4A5A4E] mt-0.5">
                    Asigna un usuario y contraseña para ingresar desde cualquier dispositivo
                  </p>
                </div>

                {adminStatus && (
                  <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                    adminStatus.success
                      ? 'bg-emerald-100 text-emerald-950 border border-emerald-300'
                      : 'bg-rose-100 text-rose-950 border border-rose-300'
                  }`}>
                    {adminStatus.success ? <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />}
                    <p>{adminStatus.message}</p>
                  </div>
                )}

                <form onSubmit={(e) => { void handleCreateAdmin(e); }} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1.5">
                      Usuario
                    </label>
                    <input
                      type="text"
                      value={newAdminUsuario}
                      onChange={(e) => setNewAdminUsuario(e.target.value)}
                      placeholder="Ej. coordinador1"
                      required
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-4 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1.5">
                      Contraseña (mín. 4 caracteres)
                    </label>
                    <input
                      type="password"
                      value={newAdminPassword}
                      onChange={(e) => setNewAdminPassword(e.target.value)}
                      placeholder="••••"
                      required
                      minLength={4}
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-4 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1.5">
                      Confirmar contraseña
                    </label>
                    <input
                      type="password"
                      value={newAdminConfirmPassword}
                      onChange={(e) => setNewAdminConfirmPassword(e.target.value)}
                      placeholder="••••"
                      required
                      minLength={4}
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-4 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isCreatingAdmin}
                    className="w-full py-3 rounded-full bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-bold text-xs shadow-md transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isCreatingAdmin ? 'Creando usuario...' : 'Agregar Administrador'}
                  </button>
                </form>
              </div>

              <div className="bg-white rounded-3xl p-6 sm:p-7 border border-[#C5DDCB] shadow-md space-y-4">
                <div className="border-b border-[#E3F1E6] pb-3">
                  <h3 className="font-display font-bold text-lg text-[#1F2E24]">
                    Cambiar mi contraseña
                  </h3>
                  <p className="text-xs text-[#4A5A4E] mt-0.5">
                    Actualiza la clave de tu usuario actual ({sqliteService.getCurrentAdminUsername()})
                  </p>
                </div>

                {passwordStatus && (
                  <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                    passwordStatus.success
                      ? 'bg-emerald-100 text-emerald-950 border border-emerald-300'
                      : 'bg-rose-100 text-rose-950 border border-rose-300'
                  }`}>
                    {passwordStatus.success ? <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />}
                    <p>{passwordStatus.message}</p>
                  </div>
                )}

                <form onSubmit={(e) => { void handleChangePassword(e); }} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                      Contraseña actual
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-4 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                      Nueva contraseña
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={4}
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-4 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                      Confirmar nueva contraseña
                    </label>
                    <input
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      required
                      minLength={4}
                      className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-4 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isUpdatingPassword}
                    className="w-full py-2.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-[#174D32] border border-[#C5DDCB] font-bold text-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isUpdatingPassword ? 'Actualizando...' : 'Actualizar contraseña'}
                  </button>
                </form>
              </div>
            </div>

          </div>
        )}

        {/* TAB 3: BACKEND & SCRIPTS PYTHON */}
        {activeTab === 'python' && (
          <div className="space-y-6">
            
            {/* Header Card */}
            <div className="p-6 rounded-3xl bg-gradient-to-r from-[#174D32] to-[#0A2618] text-white border border-[#C5DDCB]/30 shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🐍</span>
                  <h3 className="font-display font-bold text-xl text-white">Módulos y Backend en Python</h3>
                  <span className="bg-[#CFEF9D] text-[#174D32] text-xs font-black px-2.5 py-0.5 rounded-full uppercase">
                    100% Nativo
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-emerald-100/80 mt-1 max-w-2xl leading-relaxed">
                  El proyecto cuenta con un ecosistema completo en Python para terminal, servidor web sin librerías externas, 
                  algoritmos de clasificación según Resolución 2184, suite de pruebas y scripts de exportación.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="./ecoguia_database.sql"
                  download="ecoguia_database.sql"
                  className="bg-white/10 hover:bg-white/20 text-[#CFEF9D] font-bold text-xs px-3.5 py-2 rounded-xl border border-white/20 transition-all flex items-center gap-1.5 shadow-sm"
                  title="Descargar volcado SQL completo con datos"
                >
                  <Database className="w-3.5 h-3.5" /> Dump SQL
                </a>
                <a
                  href="./ecoguia_schema.sql"
                  download="ecoguia_schema.sql"
                  className="bg-white/10 hover:bg-white/20 text-white font-bold text-xs px-3 py-2 rounded-xl border border-white/20 transition-all flex items-center gap-1.5 shadow-sm"
                  title="Descargar esquema DDL de tablas"
                >
                  <FileCode className="w-3.5 h-3.5" /> Esquema DDL
                </a>
                <a
                  href="./reporte_ambiental.html"
                  target="_blank"
                  rel="noreferrer"
                  className="bg-[#CFEF9D] hover:bg-emerald-300 text-[#174D32] font-bold text-xs px-3.5 py-2 rounded-xl transition-all flex items-center gap-1.5 shadow-sm"
                >
                  📄 Reporte HTML
                </a>
              </div>
            </div>

            {/* Módulos Python */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-[#C5DDCB] shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-xs text-[#174D32] bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                    server.py
                  </span>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                </div>
                <h4 className="font-bold text-sm text-[#1F2E24]">Servidor HTTP / REST</h4>
                <p className="text-xs text-[#4A5A4E] leading-relaxed">
                  Servidor HTTP nativo con rutas <code className="bg-emerald-50 text-emerald-900 px-1 py-0.5 rounded">/api/sugerencias</code> y <code className="bg-emerald-50 text-emerald-900 px-1 py-0.5 rounded">/api/clasificar</code>. No requiere pip.
                </p>
                <div className="bg-slate-900 text-emerald-400 font-mono text-[11px] p-2 rounded-lg mt-2">
                  $ python3 server.py
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-[#C5DDCB] shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-xs text-teal-800 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-200">
                    ecoguia_cli.py
                  </span>
                  <span className="text-xs font-bold text-teal-700">Terminal CLI</span>
                </div>
                <h4 className="font-bold text-sm text-[#1F2E24]">Consola Interactiva</h4>
                <p className="text-xs text-[#4A5A4E] leading-relaxed">
                  Herramienta interactiva con menús para terminal que permite clasificar residuos, listar sugerencias y calcular huella ecológica.
                </p>
                <div className="bg-slate-900 text-teal-400 font-mono text-[11px] p-2 rounded-lg mt-2">
                  $ python3 ecoguia_cli.py --menu
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-[#C5DDCB] shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-xs text-sky-800 bg-sky-50 px-2.5 py-1 rounded-lg border border-sky-200">
                    tests/test_basic.py
                  </span>
                  <span className="text-xs font-bold text-emerald-700">9 Pruebas OK</span>
                </div>
                <h4 className="font-bold text-sm text-[#1F2E24]">Suite de Pruebas</h4>
                <p className="text-xs text-[#4A5A4E] leading-relaxed">
                  Pruebas automatizadas con <code className="bg-sky-50 text-sky-900 px-1 py-0.5 rounded">unittest</code> que verifican clasificación léxica, SQLite y cálculos de impacto ambiental.
                </p>
                <div className="bg-slate-900 text-sky-400 font-mono text-[11px] p-2 rounded-lg mt-2">
                  $ python3 -m unittest discover tests
                </div>
              </div>
            </div>

            {/* Pipeline & Utilidades */}
            <div className="bg-white p-6 rounded-3xl border border-[#C5DDCB] shadow-sm space-y-4">
              <h4 className="font-display font-bold text-base text-[#1F2E24]">
                🛠️ Pipeline de Automatización y Reportes en Python
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#4A5A4E]">
                <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-100 space-y-2">
                  <p className="font-bold text-sm text-[#174D32]">🚀 build_pages.py</p>
                  <p className="leading-relaxed">
                    Script integral de compilación que ejecuta las pruebas unitarias, valida la integridad de la base SQLite, 
                    exporta respaldos SQL y JSON (<code className="bg-white px-1 py-0.5 rounded">dist/api_sugerencias.json</code>), y genera los artefactos para GitHub Pages.
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-teal-50/50 border border-teal-100 space-y-2">
                  <p className="font-bold text-sm text-teal-900">📊 report_generator.py</p>
                  <p className="leading-relaxed">
                    Módulo de analítica en Python que procesa las métricas de reciclaje en origen y genera informes en Markdown (<code className="bg-white px-1 py-0.5 rounded">instance/reporte_ambiental.md</code>) e informe web HTML.
                  </p>
                </div>
              </div>
            </div>

          </div>
        )}

      </div>

      {/* MODAL 1: VISUALIZAR SUGERENCIA */}
      {viewingSugerencia && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setViewingSugerencia(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-[#C5DDCB] relative animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setViewingSugerencia(null)}
              className="absolute top-5 right-5 p-2 rounded-full bg-emerald-50 hover:bg-emerald-100 text-[#174D32] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-[#2E7D32] flex items-center justify-center font-display font-bold text-sm px-2" title={viewingSugerencia.id}>
                #{formatShortId(viewingSugerencia.id)}
              </div>
              <div>
                <h3 className="font-display font-bold text-xl text-[#1F2E24]">
                  Detalles de la Sugerencia
                </h3>
                <span className="text-xs font-semibold text-[#2E7D32]">
                  Recibida en el buzón ciudadano
                </span>
              </div>
            </div>

            <div className="space-y-4 text-xs sm:text-sm max-h-[65vh] overflow-y-auto pr-1">
              <div className="bg-[#F4FBF5] p-3.5 rounded-2xl border border-[#C5DDCB]">
                <p className="text-[11px] font-bold text-[#4A5A4E] uppercase">Remitente</p>
                <p className="font-bold text-[#1F2E24] text-base mt-0.5 break-words [overflow-wrap:anywhere]">
                  {viewingSugerencia.nombre && viewingSugerencia.nombre.trim()
                    ? viewingSugerencia.nombre
                    : <span className="text-slate-400 italic font-normal text-sm">Vacío</span>}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#F4FBF5] p-3.5 rounded-2xl border border-[#C5DDCB] flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#2E7D32] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-[#4A5A4E] uppercase">Correo Electrónico</p>
                    {viewingSugerencia.correo && viewingSugerencia.correo.trim() ? (
                      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(viewingSugerencia.correo.trim()) ? (
                        <a href={`mailto:${viewingSugerencia.correo.trim()}`} className="font-bold text-[#1F2E24] hover:underline break-words [overflow-wrap:anywhere] block">
                          {viewingSugerencia.correo}
                        </a>
                      ) : (
                        <p className="font-bold text-[#1F2E24] break-words [overflow-wrap:anywhere]">{viewingSugerencia.correo}</p>
                      )
                    ) : (
                      <span className="text-slate-400 italic">Vacío</span>
                    )}
                  </div>
                </div>

                <div className="bg-[#F4FBF5] p-3.5 rounded-2xl border border-[#C5DDCB] flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#2E7D32] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-[#4A5A4E] uppercase">Teléfono</p>
                    {viewingSugerencia.telefono && viewingSugerencia.telefono.trim() ? (
                      <p className="font-mono font-bold text-[#1F2E24] break-words [overflow-wrap:anywhere]">
                        {viewingSugerencia.telefono}
                      </p>
                    ) : (
                      <span className="text-slate-400 italic">No registrado</span>
                    )}
                  </div>
                </div>

                <div className="bg-[#F4FBF5] p-3.5 rounded-2xl border border-[#C5DDCB] flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#2E7D32] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-[#4A5A4E] uppercase">Profesión</p>
                    {viewingSugerencia.profesion && viewingSugerencia.profesion.trim() ? (
                      <p className="font-bold text-[#1F2E24] break-words [overflow-wrap:anywhere]">{viewingSugerencia.profesion}</p>
                    ) : (
                      <span className="text-slate-400 italic">No registrado</span>
                    )}
                  </div>
                </div>

                <div className="bg-[#F4FBF5] p-3.5 rounded-2xl border border-[#C5DDCB] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#2E7D32] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-[#4A5A4E] uppercase">Fecha de Envío</p>
                    <p className="font-mono text-[#1F2E24]">{viewingSugerencia.fecha || '—'}</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#C5DDCB]">
                <p className="text-[11px] font-bold text-[#4A5A4E] uppercase mb-1.5">Mensaje / Propuesta</p>
                <p className="text-[#1F2E24] whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed text-sm">
                  {viewingSugerencia.mensaje && viewingSugerencia.mensaje.trim()
                    ? viewingSugerencia.mensaje
                    : <span className="text-slate-400 italic">Vacío</span>}
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                onClick={() => {
                  const s = viewingSugerencia;
                  setViewingSugerencia(null);
                  handleStartEdit(s);
                }}
                className="px-4 py-2 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs transition-colors cursor-pointer"
              >
                Editar mensaje
              </button>
              <button
                onClick={() => setViewingSugerencia(null)}
                className="px-5 py-2 rounded-full bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-bold text-xs transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: EDITAR SUGERENCIA */}
      {editingSugerencia && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setEditingSugerencia(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-[#C5DDCB] relative animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setEditingSugerencia(null)}
              className="absolute top-5 right-5 p-2 rounded-full bg-emerald-50 hover:bg-emerald-100 text-[#174D32] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-display font-bold text-xl">
                <Edit3 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display font-bold text-xl text-[#1F2E24]">
                  Editar Sugerencia #{formatShortId(editingSugerencia.id)}
                </h3>
                <span className="text-xs font-semibold text-[#4A5A4E]">
                  Modifica cualquier campo libremente; autoguardado activo
                </span>
              </div>
            </div>

            {editError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold">
                {editError}
              </div>
            )}

            <form onSubmit={(e) => { void handleSaveEdit(e); }} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    value={editNombre}
                    onChange={(e) => setEditNombre(e.target.value)}
                    className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-3.5 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="text"
                    value={editCorreo}
                    onChange={(e) => setEditCorreo(e.target.value)}
                    className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-3.5 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                    Teléfono
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      aria-label="Indicativo del país"
                      value={editPaisCodigo}
                      onChange={(e) => setEditPaisCodigo(e.target.value)}
                      className="w-24 shrink-0 bg-[#F4FBF5] text-[#1F2E24] text-xs font-bold rounded-xl px-2 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50] cursor-pointer"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code || 'none'} value={c.code}>
                          {c.flag} {c.code ? `${c.code} (${c.country})` : c.country}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={editTelefonoLocal}
                      onChange={(e) => setEditTelefonoLocal(e.target.value)}
                      placeholder="300 412 8890 o texto libre"
                      className="w-full min-w-0 bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-3 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                    Profesión
                  </label>
                  <input
                    type="text"
                    value={editProfesion}
                    onChange={(e) => setEditProfesion(e.target.value)}
                    placeholder="Ej. Ingeniera Ambiental"
                    className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl px-3.5 py-2.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1F2E24] uppercase tracking-wider mb-1">
                  Mensaje o propuesta
                </label>
                <textarea
                  rows={4}
                  value={editMensaje}
                  onChange={(e) => setEditMensaje(e.target.value)}
                  className="w-full bg-[#F4FBF5] text-[#1F2E24] text-xs rounded-xl p-3.5 border border-[#C5DDCB] focus:outline-none focus:ring-2 focus:ring-[#4CAF50] resize-y"
                />
              </div>

              <div className="flex items-center justify-between gap-2.5 pt-2">
                <span className="text-[11px] font-semibold text-[#4A5A4E]">
                  {saveState.status === 'saving'
                    ? 'Guardando...'
                    : saveState.status === 'saved'
                    ? '✓ Guardado automáticamente'
                    : 'Autoguardado activo (650 ms)'}
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingSugerencia(null)}
                    className="px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-[#1F2E24] text-xs font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full bg-[#2E7D32] hover:bg-[#1B5E20] text-white text-xs font-bold shadow-md cursor-pointer"
                  >
                    Guardar Cambios
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: CONFIRMAR ELIMINACIÓN DE SUGERENCIA (SEGURO PARA IFRAMES) */}
      {deletingSugerencia && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setDeletingSugerencia(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-rose-200 relative animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setDeletingSugerencia(null)}
              className="absolute top-5 right-5 p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
              title="Cerrar ventana"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3.5 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display font-bold text-lg sm:text-xl text-[#1F2E24]">
                  ¿Eliminar sugerencia?
                </h3>
                <span className="text-xs text-rose-700 font-semibold">
                  Acción permanente e irreversible en la nube
                </span>
              </div>
            </div>

            <p className="text-sm text-[#4A5A4E] mb-4 leading-relaxed">
              ¿Estás seguro de que deseas eliminar permanentemente el registro de{' '}
              <strong className="text-[#1F2E24] font-bold">"{deletingSugerencia.nombre || 'Vacío'}"</strong> (ID #{formatShortId(deletingSugerencia.id)})?
            </p>

            <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-3.5 mb-5 text-xs text-rose-950 space-y-1">
              <p className="font-mono text-[11px] text-rose-800 font-semibold break-words [overflow-wrap:anywhere]">
                {deletingSugerencia.correo || 'Sin correo'} &bull; {deletingSugerencia.fecha}
              </p>
              <p className="italic text-[#1F2E24] line-clamp-3 break-words [overflow-wrap:anywhere]">
                "{deletingSugerencia.mensaje || 'Vacío'}"
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingSugerencia(null)}
                className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[#1F2E24] text-xs font-bold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  void confirmDeleteSugerencia();
                }}
                className="px-5 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold transition-all shadow-md hover:shadow-lg flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Sí, eliminar registro</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: CONFIRMAR ELIMINACIÓN DE ADMINISTRADOR */}
      {deletingAdmin && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => { setDeletingAdmin(null); setAdminDeleteError(null); }}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-rose-200 relative animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => { setDeletingAdmin(null); setAdminDeleteError(null); }}
              className="absolute top-5 right-5 p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
              title="Cerrar ventana"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3.5 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display font-bold text-lg sm:text-xl text-[#1F2E24]">
                  ¿Retirar acceso a administrador?
                </h3>
                <span className="text-xs text-rose-700 font-semibold">
                  Se revocará su acceso global en la nube
                </span>
              </div>
            </div>

            {adminDeleteError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs font-bold">
                {adminDeleteError}
              </div>
            )}

            <p className="text-sm text-[#4A5A4E] mb-5 leading-relaxed">
              ¿Confirmas que deseas retirar el acceso al administrador{' '}
              <strong className="text-[#1F2E24] font-bold">'{deletingAdmin.usuario}'</strong>?
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => { setDeletingAdmin(null); setAdminDeleteError(null); }}
                className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[#1F2E24] text-xs font-bold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  void confirmDeleteAdmin();
                }}
                className="px-5 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold transition-all shadow-md hover:shadow-lg flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Sí, revocar acceso</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
