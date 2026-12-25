# Saída

## Registrar uma venda
id: salida-venta
pantalla: salida
quien: ADMIN, BODEGA
preguntas: Como registro uma venda? | Vendi algo, onde anoto? | Como desconto do estoque o que vendi? | O app faz a nota fiscal? | Diz que não há e tem sim | Onde ponho o número do cupom?

Serve para descontar do estoque o que você vendeu.

1. Abra **Saída** e deixe o motivo em **Venda**.
2. Se quiser, escolha o cliente e escreva o **Cupom ou nota nº**.
3. Leia o código de cada produto ou busque pelo nome. Se ler outra vez, soma mais um.
4. Corrija a quantidade. O preço só o administrador muda.
5. Revise o **Total** e toque em **Registrar saída**.

- O app não emite boletas nem faturas do SII, o fisco do Chile. Só guarda o número da que você fez.
- Se aparecer «Só restam 3 de Óleo.», revise a quantidade. Se a mercadoria está ali, registre primeiro a entrada que falta.
- Se aparecer «De Óleo restam 2 livres: 5 estão em pedidos.», o resto está guardado para outros clientes.
- Se não der tempo de terminar, toque em **Cancelar** e escolha **Deixar para depois**. A lista espera você só nesse aparelho. Para continuar em outro, escolha **Salvar como pedido**.

## Tirar algo que não é uma venda
id: salida-sin-venta
pantalla: salida
quien: ADMIN, BODEGA
preguntas: Um produto quebrou | Como jogo fora o que venceu? | Usei mercadoria na própria loja | Como registro uma perda? | Como devolvo algo ao fornecedor? | Mercadoria estragou

Serve para descontar o que você usou, o que quebrou ou venceu, e o que devolve ao fornecedor.

1. Abra **Saída**.
2. Em **Motivo**, escolha **Consumo interno** se o negócio usou, **Perda** se quebrou ou venceu, ou **Devolução a fornecedor**.
3. Escreva quem usou, o que aconteceu, ou o fornecedor e sua **Guia ou nota nº**.
4. Em perda e devolução, escolha em **Sai de** se está no seu depósito ou em Avariados.
5. Leia ou busque os produtos e corrija as quantidades.
6. Toque em **Registrar saída**.

- Se o fornecedor não está na lista, escolha **+ Criar fornecedor…**.
- O vencido sai com **Perda** ou **Devolução a fornecedor**. Não sai como **Venda** nem como **Consumo interno**.
- Se aparecer «Não há mais Óleo em Central.», revise **Sai de**: pode estar em Avariados.

## Guardar um pedido para depois
id: salida-pedido
pantalla: salida
quien: ADMIN, BODEGA
preguntas: Um cliente me encomendou algo | Como reservo produtos? | Como deixo um pedido pendente? | Já pagaram mas retiram amanhã | Como separo mercadoria para um cliente? | Posso começar no computador e terminar no celular? | Como continuo em outro aparelho?

Serve para guardar o que pedem a você. Fica reservado, e o estoque só baixa quando você entrega.

1. Abra **Saída** e deixe o motivo em **Venda**.
2. Escolha o **Cliente**. Se não está na lista, escolha **+ Criar cliente…**.
3. Adicione os produtos e as quantidades.
4. Toque em **Salvar como pedido**.
5. Em **Para quando é?**, ponha a data. Se não souber, deixe vazia.
6. Toque em **Salvar**. O pedido fica em **Início** e em **Documentos**.

- Se não aparecer **Salvar como pedido**, peça ao suporte que ligue **Usar pedidos e compras a chegar**.
- Serve também para começar no computador e terminar no celular. Abra em **Início** no outro aparelho.
- Se aparecer «Escolha o cliente do pedido.», escolha um. Um pedido sempre leva cliente.
- Para corrigir, abra o pedido e toque em **Alterar o pedido**. Para soltar o reservado, toque em **Anular**. Só pode quem o criou ou o administrador.

## Preparar e entregar um pedido
id: salida-entregar
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: Como entrego um pedido? | O cliente veio buscar o pedido | Onde vejo os pedidos por preparar? | Falta um produto do pedido | Como monto um pedido? | Posso entregar só uma parte?

Serve para juntar o que o cliente pediu, conferir se está certo e descontar do estoque.

1. Abra **Documentos** e toque em **Pendentes**. Você também pode entrar pelo **Início**.
2. Toque no pedido. Os produtos vêm em ordem de localização.
3. Leia cada produto ao pegar. Se já juntou tudo, toque em **Está tudo**.
4. Escreva o **Cupom ou nota nº**, se tiver.
5. Toque em **Entregar**. Se falta algo, o botão diz **Entregar incompleto**.
6. Se falta algo, escolha **Deixar pendente** ou **Não será entregue**.

- Se aparecer «Arroz não é deste pedido.», devolva à prateleira. Para adicionar, use **Alterar o pedido**.
- Se aparecer «Óleo já está completo.», você já tem a quantidade que pediram.
- Se parar no meio, o que você já juntou fica guardado nesse aparelho.

## Registrar a devolução de um cliente
id: salida-devolucion-cliente
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: Um cliente devolveu um produto | Como faço uma devolução? | Trouxeram de volta algo que vendi | Como volto uma venda para o estoque? | O app faz a nota de crédito?

Serve para voltar ao estoque algo que você vendeu. Faz-se a partir da venda original e você precisa de sinal.

1. Abra **Documentos** e toque em **Saídas**.
2. Busque a venda pelo número, pelo cliente ou pelo cupom, e toque nela.
3. Toque em **Registrar devolução**.
4. Escreva quanto devolveram de cada produto.
5. Toque em **Registrar devolução** outra vez para confirmar.

- O app não emite a nota de crédito nem devolve o dinheiro. Isso você faz à parte.
- Se o devolvido veio quebrado, abra depois a ficha do produto e mova para Avariados.
- Se não aparecer o botão, a saída está anulada, já foi devolvida inteira, ou não há sinal.
- Se aparecer «Desta saída só podem ser devolvidas 2 de Óleo.», baixe a quantidade.

## Saber que lote tirar
id: salida-lote
pantalla: salida
quien: ADMIN, BODEGA
preguntas: Que lote vendo primeiro? | Como tiro o que vence antes? | Quero escolher o lote | Por que não me deixa vender um produto vencido? | Como sei qual vence primeiro?

O app escolhe sozinho o lote que vence antes. Você só pega esse da prateleira.

1. Abra **Saída** e adicione o produto.
2. Olhe embaixo do nome dele que lote sai e quantos se tiram de cada um.
3. Se for tirar outro, troque na lista que diz **Sai primeiro o que vence antes**.
4. Pegue esse lote da prateleira.
5. Toque em **Registrar saída**.

- A lista para escolher aparece só se há mais de um lote.
- Um lote vencido não é oferecido para vender. Tire com o motivo **Perda**.
- Se não vê lotes, abra a ficha do produto, toque em **Editar** e marque **Tem vencimento**. Se essa caixa não está, peça ao suporte que ligue **Usar lotes e vencimento**.
