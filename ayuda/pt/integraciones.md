# Integrações

## Escolher como conectar outro sistema
id: integraciones-formas
pantalla: mas/integraciones
quien: ADMIN
preguntas: Dá para conectar com o meu sistema de caixa? | Como conecto o Bodega com o Excel? | Como passo dados para outro programa? | Tem API?

Há três formas de conectar. Escolha a mais simples que sirva para você.

1. À mão: use **Importar** para subir uma planilha e **Exportar**, em cada relatório, para baixar.
2. Para ver um relatório sempre em dia no Excel, Google Sheets ou Power BI, crie um **Link vivo** a partir dele.
3. Para outro sistema ler ou enviar dados sozinho, crie uma chave em **Integrações** e dê ao técnico dele.

- Se você não vê **Integrações**, o seu usuário não é administrador.
- O guia para o técnico está no endereço do seu app, com `/api/v1/` no fim.

## Ver um relatório sempre em dia no Excel ou no Google Sheets
id: integraciones-enlace
pantalla: informes
quien: ADMIN
preguntas: Como tenho o meu estoque em dia no Excel? | Como conecto com o Google Sheets? | Quero uma planilha que se atualize sozinha | Serve para o Power BI?

Um link vivo é um endereço que traz sempre os dados de agora, com os filtros que você escolheu.

1. Abra o relatório em **Relatórios**, ponha os filtros e toque em **Consultar**.
2. Toque em **Exportar** e depois em **Link vivo, que se atualiza sozinho**.
3. Escreva um **Nome**, escolha **Quanto dura** e toque em **Criar link**.
4. Para o Excel, copie o texto de **Excel e Power BI: Dados, Da Web** e cole nessa opção do Excel.
5. Para o Google Sheets, copie o texto de **Google Sheets: cole isto em uma célula** e cole em uma célula vazia.
6. Toque em **Pronto**.

- O link aparece uma vez só. Se você o perde, crie outro.
- Quem tem o link vê esse relatório sem usar uma senha. Se chega a outra pessoa, revogue em **Integrações**.
- Se a planilha para de se atualizar, veja a situação do link em **Integrações**.

## Criar uma chave para outro sistema
id: integraciones-llave
pantalla: mas/integraciones
quien: ADMIN
preguntas: Como dou acesso a outro sistema? | Como crio uma chave de API? | O técnico me pede uma chave | Como conecto a minha loja virtual?

Uma chave deixa outro sistema ler ou enviar dados sem usar a sua senha.

1. Abra **Integrações** e toque em **Nova**.
2. Em **Nome**, escreva o sistema que vai usá-la.
3. Em **O que pode fazer**, a primeira opção só lê. **Ler e enviar** também registra produtos, contatos, compras e vendas.
4. Escolha **Quanto dura** e toque em **Criar chave**.
5. Ao lado de **Chave**, toque em **Copiar** e dê ao técnico.
6. Diga a ele que o guia está no endereço do seu app, com `/api/v1/` no fim. Toque em **Pronto**.

- A chave aparece uma vez só. Se você a perde, crie outra e revogue a anterior.
- Se diz «Você já tem 30 chaves. Revogue uma que não usa.», olhe **Último uso** para saber qual sobra.

## Revogar ou trocar uma chave
id: integraciones-revocar
pantalla: mas/integraciones
quien: ADMIN
preguntas: Como tiro o acesso de outro sistema? | O meu link vazou, o que faço? | Por que o meu Excel parou de se atualizar? | O que significa chave parada? | A minha chave venceu

Serve para cortar o acesso de um sistema ou de um link vivo.

1. Abra **Integrações**.
2. Procure a chave pelo nome. **Último uso** diz quando ela entrou pela última vez.
3. Toque em **Revogar**.
4. Confirme com **Revogar**. O sistema para de entrar na hora, e não dá para desfazer.
5. Se você ainda precisa dela, crie outra e ponha no outro sistema.

- Se diz «vencida», acabou o prazo dela. Crie outra: uma chave não se prolonga.
- Se diz «parada», quem a criou não é mais administrador ou não pode entrar. Crie outra com o seu usuário.
- Se diz «vence em 5 dias», crie a nova antes desse dia.
