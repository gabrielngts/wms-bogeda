# Ajuda do usuário

Os textos que explicam o app a quem o usa. O consultor do app também os lê: a tela *Consultor* responde com o que está aqui.

Uma pasta por idioma: `es`, `pt` e `en`. As três têm os mesmos arquivos e os mesmos temas. O espanhol é o original.

## Formato

Um arquivo por parte do app. Dentro dele, cada `##` é um tema: uma pergunta que alguém faz, com a resposta inteira.

```
# Entrada

## Registrar lo que llegó
id: entrada-registrar
pantalla: entrada
quien: ADMIN, BODEGA
preguntas: ¿Cómo registro una compra? | ¿Cómo ingreso mercadería? | Llegó un pedido del proveedor

Sirve para sumar al stock lo que recibiste.

1. Abre **Entrada**.
2. Lee el código de cada producto o búscalo por nombre.
3. Toca **Registrar entrada**.

- Si aparece «Revisa el costo.», escribe el costo sin puntos ni letras.
```

| Linha | O que é |
|---|---|
| `id` | Nome fixo do tema, igual nos três idiomas. Não muda depois de publicado |
| `pantalla` | Endereço da tela que resolve, sem `#/`. O chat abre a tela por aqui |
| `quien` | Papéis que podem fazer: `ADMIN`, `BODEGA`, `CONSULTA` |
| `informe` | Só se a resposta é um número: o informe que o traz, como `reponer`, e o que vai fixo, como `pendientes?tipo=SALIDA`. O número vem sempre do banco, nunca do texto |
| `preguntas` | Como as pessoas perguntam, separado por `\|`. No mínimo três. É por aqui que o consultor acha o tema: uma frase não pode estar em dois |

Depois da linha em branco vem a resposta: para que serve, passos numerados e, em lista, o que fazer se algo falha.

- `**Texto**` é um botão, campo ou tela, escrito igual ao app.
- `«Texto»` é uma mensagem que o app mostra, escrita igual.
- `` `Texto` `` é o que a pessoa digita ou uma tecla.

`servidor/pruebas/test_documentacion.py` confere tudo isto. Se um botão muda de nome no app, o teste diz qual tema ficou velho.
