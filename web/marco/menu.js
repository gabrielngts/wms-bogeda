// O menu do app, só como dado. Dele saem o menu do PC, a tela Más do celular e as telas que a busca de cima encontra.
import { esAdmin, estado, mueve } from '../base/estado.js';

/** [endereço, seção (também é o ícone), nome, explicação, tecla]. Vazio = esta pessoa não pode. */
export const grupos = () => [
  { nombre: '', enlaces: [['', 'inicio', 'Inicio', 'Lo que hay que hacer hoy']] },
  { nombre: 'Operación', enlaces: mueve() ? [
    ['entrada', 'entrada', 'Entrada', 'Lo que llega', 'F2'],
    ['salida', 'salida', 'Salida', 'Ventas, consumo y merma', 'F4'],
    estado.bodegas.length > 1 && ['traslado', 'traslado', 'Traslado', 'De una bodega a otra', 'F6'],
    ['conteo', 'conteo', 'Contar', 'Comparar el stock con lo que hay', 'F8']] : [] },
  { nombre: 'Consulta', enlaces: [
    ['productos', 'productos', 'Productos', 'Stock, precio y ubicación'],
    mueve() && ['documentos', 'documentos', 'Documentos', 'Lo que entró, salió y se ajustó']] },
  { nombre: 'Administración', enlaces: [
    mueve() && ['mas/contactos', 'contactos', 'Proveedores y clientes', 'A quién le compras y a quién le vendes'],
    ...(esAdmin() ? [
      ['mas/importar', 'importar', 'Importar', 'Productos con su stock, o las ventas del día'],
      ['mas/bodegas', 'bodegas', 'Bodegas', 'Los lugares donde guardas productos'],
      ['mas/usuarios', 'usuarios', 'Usuarios', 'Quién entra y qué puede hacer'],
      ['mas/empresa', 'empresa', 'Empresa y opciones', 'Datos, pedidos, vencimientos, ajustes y bloqueo']] : [])] },
].map((g) => ({ ...g, enlaces: g.enlaces.filter(Boolean) })).filter((g) => g.enlaces.length);
