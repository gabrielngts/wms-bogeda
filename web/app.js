// O app: a tela de cada endereço e quem pode abri-la. Tudo o mais está nas pastas:
//   base/       elementos, formatos, avisos e a conversa com o servidor. Não sabe de estoque.
//   local/      o que fica no aparelho para trabalhar sem sinal.
//   lector/     ler e buscar produtos.
//   marco/      o que há em volta das telas: menu, sessão, teclado.
//   pantallas/  uma pasta por seção.
// Cada pasta só usa as que estão acima dela, e uma seção não usa outra. servidor/pruebas/test_estructura.py confere.
import { esAdmin, estado, mueve } from './base/estado.js';
import { navegar } from './marco/navegacion.js';
import { arrancar } from './marco/sesion.js';
import { escucharTeclado } from './marco/teclado.js';
import { guardarApp } from './marco/version.js';
import { conteo } from './pantallas/conteo/conteo.js';
import { revisar } from './pantallas/conteo/revisar.js';
import { consultor } from './pantallas/consultor.js';
import { inicio } from './pantallas/inicio.js';
import { informe } from './pantallas/informes/informe.js';
import { informes } from './pantallas/informes/informes.js';
import { empresa } from './pantallas/mas/empresa.js';
import { etiquetas } from './pantallas/mas/etiquetas.js';
import { importar } from './pantallas/mas/importar.js';
import { integraciones } from './pantallas/mas/integraciones.js';
import { bodegas, contactos, usuarios } from './pantallas/mas/mantenedores.js';
import { mas } from './pantallas/mas/mas.js';
import { soporte } from './pantallas/mas/soporte.js';
import { ajuste } from './pantallas/productos/ajuste.js';
import { editarProducto } from './pantallas/productos/editar.js';
import { historial, producto } from './pantallas/productos/producto.js';
import { productos } from './pantallas/productos/productos.js';
import { documento } from './pantallas/stock/documento.js';
import { documentos } from './pantallas/stock/documentos.js';
import { mover } from './pantallas/stock/mover.js';
import { pendientes } from './pantallas/stock/pendientes.js';

const ajusta = () => estado.empresa.puede_ajustar;

navegar([
  [/^$/, inicio, 'inicio'],
  [/^consultor$/, consultor, 'consultor'],
  [/^productos$/, productos, 'productos'],
  [/^productos\/nuevo$/, editarProducto, 'productos', mueve],
  [/^productos\/(\d+)$/, producto, 'productos'],
  [/^productos\/(\d+)\/editar$/, editarProducto, 'productos', mueve],
  [/^productos\/(\d+)\/historial$/, historial, 'productos'],
  [/^productos\/(\d+)\/ajustar$/, ajuste, 'productos', ajusta],
  [/^(entrada)$/, mover, 'entrada', mueve],
  [/^(salida)$/, mover, 'salida', mueve],
  [/^(traslado)$/, mover, 'traslado', mueve],
  [/^conteo$/, conteo, 'conteo', mueve],
  [/^conteo\/revisar$/, revisar, 'conteo', mueve],
  [/^pendientes$/, pendientes, 'pendientes', mueve],
  [/^documentos$/, documentos, 'documentos', mueve],
  [/^documentos\/(\d+)$/, documento, 'documentos', mueve],
  [/^informes$/, informes, 'informes'],
  [/^informes\/([\w-]+)$/, informe, 'informes'],
  [/^mas$/, mas, 'mas'],
  [/^mas\/contactos$/, contactos, 'contactos', mueve],
  [/^mas\/etiquetas$/, etiquetas, 'etiquetas', mueve],
  [/^mas\/importar$/, importar, 'importar', esAdmin],
  [/^mas\/integraciones$/, integraciones, 'integrar', esAdmin],
  [/^mas\/empresa$/, empresa, 'empresa', esAdmin],
  [/^mas\/soporte$/, soporte, 'empresa', esAdmin],
  [/^mas\/bodegas$/, bodegas, 'bodegas', esAdmin],
  [/^mas\/usuarios$/, usuarios, 'usuarios', esAdmin],
]);
escucharTeclado();
guardarApp();
arrancar();
