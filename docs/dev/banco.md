# Banco de dados

PostgreSQL. As tabelas estão em `servidor/models.py`. As visões e a trava estão em `servidor/migrations/0002_vistas_y_trava.py`.
O fuso do banco é `America/Santiago`, igual ao do Django, então «hoje» é o mesmo dia nos dois.

## Tabelas

| Tabela | O que guarda | Quem escreve |
|---|---|---|
| `empresa` | Uma linha por cliente do app: opções, IVA e `version`, que sobe a cada mudança | `cuentas/sesion.py` (alta), `cuentas/api.py` (dados), `cuentas/parametros.py` (opções), `tocar` em `nucleo/base.py` (versão) |
| `usuario` | Pessoa, papel, idioma, PIN e senha em resumo. `recuerdo` (JSON) traz as preferências e o último que abriu | `cuentas/sesion.py`, `cuentas/api.py` |
| `bodega` | Lugar com estoque: `NORMAL` ou `DANADOS` | `cuentas/`, e `Libro.danados` cria a de danificados se falta |
| `contacto` | Fornecedor, cliente ou os dois | `catalogo/contactos.py`, `importar/contactos.py`, `importar/compras.py` |
| `producto` | SKU, nome, unidade, preço com IVA, custo médio sem IVA | `catalogo/productos.py`, `importar/productos.py`. O custo: só `stock/libro.py` |
| `codigo` | Código de barras e quantas unidades ele traz (`factor`) | `catalogo/productos.py`, `importar/productos.py` |
| `producto_bodega` | Localização, mínimo e máximo de um produto numa bodega | `catalogo/productos.py`, `importar/productos.py` |
| `saldo` | Quantidade atual por produto, bodega e lote | Só `stock/libro.py` |
| `documento` | Cabeçalho de toda operação: tipo, motivo, estado, número, uid | `nuevo_documento` e `cerrar_documento` em `stock/libro.py`, `stock/motor.py`, `conteo/reglas.py` |
| `linea` | Produto de um documento: pedido, feito, danificado, custo, preço, contagem | `stock/`, `conteo/reglas.py` |
| `movimiento` | Cada mudança de saldo, com custo e data. Não se edita | Só `stock/libro.py` |
| `registro` | Quem mudou o quê, com o antes e o depois | `anotar` e `cambiar` em `nucleo/base.py`, `importar/productos.py`, `importar/contactos.py`, `entrar` em `cuentas/sesion.py` (falhas) |
| `informe` | Relatórios que uma pessoa guardou | `informes/api.py` |
| `llave` | Chaves de API: resumo, permissão, validade, uso | `integrar/llaves.py` |
| `envio` | uid, resumo e resposta de cada envio da API externa, por 90 dias | `enviar` em `integrar/v1.py` |
| `intento` | Falhas de entrada, para o freio. Só resumos, sem empresa | `nucleo/freno.py` |

As tabelas de sessão e de migração são do próprio Django.

## Relações principais

```mermaid
erDiagram
  empresa ||--o{ usuario : tem
  empresa ||--o{ bodega : tem
  empresa ||--o{ producto : tem
  producto ||--o{ codigo : tem
  producto ||--o{ saldo : "por bodega e lote"
  bodega ||--o{ saldo : guarda
  documento ||--o{ linea : tem
  documento ||--o{ movimiento : gera
  documento |o--o{ documento : origen
```

- Quase toda chave estrangeira usa `PROTECT`: o que tem história não se apaga, se desativa. `linea` é exceção: vai com o seu documento.
- `documento.origen` liga um documento ao que o gerou: o resto de um pedido, a anulação, a devolução, o ajuste de uma contagem. O caminho inverso é `derivados`.
- `documento.destino` só existe num traslado.
- `documento.iva` guarda a taxa do momento em que fechou. Está vazio num pendente e numa contagem.
- `movimiento` guarda o custo do dia. O valor de uma venda antiga não muda com o custo de hoje.

## Tipos e estados de um documento

| Tipo | Uso |
|---|---|
| `ENTRADA`, `SALIDA`, `TRASLADO` | Operação normal. O `motivo` diz qual |
| `AJUSTE` | Correção à mão, diferença de contagem ou anulação |
| `CONTEO` | Contagem de uma bodega |

| Estado | Significado |
|---|---|
| `BORRADOR` | Só existe dentro da transação que cria e fecha. Ninguém o vê |
| `PENDIENTE` | Pedido ou compra por chegar, ou contagem aberta. Não mexe no saldo |
| `CERRADO` | Feito. Tem movimentos |
| `ANULADO` | Desfeito. Os movimentos ficam, e outro documento os compensa. Um pendente não tem o que compensar |

## Visões e trava (migração 0002)

| Objeto | O que faz |
|---|---|
| `v_stock` | Por produto e bodega normal: físico, reservado, por chegar, vencido e disponível |
| `v_salida30` | O que saiu por venda e consumo nos últimos 30 dias. Serve para dizer quantos dias dura |
| `movimiento_fijo` | Gatilho. Recusa `UPDATE` e `DELETE` em `movimiento`, por linha |

Disponível = físico − vencido − reservado. O reservado e o por chegar saem dos documentos `PENDIENTE`, na hora da consulta.

## O que o banco garante sozinho

O código valida antes, com um texto claro. As restrições são a última barreira. Uma quebra responde 409 `choque`.

| Regra | Restrição |
|---|---|
| Um saldo por produto, bodega e lote | `saldo_unico` |
| Um documento por uid, em cada empresa | `documento_uid` |
| Um número por tipo, em cada empresa | `documento_numero` |
| Traslado tem destino, e só ele. O destino não é a origem | `documento_destino`, `documento_origen_destino` |
| Um documento fechado tem IVA, menos a contagem | `documento_iva` |
| Uma contagem aberta por bodega | `conteo_abierto` |
| Um produto e lote por documento | `linea_unica` |
| Um movimento nunca é zero | `movimiento_no_cero` |
| Código e SKU únicos na empresa | `codigo_unico`, `producto_sku` |
| O fator de um código é maior que zero | `codigo_factor` |
| O máximo não é menor que o mínimo | `producto_bodega_maximo` |
| Contato é fornecedor, cliente ou os dois | `contacto_papel` |
| Um envio por uid, em cada empresa | `envio_uid` |
| Papel, unidade, tipo, estado e permissão só com valores conhecidos | `usuario_rol`, `producto_unidad`, `bodega_tipo`, `documento_tipo`, `documento_estado`, `llave_permiso` |

O banco **não** impede saldo negativo: vender sem estoque é uma opção da empresa. Quem decide é `stock/libro.py`.

## Índices que importam

| Índice | Serve para |
|---|---|
| `producto_version` | A sincronização: só o que mudou |
| `saldo_vence` | Lotes por vencer. Só conta o que tem quantidade |
| `documento_estado_i` | Pendentes e lista de documentos |
| `movimiento_producto` | Histórico de um produto |
| `movimiento_fecha` | Informes por período |
| `registro_objeto` | Mudanças de um objeto |
| `intento_llave` | O freio de tentativas |

## Números

- Quantidade: 14 dígitos, 3 decimais. Custo: 14 dígitos, 4 decimais, sem IVA.
- Preço do produto: inteiro em pesos, com IVA.
- `linea.precio`: 4 decimais. Uma venda importada junta as linhas do mesmo produto, e o preço médio precisa deles para o total bater com o da caixa.
- O código usa `Decimal`. Não use `float` para quantidade nem custo.

## Como mudar uma tabela

1. Edite `servidor/models.py`.
2. Rode `.venv/Scripts/python.exe -X utf8 manage.py makemigrations servidor -n nome_curto`.
3. Leia a migração. Uma coluna nova precisa de `default` ou `null`, porque a tabela já tem linhas.
4. Rode `.venv/Scripts/python.exe -X utf8 manage.py migrate`.
5. Rode os testes e `manage.py auditoria`.
6. Atualize este arquivo. O teste `Desarrollo` só confere se a tabela está aqui.

CUIDADO: o PostgreSQL recusa mudar o tipo de uma coluna que uma visão usa. Na mesma migração, derrube a visão com `RunSQL`, mude a coluna e crie a visão de novo.

CUIDADO: `movimiento` não aceita `UPDATE`. Uma migração de dados nessa tabela precisa desligar e religar o gatilho.

NOTA: em produção, o contêiner roda `migrate` ao subir. Não edite uma migração já publicada: crie outra.
