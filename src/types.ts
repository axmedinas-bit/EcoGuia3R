export interface Sugerencia {
  id: string;
  nombre: string;
  correo: string;
  telefono: string;
  profesion: string;
  mensaje: string;
  fecha: string;
  createdAtMs?: number;
}

export interface Administrador {
  id: string;
  usuario: string;
  email: string;
  addedBy?: string;
  esPrincipal?: boolean;
}

export interface ResiduoItem {
  nombre: string;
  emoji: string;
  tipo: 'verde' | 'blanco' | 'negro';
  categoria: string;
  explicacion: string;
}

export interface ContenedorInfo {
  id: 'verde' | 'blanco' | 'negro';
  nombre: string;
  color: string;
  colorClase: string;
  subtitulo: string;
  descripcion: string;
  ejemplos: string[];
  icono: string;
}
