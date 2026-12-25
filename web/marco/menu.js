// O menu do app, só como dado. Dele saem o menu do PC, a tela Más do celular e as telas que a busca de cima encontra.
import { esAdmin, estado, mueve } from '../base/estado.js';
import { t } from '../base/idioma.js';

/** [endereço, seção (também é o ícone), nome, explicação, tecla]. Vazio = esta pessoa não pode. */
export const grupos = () => [
  { nombre: '', enlaces: [['', 'inicio', t('Inicio'), t('Lo que hay que hacer hoy')]] },
  { nombre: t('Operación'), enlaces: mueve() ? [
    ['entrada', 'entrada', t('Entrada'), t('Lo que llega'), 'F2'],
    ['salida', 'salida', t('Salida'), t('Ventas, consumo y merma'), 'F4'],
    estado.bodegas.length > 1 && ['traslado', 'traslado', t('Traslado'), t('De una bodega a otra'), 'F6'],
    ['conteo', 'conteo', t('Contar'), t('Comparar el stock con lo que hay'), 'F8']] : [] },
  { nombre: t('Consulta'), enlaces: [
    ['productos', 'productos', t('Productos'), t('Stock, precio y ubicación')],
    mueve() && ['documentos', 'documentos', t('Documentos'), t('Lo que entró, salió y se ajustó')],
    ['informes', 'informes', t('Informes'), t('Ventas, stock y compras, para ver o llevar a Excel')]] },
  { nombre: t('Administración'), enlaces: [
    mueve() && ['mas/contactos', 'contactos', t('Proveedores y clientes'), t('A quién le compras y a quién le vendes')],
    ...(esAdmin() ? [
      ['mas/importar', 'importar', t('Importar'), t('Productos, contactos, compras o ventas, desde Excel')],
      ['mas/integraciones', 'integrar', t('Integraciones'), t('Conectar otro sistema, Excel o Google Sheets')],
      ['mas/bodegas', 'bodegas', t('Bodegas'), t('Los lugares donde guardas productos')],
      ['mas/usuarios', 'usuarios', t('Usuarios'), t('Quién entra y qué puede hacer')],
      ['mas/empresa', 'empresa', t('Empresa y opciones'), t('Datos, pedidos, vencimientos, ajustes y bloqueo')]] : [])] },
].map((g) => ({ ...g, enlaces: g.enlaces.filter(Boolean) })).filter((g) => g.enlaces.length);
