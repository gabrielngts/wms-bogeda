# Regras de negócio

Estas regras não podem quebrar. Cada uma diz o que é, onde está e qual teste a protege.
Os testes estão em `servidor/pruebas/`. Os rótulos `T30`, `R28` e parecidos, em nomes e comentários, vêm de um plano que não está no repositório.

## 1. O saldo só muda em `libro.py`

- Só a classe `Libro` (`stock/libro.py`) escreve em `saldo` e `movimiento`.
- O saldo muda quando um documento fecha. Um documento pendente só reserva ou anuncia.
- Fechar é tudo ou nada: uma linha com erro desfaz o documento inteiro.
- Um movimento não se edita. Um erro se corrige com outro documento.
- O saldo é sempre a soma dos movimentos. `manage.py auditoria` confere isso, e `Base.tearDown` roda a mesma conta no fim de cada teste com banco.

Testes: `test_solo_el_libro_escribe_saldo_y_movimiento`, `test_t26_el_banco_protege_el_movimiento`, `test_t03_todo_o_nada`, `test_t30_auditoria_detecta_un_error`.

## 2. Uma operação por vez em cada empresa

`turno` (`nucleo/base.py`) trava a linha da empresa até o fim da transação. Por isso não há disputa de saldo, de custo nem de número de documento.
Toda função que escreve abre `transaction.atomic()` e chama `turno` antes de ler o que vai mudar.

Testes: `test_t06_dos_ventas_a_la_vez`, `test_veinte_a_la_vez`, `test_dos_entregan_el_mismo_pedido`, `test_entregar_y_anular_a_la_vez`.

## 3. Custo médio

- Cada entrada refaz o custo: `(total × custo + entra × custo novo) / (total + entra)`, com 4 casas. Está em `_promedio`.
- O total soma todas as bodegas, inclusive a de danificados.
- Custo zero significa «ninguém informou», não «grátis». Com custo zero ou sem estoque, vale o custo novo.
- Saída, traslado e ajuste não mudam o custo médio.
- Uma entrada sem custo usa o custo atual do produto.
- Uma anulação refaz o custo com a história inteira do produto, sem o documento anulado (`costos_desde_cero`). O ponto de partida é o custo que veio na planilha.

Testes: `test_t01_t02_costo_promedio`, `test_costo_desconocido_no_es_cero`, `test_anular_compra_rehace_el_costo`, `test_anular_la_unica_compra_vuelve_al_costo_del_excel`, `test_t14_traslado`.

## 4. Lote e vencimento

- Só um produto com `controla_lote` usa lote.
- Sai primeiro o que vence primeiro. O lote sem vencimento sai por último (`Libro.lotes`).
- Quem pediu um lote tira antes de quem aceita qualquer um (`salida`).
- O vencido não sai. Exceções: merma, devolução ao fornecedor e traslado para a bodega de danificados (`_todo_sale`).
- «Vencido» se mede no dia em que a mercadoria saiu, não no dia em que o pedido chegou ao servidor.
- Só a data basta: o lote recebe o nome `V` mais a data. Só o número basta quando o lote já existe (`leer_lote`).
- O mesmo lote não pode ter dois vencimentos.

Testes: `test_t07_sale_primero_lo_que_vence_primero`, `test_t29_lote_vencido_no_se_vende`, `test_la_linea_sin_lote_no_gasta_el_que_otra_pidio`, `test_vencido_solo_va_a_danados`, `test_lote_que_vencio_despues_de_venderse_sin_senal`, `test_lote_conocido_no_pide_la_fecha`, `test_lote_con_otro_vencimiento`, `test_r26_el_lote_viaja`.

## 5. Saldo negativo

Uma saída maior que o disponível responde 409 `sin_stock` e diz em que outra bodega há. Há duas exceções:

| Caso | O que acontece |
|---|---|
| A empresa ligou `vende_sin_stock` | A saída passa. O traslado não |
| O documento traz `sin_senal` | Passa, porque a mercadoria já saiu. Fica marcado com `revisar` |

Testes: `test_t03_no_alcanza`, `test_t03_dice_donde_hay`, `test_t04_sin_senal_entra_y_se_revisa`, `test_vender_sin_stock_es_una_opcion`, `test_r25_traslado_solo_lo_disponible`.

## 6. Reserva

Um pedido pendente prende o que pediu. As outras saídas só contam com o que sobra (`reservas`). Entregar um pedido não conta as reservas dos outros.

Testes: `test_t08_el_pedido_reserva`, `test_r23_anular_suelta_la_reserva`, `test_dos_pedidos_por_lo_mismo_no_se_bloquean`, `test_no_se_desactiva_lo_que_esta_pedido`.

## 7. Anulação

- `anular` (`stock/motor.py`) cria um `AJUSTE` com motivo `ANULACION`, com os movimentos ao contrário. O original continua visível, como `ANULADO`.
- Um pendente só solta a reserva. Não gera outro documento.
- Não se anula: uma contagem, uma anulação, uma venda com devolução, uma compra que já saiu (salvo com `vende_sin_stock`), nem algo de produto ou bodega desativados.
- O papel `BODEGA` só anula o que fechou hoje ou o pendente que criou (`se_anula`).
- Se o produto foi contado depois, responde 409 `contado`. A pessoa decide e reenvia com `confirmar`.

Testes: `test_t16_anular_venta`, `test_t17_anular_compra_ya_vendida`, `test_no_se_anula_una_anulacion`, `test_venta_con_devolucion_no_se_anula`, `test_bodega_solo_anula_lo_suyo_de_hoy`, `test_quien_entrego_hoy_puede_deshacerlo`, `test_anular_algo_anterior_a_un_conteo_cerrado_pregunta`, `test_no_vuelve_stock_a_un_producto_desactivado`, `test_traslado_ya_vendido_no_se_anula`.

## 8. Devolução de cliente

Nasce da venda ou do consumo original, com o custo, o preço e o lote dele. Não passa do que saiu menos o que já voltou (`devolver`, `_lineas_devueltas`).

Testes: `test_t18_devolver`, `test_t19_devolver_de_mas`, `test_devolucion_vuelve_a_su_lote`, `test_devolver_dos_veces_el_mismo_uid`.

## 9. Pedido e compra parcial

- `entregar` fecha o pendente com o que aconteceu de verdade.
- Se falta algo, o pedido precisa de `resto`: `pendiente` cria outro documento com o que falta, `no` o esquece. Sem isso responde 409 `faltan`.
- Uma entrega não passa do pedido. Uma compra aceita mais do que se pediu e também produtos que ninguém pediu.
- A data do documento é a da entrega, não a do pedido.

Testes: `test_t09_entrega_incompleta`, `test_no_se_entregara_lo_que_falta`, `test_entregar_dos_veces_no_duplica`, `test_r14_llega_de_mas_o_algo_no_pedido`, `test_lo_que_no_es_del_pedido`, `test_la_fecha_es_la_de_la_entrega`, `test_un_producto_en_dos_lotes`.

## 10. Danificados

- `linea.danada` é a parte de `hecha` que chegou quebrada. Vai para a bodega `DANADOS`, com o custo da compra.
- O que chega vencido pede `vencido: true` e vai inteiro para lá.
- Nessa bodega não se vende, não se consome e não se compra. Dela se sai por merma, devolução ao fornecedor ou traslado.
- O que está ali não conta em `v_stock`.

Testes: `test_t10_recibir_con_danadas`, `test_r12_llega_vencido`, `test_no_se_vende_desde_danados`, `test_sync_lleva_lo_danado`.

## 11. Contagem com movimento no meio

- Dá para vender durante a contagem. A diferença se mede na hora em que cada produto foi contado: saldo de agora menos o que se moveu depois (`sistema_en_conteo`).
- Um ajuste ou a anulação de algo anterior muda o passado. O produto precisa ser contado de novo (`cambio`).
- Uma diferença maior que `tolerancia_conteo` pede uma segunda contagem (`tolerancia`).
- Fecha só com os números que a pessoa viu. Se mudaram, responde 409 `cambio`.
- O que ninguém contou não é zero. A pessoa escolhe `dejar` ou `cero`.
- O que falta sai do lote que vence primeiro. O que sobra cobre os negativos e entra no último lote com data (`_por_lote`).
- Quem conta não vê o saldo do sistema. Na revisão, só o vê quem pode ajustar.
- Há uma contagem aberta por bodega.

Testes: `test_t11_venta_durante_el_conteo`, `test_t12_pasa_la_tolerancia`, `test_t13_un_conteo_por_bodega`, `test_venta_sin_senal_que_llega_antes_de_cerrar`, `test_venta_sin_senal_que_llega_tarde_se_revisa`, `test_no_contado_no_es_cero`, `test_no_contado_en_cero`, `test_cambia_mientras_se_revisa`, `test_dos_personas_el_mismo_producto`, `test_ajuste_en_medio_del_conteo`, `test_contar_un_producto_con_lotes`, `test_es_ciego`.

## 12. Ajuste à mão

Pede motivo. O pedido leva em `sistema` o saldo que a pessoa viu. Se o saldo mudou, responde 409 `cambio`. Só o `ADMIN` ajusta, salvo com a opção `bodega_ajusta`.

Testes: `test_t22_ajuste_sin_motivo`, `test_t23_bodega_no_ajusta_sin_permiso`, `test_ajuste_si_el_stock_cambio`, `test_ajustar_un_lote`.

## 13. Idempotência por uid

| Envio | Resposta |
|---|---|
| uid novo | Grava, 201 |
| Mesmo uid, mesmo conteúdo | Devolve o que já gravou, 200 |
| Mesmo uid, conteúdo diferente | 409 `ya_guardado` (na API externa, `uid`) |

- O aparelho cria o uid com o rascunho, antes do primeiro envio (`web/local/borrador.js`).
- A planilha não traz uid. `semilla_de` (`importar/comun.py`) o calcula pelo conteúdo, pela bodega e pelo dia. O que se anulou pode entrar de novo.
- Uma compra repetida também se reconhece por fornecedor e número de fatura: 409 `repetida`, salvo com `confirmar`. A fatura importada sem fornecedor se compara com as que também não o têm.
- Uma fatura importada entra inteira ou não entra. Pela metade ela já contaria como registrada, e a linha corrigida nunca mais entraria. Sem número de fatura, cada linha vai por sua conta.
- Na API externa, uma fatura repetida recusa o envio inteiro. Calada, o outro sistema acharia que gravou.
- Em vendas não há número de fatura. Um arquivo corrigido é outro conteúdo e venderia tudo de novo, então a tela avisa se já se importaram vendas desse dia e manda importar só as linhas que faltaram.

Testes: `test_t05_mismo_uid`, `test_mismo_uid_con_dos_lotes_de_distinto_costo`, `test_la_factura_entra_entera_o_no_entra`, `test_mismo_uid_con_otra_lista_avisa`, `test_mismo_uid_a_la_vez`, `test_pedido_repetido_por_corte`, `test_t28_mismas_ventas_dos_veces`, `test_avisa_si_ya_se_importaron_ventas_ese_dia`, `test_ventas_anuladas_se_pueden_volver_a_importar`, `test_factura_repetida`, `test_el_mismo_uid_graba_una_vez`, `test_factura_repetida_avisa`, `test_el_mismo_uid_a_la_vez`, `test_la_misma_factura_a_la_vez`.

## 14. Dia passado

- Um pedido normal usa a hora do servidor. `fecha` só vale junto com `sin_senal` (`cuando` em `stock/lectura.py`).
- Uma data futura, ilegível ou de mais de 30 dias vira a de agora (`hora_del_aparato`).
- Uma venda ou compra importada pode ser de até 29 dias atrás. Ela entra às 23:59 desse dia (`cuando` em `importar/comun.py`).
- «Hoje» é o dia de Santiago, no Django e no banco.

Testes: `test_fecha_solo_sin_senal`, `test_ventas_de_otro_dia`, `test_lote_y_fecha`, `test_dia_de_santiago_en_el_banco`.

## 15. Arredondamento e moeda

- A moeda é o peso chileno, sem centavos. O meio peso sobe (`redondear` em `nucleo/validar.py`).
- O preço leva IVA. O custo não leva. O neto é o total dividido por `1 + iva / 100`.
- Cada documento guarda o IVA do momento em que fechou (`documento.iva`). Mudar o da empresa não toca no que já fechou. Uma devolução leva o IVA da venda.
- O total de cada linha se arredonda, e depois se soma.
- A quantidade tem 3 casas. Um produto em `UN` só aceita inteiros (`enteras`).
- O preço de uma venda é o do produto. Só o `ADMIN` pode mandar outro. Numa venda importada é a média das linhas, com 4 casas.
- A tela faz a mesma conta em `web/pantallas/stock/movimiento.js`. Mude os dois lados juntos.

Testes: `test_medio_peso_sube`, `test_documento_totales`, `test_kilos_con_decimales`, `test_precio_lo_cambia_solo_el_admin`, `test_bonito`, `test_el_total_es_el_de_la_caja`.

## 16. Quem vê e quem mexe

| Regra | Teste |
|---|---|
| O que é de outra empresa responde 404 | `test_t24_otra_empresa_no_existe`, `test_dos_empresas_no_se_ven` |
| Só o `ADMIN` vê custo, margem e valor | `test_t25_costo_solo_para_admin`, `test_quien_pierde_permiso_pierde_el_costo` |
| Só o suporte muda uma opção da empresa, com a chave do dia | `test_cuentas.py`, classe dos parâmetros |
| Sempre resta um administrador ativo | `test_siempre_queda_un_admin` |
| Um produto com estoque ou em pedido não se desativa | `test_no_se_desactiva_con_stock`, `test_no_se_desactiva_lo_que_esta_pedido` |
| Um pedido malformado nunca responde 500 | `test_basura_nunca_da_500` |
