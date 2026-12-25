// Quem está usando, em que empresa e em que bodega.
import { t } from './idioma.js';
export const estado = { usuario: null, empresa: null, bodegas: [], bodega: null, conteos: [], sistema: null };
export const esAdmin = () => estado.usuario?.rol === 'ADMIN';
export const mueve = () => estado.usuario?.rol !== 'CONSULTA';
export const nombreDanados = () => estado.danados?.nombre || t('Dañados');
export const todasLasBodegas = () => [...estado.bodegas, ...(estado.danados ? [estado.danados] : [])];
